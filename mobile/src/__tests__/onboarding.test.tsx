import * as Linking from 'expo-linking';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GoogleLoginScreen from '../app/auth/login';
import ProfileEditor from '../onboarding/ProfileEditor';
import { apiJson } from '../api/client';
import { useSession, type Session } from '../auth/session';
import { normalizePhone } from '../auth/validation';
import { detectDeviceLocation } from '../location/deviceLocation';
import {
  emptyProfile,
  validateStep,
  type Catalogue,
  type Draft,
} from '../onboarding/profile';
const mockPush = jest.fn();
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
const mockReplace = jest.fn();
const mockLoad = jest.fn();
const mockSignIn = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useLocalSearchParams: () => ({ phone: '+919100000001' }),
}));
jest.mock('../api/client', () => ({
  apiJson: jest.fn(),
}));
jest.mock('expo-linking', () => ({ openURL: jest.fn() }));
jest.mock('../location/deviceLocation', () => ({
  detectDeviceLocation: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const user: Session = {
  userId: 'test-id',
  phone: '+919100000001',
  fullName: null,
  roles: [],
  onboardingState: 'NOT_STARTED',
  onboardingStep: null,
};
const catalogue: Catalogue = {
  customerTypes: [
    { code: 'HOMEOWNER', name: 'Homeowner' },
    { code: 'OTHER', name: 'Other' },
  ],
  trades: [
    {
      id: 'trade',
      code: 'CARPENTER',
      name: 'Carpenter',
      skills: [{ id: 'skill', name: 'Furniture' }],
    },
  ],
};
let draft: Draft;
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(detectDeviceLocation).mockResolvedValue({
    granted: false,
    error: 'Location permission denied.',
  });
  mockLoad.mockResolvedValue(undefined);
  mockSignIn.mockResolvedValue(undefined);
  useSession.setState({
    session: user,
    isLoading: false,
    error: null,
    loadSession: mockLoad,
    signIn: mockSignIn,
  });
  draft = { role: null, state: 'NOT_STARTED', step: 0, data: {} };
  jest.mocked(apiJson).mockImplementation(async (path, options) => {
    if (path.endsWith('/catalogue')) return catalogue;
    if (options?.method === 'PUT')
      return { ...draft, ...JSON.parse(String(options.body)) };
    if (options?.method === 'POST') return {};
    return draft;
  });
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
});
afterEach(async () => {
  await cleanup();
  client.clear();
});
async function show(element: React.ReactElement) {
  await render(
    <QueryClientProvider client={client}>{element}</QueryClientProvider>,
  );
}
async function fill(label: string, value: string) {
  await fireEvent.changeText(screen.getByLabelText(label), value);
}
async function selectState(stateName: string) {
  await fireEvent.press(screen.getByRole('button', { name: /State:/ }));
  await fireEvent.press(screen.getByRole('radio', { name: stateName }));
}
async function press(label: string) {
  await fireEvent.press(screen.getByRole('button', { name: label }));
}

test('profile phone normalization remains available for contact details', () => {
  expect(normalizePhone('98765 43210')).toBe('+919876543210');
  expect(() => normalizePhone('123')).toThrow();
});
test('role selection persists on server before reloading identity', async () => {
  await show(<ProfileEditor />);
  await screen.findByRole('header', { name: "Let's build your profile." });
  await press("I'm here to find work");
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith(
      '/api/v1/users/me/roles',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ role: 'WORKER' }),
      }),
    ),
  );
  expect(mockLoad).toHaveBeenCalled();
});
test('customer onboarding collects profile and location together, then completes', async () => {
  draft = { role: 'CUSTOMER', state: 'IN_PROGRESS', step: 0, data: {} };
  await show(<ProfileEditor />);
  await screen.findByText('Your profile and location');
  await press('Complete profile');
  await waitFor(() =>
    expect(screen.getByText(/Enter your full name/)).toBeTruthy(),
  );
  await fill('Full name', 'Test Customer');
  await fireEvent.press(screen.getByRole('button', { name: /Customer type:/ }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Other' }));
  await selectState('Karnataka');
  await fill('District', 'Bengaluru Urban');
  await fill('City', 'Bengaluru');
  await fill('Postal code', '560001');
  await press('Complete profile');
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith('/api/v1/onboarding/complete', {
      method: 'POST',
    }),
  );
});
test('combined onboarding auto-fills a resolved address and hides fields until edit', async () => {
  draft = {
    role: 'CUSTOMER',
    state: 'IN_PROGRESS',
    step: 0,
    data: {
      fullName: 'Test Customer',
      customerType: 'HOMEOWNER',
    },
  };
  jest.mocked(detectDeviceLocation).mockResolvedValueOnce({
    granted: true,
    stateCode: 'KA',
    stateName: 'Karnataka',
    district: 'Bengaluru Urban',
    city: 'Bengaluru',
    postalCode: '560001',
    latitude: 12.97,
    longitude: 77.59,
  });
  await show(<ProfileEditor />);
  await screen.findByText('Location detected');
  expect(
    screen.getByText('Bengaluru, Bengaluru Urban, Karnataka 560001'),
  ).toBeTruthy();
  expect(screen.queryByLabelText('District')).toBeNull();
  await press('Edit location details');
  expect(screen.getByLabelText('District')).toBeTruthy();
  expect(screen.getByLabelText('Postal code')).toBeTruthy();
  expect(screen.getByRole('button', { name: /State: Karnataka/ })).toBeTruthy();
});
test('manual location fields stay visible while the user enters an address', async () => {
  draft = {
    role: 'CUSTOMER',
    state: 'IN_PROGRESS',
    step: 1,
    data: { fullName: 'Test Customer', customerType: 'HOMEOWNER' },
  };
  await show(<ProfileEditor />);
  await screen.findByText('Your location');
  await selectState('Tamil Nadu');
  expect(screen.getByLabelText('District')).toBeTruthy();
  await fill('District', 'C');
  expect(screen.getByLabelText('District')).toBeTruthy();
  expect(screen.getByLabelText('City')).toBeTruthy();
  expect(screen.getByLabelText('Postal code')).toBeTruthy();
  await fill('District', 'Chennai');
  await fill('City', 'Chennai');
  expect(screen.getByLabelText('District').props.value).toBe('Chennai');
  expect(screen.getByLabelText('City').props.value).toBe('Chennai');
});
test('location step tries GPS when an existing address is only partially filled', async () => {
  draft = {
    role: 'CUSTOMER',
    state: 'IN_PROGRESS',
    step: 1,
    data: {
      fullName: 'Test Customer',
      customerType: 'HOMEOWNER',
      state: 'TN',
    },
  };
  jest.mocked(detectDeviceLocation).mockResolvedValueOnce({
    granted: true,
    stateCode: 'KA',
    stateName: 'Karnataka',
    district: 'Bengaluru Urban',
    city: 'Bengaluru',
    postalCode: '560001',
    latitude: 12.97,
    longitude: 77.59,
  });
  await show(<ProfileEditor />);
  await screen.findByText('Location detected');
  expect(detectDeviceLocation).toHaveBeenCalledTimes(1);
  expect(
    screen.getByText('Bengaluru, Bengaluru Urban, Tamil Nadu 560001'),
  ).toBeTruthy();
});
test('worker resumes the server draft step and completes trade, skills and availability', async () => {
  draft = {
    role: 'WORKER',
    state: 'IN_PROGRESS',
    step: 1,
    data: { fullName: 'Test Worker', workerType: 'INDIVIDUAL' },
  };
  await show(<ProfileEditor />);
  await screen.findByRole('header', { name: 'Build your worker profile' });
  await fireEvent.press(screen.getByRole('button', { name: /Primary trade:/ }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Carpenter' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Furniture' }));
  await fill('Years of experience', '5');
  await press('Continue to location');
  await screen.findByRole('header', { name: 'Step 2: Work Location' });
  await selectState('Karnataka');
  await fill('District', 'Bengaluru Urban');
  await fill('City', 'Bengaluru');
  await fill('Postal code', '560001');
  await fireEvent.press(screen.getByRole('radio', { name: 'Available' }));
  await press('Complete profile');
  expect(screen.getByText('Test Worker')).toBeTruthy();
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith('/api/v1/onboarding/complete', {
      method: 'POST',
    }),
  );
});
test('reopening onboarding replaces cached progress with the authoritative server draft', async () => {
  client.setQueryData(['onboarding', user.userId, false], {
    draft: { role: 'WORKER', state: 'IN_PROGRESS', step: 0, data: {} },
    catalogue,
  });
  draft = {
    role: 'WORKER',
    state: 'IN_PROGRESS',
    step: 1,
    data: { fullName: 'Saved Worker', workerType: 'INDIVIDUAL' },
  };
  await show(<ProfileEditor />);
  await screen.findByRole('header', { name: 'Build your worker profile' });
  expect(apiJson).toHaveBeenCalledWith('/api/v1/onboarding');
});
test('worker team fields and review prerequisites are validated', () => {
  expect(
    validateStep(
      { ...emptyProfile, fullName: 'Worker', workerType: 'TEAM' },
      'WORKER',
      1,
    ),
  ).toContain('team');
  expect(
    validateStep(
      { ...emptyProfile, fullName: 'Worker', workerType: 'INDIVIDUAL' },
      'WORKER',
      2,
    ),
  ).toContain('trade');
});

test('completed profile editing reads the requested role and never autosaves into onboarding', async () => {
  useSession.setState({
    session: {
      ...user,
      roles: ['CUSTOMER', 'WORKER'],
      onboardingState: 'COMPLETED',
    },
  });
  draft = {
    role: 'CUSTOMER',
    state: 'COMPLETED',
    step: 2,
    data: {
      ...emptyProfile,
      fullName: 'Fictional Customer',
      customerType: 'OTHER',
      state: 'KA',
      district: 'Bengaluru Urban',
      city: 'Bengaluru',
      postalCode: '560001',
    },
  };
  await show(<ProfileEditor editing requestedRole="CUSTOMER" />);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeTruthy(),
  );
  expect(apiJson).toHaveBeenCalledWith('/api/v1/profile/customer');
  await press('Edit details');
  await press('Back');
  await fireEvent.changeText(
    screen.getByLabelText('Full name'),
    'Fictional Edited Customer',
  );
  await press('Continue');
  await press('Continue');
  expect(
    jest.mocked(apiJson).mock.calls.filter(([, options]) => options?.method),
  ).toHaveLength(0);
  await press('Save profile');
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith(
      '/api/v1/profile/customer',
      expect.objectContaining({ method: 'POST' }),
    ),
  );
  expect(
    jest
      .mocked(apiJson)
      .mock.calls.some(
        ([path, options]) =>
          path === '/api/v1/onboarding' && options?.method === 'PUT',
      ),
  ).toBe(false);
});

test('dual-role editor requires an explicit authorized role before reading data', async () => {
  useSession.setState({
    session: {
      ...user,
      roles: ['CUSTOMER', 'WORKER'],
      onboardingState: 'COMPLETED',
    },
  });
  await show(<ProfileEditor editing />);
  await waitFor(() =>
    expect(screen.getByText(/Choose an authorized profile/)).toBeTruthy(),
  );
  expect(apiJson).not.toHaveBeenCalledWith('/api/v1/onboarding');
  expect(apiJson).not.toHaveBeenCalledWith('/api/v1/profile/customer');
  expect(apiJson).not.toHaveBeenCalledWith('/api/v1/profile/worker');
});

test('primary auth offers Register and Login with Google/Email and working legal links', async () => {
  jest.mocked(Linking.openURL).mockResolvedValue(true);
  await render(
    <QueryClientProvider client={client}>
      <GoogleLoginScreen />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('button', { name: 'Register' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Login' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /OTP/i })).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: 'Privacy Policy' }));
  await fireEvent.press(
    screen.getByRole('link', { name: 'Terms & Conditions' }),
  );
  await fireEvent.press(screen.getByRole('link', { name: 'Delete Account' }));
  expect(Linking.openURL).toHaveBeenCalledWith(
    expect.stringMatching(/\/legal\/privacy\.html$/),
  );
  expect(Linking.openURL).toHaveBeenCalledWith(
    expect.stringMatching(/\/legal\/terms\.html$/),
  );
  expect(Linking.openURL).toHaveBeenCalledWith(
    expect.stringMatching(/\/legal\/delete-account\.html$/),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Login' }));
  expect(
    screen.getByRole('button', { name: 'Continue with Google' }),
  ).toBeTruthy();
  expect(screen.getByLabelText('Email address')).toBeTruthy();
  expect(screen.getByLabelText('Password')).toBeTruthy();
});

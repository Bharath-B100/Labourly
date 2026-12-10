import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as ReactNative from 'react-native';
import { BackHandler, Platform } from 'react-native';
import ProfileEditor from '../onboarding/ProfileEditor';
import { apiJson } from '../api/client';
import { useSession, type Session } from '../auth/session';
import { detectDeviceLocation } from '../location/deviceLocation';
import { pickAndUploadPhoto } from '../utils/imagePicker';
import type { Catalogue, Draft } from '../onboarding/profile';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockLoad = jest.fn();
const mockLogout = jest.fn();

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));
jest.mock('../api/client', () => ({
  apiJson: jest.fn(),
  environment: { apiUrl: 'http://localhost:8084' },
}));
jest.mock('../location/deviceLocation', () => ({
  detectDeviceLocation: jest.fn(),
}));
jest.mock('../utils/imagePicker', () => ({
  pickAndUploadPhoto: jest.fn(),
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

const workerSession: Session = {
  userId: 'worker-qa-1',
  phone: '',
  fullName: null,
  roles: ['WORKER'],
  onboardingState: 'IN_PROGRESS',
  onboardingStep: 'PERSONAL_DETAILS',
  contactPhone: null,
};

const richCatalogue: Catalogue = {
  customerTypes: [{ code: 'HOMEOWNER', name: 'Homeowner' }],
  trades: [
    {
      id: 'trade-elec',
      code: 'ELECTRICIAN',
      name: 'Electrician',
      skills: [
        { id: 'sk-wiring', name: 'House Wiring' },
        { id: 'sk-switch', name: 'Switchboard Repair' },
        { id: 'sk-inverter', name: 'Inverter Setup' },
        { id: 'sk-mcb', name: 'MCB Panel Work' },
        { id: 'sk-fan', name: 'Ceiling Fan Fitting' },
        { id: 'sk-earthing', name: 'Earthing Setup' },
        { id: 'sk-solar', name: 'Solar Wiring' },
      ],
    },
    {
      id: 'trade-plumb',
      code: 'PLUMBER',
      name: 'Plumber',
      skills: [
        { id: 'sk-pipe', name: 'Pipe Fitting' },
        { id: 'sk-tank', name: 'Water Tank Cleaning' },
      ],
    },
  ],
};

let draft: Draft;
let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockLoad.mockResolvedValue(undefined);
  mockLogout.mockResolvedValue(undefined);
  jest.mocked(detectDeviceLocation).mockResolvedValue({
    granted: false,
    error: 'Location permission denied.',
  });
  jest.mocked(pickAndUploadPhoto).mockResolvedValue(null);

  useSession.setState({
    session: { ...workerSession },
    isLoading: false,
    error: null,
    loadSession: mockLoad,
    logout: mockLogout,
  });

  draft = { role: 'WORKER', state: 'IN_PROGRESS', step: 0, data: {} };
  jest.mocked(apiJson).mockImplementation(async (path, options) => {
    if (path.endsWith('/catalogue')) return richCatalogue;
    if (path.endsWith('/service-coverage')) {
      return {
        configured: false,
        nationwide: false,
        stateIds: [],
        districtIds: [],
        baseCityId: null,
        radiusKm: 15,
      };
    }
    if (path === '/api/v1/users/me/contact' && options?.method === 'PUT') {
      return {};
    }
    if (options?.method === 'PUT') {
      const payload = JSON.parse(String(options.body));
      draft = { ...draft, ...payload };
      return draft;
    }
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

async function renderEditor() {
  await render(
    <QueryClientProvider client={client}>
      <ProfileEditor />
    </QueryClientProvider>,
  );
  await screen.findByRole('header', { name: 'Build your worker profile' });
}

test('displays header, 2-step indicator, inline Step 1 validation, and removes URL photo field', async () => {
  await renderEditor();

  expect(
    screen.getByText('Tell customers about yourself and the work you do.'),
  ).toBeTruthy();
  expect(
    screen.getAllByText('Step 1: About You & Your Trade').length,
  ).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('Step 2: Work Location')).toBeTruthy();
  expect(screen.queryByLabelText(/HTTPS/i)).toBeNull();

  await fireEvent.press(
    screen.getByRole('button', { name: 'Continue to location' }),
  );
  expect(screen.getByText('Enter your full name.')).toBeTruthy();
  expect(screen.getByText('Select your primary trade.')).toBeTruthy();
  expect(screen.getByText('Select at least one skill.')).toBeTruthy();
  expect(
    screen.getByText('Enter years of experience between 0 and 80 years.'),
  ).toBeTruthy();
});

test('supports Team mode, team size stepper/bounds, contact number country sheet & clear', async () => {
  await renderEditor();

  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Suresh Team');
  await fireEvent.press(screen.getByRole('radio', { name: 'Team' }));
  expect(screen.getByLabelText('Team name')).toBeTruthy();

  await fireEvent.changeText(
    screen.getByLabelText('Team name'),
    'Suresh Electricals',
  );
  await fireEvent.press(
    screen.getByRole('button', { name: 'Increase team size' }),
  );
  expect(screen.getByLabelText('Team size').props.value).toBe('2');
  await fireEvent.changeText(screen.getByLabelText('Team size'), '1500');
  expect(screen.getByLabelText('Team size').props.value).toBe('1000');

  // Switch country code to UAE +971 and save optional contact number
  await fireEvent.press(
    screen.getByRole('button', { name: 'Country code +91' }),
  );
  await fireEvent.press(screen.getByRole('radio', { name: 'UAE (+971)' }));
  await fireEvent.changeText(
    screen.getByLabelText('Contact number (unverified)'),
    '501234567',
  );
  await fireEvent.press(
    screen.getByRole('button', { name: 'Save contact number' }),
  );
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith('/api/v1/users/me/contact', {
      method: 'PUT',
      body: JSON.stringify({ phone: '+971501234567' }),
    }),
  );
  expect(screen.getByText('Saved · Unverified')).toBeTruthy();

  // Clear optional contact number
  await fireEvent.press(
    screen.getByRole('button', { name: 'Clear contact number' }),
  );
  await waitFor(() =>
    expect(apiJson).toHaveBeenCalledWith('/api/v1/users/me/contact', {
      method: 'PUT',
      body: JSON.stringify({ phone: null }),
    }),
  );
  expect(screen.getByText('Optional contact number removed.')).toBeTruthy();
});

test('photo uploader supports upload, progress, replace, error retry without losing photo, and remove confirmation', async () => {
  jest
    .mocked(pickAndUploadPhoto)
    .mockImplementationOnce(async ({ onProgress }) => {
      onProgress?.(45);
      return {
        id: '11111111-1111-4111-8111-111111111111',
        ownerId: workerSession.userId,
        entityType: 'PROFILE_AVATAR',
        contentType: 'image/jpeg',
        fileSize: 120000,
        url: '/api/v1/media/11111111-1111-4111-8111-111111111111',
        createdAt: '2026-12-04T00:00:00Z',
      };
    });

  await renderEditor();

  await fireEvent.press(
    screen.getByRole('button', { name: 'Upload profile photo' }),
  );
  await screen.findByText('Photo uploaded to your worker profile.');
  expect(screen.getByLabelText('Profile photo preview').props.source).toEqual({
    uri: 'http://localhost:8084/api/v1/media/11111111-1111-4111-8111-111111111111',
  });

  // Replace fails -> preserves uploaded photo and shows Retry
  jest
    .mocked(pickAndUploadPhoto)
    .mockRejectedValueOnce(new Error('Image must be 5 MB or smaller.'));
  await fireEvent.press(
    screen.getByRole('button', { name: 'Replace profile photo' }),
  );
  await screen.findByText(/Image must be 5 MB or smaller/);
  expect(
    screen.getByRole('button', { name: 'Retry photo upload' }),
  ).toBeTruthy();
  expect(screen.getByLabelText('Profile photo preview').props.source).toEqual({
    uri: 'http://localhost:8084/api/v1/media/11111111-1111-4111-8111-111111111111',
  });

  // Remove opens confirm dialog; Cancel preserves, Confirm clears
  await fireEvent.press(
    screen.getByRole('button', { name: 'Remove profile photo' }),
  );
  expect(screen.getByText('Remove profile photo?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByLabelText('Profile photo preview')).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: 'Remove profile photo' }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
  expect(screen.queryByLabelText('Profile photo preview')).toBeNull();
});

test('searchable trade sheet, incompatible skill clearing on trade switch, skill search & experience stepper work together', async () => {
  await renderEditor();

  // Open trade sheet and test search + cancel preserves null selection
  await fireEvent.press(screen.getByRole('button', { name: /Primary trade:/ }));
  await fireEvent.changeText(
    screen.getByLabelText('Search trades'),
    'nonexistent',
  );
  expect(screen.getByText(/No matching trades found/)).toBeTruthy();
  await fireEvent.press(
    screen.getByRole('button', { name: 'Close trade picker' }),
  );
  expect(
    screen.getByRole('button', { name: 'Primary trade: Choose your trade' }),
  ).toBeTruthy();

  // Pick Electrician (>6 skills -> skill search bar shown) and select Solar Wiring
  await fireEvent.press(screen.getByRole('button', { name: /Primary trade:/ }));
  await fireEvent.changeText(screen.getByLabelText('Search trades'), 'elect');
  await fireEvent.press(screen.getByRole('radio', { name: 'Electrician' }));
  expect(screen.getByLabelText('Search skills')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Search skills'), 'solar');
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Solar Wiring' }));
  expect(screen.getByText('1 selected')).toBeTruthy();

  // Switch trade -> incompatible skills cleared + feedback notice shown
  await fireEvent.press(
    screen.getByRole('button', { name: /Primary trade: Electrician/ }),
  );
  await fireEvent.press(screen.getByRole('radio', { name: 'Plumber' }));
  expect(
    screen.getByText(
      /Updated trade to Plumber and cleared incompatible skills/,
    ),
  ).toBeTruthy();
  expect(screen.getByText('0 selected')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Pipe Fitting' }));

  // Experience stepper +/- and clamping at 80
  await fireEvent.press(
    screen.getByRole('button', { name: 'Increase experience' }),
  );
  expect(screen.getByLabelText('Years of experience').props.value).toBe('1');
  await fireEvent.changeText(
    screen.getByLabelText('Years of experience'),
    '99',
  );
  expect(screen.getByLabelText('Years of experience').props.value).toBe('80');
});

test('Step 2 never auto-runs GPS for workers, supports explicit GPS retry, area catalogue search, back data preservation, and completion', async () => {
  const backListeners = new Set<() => boolean>();
  const spyAddListener = jest.spyOn(BackHandler, 'addEventListener');
  const origOsDescriptor = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', {
    value: 'android',
    writable: true,
    configurable: true,
  });
  spyAddListener.mockImplementation((eventName, cb) => {
    const fn = cb as () => boolean;
    if (eventName === 'hardwareBackPress') {
      backListeners.add(fn);
    }
    return {
      remove: () => {
        backListeners.delete(fn);
      },
    };
  });

  try {
    await renderEditor();
    expect(detectDeviceLocation).not.toHaveBeenCalled();

    // Fill Step 1 and advance
    await fireEvent.changeText(
      screen.getByLabelText('Full name'),
      'Arun Kumar',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: /Primary trade:/ }),
    );
    await fireEvent.press(screen.getByRole('radio', { name: 'Plumber' }));
    await fireEvent.press(
      screen.getByRole('checkbox', { name: 'Pipe Fitting' }),
    );
    await fireEvent.changeText(
      screen.getByLabelText('Years of experience'),
      '6',
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Continue to location' }),
    );
    await screen.findByRole('header', { name: 'Step 2: Work Location' });
    expect(detectDeviceLocation).not.toHaveBeenCalled();

    // Explicit GPS denied -> error + Retry chip -> second try succeeds
    jest
      .mocked(detectDeviceLocation)
      .mockResolvedValueOnce({
        granted: false,
        error: 'GPS permission denied.',
      })
      .mockResolvedValueOnce({
        granted: true,
        stateCode: 'KA',
        stateName: 'Karnataka',
        district: 'Bengaluru Urban',
        city: 'Bengaluru',
        postalCode: '560001',
        latitude: 12.9716,
        longitude: 77.5946,
      });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Auto-detect location with GPS' }),
    );
    await screen.findByText('GPS permission denied.');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Retry GPS location' }),
    );
    await screen.findByText('Location detected');
    expect(
      screen.getByText('Bengaluru, Bengaluru Urban, Karnataka 560001'),
    ).toBeTruthy();

    // Search area or city overrides cleanly via CanonicalPlacePicker
    await fireEvent.press(
      screen.getByRole('button', { name: 'Search area or city' }),
    );
    await fireEvent.changeText(
      screen.getByLabelText('Search city or town'),
      'Coimbatore',
    );
    const placeMatch = await screen.findByRole('radio', {
      name: 'Coimbatore, Tamil Nadu',
    });
    await fireEvent.press(placeMatch);
    await screen.findByText('Coimbatore, Coimbatore, Tamil Nadu 560001');

    // Select Busy availability and press hardware Android Back -> returns to Step 1 preserving Step 2
    await fireEvent.press(screen.getByRole('radio', { name: 'Busy' }));
    const activeHandlers = Array.from(backListeners);
    expect(activeHandlers.length).toBeGreaterThan(0);
    await act(async () => {
      const handled = activeHandlers[activeHandlers.length - 1]?.();
      expect(handled).toBe(true);
    });
    await screen.findByRole('header', {
      name: 'Step 1: About You & Your Trade',
    });
    expect(screen.getByLabelText('Full name').props.value).toBe('Arun Kumar');

    // Return to Step 2 and verify entered location & availability persisted
    await fireEvent.press(
      screen.getByRole('button', { name: 'Continue to location' }),
    );
    await screen.findByRole('header', { name: 'Step 2: Work Location' });
    expect(
      screen.getByText('Coimbatore, Coimbatore, Tamil Nadu 560001'),
    ).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: 'Busy' }).props.accessibilityState,
    ).toMatchObject({ checked: true });

    // Complete onboarding
    await fireEvent.press(
      screen.getByRole('button', { name: 'Complete profile' }),
    );
    await waitFor(() =>
      expect(apiJson).toHaveBeenCalledWith('/api/v1/onboarding/complete', {
        method: 'POST',
      }),
    );
    expect(mockReplace).toHaveBeenCalledWith('/');
  } finally {
    spyAddListener.mockRestore();
    if (origOsDescriptor) {
      Object.defineProperty(Platform, 'OS', origOsDescriptor);
    }
  }
});

test('partial Save Progress saves draft step 0 without blocking, prevents duplicate submit on double-tap, handles 401 & Sign-Out dialog', async () => {
  await renderEditor();

  // Partial Save progress while fullName is still blank persists draft step 0 cleanly
  await fireEvent.press(screen.getByRole('button', { name: 'Save progress' }));
  await screen.findByText(/Progress saved/);
  expect(apiJson).toHaveBeenCalledWith(
    '/api/v1/onboarding',
    expect.objectContaining({
      method: 'PUT',
      body: expect.stringContaining('"step":0'),
    }),
  );

  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Partial');

  // Sign-out confirmation dialog: Stay keeps form data; Confirm logs out
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(screen.getByText('Sign out of Labourly?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Stay' }));
  expect(mockLogout).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Full name').props.value).toBe('Partial');

  // Double-tap lock test on in-flight submission + 401 session expiry recovery
  await fireEvent.press(screen.getByRole('button', { name: /Primary trade:/ }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Plumber' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Pipe Fitting' }));
  await fireEvent.changeText(screen.getByLabelText('Years of experience'), '4');

  const countBeforeSubmit = jest
    .mocked(apiJson)
    .mock.calls.filter(
      ([p, o]) => p === '/api/v1/onboarding' && o?.method === 'PUT',
    ).length;

  let rejectPut!: (reason?: unknown) => void;
  jest.mocked(apiJson).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectPut = reject;
      }),
  );
  const continueBtn = screen.getByRole('button', {
    name: 'Continue to location',
  });
  await fireEvent.press(continueBtn);
  await fireEvent.press(continueBtn);
  const countDuringInflight = jest
    .mocked(apiJson)
    .mock.calls.filter(
      ([p, o]) => p === '/api/v1/onboarding' && o?.method === 'PUT',
    ).length;
  expect(countDuringInflight).toBe(countBeforeSubmit + 1);

  await act(async () => {
    rejectPut(Object.assign(new Error('Unauthorized'), { status: 401 }));
  });
  await screen.findByText(/session has expired/i);
  expect(screen.getByRole('button', { name: 'Sign in again' })).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Yes, sign out' }));
  await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
  expect(mockReplace).toHaveBeenCalledWith('/');
});

test('invalidates My Profile query caches on completed save so edits reflect immediately', async () => {
  client.setQueryData(['my-worker-profile', workerSession.userId], {
    stale: true,
  });
  const invalidateSpy = jest.spyOn(client, 'invalidateQueries');
  draft = {
    role: 'WORKER',
    state: 'COMPLETED',
    step: 3,
    data: {
      fullName: 'Arun Updated',
      workerType: 'INDIVIDUAL',
      tradeId: 'trade-plumb',
      skillIds: ['sk-pipe'],
      experienceYears: 0,
      state: 'TN',
      district: 'Coimbatore',
      city: 'Coimbatore',
      postalCode: '641001',
      availability: 'AVAILABLE',
    },
  };
  useSession.setState({
    session: { ...workerSession, onboardingState: 'COMPLETED' },
  });
  await render(
    <QueryClientProvider client={client}>
      <ProfileEditor editing requestedRole="WORKER" />
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: 'Edit details' });
  await fireEvent.press(screen.getByRole('button', { name: 'Edit details' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await fireEvent.changeText(
    screen.getByLabelText('Full name'),
    'Arun Fresh Name',
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save profile' }));

  await waitFor(() =>
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['my-worker-profile'],
    }),
  );
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: ['my-customer-profile'],
  });
  invalidateSpy.mockRestore();
});

test.each([
  { width: 320, fontScale: 1.3 },
  { width: 412, fontScale: 1.0 },
  { width: 768, fontScale: 1.0 },
])(
  'renders cleanly across viewport width $width and fontScale $fontScale',
  async ({ width, fontScale }) => {
    const dimSpy = jest
      .spyOn(ReactNative, 'useWindowDimensions')
      .mockReturnValue({
        width,
        height: 800,
        scale: 2,
        fontScale,
      });
    try {
      await renderEditor();
      expect(
        screen.getByRole('header', { name: 'Build your worker profile' }),
      ).toBeTruthy();
      expect(screen.getByRole('radio', { name: 'Individual' })).toBeTruthy();
      expect(screen.getByRole('radio', { name: 'Team' })).toBeTruthy();
    } finally {
      dimSpy.mockRestore();
    }
  },
);

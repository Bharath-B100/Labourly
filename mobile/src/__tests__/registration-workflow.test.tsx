import { Alert, PermissionsAndroid, Platform } from 'react-native';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LoginScreen from '../app/auth/login';
import OnboardingScreen from '../app/auth/onboarding';
import CustomerHome from '../app/(customer)/home';
import OpportunitiesScreen from '../app/(worker)/opportunities';
import { homeRoute, useSession } from '../auth/session';
import * as authApi from '../api/auth';
import * as googleAuth from '../auth/google';
import * as marketplaceApi from '../api/marketplace';
import * as chatApi from '../api/chat';
import * as notificationsApi from '../api/notifications';
import * as quotationsApi from '../api/quotations';
import { detectDeviceLocation } from '../location/deviceLocation';
import { apiJson } from '../api/client';
import { saveOnboardingPermissions } from '../auth/permissions';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: any) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('../api/client', () => ({
  apiJson: jest.fn(async () => ({ data: {} })),
  publicJson: jest.fn(),
  environment: { apiUrl: 'http://localhost:8084' },
}));
jest.mock('../location/deviceLocation', () => ({
  detectDeviceLocation: jest.fn(),
  findNearestIndianCityWithDistrict: jest.fn(() => ({
    id: '2901',
    name: 'Bengaluru',
    stateCode: 'KA',
    stateName: 'Karnataka',
    districtName: 'Bengaluru Urban',
    latitude: 12.9716,
    longitude: 77.5946,
    distanceKm: 1,
  })),
}));
jest.mock('../components/SaveWorkerButton', () => ({
  SaveWorkerButton: () => null,
}));
jest.mock('../utils/pushRegistration', () => ({
  syncDevicePushToken: jest.fn(async () => {}),
}));

const clients: QueryClient[] = [];
async function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(qc);
  return await render(
    <QueryClientProvider client={qc}>{ui}</QueryClientProvider>,
  );
}

afterEach(async () => {
  await act(async () => {
    const active = clients.splice(0);
    await Promise.all(active.map((c) => c.cancelQueries()));
    active.forEach((c) => c.clear());
    await cleanup();
  });
  jest.restoreAllMocks();
  mockPush.mockClear();
  mockReplace.mockClear();
});

describe('Registration, Login, Permissions & Location-Driven Role Workflow', () => {
  test('Login screen uses Google-only sign-in and explains phone number is optional', async () => {
    const signInMock = jest.fn(async () => {
      useSession.setState({
        session: {
          userId: 'new-user-1',
          phone: '',
          contactPhone: null,
          email: 'worker@gmail.com',
          fullName: 'Ramesh',
          roles: [],
          onboardingState: 'NOT_STARTED',
          onboardingStep: null,
        },
        isLoading: false,
        error: null,
      });
    });
    useSession.setState({
      session: null,
      isLoading: false,
      error: null,
      signIn: signInMock,
    });

    const googleSpy = jest
      .spyOn(googleAuth, 'googleCredentials')
      .mockResolvedValue({ accessToken: 'g-acc', refreshToken: 'g-ref' });

    await renderWithClient(<LoginScreen />);

    expect(screen.getByText('Welcome to Labourly')).toBeTruthy();
    expect(screen.getByText('Phone number is optional')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Login' })).toBeNull();
    expect(screen.queryByLabelText('Phone number')).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Continue with Google' }),
    );
    await waitFor(() => expect(googleSpy).toHaveBeenCalledWith());
    expect(signInMock).toHaveBeenCalledWith({
      accessToken: 'g-acc',
      refreshToken: 'g-ref',
    });
  });

  test('Google sign-in cancellation shows calm feedback and legacy phone/email helpers fail closed', async () => {
    const signInMock = jest.fn(async () => {});
    useSession.setState({
      session: null,
      isLoading: false,
      error: null,
      signIn: signInMock,
    });
    jest.spyOn(googleAuth, 'googleCredentials').mockResolvedValue(null);

    await renderWithClient(<LoginScreen />);
    await fireEvent.press(
      screen.getByRole('button', { name: 'Continue with Google' }),
    );
    await screen.findByText(/Google sign-in was cancelled/i);
    expect(signInMock).not.toHaveBeenCalled();

    await expect(
      authApi.checkPhoneAvailability('+919876543210'),
    ).rejects.toThrow(/optional contact details/i);
    await expect(
      authApi.registerWithEmail({
        phone: '+919876543210',
        email: 'user@gmail.com',
        password: 'StrongPass123',
      }),
    ).rejects.toThrow(/Google sign-in/i);
    await expect(
      authApi.loginWithEmail({
        email: 'user@gmail.com',
        password: 'StrongPass123',
      }),
    ).rejects.toThrow(/Google sign-in/i);
  });

  test('Onboarding requests Location & Notifications alerts then lets user pick Hire or Work immediately', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(detectDeviceLocation as jest.Mock, 'apply');
    (detectDeviceLocation as jest.Mock).mockResolvedValue({
      granted: true,
      latitude: 12.9716,
      longitude: 77.5946,
      stateCode: 'KA',
      stateName: 'Karnataka',
      district: 'Bengaluru Urban',
      city: 'Bengaluru',
      postalCode: '560001',
      displayLocation: 'Indiranagar, Bengaluru, Karnataka',
    });
    const originalPlatform = Platform.OS;
    Object.defineProperty(Platform, 'OS', {
      value: 'android',
      configurable: true,
    });
    Object.defineProperty(Platform, 'Version', {
      value: 34,
      configurable: true,
    });
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

    const roleSpy = jest
      .spyOn(authApi, 'selectOnboardingRole')
      .mockResolvedValue();
    const loadSessionMock = jest.fn(async () => {
      useSession.setState({
        session: {
          userId: 'perm-user-1',
          phone: '+919876543210',
          fullName: 'Ramesh',
          roles: ['WORKER'],
          onboardingState: 'IN_PROGRESS',
          onboardingStep: 'BROWSE_READY',
        },
      });
    });

    useSession.setState({
      session: {
        userId: 'perm-user-1',
        phone: '+919876543210',
        fullName: 'Ramesh',
        roles: [],
        onboardingState: 'NOT_STARTED',
        onboardingStep: null,
      },
      isLoading: false,
      error: null,
      loadSession: loadSessionMock,
    });

    try {
      await renderWithClient(<OnboardingScreen />);
      await screen.findByText('Allow Location & Notifications');
      expect(Alert.alert).toHaveBeenCalledWith(
        'Allow Location & Notifications',
        expect.any(String),
        expect.any(Array),
      );

      await fireEvent.press(
        screen.getByRole('button', { name: 'Allow Both & Continue' }),
      );

      await screen.findByText('What brings you to Labourly?');
      expect(
        screen.getByText('Indiranagar, Bengaluru, Karnataka'),
      ).toBeTruthy();

      await fireEvent.press(
        screen.getByRole('button', { name: 'I came to Work' }),
      );
      await waitFor(() =>
        expect(roleSpy).toHaveBeenCalledWith({
          role: 'WORKER',
          browseReady: true,
          state: 'KA',
          district: 'Bengaluru Urban',
          city: 'Bengaluru',
          postalCode: '560001',
        }),
      );
      expect(homeRoute(useSession.getState().session)).toBe(
        '/(worker)/opportunities',
      );
    } finally {
      Object.defineProperty(Platform, 'OS', {
        value: originalPlatform,
        configurable: true,
      });
    }
  });

  test('Customer Hire home and Worker Find Jobs immediately filter by allowed location', async () => {
    await saveOnboardingPermissions('cust-loc-1', {
      acknowledged: true,
      locationStatus: 'granted',
      notificationStatus: 'granted',
      location: {
        latitude: 12.9716,
        longitude: 77.5946,
        stateCode: 'KA',
        stateName: 'Karnataka',
        district: 'Bengaluru Urban',
        city: 'Bengaluru',
        label: 'Bengaluru, Karnataka',
      },
    });
    jest.mocked(apiJson).mockResolvedValue({ data: {} });
    jest.spyOn(notificationsApi, 'getUnreadCount').mockResolvedValue(0);
    jest.spyOn(chatApi, 'getChatThreads').mockResolvedValue([]);
    jest
      .spyOn(marketplaceApi, 'getTrades')
      .mockResolvedValue([
        { id: 't-plumb', code: 'PLUMBER', name: 'Plumber', skills: [] },
      ]);
    const workersSpy = jest
      .spyOn(marketplaceApi, 'searchWorkers')
      .mockResolvedValue({
        items: [
          {
            id: 'w-blr-1',
            name: 'Anand Plumber',
            workerType: 'INDIVIDUAL',
            trade: 'Plumber',
            skills: ['Pipe Fitting'],
            experienceYears: 6,
            availability: 'AVAILABLE',
            district: 'Bengaluru Urban',
            city: 'Bengaluru',
            state: 'KA',
            verificationStatus: 'VERIFIED',
          },
        ],
        total: 1,
        page: 0,
        size: 6,
      });

    useSession.setState({
      session: {
        userId: 'cust-loc-1',
        phone: '+919876543211',
        fullName: 'Hire User',
        roles: ['CUSTOMER'],
        onboardingState: 'IN_PROGRESS',
        onboardingStep: 'BROWSE_READY',
      },
      isLoading: false,
      error: null,
    });

    await renderWithClient(<CustomerHome />);
    await screen.findByText('Anand Plumber');
    expect(workersSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        nearby: true,
        lat: 12.9716,
        lng: 77.5946,
      }),
    );
    expect(screen.getByText('Complete your Hire profile')).toBeTruthy();

    await cleanup();

    // Now verify Worker Opportunities loads jobs in their allowed location immediately
    await saveOnboardingPermissions('work-loc-1', {
      acknowledged: true,
      locationStatus: 'granted',
      notificationStatus: 'granted',
      location: {
        latitude: 13.0827,
        longitude: 80.2707,
        stateCode: 'TN',
        stateName: 'Tamil Nadu',
        district: 'Chennai',
        city: 'Chennai',
        label: 'Chennai, Tamil Nadu',
      },
    });
    const oppSpy = jest
      .spyOn(marketplaceApi, 'getOpportunities')
      .mockResolvedValue({
        items: [
          {
            id: 'req-chn-1',
            title: 'Chennai House Wiring',
            description: 'Complete rewiring for 2BHK',
            trade: 'Electrician',
            skills: ['Wiring'],
            workerCount: 2,
            startsAt: new Date(Date.now() + 86400_000).toISOString(),
            endsAt: new Date(Date.now() + 172800_000).toISOString(),
            city: 'Chennai',
            district: 'Chennai',
            state: 'TN',
            status: 'OPEN',
            createdAt: new Date().toISOString(),
          },
        ],
        total: 1,
        page: 0,
        size: 20,
      });
    jest.spyOn(quotationsApi, 'getMyQuotes').mockResolvedValue([]);

    await act(async () => {
      useSession.setState({
        session: {
          userId: 'work-loc-1',
          phone: '+919876543212',
          fullName: 'Worker User',
          roles: ['WORKER'],
          onboardingState: 'IN_PROGRESS',
          onboardingStep: 'BROWSE_READY',
        },
        isLoading: false,
        error: null,
      });
    });

    await renderWithClient(<OpportunitiesScreen />);
    await screen.findByText('Chennai House Wiring');
    expect(oppSpy).toHaveBeenCalledWith(0, 20, {
      lat: 13.0827,
      lng: 80.2707,
      radiusKm: 30,
      label: 'Chennai, Tamil Nadu',
    });
    expect(
      screen.getByText('Complete your Worker Profile to quote & get hired'),
    ).toBeTruthy();
  });
});

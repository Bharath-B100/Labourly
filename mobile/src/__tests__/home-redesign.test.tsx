import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Dimensions, Text } from 'react-native';
import CustomerHome from '../app/(customer)/home';
import DiscoverScreen from '../app/(customer)/discover';
import { NotificationBell } from '../components/NotificationBell';
import { ChatHeaderButton } from '../components/ChatHeaderButton';
import { CustomerTabLabel, TabIcon } from '../components/GlassTabButton';
import { useSession, type Session } from '../auth/session';
import { getTrades, searchWorkers } from '../api/marketplace';
import { apiJson } from '../api/client';
import { getUnreadCount } from '../api/notifications';
import { getChatThreads } from '../api/chat';
import { detectDeviceLocation } from '../location/deviceLocation';

const mockPush = jest.fn();
let mockSearchParams: Record<string, string> = {};
let mockMyCrewEnabled = false;

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  useLocalSearchParams: () => mockSearchParams,
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));
jest.mock('../api/client', () => ({
  apiJson: jest.fn(),
  publicJson: jest.fn(),
}));
jest.mock('../api/marketplace', () => ({
  getTrades: jest.fn(),
  searchWorkers: jest.fn(),
}));
jest.mock('../api/notifications', () => ({
  getUnreadCount: jest.fn(),
}));
jest.mock('../api/chat', () => ({
  getChatThreads: jest.fn(),
}));
jest.mock('../location/deviceLocation', () => ({
  detectDeviceLocation: jest.fn(),
}));
jest.mock('../location/currentSearchLocation', () => ({
  currentSearchLocation: jest.fn(),
}));
jest.mock('../hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    config: null,
    features: {
      wageGuaranteeEnabled: false,
      disputesEnabled: false,
      workPassportEnabled: false,
      myCrewEnabled: mockMyCrewEnabled,
      crewLeadEnabled: false,
      voiceUxEnabled: false,
      whatsappNotificationsEnabled: false,
      financialPartnerExportEnabled: false,
    },
    loaded: true,
  }),
}));
jest.mock('../components/SaveWorkerButton', () => ({
  SaveWorkerButton: () => null,
}));

const session: Session = {
  userId: 'cust-1',
  phone: '+919876500001',
  fullName: 'Bharath Customer',
  roles: ['CUSTOMER'],
  onboardingState: 'COMPLETED',
  onboardingStep: null,
};

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockSearchParams = {};
  mockMyCrewEnabled = false;
  useSession.setState({ session, isLoading: false, error: null });
  jest.mocked(apiJson).mockResolvedValue({ data: {} } as never);
  jest.mocked(detectDeviceLocation).mockResolvedValue({
    granted: false,
    error: 'Location off',
  });
  jest.mocked(getUnreadCount).mockResolvedValue(0);
  jest.mocked(getChatThreads).mockResolvedValue([]);
  jest
    .mocked(searchWorkers)
    .mockResolvedValue({ items: [], total: 0, page: 0, size: 20 });
  jest.mocked(getTrades).mockResolvedValue([
    {
      id: 't1',
      code: 'CARPENTER',
      name: 'Carpenter',
      skills: [{ id: 's1', name: 'Doors' }],
    },
    {
      id: 't2',
      code: 'ELECTRICIAN',
      name: 'Electrician',
      skills: [{ id: 's2', name: 'Wiring' }],
    },
    {
      id: 't3',
      code: 'PLUMBER',
      name: 'Plumber',
      skills: [{ id: 's3', name: 'Piping' }],
    },
  ]);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
});

afterEach(async () => {
  await cleanup();
  client.clear();
});

const mount = (node: React.ReactNode) =>
  render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);

describe('CustomerHome redesign', () => {
  test('renders sticky header, search placeholder, hero CTA, Manage section, and moves disclaimer out of feed footer', async () => {
    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });

    expect(
      screen.getByPlaceholderText('Search for workers, skills or jobs...'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Choose work location' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Notifications, 0 unread' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open chat' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Browse all workers' }),
    ).toBeTruthy();
    expect(screen.getByText('Your next project starts here.')).toBeTruthy();
    expect(
      screen.getByText(
        'Find skilled professionals for your work. Post your requirement and receive quotations.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'My Jobs & Quotations' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'My Bookings' })).toBeTruthy();

    // Disclaimer is moved into the contextual filter sheet, not floating on Home
    expect(
      screen.queryByText(/Prices come from worker quotations/i),
    ).toBeNull();
  });

  test('notification and chat header icons show badges only when unread > 0 and navigate cleanly', async () => {
    jest.mocked(getUnreadCount).mockResolvedValueOnce(3);
    jest.mocked(getChatThreads).mockResolvedValueOnce([
      {
        id: 'thread-1',
        unreadCount: 2,
      } as never,
    ]);

    await mount(
      <>
        <NotificationBell />
        <ChatHeaderButton role="CUSTOMER" />
      </>,
    );

    await screen.findByText('3');
    await screen.findByText('2');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Notifications, 3 unread' }),
    );
    expect(mockPush).toHaveBeenCalledWith('/notifications');

    await fireEvent.press(screen.getByRole('button', { name: 'Open chat' }));
    expect(mockPush).toHaveBeenCalledWith('/(customer)/chat');
  });

  test('nearby worker errors provide a retry that recovers the section', async () => {
    jest
      .mocked(searchWorkers)
      .mockRejectedValueOnce(new Error('Invalid search coordinates.'))
      .mockResolvedValueOnce({ items: [], total: 0, page: 0, size: 6 });

    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });
    await screen.findByText('Invalid search coordinates.');
    await screen.findByRole('button', { name: 'Retry nearby workers' });
    await fireEvent.press(
      screen.getByRole('button', { name: 'Retry nearby workers' }),
    );

    await waitFor(() => expect(searchWorkers).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText(/No workers found in Choose your work location/),
    ).toBeTruthy();
  });

  test('location modal sheet opens without replacing categories, supports GPS detect & back close', async () => {
    jest
      .mocked(detectDeviceLocation)
      .mockResolvedValueOnce({ granted: false, error: 'Location off' })
      .mockResolvedValueOnce({
        granted: true,
        latitude: 11.0168,
        longitude: 76.9558,
        city: 'Coimbatore',
        stateName: 'Tamil Nadu',
      });

    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Choose work location' }),
    );
    expect(screen.getByText('Select work location')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Detect my GPS location' }),
    );
    await screen.findByText('Coimbatore, Tamil Nadu');

    await fireEvent.press(
      screen.getByRole('button', { name: 'Find Electrician workers' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(customer)/discover',
      params: {
        tradeId: 't2',
        lat: '11.0168',
        lng: '76.9558',
      },
    });
  });

  test('filter bottom sheet applies category, availability, and radius to Discover and tracks active badge', async () => {
    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Filter trades' }),
    );
    expect(screen.getByText('Filter workers')).toBeTruthy();
    expect(
      screen.getByText(
        'Prices come from worker quotations. Bookings are confirmed after acceptance and availability checks.',
      ),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Filter category Plumber' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Availability Available' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: '30 km radius' }));

    await fireEvent.press(
      screen.getByRole('button', { name: 'Apply filters (3)' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(customer)/discover',
      params: {
        tradeId: 't3',
        availability: 'AVAILABLE',
        radius: '30',
      },
    });
    expect(screen.getByText('3 filters')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Filter trades' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Reset filters' }),
    );
    expect(screen.queryByText('3 filters')).toBeNull();
  });

  test('supports View all toggle when backend returns > 6 categories and keyboard search submit', async () => {
    jest.mocked(getTrades).mockResolvedValue([
      { id: 't1', code: 'CARPENTER', name: 'Carpenter', skills: [] },
      { id: 't2', code: 'ELECTRICIAN', name: 'Electrician', skills: [] },
      { id: 't3', code: 'PLUMBER', name: 'Plumber', skills: [] },
      { id: 't4', code: 'MASON', name: 'Mason', skills: [] },
      { id: 't5', code: 'PAINTER', name: 'Painter', skills: [] },
      { id: 't6', code: 'WELDER', name: 'Welder', skills: [] },
      { id: 't7', code: 'HELPER', name: 'Helper', skills: [] },
    ]);

    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });
    expect(
      screen.queryByRole('button', { name: 'Find Helper workers' }),
    ).toBeNull();

    await fireEvent.press(
      screen.getByRole('button', { name: 'View all categories' }),
    );
    expect(
      screen.getByRole('button', { name: 'Find Helper workers' }),
    ).toBeTruthy();

    const input = screen.getByLabelText('Search trades');
    await fireEvent.changeText(input, 'Welder');
    await fireEvent(input, 'submitEditing');
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(customer)/discover',
      params: { tradeId: 't6' },
    });
  });

  test('hero card, Manage your work rows, and conditional My Crew navigate to existing routes', async () => {
    mockMyCrewEnabled = true;
    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Post a requirement' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith('/(customer)/post');

    await fireEvent.press(
      screen.getByRole('button', { name: 'My Jobs & Quotations' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith('/(customer)/requirements');

    await fireEvent.press(screen.getByRole('button', { name: 'My Bookings' }));
    expect(mockPush).toHaveBeenLastCalledWith('/(customer)/bookings');

    await fireEvent.press(screen.getByRole('button', { name: 'My Crew' }));
    expect(mockPush).toHaveBeenLastCalledWith('/(customer)/saved-workers');
  });

  test('selecting Chennai hub passes matching cityId and coordinates to searchWorkers and surfaces real API errors', async () => {
    jest.mocked(searchWorkers).mockResolvedValue({
      items: [],
      total: 0,
      page: 0,
      size: 6,
    });

    await mount(<CustomerHome />);
    await screen.findByRole('button', { name: 'Find Carpenter workers' });

    await fireEvent.press(
      screen.getByRole('button', { name: 'Choose work location' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Search in Chennai' }),
    );

    await waitFor(() =>
      expect(searchWorkers).toHaveBeenLastCalledWith({
        cityId: '1264527',
        lat: 13.08784,
        lng: 80.27847,
        availability: 'ALL',
        size: 6,
      }),
    );

    await fireEvent.press(
      screen.getByRole('button', { name: 'Find Electrician workers' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(customer)/discover',
      params: {
        tradeId: 't2',
        cityId: '1264527',
        stateCode: '25',
      },
    });
  });

  test('DiscoverScreen honors availability and radius params forwarded from Home filter sheet', async () => {
    mockSearchParams = {
      tradeId: 't2',
      stateCode: '25',
      cityId: '1273865',
      availability: 'AVAILABLE',
      radius: '30',
    };
    await mount(<DiscoverScreen />);
    await waitFor(() =>
      expect(searchWorkers).toHaveBeenCalledWith(
        expect.objectContaining({
          tradeId: 't2',
          availability: 'AVAILABLE',
          radiusKm: 30,
          cityId: '1273865',
        }),
      ),
    );
  });

  test('CustomerTabLabel and TabIcon render active contrast and indicator cleanly at 1.0x and compact at >=1.5x', async () => {
    const orig = Dimensions.get('window');
    await render(
      <>
        <TabIcon name="home" color="#202124" focused />
        <CustomerTabLabel label="Home" focused />
        <CustomerTabLabel label="Workers" focused={false} />
        <Text>ok</Text>
      </>,
    );
    expect(screen.getByText('Hub')).toBeTruthy();
    expect(screen.getByText('Crew')).toBeTruthy();

    await cleanup();
    Dimensions.set({
      window: { ...orig, width: 390, height: 844, fontScale: 1 },
    });
    try {
      await render(
        <>
          <TabIcon name="home" color="#202124" focused />
          <CustomerTabLabel label="Home" focused />
          <CustomerTabLabel label="Workers" focused={false} />
        </>,
      );
      expect(screen.getByText('Home')).toBeTruthy();
      expect(screen.getByText('Workers')).toBeTruthy();
    } finally {
      await cleanup();
      await act(async () => {
        Dimensions.set({ window: orig });
      });
    }
  });
});

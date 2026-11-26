import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import WorkerPassportScreen from '../app/(worker)/passport';
import { WorkerCard } from '../components/WorkerCard';
import { QrMatrixView } from '../components/QrMatrixView';
import * as passportApi from '../api/passport';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));
jest.mock('../api/passport', () => ({
  getMyPassport: jest.fn(),
  updatePassportPrivacy: jest.fn(),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

test('WorkerCard renders GOLD Work Passport badge when tier is populated', async () => {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  try {
    await render(
      <QueryClientProvider client={qc}>
        <WorkerCard
          worker={{
            id: 'w1',
            name: 'Surya Electrician',
            workerType: 'INDIVIDUAL',
            trade: 'Electrician',
            skills: ['Panel Wiring'],
            experienceYears: 6,
            availability: 'AVAILABLE',
            district: 'Coimbatore',
            city: 'Coimbatore',
            state: 'TN',
            verificationStatus: 'APPROVED',
            passportTier: 'GOLD',
            verifiedDays: 80,
          }}
        />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText(/GOLD Passport.*80 verified days/),
    ).toBeTruthy();
  } finally {
    qc.clear();
  }
});

test('QrMatrixView renders accessibility QR verification container', async () => {
  await render(
    <QrMatrixView
      matrix={[
        [1, 0, 1],
        [0, 1, 0],
        [1, 0, 1],
      ]}
    />,
  );
  expect(
    screen.getByLabelText('Work Passport QR verification matrix'),
  ).toBeTruthy();
});

test('WorkerPassportScreen loads metrics and updates privacy toggles via PATCH', async () => {
  const sample = {
    workerId: 'w1',
    workerName: 'Surya Electrician',
    tradeName: 'Electrician',
    experienceYears: 6,
    city: 'Coimbatore',
    district: 'Coimbatore',
    stateCode: 'TN',
    publicSlug: 'surya-12345678',
    publicUrl: 'https://labourly.in/passport/public/surya-12345678',
    shareEnabled: false,
    showEarnings: false,
    showRatings: true,
    showDistrict: true,
    financialExportConsent: false,
    tier: 'SILVER' as const,
    tierRank: 2,
    verifiedDays: 32,
    completedBookings: 12,
    cancelledByWorkerCount: 0,
    repeatCustomerCount: 3,
    onTimeStartRateBps: 10000,
    completionRateBps: 10000,
    verifiedEarningsPaise: 320000,
    avgRating: 4.8,
    reviewCount: 8,
    kycApproved: false,
    computedAt: '2026-11-25T10:00:00Z',
    qrMatrix: [
      [1, 1],
      [1, 0],
    ],
    badgeRules: [],
    workHistory: [],
  };
  (passportApi.getMyPassport as jest.Mock).mockResolvedValue(sample);
  (passportApi.updatePassportPrivacy as jest.Mock).mockResolvedValue({
    ...sample,
    shareEnabled: true,
  });

  await render(<WorkerPassportScreen />);
  expect(await screen.findByText(/SILVER · Surya Electrician/)).toBeTruthy();
  expect(screen.getByText('32')).toBeTruthy();
  expect(screen.getByText('₹3,200')).toBeTruthy();

  const switches = screen.getAllByRole('switch');
  await fireEvent(switches[0]!, 'valueChange', true);
  await waitFor(() =>
    expect(passportApi.updatePassportPrivacy).toHaveBeenCalledWith({
      shareEnabled: true,
    }),
  );
});

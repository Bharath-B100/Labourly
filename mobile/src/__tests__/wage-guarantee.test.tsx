import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { BookingWageGuaranteeCard } from '../components/BookingWageGuaranteeCard';
import { LabourlyWalletScreen } from '../components/LabourlyWalletScreen';
import { formatPaiseInr } from '../api/payments';
import * as paymentsApi from '../api/payments';
import { useSession } from '../auth/session';

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

jest.mock('../api/payments', () => {
  const actual =
    jest.requireActual<typeof import('../api/payments')>('../api/payments');
  return {
    ...actual,
    getBookingPayment: jest.fn(),
    initiateBookingCheckout: jest.fn(),
    getMyWalletSummary: jest.fn(),
    saveMyPayoutAccount: jest.fn(),
  };
});

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

test('formatPaiseInr formats exact integer paise without floating point drift', () => {
  expect(formatPaiseInr(0)).toBe('₹0');
  expect(formatPaiseInr(100000)).toBe('₹1,000');
  expect(formatPaiseInr(12345)).toBe('₹123.45');
  expect(formatPaiseInr(99)).toBe('₹0.99');
});

test('BookingWageGuaranteeCard hides completely when flag is OFF', async () => {
  await render(<BookingWageGuaranteeCard bookingId="b1" isCustomer={true} />);
  expect(paymentsApi.getBookingPayment).not.toHaveBeenCalled();
  expect(screen.queryByText(/Wage Protected Escrow/)).toBeNull();
});

test('BookingWageGuaranteeCard renders transparent fee breakdown and checkout when flag is ON', async () => {
  (paymentsApi.getBookingPayment as jest.Mock).mockResolvedValue({
    contractId: 'c1',
    bookingId: 'b1',
    state: 'PENDING',
    pricingBasis: 'PER_DAY',
    durationDays: 2,
    workerCount: 1,
    grossAmountPaise: 200000,
    customerPayablePaise: 200000,
    platformFeeBps: 800,
    platformFeeTotalPaise: 16000,
    netWorkerTotalPaise: 184000,
    fundedPaise: 0,
    releasedGrossPaise: 0,
    releasedFeePaise: 0,
    releasedWorkerPaise: 0,
    refundedPaise: 0,
    remainingHeldPaise: 0,
    isRepeatPair: false,
    feeMode: 'DEDUCT_FROM_GROSS',
    paymentDueAt: '2026-11-25T12:00:00Z',
    transfers: [],
    ledgerEntries: [],
  });
  (paymentsApi.initiateBookingCheckout as jest.Mock).mockResolvedValue({
    bookingId: 'b1',
    paymentId: 'p1',
    providerOrderId: 'order_123',
    amountPaise: 200000,
    currency: 'INR',
    razorpayKeyId: 'rzp_test_1',
    paymentDueAt: '2026-11-25T12:00:00Z',
  });

  await render(
    <BookingWageGuaranteeCard
      bookingId="b1"
      isCustomer={true}
      enabledOverride={true}
    />,
  );

  expect(await screen.findByText('₹2,000')).toBeTruthy();
  expect(screen.getByText('₹160')).toBeTruthy();
  expect(screen.getByText('₹1,840')).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: /Pay Safely via UPI/i }),
  );
  await waitFor(() =>
    expect(paymentsApi.initiateBookingCheckout).toHaveBeenCalledWith('b1'),
  );
});

test('LabourlyWalletScreen loads live escrow & UPI payout form when enabledOverride=true', async () => {
  useSession.setState({
    session: {
      userId: 'w1',
      phone: '+919000000002',
      fullName: 'Ravi Electrician',
      roles: ['WORKER'],
      onboardingState: 'COMPLETED',
      onboardingStep: null,
    },
    isLoading: false,
    error: null,
  });
  (paymentsApi.getMyWalletSummary as jest.Mock).mockResolvedValue({
    userId: 'w1',
    heldEscrowPaise: 100000,
    releasedNetPaise: 92000,
    totalFeePaise: 8000,
    refundedPaise: 0,
    payoutAccount: {
      workerId: 'w1',
      provider: 'RAZORPAY_ROUTE',
      upiHandleMasked: 'ra***@okaxis',
      accountHolderName: 'Ravi',
      accountStatus: 'PENDING_LINK',
      routeLinked: false,
    },
    contracts: [],
    recentTransfers: [
      {
        id: 't1',
        workerId: 'w1',
        attendanceLogId: null,
        grossPaise: 100000,
        feePaise: 8000,
        netWorkerPaise: 92000,
        triggerType: 'ATTENDANCE_CONFIRMED',
        status: 'RELEASED',
        releasedAt: '2026-11-25T10:00:00Z',
        createdAt: '2026-11-25T10:00:00Z',
      },
    ],
  });

  await render(
    <LabourlyWalletScreen onBack={jest.fn()} enabledOverride={true} />,
  );
  expect(await screen.findByText('₹1,000')).toBeTruthy();
  expect(screen.getByText('₹920')).toBeTruthy();
  expect(screen.getByText(/Linked: ra\*\*\*@okaxis/)).toBeTruthy();
});

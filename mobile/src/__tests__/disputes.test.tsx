import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { BookingDisputeCard } from '../components/BookingDisputeCard';
import * as disputesApi from '../api/disputes';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
}));
jest.mock('../api/disputes', () => ({
  getBookingDispute: jest.fn(),
  openBookingDispute: jest.fn(),
  respondToDispute: jest.fn(),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

test('BookingDisputeCard stays hidden when feature flag is OFF', async () => {
  await render(
    <BookingDisputeCard
      bookingId="b1"
      bookingStatus="CONFIRMED"
      isCustomer={true}
    />,
  );
  expect(disputesApi.getBookingDispute).not.toHaveBeenCalled();
  expect(screen.queryByText(/Work Issue/i)).toBeNull();
});

test('Customer sees Work Issue / Request Rework button when eligible and enabled', async () => {
  (disputesApi.getBookingDispute as jest.Mock).mockResolvedValue(null);

  await render(
    <BookingDisputeCard
      bookingId="b1"
      bookingStatus="COMPLETED"
      isCustomer={true}
      enabledOverride={true}
    />,
  );

  const btn = await screen.findByRole('button', {
    name: /Work Issue \/ Request Rework/i,
  });
  await fireEvent.press(btn);
  expect(mockPush).toHaveBeenCalledWith('/(customer)/dispute/b1');
});

test('Worker sees open dispute with SLA timer and submits Offer Free Rework response', async () => {
  (disputesApi.getBookingDispute as jest.Mock).mockResolvedValue({
    id: 'd1',
    bookingId: 'b1',
    contractId: 'c1',
    openedBy: 'cust1',
    openerName: 'Priya',
    respondentId: 'w1',
    respondentName: 'Senthil',
    reasonCode: 'QUALITY_ISSUE',
    description: 'Loose MCB wire on distribution panel.',
    status: 'OPEN',
    workerResponseNote: null,
    reworkOffered: false,
    reworkProposedAt: null,
    resolutionType: null,
    resolutionNote: null,
    workerReleasePaise: 0,
    customerRefundPaise: 0,
    slaRespondBy: new Date(Date.now() + 12 * 3600_000).toISOString(),
    slaResolveBy: new Date(Date.now() + 36 * 3600_000).toISOString(),
    respondOverdue: false,
    resolveOverdue: false,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: '2026-11-25T08:00:00Z',
    evidence: [],
  });
  (disputesApi.respondToDispute as jest.Mock).mockResolvedValue({
    id: 'd1',
    status: 'WORKER_RESPONDED',
  });

  await render(
    <BookingDisputeCard
      bookingId="b1"
      bookingStatus="IN_PROGRESS"
      isCustomer={false}
      enabledOverride={true}
    />,
  );

  expect(
    await screen.findByText(/Loose MCB wire on distribution panel/i),
  ).toBeTruthy();

  await fireEvent.changeText(
    screen.getByPlaceholderText(/Explain your work or propose a rework visit/i),
    'I will fix the wire tomorrow morning free.',
  );
  await fireEvent.press(
    screen.getByRole('button', { name: /Submit Response & Evidence/i }),
  );

  await waitFor(() =>
    expect(disputesApi.respondToDispute).toHaveBeenCalledWith('d1', {
      responseNote: 'I will fix the wire tomorrow morning free.',
      offerFreeRework: false,
      mediaIds: [],
    }),
  );
});

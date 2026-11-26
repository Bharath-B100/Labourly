import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { MyCrewSection } from '../components/MyCrewSection';
import * as crewApi from '../api/crew';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
}));
jest.mock('../api/crew', () => ({
  getMyCrew: jest.fn(),
  rehireCrewWorker: jest.fn(),
  getRegularCustomers: jest.fn(),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
});

test('MyCrewSection shows completed crew, 3% repeat badge, and submits 1-Tap Rehire', async () => {
  (crewApi.getMyCrew as jest.Mock).mockResolvedValue([
    {
      workerId: 'w1',
      workerName: 'Murugan Carpenter',
      profilePhotoUrl: null,
      tradeName: 'Carpenter',
      tradeId: 't1',
      experienceYears: 7,
      completedBookingsCount: 2,
      lastWorkedAt: '2026-10-01T10:00:00Z',
      lastAgreedAmountInr: 1200,
      lastPricingBasis: 'PER_DAY',
      lastDurationDays: 2,
      lastCity: 'Coimbatore',
      lastDistrict: 'Coimbatore',
      lastStateCode: 'TN',
      passportTier: 'SILVER',
      verifiedDays: 30,
      repeatDiscountEligible: true,
      availableNow: true,
      blockedDates: [],
      lastBookingId: 'b1',
    },
  ]);
  (crewApi.rehireCrewWorker as jest.Mock).mockResolvedValue({
    requirementId: 'req-repeat-1',
    workerId: 'w1',
    workerName: 'Murugan Carpenter',
    requirementTitle: 'Repeat: Carpenter Work',
    startsAt: '2026-11-26T10:00:00Z',
    endsAt: '2026-11-28T10:00:00Z',
    prefilledAmountInr: 1200,
    pricingBasis: 'PER_DAY',
    repeatDiscountEligible: true,
    repeatFeeBps: 300,
    directInviteSent: true,
    message:
      'Direct repeat-hire invitation sent (3% repeat service fee applies).',
  });

  await render(<MyCrewSection wageGuaranteeOverride={true} />);

  expect(await screen.findByText('Murugan Carpenter')).toBeTruthy();
  expect(screen.getByText(/3% Repeat Booking Rate Applied/)).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: /Rehire in 1 Tap Murugan Carpenter/i }),
  );
  await fireEvent.press(
    screen.getByRole('button', { name: /Send Direct Offer/i }),
  );

  await waitFor(() =>
    expect(crewApi.rehireCrewWorker).toHaveBeenCalledWith(
      expect.objectContaining({
        workerId: 'w1',
        proposedAmountInr: 1200,
        pricingBasis: 'PER_DAY',
      }),
    ),
  );
  expect(mockPush).toHaveBeenCalledWith('/(customer)/requirement/req-repeat-1');
});

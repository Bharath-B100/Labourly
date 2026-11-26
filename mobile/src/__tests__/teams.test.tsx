import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { BookingAttendanceCard } from '../components/BookingAttendanceCard';
import { BookingRescheduleCard } from '../components/BookingRescheduleCard';
import CrewTeamScreen from '../app/(worker)/crew-team';
import * as teamsApi from '../api/teams';
import * as extrasApi from '../api/bookingExtras';
import type { FeatureFlags } from '../api/appConfig';
import { hasRole, type Session } from '../auth/session';

const DEFAULT_TEST_FEATURES: FeatureFlags = {
  wageGuaranteeEnabled: false,
  disputesEnabled: false,
  workPassportEnabled: false,
  myCrewEnabled: false,
  crewLeadEnabled: false,
  voiceUxEnabled: false,
  whatsappNotificationsEnabled: false,
  financialPartnerExportEnabled: false,
};
let mockFeatures: FeatureFlags = { ...DEFAULT_TEST_FEATURES };
jest.mock('../hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    config: null,
    features: mockFeatures,
    loaded: true,
  }),
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
  useFocusEffect: (cb: () => void) => {
    const react = jest.requireActual<typeof import('react')>('react');
    react.useEffect(() => cb(), [cb]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView:
    jest.requireActual<typeof import('react-native')>('react-native').View,
}));

jest.mock('../api/teams', () => ({
  getMyTeams: jest.fn(),
  createCrewTeam: jest.fn(),
  inviteCrewMember: jest.fn(),
  respondCrewInvite: jest.fn(),
  removeCrewMember: jest.fn(),
  updateCrewDefaultSplits: jest.fn(),
  getMyCrewEarnings: jest.fn(),
  getBookingCrewBreakdown: jest.fn(),
}));

jest.mock('../api/bookingExtras', () => ({
  listBookingAttendance: jest.fn(),
  markBookingAttendance: jest.fn(),
  confirmBookingAttendance: jest.fn(),
  listRescheduleRequests: jest.fn(),
  proposeBookingReschedule: jest.fn(),
  respondBookingReschedule: jest.fn(),
}));

afterEach(async () => {
  await cleanup();
  jest.clearAllMocks();
  mockFeatures = { ...DEFAULT_TEST_FEATURES };
});

test('Session role helpers recognize CREW_LEAD alongside WORKER', () => {
  const session: Session = {
    userId: 'lead-1',
    phone: '+919555555502',
    fullName: 'Senthil Mestri',
    roles: ['WORKER', 'CREW_LEAD'],
    onboardingState: 'COMPLETED',
    onboardingStep: null,
  };
  expect(hasRole(session, 'CREW_LEAD')).toBe(true);
  expect(hasRole(session, 'WORKER')).toBe(true);
});

test('CrewTeamScreen renders invites, transparent split editor, and helper earnings ledger', async () => {
  mockFeatures = {
    ...DEFAULT_TEST_FEATURES,
    wageGuaranteeEnabled: true,
    workPassportEnabled: true,
    myCrewEnabled: true,
    crewLeadEnabled: true,
  };
  (teamsApi.getMyTeams as jest.Mock).mockResolvedValue({
    isCrewLead: true,
    leadTeams: [
      {
        id: 't1',
        name: 'Kovai Star Electricals',
        ownerId: 'u1',
        ownerName: 'Senthil Mestri',
        active: true,
        activeMemberCount: 2,
        createdAt: '2026-11-25T10:00:00Z',
        members: [
          {
            workerId: 'u1',
            workerName: 'Senthil Mestri',
            phoneMasked: '******5502',
            status: 'ACTIVE',
            roleLabel: 'LEAD',
            defaultSplitBps: 6000,
            availableNow: true,
            invitedAt: '2026-11-25T10:00:00Z',
          },
          {
            workerId: 'u2',
            workerName: 'Karthik Helper',
            phoneMasked: '******5503',
            status: 'ACTIVE',
            roleLabel: 'HELPER',
            defaultSplitBps: 4000,
            availableNow: true,
            invitedAt: '2026-11-25T10:00:00Z',
          },
        ],
      },
    ],
    memberTeams: [],
    pendingInvites: [
      {
        teamId: 't2',
        teamName: 'RS Puram Carpenters',
        leadWorkerId: 'u9',
        leadWorkerName: 'Murugan Lead',
        roleLabel: 'SENIOR_TECH',
        proposedSplitBps: 4500,
        city: 'Coimbatore',
        invitedAt: '2026-11-25T09:00:00Z',
      },
    ],
  });
  (teamsApi.getMyCrewEarnings as jest.Mock).mockResolvedValue({
    totalPlannedPaise: 120_000,
    totalReleasedGrossPaise: 60_000,
    totalFeeSharePaise: 4_800,
    totalReleasedNetPaise: 55_200,
    splits: [
      {
        id: 'cls-1',
        bookingId: 'b1',
        requirementTitle: 'Shop Panel Wiring',
        teamName: 'Kovai Star Electricals',
        leadWorkerId: 'u1',
        leadWorkerName: 'Senthil Mestri',
        splitBps: 4000,
        grossSharePaise: 60_000,
        feeSharePaise: 4_800,
        netSharePaise: 55_200,
        workDate: '2026-11-25',
        triggerType: 'ATTENDANCE_CONFIRMED',
        status: 'RELEASED',
        createdAt: '2026-11-25T11:00:00Z',
      },
    ],
  });
  (teamsApi.respondCrewInvite as jest.Mock).mockResolvedValue({
    isCrewLead: true,
    leadTeams: [],
    memberTeams: [],
    pendingInvites: [],
  });

  await render(<CrewTeamScreen />);

  expect(await screen.findByText('Kovai Star Electricals')).toBeTruthy();
  expect(screen.getByText('RS Puram Carpenters')).toBeTruthy();
  expect(screen.getByText('+₹552')).toBeTruthy();
  expect(screen.getByText(/Total: 100%/)).toBeTruthy();

  await fireEvent.press(
    screen.getByRole('button', { name: 'Join Crew Team RS Puram Carpenters' }),
  );
  await waitFor(() =>
    expect(teamsApi.respondCrewInvite).toHaveBeenCalledWith('t2', 'ACCEPT'),
  );
});

test('BookingAttendanceCard lets crew bookings log attendance for specific crew members', async () => {
  (extrasApi.listBookingAttendance as jest.Mock).mockResolvedValue([]);
  (extrasApi.markBookingAttendance as jest.Mock).mockResolvedValue([
    {
      id: 'att-1',
      bookingId: 'b-crew',
      workDate: '2026-11-25',
      status: 'PRESENT',
      markedBy: 'c1',
      markedByName: 'Meena',
      workerId: 'h1',
      workerName: 'Karthik Helper',
    },
  ]);

  await render(
    <BookingAttendanceCard
      bookingId="b-crew"
      currentUserId="c1"
      crewMembers={[
        {
          workerId: 'lead-1',
          workerName: 'Senthil Mestri',
          roleLabel: 'LEAD',
          splitBps: 6000,
          plannedAmountPaise: 120000,
          releasedGrossPaise: 0,
          releasedFeePaise: 0,
          releasedNetPaise: 0,
          verifiedDaysCount: 0,
        },
        {
          workerId: 'h1',
          workerName: 'Karthik Helper',
          roleLabel: 'HELPER',
          splitBps: 4000,
          plannedAmountPaise: 80000,
          releasedGrossPaise: 0,
          releasedFeePaise: 0,
          releasedNetPaise: 0,
          verifiedDaysCount: 0,
        },
      ]}
    />,
  );

  await fireEvent.press(
    screen.getByRole('button', { name: 'Open daily attendance log' }),
  );
  await fireEvent.press(screen.getByText('Karthik Helper (40%)'));
  await fireEvent.press(
    screen.getByRole('button', { name: 'Mark today full day present' }),
  );

  await waitFor(() =>
    expect(extrasApi.markBookingAttendance).toHaveBeenCalledWith('b-crew', {
      status: 'PRESENT',
      workerId: 'h1',
    }),
  );
});

test('BookingRescheduleCard passes resultingBookingId to onUpdated callback', async () => {
  (extrasApi.listRescheduleRequests as jest.Mock).mockResolvedValue([
    {
      id: 'rr1',
      bookingId: 'b1',
      requestedBy: 'c1',
      requestedByName: 'Meena',
      proposedStartsAt: '2026-12-01T09:00:00Z',
      proposedEndsAt: '2026-12-03T09:00:00Z',
      reason: 'Weather delay',
      status: 'PENDING',
      createdAt: '2026-11-25T10:00:00Z',
    },
  ]);
  (extrasApi.respondBookingReschedule as jest.Mock).mockResolvedValue({
    id: 'rr1',
    bookingId: 'b1',
    requestedBy: 'c1',
    requestedByName: 'Meena',
    proposedStartsAt: '2026-12-01T09:00:00Z',
    proposedEndsAt: '2026-12-03T09:00:00Z',
    status: 'ACCEPTED',
    createdAt: '2026-11-25T10:00:00Z',
    resultingBookingId: 'b-linked-2',
  });

  const onUpdated = jest.fn();
  await render(
    <BookingRescheduleCard
      bookingId="b1"
      currentStartsAt="2026-11-28T09:00:00Z"
      currentEndsAt="2026-11-30T09:00:00Z"
      currentUserId="w1"
      onUpdated={onUpdated}
    />,
  );

  await fireEvent.press(
    screen.getByRole('button', { name: 'Request or view booking reschedule' }),
  );
  const acceptBtn = await screen.findByText('✓ Accept New Date');
  await fireEvent.press(acceptBtn);

  await waitFor(() => expect(onUpdated).toHaveBeenCalledWith('b-linked-2'));
});

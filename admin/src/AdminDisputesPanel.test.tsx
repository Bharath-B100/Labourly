import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AdminDisputesPanel } from './AdminDisputesPanel';
import * as api from './api';

vi.mock('./api', () => ({
  fetchAdminDisputes: vi.fn(),
  fetchAdminDisputeDossier: vi.fn(),
  markDisputeUnderReview: vi.fn(),
  resolveAdminDispute: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.fetchAdminDisputes).mockResolvedValue([
    {
      id: 'd1',
      bookingId: 'b1',
      requirementTitle: 'Coimbatore Kitchen Rewiring',
      openerName: 'Priya',
      respondentName: 'Senthil',
      reasonCode: 'QUALITY_ISSUE',
      status: 'WORKER_RESPONDED',
      reworkOffered: true,
      resolutionType: null,
      remainingHeldPaise: 200000,
      slaRespondBy: '2026-11-26T10:00:00Z',
      slaResolveBy: '2026-11-27T10:00:00Z',
      respondOverdue: false,
      resolveOverdue: false,
      createdAt: '2026-11-25T10:00:00Z',
    },
  ]);
  vi.mocked(api.fetchAdminDisputeDossier).mockResolvedValue({
    dispute: {
      id: 'd1',
      bookingId: 'b1',
      contractId: 'c1',
      openedBy: 'u1',
      openerName: 'Priya',
      respondentId: 'w1',
      respondentName: 'Senthil',
      reasonCode: 'QUALITY_ISSUE',
      description: 'Loose MCB wire near kitchen meter.',
      status: 'WORKER_RESPONDED',
      workerResponseNote: 'Offered free rework visit.',
      reworkOffered: true,
      reworkProposedAt: null,
      resolutionType: null,
      resolutionNote: null,
      workerReleasePaise: 0,
      customerRefundPaise: 0,
      slaRespondBy: '2026-11-26T10:00:00Z',
      slaResolveBy: '2026-11-27T10:00:00Z',
      respondOverdue: false,
      resolveOverdue: false,
      createdAt: '2026-11-25T10:00:00Z',
      evidence: [],
    },
    requirementTitle: 'Coimbatore Kitchen Rewiring',
    city: 'Coimbatore',
    district: 'Coimbatore',
    bookingStatus: 'IN_PROGRESS',
    pricingBasis: 'PER_DAY',
    agreedAmountInr: 1000,
    startsAt: '2026-11-25T08:00:00Z',
    endsAt: '2026-11-27T08:00:00Z',
    payment: {
      state: 'DISPUTED',
      customerPayablePaise: 200000,
      fundedPaise: 200000,
      releasedWorkerPaise: 0,
      releasedFeePaise: 0,
      refundedPaise: 0,
      remainingHeldPaise: 200000,
      ledgerEntries: [],
    },
    attendanceLogs: [
      {
        id: 'a1',
        workDate: '2026-11-25',
        status: 'PRESENT',
        markedByName: 'Senthil',
        confirmedAt: null,
        note: 'Day 1',
      },
    ],
    chatTranscript: [
      {
        id: 'm1',
        senderId: 'u1',
        senderName: 'Priya',
        senderRole: 'CUSTOMER',
        body: 'Check the earth wire.',
        sentAt: '2026-11-25T09:00:00Z',
      },
    ],
    customerDisputesLast90Days: 1,
    workerDisputesLast90Days: 0,
    abuseFlags: [],
  });
});

afterEach(cleanup);

test('loads dispute dossier with chat/attendance/payment and enforces mandatory resolution note', async () => {
  vi.mocked(api.resolveAdminDispute).mockResolvedValue({
    ...(await api.fetchAdminDisputeDossier('d1')),
    dispute: {
      ...(await api.fetchAdminDisputeDossier('d1')).dispute,
      status: 'RESOLVED',
      resolutionType: 'PARTIAL_SPLIT',
      resolutionNote: 'Split 1200/800 cleanly.',
    },
  });

  render(<AdminDisputesPanel />);
  expect(
    await screen.findByText('Coimbatore Kitchen Rewiring'),
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Inspect Dossier' }));
  expect(
    await screen.findByText(/Check the earth wire\./i),
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Confirm Resolution/i }));
  expect(
    await screen.findByText(/Mandatory resolution note/i),
  ).toBeInTheDocument();
  expect(api.resolveAdminDispute).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: /PARTIAL SPLIT/i }));
  fireEvent.change(screen.getByLabelText('Mandatory resolution reason'), {
    target: { value: 'Split 1200/800 cleanly.' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Confirm Resolution/i }));

  await waitFor(() =>
    expect(api.resolveAdminDispute).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({
        resolutionType: 'PARTIAL_SPLIT',
        workerReleasePaise: 100000,
        customerRefundPaise: 100000,
        resolutionNote: 'Split 1200/800 cleanly.',
      }),
    ),
  );
});

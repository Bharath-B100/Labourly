import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AdminPaymentsPanel } from './AdminPaymentsPanel';
import * as api from './api';

vi.mock('./api', () => ({
  fetchAdminPayments: vi.fn(),
  fetchAdminPaymentAudit: vi.fn(),
  fetchAdminReconciliation: vi.fn(),
  postAdminPaymentAction: vi.fn(),
  runAdminReconciliation: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.fetchAdminPayments).mockResolvedValue([
    {
      contractId: 'c1',
      bookingId: 'b1',
      requirementTitle: 'Coimbatore House Wiring',
      customerName: 'Karthik',
      workerName: 'Ravi',
      bookingStatus: 'CONFIRMED',
      paymentState: 'HELD',
      customerPayablePaise: 100000,
      fundedPaise: 100000,
      releasedWorkerPaise: 0,
      releasedFeePaise: 0,
      refundedPaise: 0,
      platformFeeBps: 800,
      isRepeatPair: false,
      createdAt: '2026-11-25T10:00:00Z',
    },
  ]);
  vi.mocked(api.fetchAdminPaymentAudit).mockResolvedValue([]);
  vi.mocked(api.fetchAdminReconciliation).mockResolvedValue([
    {
      id: 'r1',
      checkedPayments: 1,
      checkedTransfers: 0,
      mismatchCount: 0,
      status: 'COMPLETED',
      notes: null,
      createdAt: '2026-11-25T10:00:00Z',
      mismatches: [],
    },
  ]);
});

afterEach(cleanup);

test('renders contracts, enforces mandatory override reason, and triggers reconciliation', async () => {
  vi.mocked(api.postAdminPaymentAction).mockResolvedValue({
    contractId: 'c1',
    bookingId: 'b1',
    requirementTitle: 'Coimbatore House Wiring',
    customerName: 'Karthik',
    workerName: 'Ravi',
    bookingStatus: 'CONFIRMED',
    paymentState: 'RELEASED',
    customerPayablePaise: 100000,
    fundedPaise: 100000,
    releasedWorkerPaise: 92000,
    releasedFeePaise: 8000,
    refundedPaise: 0,
    platformFeeBps: 800,
    isRepeatPair: false,
    createdAt: '2026-11-25T10:00:00Z',
  });
  vi.mocked(api.runAdminReconciliation).mockResolvedValue({
    id: 'r2',
    checkedPayments: 1,
    checkedTransfers: 0,
    mismatchCount: 0,
    status: 'COMPLETED',
    notes: null,
    createdAt: '2026-11-25T10:05:00Z',
    mismatches: [],
  });

  render(<AdminPaymentsPanel />);
  expect(
    await screen.findByText('Coimbatore House Wiring'),
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
  fireEvent.click(screen.getByRole('button', { name: /Confirm RELEASE/i }));
  expect(
    await screen.findByText(/Mandatory audit reason/i),
  ).toBeInTheDocument();
  expect(api.postAdminPaymentAction).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Mandatory audit reason'), {
    target: { value: 'Both parties confirmed by phone' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Confirm RELEASE/i }));
  await waitFor(() =>
    expect(api.postAdminPaymentAction).toHaveBeenCalledWith(
      'c1',
      'RELEASE',
      'Both parties confirmed by phone',
    ),
  );

  fireEvent.click(screen.getByRole('button', { name: /Run Reconciliation/i }));
  await waitFor(() => expect(api.runAdminReconciliation).toHaveBeenCalled());
});

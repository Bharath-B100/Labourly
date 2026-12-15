import {
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AdminOperationsPanel } from './AdminOperationsPanel';
import * as api from './api';

vi.mock('./api', () => ({
  fetchAdminOverview: vi.fn(),
  fetchAdminVerifications: vi.fn(),
  decideAdminVerification: vi.fn(),
  fetchAdminUsers: vi.fn(),
  updateAdminUserStatus: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.fetchAdminOverview).mockResolvedValue({
    totalUsers: 14,
    totalWorkers: 8,
    totalCustomers: 6,
    openRequirements: 5,
    activeBookings: 3,
    completedBookings: 12,
    totalReviews: 9,
    pendingVerifications: 1,
  });
  vi.mocked(api.fetchAdminVerifications).mockResolvedValue([
    {
      id: 'ver-1',
      workerId: 'w-1',
      workerName: 'Murugan',
      tradeName: 'Carpenter',
      city: 'Krishnagiri',
      status: 'PENDING',
      verificationType: 'PROFILE',
      createdAt: new Date().toISOString(),
    },
  ]);
  vi.mocked(api.fetchAdminUsers).mockResolvedValue([
    {
      id: 'u-1',
      displayName: 'Bharath',
      phone: '+919876543210',
      status: 'ACTIVE',
      onboardingState: 'COMPLETED',
      roles: 'CUSTOMER',
      createdAt: new Date().toISOString(),
    },
  ]);
  vi.mocked(api.decideAdminVerification).mockResolvedValue(undefined);
  vi.mocked(api.updateAdminUserStatus).mockResolvedValue(undefined);
});

afterEach(cleanup);

test('renders overview KPIs, approves pending worker verification, and suspends user', async () => {
  render(<AdminOperationsPanel />);

  expect(
    await screen.findByRole('heading', { name: 'Operations Control' }),
  ).toBeInTheDocument();

  expect(await screen.findByText('14')).toBeInTheDocument();
  expect(await screen.findByText('Murugan')).toBeInTheDocument();
  expect(await screen.findByText('Bharath')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() => {
    expect(api.decideAdminVerification).toHaveBeenCalledWith(
      'ver-1',
      'APPROVED',
    );
  });

  fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
  await waitFor(() => {
    expect(api.updateAdminUserStatus).toHaveBeenCalledWith('u-1', 'SUSPENDED');
  });
});

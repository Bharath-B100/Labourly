import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
import App from './App';
import * as api from './api';
vi.mock('./api', () => ({
  getToken: vi.fn(),
  setToken: vi.fn(),
  requestGoogleChallenge: vi.fn(),
  verifyGoogleLogin: vi.fn(),
  verifyAdminSession: vi.fn(),
  fetchHealth: vi.fn(),
  fetchWorkers: vi.fn(),
  fetchOpportunities: vi.fn(),
  fetchTrades: vi.fn(),
  fetchAdminOverview: vi.fn(),
  fetchAdminVerifications: vi.fn(),
  decideAdminVerification: vi.fn(),
  fetchAdminUsers: vi.fn(),
  updateAdminUserStatus: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getToken).mockReturnValue(null);
  vi.mocked(api.requestGoogleChallenge).mockResolvedValue({
    challenge: 'test-challenge',
    nonce: 'test-nonce',
  });
  vi.mocked(api.verifyAdminSession).mockResolvedValue(undefined);
  vi.mocked(api.fetchHealth).mockResolvedValue({ status: 'UP' });
  vi.mocked(api.fetchWorkers).mockResolvedValue({
    items: [],
    total: 0,
    page: 0,
    size: 20,
  });
  vi.mocked(api.fetchOpportunities).mockResolvedValue({
    items: [],
    total: 0,
    page: 0,
    size: 20,
  });
  vi.mocked(api.fetchTrades).mockResolvedValue([]);
});
afterEach(cleanup);
test('signed-out users see login without private data requests and reject unauthorized tokens', async () => {
  vi.mocked(api.verifyAdminSession).mockRejectedValueOnce(
    new Error('An authorized administrator account is required (403).'),
  );
  render(<App />);
  expect(await screen.findByText('Sign in to Operations')).toBeInTheDocument();
  expect(api.fetchWorkers).not.toHaveBeenCalled();
  expect(api.fetchOpportunities).not.toHaveBeenCalled();
  expect(screen.queryByText('Live Dashboard')).toBeNull();

  fireEvent.change(screen.getByLabelText('Administrator access token'), {
    target: { value: 'unauthorized-token' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('403');
  expect(api.setToken).not.toHaveBeenCalled();
});
test('signed-in navigation opens current destinations and logout clears the token', async () => {
  vi.mocked(api.getToken).mockReturnValue('fictional-test-token');
  render(<App />);
  expect(
    await screen.findByRole('heading', { name: 'Live Dashboard' }),
  ).toBeInTheDocument();
  for (const [button, heading] of [
    ['Workers', 'Workers'],
    ['Jobs', 'Job Requirements'],
    ['Trades', 'Trades Catalogue'],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(button) }));
    expect(
      await screen.findByRole('heading', { name: heading }),
    ).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('button', { name: /Sign out/ }));
  expect(api.setToken).toHaveBeenCalledWith(null);
  expect(await screen.findByText('Sign in to Operations')).toBeInTheDocument();
  expect(screen.queryByText('Trades Catalogue')).toBeNull();
});

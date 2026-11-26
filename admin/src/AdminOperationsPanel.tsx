import { useCallback, useEffect, useState } from 'react';
import {
  decideAdminVerification,
  fetchAdminOverview,
  fetchAdminUsers,
  fetchAdminVerifications,
  updateAdminUserStatus,
  type AdminUserView,
  type OverviewStats,
  type VerificationQueueItem,
} from './api';

const Y = '#FFCC25';
const INK = '#202326';
const W = '#FFFFFF';
const G = '#E5E7EB';

export function AdminOperationsPanel() {
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [verifications, setVerifications] = useState<VerificationQueueItem[]>(
    [],
  );
  const [users, setUsers] = useState<AdminUserView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [ov, ver, usr] = await Promise.all([
        fetchAdminOverview(signal),
        fetchAdminVerifications(signal),
        fetchAdminUsers(signal),
      ]);
      if (!signal?.aborted) {
        setOverview(ov);
        setVerifications(ver);
        setUsers(usr);
      }
    } catch (err: unknown) {
      if (!signal?.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load admin operations data.',
        );
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void loadAll(ac.signal);
    return () => ac.abort();
  }, [loadAll]);

  const handleDecision = async (
    id: string,
    status: 'APPROVED' | 'REJECTED',
  ) => {
    setBusyId(id);
    setError(null);
    try {
      await decideAdminVerification(id, status);
      await loadAll();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update verification.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleUserStatus = async (
    id: string,
    nextStatus: 'ACTIVE' | 'SUSPENDED',
  ) => {
    setBusyId(id);
    setError(null);
    try {
      await updateAdminUserStatus(id, nextStatus);
      await loadAll();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to update user status.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.displayName || '').toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      (u.roles || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 24,
        }}
      >
        <div>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              fontWeight: 700,
              color: '#6b7280',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            Labourly · Moderation & Verification
          </p>
          <h1
            style={{
              margin: '4px 0 0',
              fontSize: 28,
              fontWeight: 900,
              color: INK,
            }}
          >
            Operations Control
          </h1>
        </div>
        <button
          onClick={() => void loadAll()}
          disabled={loading}
          style={{
            background: Y,
            color: INK,
            border: 'none',
            borderRadius: 10,
            padding: '10px 16px',
            fontWeight: 800,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {loading ? 'Refreshing…' : '↺ Refresh Data'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 12,
            padding: 14,
            color: '#b91c1c',
            fontSize: 13,
            marginBottom: 20,
          }}
        >
          ⚠ {error}
        </div>
      )}

      {/* Live Overview KPI Cards */}
      {overview && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 12,
            marginBottom: 24,
          }}
        >
          {[
            { label: 'Total Users', value: overview.totalUsers },
            { label: 'Workers', value: overview.totalWorkers },
            { label: 'Customers', value: overview.totalCustomers },
            {
              label: 'Pending Reviews',
              value: overview.pendingVerifications,
              accent: overview.pendingVerifications > 0 ? '#b45309' : '#15803d',
            },
            { label: 'Open Jobs', value: overview.openRequirements },
            { label: 'Active Bookings', value: overview.activeBookings },
            {
              label: 'Completed Jobs',
              value: overview.completedBookings,
              accent: '#15803d',
            },
            { label: 'Verified Ratings', value: overview.totalReviews },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                background: W,
                borderRadius: 14,
                border: `1px solid ${G}`,
                padding: 16,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#6b7280',
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                  marginBottom: 6,
                }}
              >
                {stat.label}
              </div>
              <div
                style={{
                  fontSize: 28,
                  fontWeight: 800,
                  color: stat.accent ?? INK,
                }}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Worker Verification Queue */}
      <div
        style={{
          background: W,
          borderRadius: 16,
          border: `1px solid ${G}`,
          padding: 20,
          marginBottom: 24,
        }}
      >
        <h2
          style={{
            margin: '0 0 14px',
            fontSize: 18,
            fontWeight: 800,
            color: INK,
          }}
        >
          🛡️ Worker Verification Queue ({verifications.length})
        </h2>
        {verifications.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: 13 }}>
            No worker verification records found.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: `1.5px solid ${G}`,
                    textAlign: 'left',
                    color: '#6b7280',
                    fontSize: 11,
                    textTransform: 'uppercase',
                  }}
                >
                  <th style={{ padding: '8px 10px' }}>Worker</th>
                  <th style={{ padding: '8px 10px' }}>Trade & City</th>
                  <th style={{ padding: '8px 10px' }}>Type</th>
                  <th style={{ padding: '8px 10px' }}>Status</th>
                  <th style={{ padding: '8px 10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {verifications.map((item) => {
                  const isPending = item.status === 'PENDING';
                  const isBusy = busyId === item.id;
                  return (
                    <tr
                      key={item.id}
                      style={{ borderBottom: `1px solid ${G}` }}
                    >
                      <td style={{ padding: '10px', fontWeight: 700 }}>
                        {item.workerName}
                      </td>
                      <td style={{ padding: '10px', color: '#4b5563' }}>
                        {item.tradeName} · {item.city}
                      </td>
                      <td style={{ padding: '10px', color: '#4b5563' }}>
                        {item.verificationType}
                      </td>
                      <td style={{ padding: '10px' }}>
                        <span
                          style={{
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background:
                              item.status === 'APPROVED'
                                ? '#dcfce7'
                                : item.status === 'REJECTED'
                                  ? '#fee2e2'
                                  : '#fef3c7',
                            color:
                              item.status === 'APPROVED'
                                ? '#166534'
                                : item.status === 'REJECTED'
                                  ? '#991b1b'
                                  : '#92400e',
                          }}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px' }}>
                        {isPending ? (
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              disabled={isBusy}
                              onClick={() =>
                                void handleDecision(item.id, 'APPROVED')
                              }
                              style={{
                                background: '#16a34a',
                                color: W,
                                border: 'none',
                                borderRadius: 8,
                                padding: '6px 12px',
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: 'pointer',
                              }}
                            >
                              Approve
                            </button>
                            <button
                              disabled={isBusy}
                              onClick={() =>
                                void handleDecision(item.id, 'REJECTED')
                              }
                              style={{
                                background: '#dc2626',
                                color: W,
                                border: 'none',
                                borderRadius: 8,
                                padding: '6px 12px',
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: 'pointer',
                              }}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ color: '#9ca3af', fontSize: 12 }}>
                            Reviewed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* User Moderation Table */}
      <div
        style={{
          background: W,
          borderRadius: 16,
          border: `1px solid ${G}`,
          padding: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: INK }}>
            👥 User Accounts & Moderation ({filteredUsers.length})
          </h2>
          <input
            aria-label="Search users"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Filter by name, phone, or role…"
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: `1.5px solid ${G}`,
              fontSize: 13,
              minWidth: 240,
            }}
          />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: 13,
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: `1.5px solid ${G}`,
                  textAlign: 'left',
                  color: '#6b7280',
                  fontSize: 11,
                  textTransform: 'uppercase',
                }}
              >
                <th style={{ padding: '8px 10px' }}>User</th>
                <th style={{ padding: '8px 10px' }}>Phone</th>
                <th style={{ padding: '8px 10px' }}>Roles</th>
                <th style={{ padding: '8px 10px' }}>Status</th>
                <th style={{ padding: '8px 10px' }}>Moderation</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isSuspended = u.status === 'SUSPENDED';
                const isBusy = busyId === u.id;
                return (
                  <tr key={u.id} style={{ borderBottom: `1px solid ${G}` }}>
                    <td style={{ padding: '10px', fontWeight: 700 }}>
                      {u.displayName}
                    </td>
                    <td style={{ padding: '10px', color: '#4b5563' }}>
                      {u.phone}
                    </td>
                    <td style={{ padding: '10px', color: '#4b5563' }}>
                      {u.roles || 'USER'}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          background: isSuspended ? '#fee2e2' : '#dcfce7',
                          color: isSuspended ? '#991b1b' : '#166534',
                        }}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <button
                        disabled={isBusy}
                        onClick={() =>
                          void handleUserStatus(
                            u.id,
                            isSuspended ? 'ACTIVE' : 'SUSPENDED',
                          )
                        }
                        style={{
                          background: isSuspended ? '#16a34a' : INK,
                          color: W,
                          border: 'none',
                          borderRadius: 8,
                          padding: '6px 12px',
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {isSuspended ? 'Reactivate' : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  fetchAdminPaymentAudit,
  fetchAdminPayments,
  fetchAdminReconciliation,
  postAdminPaymentAction,
  runAdminReconciliation,
  type AdminAuditLogView,
  type AdminContractView,
  type ReconciliationRunView,
} from './api';

const Y = '#FFCC25';
const INK = '#202326';
const W = '#FFFFFF';
const G = '#E5E7EB';

function formatInr(paise: number) {
  const safe = Math.trunc(paise || 0);
  const abs = Math.abs(safe);
  const r = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${safe < 0 ? '-' : ''}₹${r.toLocaleString('en-IN')}${rem ? `.${String(rem).padStart(2, '0')}` : ''}`;
}

export function AdminPaymentsPanel() {
  const [contracts, setContracts] = useState<AdminContractView[]>([]);
  const [audits, setAudits] = useState<AdminAuditLogView[]>([]);
  const [runs, setRuns] = useState<ReconciliationRunView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [selectedContract, setSelectedContract] =
    useState<AdminContractView | null>(null);
  const [actionType, setActionType] = useState<'HOLD' | 'RELEASE' | 'REFUND'>(
    'RELEASE',
  );
  const [actionReason, setActionReason] = useState('');

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [c, a, r] = await Promise.all([
        fetchAdminPayments(signal),
        fetchAdminPaymentAudit(signal),
        fetchAdminReconciliation(signal),
      ]);
      if (!signal?.aborted) {
        setContracts(c);
        setAudits(a);
        setRuns(r);
      }
    } catch (err: unknown) {
      if (!signal?.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load payment contracts.',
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

  const handleSubmitAction = async () => {
    if (!selectedContract) return;
    if (actionReason.trim().length < 5) {
      setError('Mandatory audit reason (minimum 5 characters) is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await postAdminPaymentAction(
        selectedContract.contractId,
        actionType,
        actionReason.trim(),
      );
      setSelectedContract(null);
      setActionReason('');
      await loadAll();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Manual payment action failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunRecon = async () => {
    setBusy(true);
    setError(null);
    try {
      await runAdminReconciliation();
      await loadAll();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Reconciliation run failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const totalHeld = contracts.reduce(
    (sum, c) =>
      sum +
      Math.max(
        0,
        c.fundedPaise -
          c.releasedWorkerPaise -
          c.releasedFeePaise -
          c.refundedPaise,
      ),
    0,
  );
  const totalReleased = contracts.reduce(
    (sum, c) => sum + c.releasedWorkerPaise,
    0,
  );
  const totalFees = contracts.reduce((sum, c) => sum + c.releasedFeePaise, 0);

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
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
            Phase 1 · Wage Guarantee Escrow &amp; Ledger
          </p>
          <h1
            style={{
              margin: '4px 0 0',
              fontSize: 28,
              fontWeight: 900,
              color: INK,
            }}
          >
            Payments &amp; Reconciliation
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => void handleRunRecon()}
            disabled={busy}
            style={{
              background: INK,
              color: W,
              border: 'none',
              borderRadius: 10,
              padding: '10px 16px',
              fontWeight: 800,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ⚖ Run Reconciliation
          </button>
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
            {loading ? 'Loading…' : '↺ Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 10,
            padding: 12,
            color: '#b91c1c',
            marginBottom: 16,
            fontSize: 13,
          }}
        >
          ⚠ {error}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 14,
          marginBottom: 24,
        }}
      >
        {[
          { label: 'Contracts Tracked', val: String(contracts.length) },
          { label: 'Currently Held in Escrow', val: formatInr(totalHeld) },
          { label: 'Released to Workers', val: formatInr(totalReleased) },
          { label: 'Platform Fees Captured', val: formatInr(totalFees) },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              background: W,
              border: `1px solid ${G}`,
              borderRadius: 12,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280' }}>
              {card.label}
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: INK,
                marginTop: 6,
              }}
            >
              {card.val}
            </div>
          </div>
        ))}
      </div>

      {/* Contracts Table */}
      <div
        style={{
          background: W,
          border: `1px solid ${G}`,
          borderRadius: 14,
          padding: 18,
          marginBottom: 24,
          overflowX: 'auto',
        }}
      >
        <h2
          style={{
            margin: '0 0 12px',
            fontSize: 17,
            fontWeight: 800,
            color: INK,
          }}
        >
          Booking Payment Contracts
        </h2>
        {contracts.length === 0 ? (
          <p style={{ color: '#6b7280', fontSize: 13 }}>
            No Wage Guarantee contracts recorded yet.
          </p>
        ) : (
          <table
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}
          >
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: `2px solid ${G}` }}>
                <th style={{ padding: 8 }}>Job</th>
                <th style={{ padding: 8 }}>Customer / Worker</th>
                <th style={{ padding: 8 }}>State</th>
                <th style={{ padding: 8 }}>Fee Tier</th>
                <th style={{ padding: 8 }}>Funded</th>
                <th style={{ padding: 8 }}>Worker Released</th>
                <th style={{ padding: 8 }}>Refunded</th>
                <th style={{ padding: 8 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr
                  key={c.contractId}
                  style={{ borderBottom: `1px solid ${G}` }}
                >
                  <td style={{ padding: 8, fontWeight: 700 }}>
                    {c.requirementTitle}
                  </td>
                  <td style={{ padding: 8 }}>
                    {c.customerName} → {c.workerName}
                  </td>
                  <td style={{ padding: 8, fontWeight: 800 }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: 999,
                        fontSize: 11.5,
                        background:
                          c.paymentState === 'PENDING_REFUND'
                            ? '#FFF7ED'
                            : c.paymentState === 'DISPUTED'
                              ? '#FEF2F2'
                              : c.paymentState === 'RELEASED'
                                ? '#ECFDF5'
                                : '#F3F4F6',
                        color:
                          c.paymentState === 'PENDING_REFUND'
                            ? '#9A3412'
                            : c.paymentState === 'DISPUTED'
                              ? '#991B1B'
                              : c.paymentState === 'RELEASED'
                                ? '#065F46'
                                : INK,
                      }}
                    >
                      {c.paymentState}
                    </span>
                  </td>
                  <td style={{ padding: 8 }}>
                    {(c.platformFeeBps / 100).toFixed(0)}%{' '}
                    {c.isRepeatPair ? '(Repeat)' : '(First)'}
                  </td>
                  <td style={{ padding: 8 }}>{formatInr(c.fundedPaise)}</td>
                  <td style={{ padding: 8 }}>
                    {formatInr(c.releasedWorkerPaise)}
                  </td>
                  <td style={{ padding: 8 }}>{formatInr(c.refundedPaise)}</td>
                  <td style={{ padding: 8 }}>
                    <button
                      onClick={() => {
                        setSelectedContract(c);
                        setActionType('RELEASE');
                        setActionReason('');
                      }}
                      style={{
                        background: Y,
                        color: INK,
                        border: 'none',
                        borderRadius: 8,
                        padding: '6px 10px',
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selectedContract && (
        <div
          style={{
            background: '#FFFBEB',
            border: `2px solid ${Y}`,
            borderRadius: 14,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <h3
            style={{
              margin: '0 0 10px',
              fontSize: 16,
              fontWeight: 900,
              color: INK,
            }}
          >
            Manual Override: {selectedContract.requirementTitle}
          </h3>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            {(['HOLD', 'RELEASE', 'REFUND'] as const).map((op) => (
              <button
                key={op}
                onClick={() => setActionType(op)}
                style={{
                  background: actionType === op ? INK : W,
                  color: actionType === op ? W : INK,
                  border: `1px solid ${G}`,
                  borderRadius: 8,
                  padding: '6px 12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {op}
              </button>
            ))}
          </div>
          <input
            aria-label="Mandatory audit reason"
            placeholder="Mandatory reason (min 5 chars)…"
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
            style={{
              width: '100%',
              padding: 10,
              borderRadius: 8,
              border: `1px solid ${G}`,
              marginBottom: 10,
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => void handleSubmitAction()}
              disabled={busy}
              style={{
                background: '#dc2626',
                color: W,
                border: 'none',
                borderRadius: 8,
                padding: '8px 14px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Confirm {actionType}
            </button>
            <button
              onClick={() => setSelectedContract(null)}
              style={{
                background: W,
                color: INK,
                border: `1px solid ${G}`,
                borderRadius: 8,
                padding: '8px 14px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Reconciliation & Audit */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
        }}
      >
        <div
          style={{
            background: W,
            border: `1px solid ${G}`,
            borderRadius: 14,
            padding: 18,
          }}
        >
          <h3 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800 }}>
            Gateway Reconciliation Runs ({runs.length})
          </h3>
          {runs.length === 0 ? (
            <p style={{ color: '#6b7280', fontSize: 13 }}>
              No reconciliation runs yet.
            </p>
          ) : (
            runs.map((r) => (
              <div
                key={r.id}
                style={{
                  borderBottom: `1px solid ${G}`,
                  padding: '8px 0',
                  fontSize: 13,
                }}
              >
                <strong>{r.status}</strong> · checked={r.checkedPayments},
                mismatches=
                {r.mismatchCount}
                {r.notes ? (
                  <div style={{ color: '#6b7280', fontSize: 12 }}>
                    {r.notes}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>

        <div
          style={{
            background: W,
            border: `1px solid ${G}`,
            borderRadius: 14,
            padding: 18,
          }}
        >
          <h3 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800 }}>
            Immutable Admin Audit Log ({audits.length})
          </h3>
          {audits.length === 0 ? (
            <p style={{ color: '#6b7280', fontSize: 13 }}>
              No manual overrides logged.
            </p>
          ) : (
            audits.map((a) => (
              <div
                key={a.id}
                style={{
                  borderBottom: `1px solid ${G}`,
                  padding: '8px 0',
                  fontSize: 13,
                }}
              >
                <strong>{a.action}</strong> ({formatInr(a.amountPaise)}) —{' '}
                {a.reason}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

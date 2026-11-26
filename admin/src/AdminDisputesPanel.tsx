import { useCallback, useEffect, useState } from 'react';
import {
  fetchAdminDisputeDossier,
  fetchAdminDisputes,
  markDisputeUnderReview,
  resolveAdminDispute,
  type AdminDisputeDossierView,
  type AdminDisputeSummaryView,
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

export function AdminDisputesPanel() {
  const [list, setList] = useState<AdminDisputeSummaryView[]>([]);
  const [dossier, setDossier] = useState<AdminDisputeDossierView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [resolutionType, setResolutionType] = useState<
    'FULL_RELEASE' | 'PARTIAL_SPLIT' | 'FULL_REFUND' | 'REWORK_AGREED'
  >('REWORK_AGREED');
  const [workerSplitPaise, setWorkerSplitPaise] = useState('0');
  const [refundSplitPaise, setRefundSplitPaise] = useState('0');
  const [resolutionNote, setResolutionNote] = useState('');
  const [flagCustomerAbuse, setFlagCustomerAbuse] = useState(false);
  const [flagWorkerAbuse, setFlagWorkerAbuse] = useState(false);

  const loadList = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchAdminDisputes(signal);
      if (!signal?.aborted) setList(items);
    } catch (e: unknown) {
      if (!signal?.aborted) {
        setError(e instanceof Error ? e.message : 'Unable to load disputes.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void loadList(ac.signal);
    return () => ac.abort();
  }, [loadList]);

  const openDossier = async (disputeId: string) => {
    setError(null);
    try {
      const d = await fetchAdminDisputeDossier(disputeId);
      setDossier(d);
      const rem = d.payment?.remainingHeldPaise ?? 0;
      const half = Math.floor(rem / 2);
      setWorkerSplitPaise(String(half));
      setRefundSplitPaise(String(rem - half));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to load dossier.');
    }
  };

  const handleUnderReview = async () => {
    if (!dossier) return;
    setBusy(true);
    try {
      const updated = await markDisputeUnderReview(dossier.dispute.id);
      setDossier(updated);
      await loadList();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not mark under review.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async () => {
    if (!dossier) return;
    if (resolutionNote.trim().length < 5) {
      setError('Mandatory resolution note (min 5 characters) is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const workerPaise =
        resolutionType === 'PARTIAL_SPLIT'
          ? Math.max(0, Number.parseInt(workerSplitPaise || '0', 10) || 0)
          : 0;
      const refundPaise =
        resolutionType === 'PARTIAL_SPLIT'
          ? Math.max(0, Number.parseInt(refundSplitPaise || '0', 10) || 0)
          : 0;
      const updated = await resolveAdminDispute(dossier.dispute.id, {
        resolutionType,
        workerReleasePaise: workerPaise,
        customerRefundPaise: refundPaise,
        resolutionNote: resolutionNote.trim(),
        flagCustomerAbuse,
        flagWorkerAbuse,
      });
      setDossier(updated);
      setResolutionNote('');
      await loadList();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Resolution failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, color: INK }}>
            Dispute & Rework Console
          </h1>
          <p style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>
            Unified evidence dossier: attendance, chat transcript, photos, held
            escrow ledger & 90-day abuse signals
          </p>
        </div>
        <button
          onClick={() => void loadList()}
          style={{
            background: W,
            color: INK,
            border: `1px solid ${G}`,
            borderRadius: 10,
            padding: '10px 14px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Refresh Queue
        </button>
      </div>

      {error && (
        <div
          style={{
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            color: '#991B1B',
            borderRadius: 10,
            padding: '10px 14px',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {error}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: dossier ? '1fr 1.35fr' : '1fr',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div
          style={{
            background: W,
            border: `1px solid ${G}`,
            borderRadius: 14,
            padding: 16,
          }}
        >
          <h2 style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>
            Active & Past Disputes ({list.length})
          </h2>
          {loading ? (
            <div style={{ color: '#6b7280', fontSize: 13 }}>Loading…</div>
          ) : list.length === 0 ? (
            <div style={{ color: '#6b7280', fontSize: 13 }}>
              No disputes recorded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {list.map((d) => (
                <div
                  key={d.id}
                  style={{
                    border: `1px solid ${dossier?.dispute.id === d.id ? INK : G}`,
                    borderRadius: 10,
                    padding: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    background: dossier?.dispute.id === d.id ? '#FFFBEB' : W,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                      {d.requirementTitle}
                    </div>
                    <div style={{ fontSize: 12, color: '#6b7280' }}>
                      {d.openerName} vs {d.respondentName} ·{' '}
                      {d.reasonCode.replace(/_/g, ' ')}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 6,
                        marginTop: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: '#F3F4F6',
                        }}
                      >
                        {d.status}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: '#ECFDF5',
                          color: '#065F46',
                        }}
                      >
                        Held: {formatInr(d.remainingHeldPaise)}
                      </span>
                      {(d.respondOverdue || d.resolveOverdue) && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: 99,
                            background: '#FEE2E2',
                            color: '#991B1B',
                          }}
                        >
                          SLA OVERDUE
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => void openDossier(d.id)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${INK}`,
                      background: Y,
                      color: INK,
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Inspect Dossier
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {dossier && (
          <div
            style={{
              background: W,
              border: `1px solid ${G}`,
              borderRadius: 14,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 900 }}>
                  Dossier: {dossier.requirementTitle}
                </h2>
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  {dossier.city ?? '—'} · Booking {dossier.bookingStatus} · ₹
                  {dossier.agreedAmountInr} ({dossier.pricingBasis})
                </div>
              </div>
              {dossier.dispute.status !== 'RESOLVED' &&
                dossier.dispute.status !== 'UNDER_REVIEW' && (
                  <button
                    disabled={busy}
                    onClick={() => void handleUnderReview()}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      border: `1px solid ${G}`,
                      background: '#F8FAFC',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    Mark Under Review
                  </button>
                )}
            </div>

            <div
              style={{
                background: '#F8FAFC',
                borderRadius: 10,
                padding: 12,
                fontSize: 13,
              }}
            >
              <div>
                <strong>Claim ({dossier.dispute.reasonCode}):</strong>{' '}
                {dossier.dispute.description}
              </div>
              {dossier.dispute.workerResponseNote && (
                <div style={{ marginTop: 6 }}>
                  <strong>
                    Worker Response
                    {dossier.dispute.reworkOffered
                      ? ' (Free Rework Offered)'
                      : ''}
                    :
                  </strong>{' '}
                  {dossier.dispute.workerResponseNote}
                </div>
              )}
              <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>
                90d Disputes — Customer: {dossier.customerDisputesLast90Days} ·
                Worker: {dossier.workerDisputesLast90Days} · Existing Abuse
                Flags: {dossier.abuseFlags.length}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                fontSize: 12,
              }}
            >
              <div
                style={{
                  border: `1px solid ${G}`,
                  borderRadius: 10,
                  padding: 10,
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: 4 }}>
                  Attendance ({dossier.attendanceLogs.length})
                </div>
                {dossier.attendanceLogs.length === 0 ? (
                  <div style={{ color: '#6b7280' }}>No attendance logged</div>
                ) : (
                  dossier.attendanceLogs.map((a) => (
                    <div key={a.id}>
                      {a.workDate}: <strong>{a.status}</strong> (
                      {a.confirmedAt ? 'Confirmed' : 'Pending'})
                    </div>
                  ))
                )}
              </div>

              <div
                style={{
                  border: `1px solid ${G}`,
                  borderRadius: 10,
                  padding: 10,
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: 4 }}>
                  Chat Transcript ({dossier.chatTranscript.length})
                </div>
                {dossier.chatTranscript.length === 0 ? (
                  <div style={{ color: '#6b7280' }}>No chat messages</div>
                ) : (
                  dossier.chatTranscript.slice(-5).map((m) => (
                    <div key={m.id}>
                      <strong>{m.senderRole}:</strong> {m.body}
                    </div>
                  ))
                )}
              </div>
            </div>

            {dossier.payment && (
              <div
                style={{
                  border: `1px solid ${G}`,
                  borderRadius: 10,
                  padding: 10,
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 800 }}>
                  Escrow ({dossier.payment.state}): Held{' '}
                  {formatInr(dossier.payment.remainingHeldPaise)} · Released{' '}
                  {formatInr(dossier.payment.releasedWorkerPaise)} · Refunded{' '}
                  {formatInr(dossier.payment.refundedPaise)}
                </div>
                <div style={{ color: '#6b7280', marginTop: 4 }}>
                  Ledger entries recorded:{' '}
                  {dossier.payment.ledgerEntries.length}
                </div>
              </div>
            )}

            {dossier.dispute.status !== 'RESOLVED' ? (
              <div
                style={{
                  borderTop: `1px solid ${G}`,
                  paddingTop: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                  Execute Resolution
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      'REWORK_AGREED',
                      'FULL_RELEASE',
                      'PARTIAL_SPLIT',
                      'FULL_REFUND',
                    ] as const
                  ).map((rt) => (
                    <button
                      key={rt}
                      onClick={() => setResolutionType(rt)}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: `1px solid ${resolutionType === rt ? INK : G}`,
                        background: resolutionType === rt ? Y : W,
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      {rt.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>

                {resolutionType === 'PARTIAL_SPLIT' && (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <label style={{ fontSize: 12, flex: 1 }}>
                      Worker Release (paise)
                      <input
                        aria-label="Worker Release (paise)"
                        value={workerSplitPaise}
                        onChange={(e) => setWorkerSplitPaise(e.target.value)}
                        style={{
                          width: '100%',
                          padding: 8,
                          border: `1px solid ${G}`,
                          borderRadius: 8,
                          marginTop: 4,
                        }}
                      />
                    </label>
                    <label style={{ fontSize: 12, flex: 1 }}>
                      Customer Refund (paise)
                      <input
                        aria-label="Customer Refund (paise)"
                        value={refundSplitPaise}
                        onChange={(e) => setRefundSplitPaise(e.target.value)}
                        style={{
                          width: '100%',
                          padding: 8,
                          border: `1px solid ${G}`,
                          borderRadius: 8,
                          marginTop: 4,
                        }}
                      />
                    </label>
                  </div>
                )}

                <textarea
                  aria-label="Mandatory resolution reason"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Enter mandatory resolution explanation (min 5 characters)..."
                  rows={2}
                  style={{
                    width: '100%',
                    borderRadius: 8,
                    border: `1px solid ${G}`,
                    padding: 8,
                    fontSize: 13,
                  }}
                />

                <div style={{ display: 'flex', gap: 16, fontSize: 12 }}>
                  <label
                    style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                  >
                    <input
                      type="checkbox"
                      checked={flagCustomerAbuse}
                      onChange={(e) => setFlagCustomerAbuse(e.target.checked)}
                    />
                    Flag customer frivolous claim
                  </label>
                  <label
                    style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                  >
                    <input
                      type="checkbox"
                      checked={flagWorkerAbuse}
                      onChange={(e) => setFlagWorkerAbuse(e.target.checked)}
                    />
                    Flag worker quality review
                  </label>
                </div>

                <button
                  disabled={busy}
                  onClick={() => void handleResolve()}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: INK,
                    color: Y,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {busy ? 'Resolving…' : 'Confirm Resolution & Settle'}
                </button>
              </div>
            ) : (
              <div
                style={{
                  background: '#ECFDF5',
                  borderRadius: 10,
                  padding: 12,
                  color: '#065F46',
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                ✓ Resolved ({dossier.dispute.resolutionType}) —{' '}
                {dossier.dispute.resolutionNote}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

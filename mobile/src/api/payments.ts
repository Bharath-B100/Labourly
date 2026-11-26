import { apiJson } from './client';

export interface QuotePaymentPreview {
  quoteId: string | null;
  quotedUnitPaise: number;
  pricingBasis: string;
  durationDays: number;
  workerCount: number;
  grossAmountPaise: number;
  customerPayablePaise: number;
  platformFeeBps: number;
  platformFeePaise: number;
  netWorkerPaise: number;
  isRepeatPair: boolean;
  feeMode: string;
  cancellationPolicySummary: string;
  gatewayConfigured: boolean;
}

export interface CheckoutOrderResponse {
  bookingId: string;
  paymentId: string;
  providerOrderId: string;
  amountPaise: number;
  currency: string;
  razorpayKeyId: string;
  paymentDueAt: string;
  breakdown: QuotePaymentPreview;
}

export interface PayoutTransferView {
  id: string;
  workerId: string;
  attendanceLogId: string | null;
  grossPaise: number;
  feePaise: number;
  netWorkerPaise: number;
  triggerType: string;
  status: string;
  releasedAt: string | null;
  createdAt: string;
}

export interface LedgerEntryView {
  id: string;
  transactionId: string;
  txType: string;
  accountType: string;
  entryType: 'DEBIT' | 'CREDIT';
  amountPaise: number;
  note: string | null;
  createdAt: string;
}

export interface BookingPaymentView {
  contractId: string;
  bookingId: string;
  state:
    | 'PENDING'
    | 'HELD'
    | 'PARTIALLY_RELEASED'
    | 'RELEASED'
    | 'DISPUTED'
    | 'PENDING_REFUND'
    | 'REFUNDED'
    | 'FAILED';
  pricingBasis: string;
  durationDays: number;
  workerCount: number;
  grossAmountPaise: number;
  customerPayablePaise: number;
  platformFeeBps: number;
  platformFeeTotalPaise: number;
  netWorkerTotalPaise: number;
  fundedPaise: number;
  releasedGrossPaise: number;
  releasedFeePaise: number;
  releasedWorkerPaise: number;
  refundedPaise: number;
  remainingHeldPaise: number;
  isRepeatPair: boolean;
  feeMode: string;
  paymentDueAt: string;
  transfers: PayoutTransferView[];
  ledgerEntries: LedgerEntryView[];
}

export interface WorkerPayoutAccountView {
  workerId: string;
  provider: string;
  upiHandleMasked: string | null;
  accountHolderName: string | null;
  accountStatus: string;
  routeLinked: boolean;
}

export interface WalletSummaryView {
  userId: string;
  heldEscrowPaise: number;
  releasedNetPaise: number;
  totalFeePaise: number;
  refundedPaise: number;
  payoutAccount: WorkerPayoutAccountView;
  contracts: BookingPaymentView[];
  recentTransfers: PayoutTransferView[];
}

/** Exact integer paise formatting without floating-point rounding. */
export function formatPaiseInr(paise: number): string {
  const safe = Math.trunc(paise || 0);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const rupeeFormatted = rupees.toLocaleString('en-IN');
  return rem === 0
    ? `${sign}₹${rupeeFormatted}`
    : `${sign}₹${rupeeFormatted}.${String(rem).padStart(2, '0')}`;
}

export async function getQuotePaymentPreview(
  quoteId: string,
): Promise<QuotePaymentPreview> {
  return apiJson<QuotePaymentPreview>(
    `/api/v1/payments/quotes/${quoteId}/preview`,
  );
}

export async function getBookingPayment(
  bookingId: string,
): Promise<BookingPaymentView> {
  return apiJson<BookingPaymentView>(`/api/v1/payments/bookings/${bookingId}`);
}

export async function initiateBookingCheckout(
  bookingId: string,
): Promise<CheckoutOrderResponse> {
  return apiJson<CheckoutOrderResponse>(
    `/api/v1/payments/bookings/${bookingId}/checkout`,
    { method: 'POST' },
  );
}

export async function verifyBookingPayment(
  bookingId: string,
  payload: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    idempotencyKey?: string;
  },
): Promise<BookingPaymentView> {
  return apiJson<BookingPaymentView>(
    `/api/v1/payments/bookings/${bookingId}/verify`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function getMyWalletSummary(): Promise<WalletSummaryView> {
  return apiJson<WalletSummaryView>('/api/v1/payments/wallet/me');
}

export async function saveMyPayoutAccount(payload: {
  upiHandle: string;
  accountHolderName?: string;
}): Promise<WorkerPayoutAccountView> {
  return apiJson<WorkerPayoutAccountView>('/api/v1/workers/me/payout-account', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

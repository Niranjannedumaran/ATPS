import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Wallet, Info } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { formatDateIN, parseNumberInput, todayISO } from '@/lib/utils';
import {
  computeCustomerAdvance,
  computeSettlementAllocations,
  type PaymentMethod,
  type SettlementPlan,
} from '@/lib/domain/payments';

const SETTLE_METHODS: { value: Exclude<PaymentMethod, 'split'>; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

type SettleMode = 'full' | 'partial';

interface SettleOutstandingModalProps {
  open: boolean;
  onClose: () => void;
  customerId: string | null;
  /** When provided, only this invoice is settled; otherwise all open invoices are targeted. */
  invoiceId?: string;
}

export const SettleOutstandingModal: React.FC<SettleOutstandingModalProps> = ({
  open,
  onClose,
  customerId,
  invoiceId,
}) => {
  const { db, settleOutstanding, allocateAdvanceToOutstanding } = useCrm();
  const toast = useToast();

  const [mode, setMode] = useState<SettleMode>('full');
  const [amountInput, setAmountInput] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, 'split'>>('cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [responsibleAdminId, setResponsibleAdminId] = useState('');
  const [paymentHandlerId, setPaymentHandlerId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const customer = db.customers.find((c) => c.id === customerId);

  const openInvoices = useMemo(() => {
    if (!customerId) return [];
    return db.invoices.filter(
      (inv) =>
        inv.customerId === customerId &&
        inv.status === 'issued' &&
        inv.balanceDue > 0 &&
        (!invoiceId || inv.id === invoiceId)
    );
  }, [db.invoices, customerId, invoiceId]);

  const totalOutstanding = useMemo(
    () => openInvoices.reduce((sum, inv) => sum + inv.balanceDue, 0),
    [openInvoices]
  );

  const availableAdvance = useMemo(
    () => (customerId ? computeCustomerAdvance(db.receipts, customerId) : 0),
    [db.receipts, customerId]
  );

  const handleApplyAdvance = () => {
    if (!customerId) return;
    const res = allocateAdvanceToOutstanding(customerId, invoiceId);
    if (!res.ok) {
      toast.error(res.error || 'Could not apply advance credit.');
      return;
    }
    const remaining = Math.max(0, (res.remainingOutstanding ?? 0));
    toast.success(
      remaining <= 0.001
        ? `Applied ${formatINR(res.allocatedAmount ?? 0)} advance across ${res.invoiceCount ?? 0} invoice(s). Outstanding cleared.`
        : `Applied ${formatINR(res.allocatedAmount ?? 0)} advance across ${res.invoiceCount ?? 0} invoice(s); ${formatINR(remaining)} still due.`
    );
    if (remaining <= 0.001) onClose();
  };

  // Live allocation plan. In full mode amount is omitted; in partial mode the
  // raw input is parsed so blank/invalid states can be surfaced without forcing 0.
  const parsedPartialAmount = useMemo(() => {
    if (mode !== 'partial') return undefined;
    if (amountInput.trim() === '') return undefined;
    return parseNumberInput(amountInput);
  }, [mode, amountInput]);

  const plan: SettlementPlan | { error: string } | null = useMemo(() => {
    if (!customerId || openInvoices.length === 0) return null;
    if (mode === 'full') {
      return computeSettlementAllocations(db.invoices, customerId, invoiceId);
    }
    if (amountInput.trim() === '') return null;
    if (parsedPartialAmount === undefined || Number.isNaN(parsedPartialAmount)) {
      return { error: 'Enter a valid amount.' };
    }
    return computeSettlementAllocations(
      db.invoices,
      customerId,
      invoiceId,
      parsedPartialAmount
    );
  }, [db.invoices, customerId, invoiceId, mode, amountInput, parsedPartialAmount, openInvoices.length]);

  const planError = plan && 'error' in plan ? plan.error : null;
  const validPlan = plan && !('error' in plan) ? plan : null;

  const resetForm = () => {
    setMode('full');
    setAmountInput('');
    setReceiptDate(todayISO());
    setPaymentMethod('cash');
    setTransactionRef('');
    setRemarks('');
    setPaymentHandlerId('');
    // Keep the admin selection cleared so accountability is always deliberate.
    setResponsibleAdminId('');
    setSubmitting(false);
  };

  useEffect(() => {
    if (open) resetForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customerId, invoiceId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || openInvoices.length === 0) {
      toast.error('No outstanding balance to clear.');
      return;
    }
    if (!responsibleAdminId) {
      toast.error('Please manually select a Responsible Administrator (Admin 01–04).');
      return;
    }

    let amount: number | undefined;
    if (mode === 'partial') {
      if (amountInput.trim() === '') {
        toast.error('Enter the partial payment amount, or switch to Full settlement.');
        return;
      }
      const parsed = parseNumberInput(amountInput);
      if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
        toast.error('Payment amount must be a valid number.');
        return;
      }
      if (parsed <= 0) {
        toast.error('Payment amount must be greater than zero.');
        return;
      }
      if (parsed > totalOutstanding + 0.001) {
        toast.error(`Amount cannot exceed outstanding ${formatINR(totalOutstanding)}.`);
        return;
      }
      amount = parsed;
    }

    setSubmitting(true);
    const res = settleOutstanding({
      customerId,
      invoiceId,
      amount,
      receiptDate,
      paymentMethod,
      transactionRef,
      remarks,
      responsibleAdminId,
      paymentHandlerId: paymentHandlerId || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not record the settlement.');
      return;
    }
    if (res.isFullSettlement) {
      toast.success(
        `Cleared ${formatINR(res.settledAmount ?? totalOutstanding)} across ${res.invoiceCount ?? openInvoices.length} invoice(s). Receipt ${res.receipt?.receiptNumber}.`
      );
    } else {
      toast.success(
        `Partial payment ${formatINR(res.settledAmount ?? 0)} allocated to ${res.invoiceCount ?? 0} invoice(s); ${formatINR(res.remainingOutstanding ?? 0)} still due. Receipt ${res.receipt?.receiptNumber}.`
      );
    }
    onClose();
  };

  const submitLabel =
    mode === 'full'
      ? `Clear ${formatINR(totalOutstanding)}`
      : validPlan
      ? `Record ${formatINR(validPlan.totalAmount)}`
      : 'Record Partial Payment';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={invoiceId ? 'Settle Invoice Balance' : 'Settle Customer Outstanding'}
      subtitle="Record a full or partial audited receipt. Partial amounts are allocated oldest invoice first."
      maxWidth="max-w-2xl"
    >
      {!customer ? (
        <p className="text-sm text-ink-secondary">Select a customer to settle outstanding balance.</p>
      ) : openInvoices.length === 0 ? (
        <div className="rounded-lg border border-success/25 bg-success-soft p-4 text-xs text-success flex items-start gap-2">
          <BadgeCheck className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            <strong>{customer.fullName}</strong> has no outstanding balance on issued invoices.
          </span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {availableAdvance > 0 && (
            <div className="rounded-lg border border-gold/40 bg-gold-soft/40 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink">
                <div className="font-semibold">
                  Available advance credit: {formatINR(availableAdvance)}
                </div>
                <div className="text-[11px] text-ink-muted">
                  Apply existing unallocated receipts to these invoice(s) before collecting new money.
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={handleApplyAdvance}>
                Apply Advance Credit
              </Button>
            </div>
          )}

          <div className="rounded-lg border border-line bg-subtle/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-ink">{customer.fullName}</div>
                <div className="text-[11px] text-ink-muted">
                  {customer.customerCode} · {openInvoices.length} open invoice
                  {openInvoices.length > 1 ? 's' : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wide text-ink-muted">
                  Total Outstanding
                </div>
                <div className="text-lg font-bold tabular-nums text-danger">
                  {formatINR(totalOutstanding)}
                </div>
              </div>
            </div>

            {/* Full / Partial mode switch */}
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-surface p-1">
              <button
                type="button"
                onClick={() => setMode('full')}
                className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'full'
                    ? 'bg-brand text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-subtle'
                }`}
              >
                Full Settlement
              </button>
              <button
                type="button"
                onClick={() => setMode('partial')}
                className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'partial'
                    ? 'bg-gold text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-subtle'
                }`}
              >
                Partial Payment
              </button>
            </div>

            {mode === 'partial' && (
              <Field
                label="Amount Received Now (₹)"
                required
                error={planError ?? undefined}
                hint="The amount is allocated to the oldest due invoice first, then the next."
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={`e.g., ${Math.min(1000, totalOutstanding).toFixed(2)}`}
                  className="text-base font-semibold"
                  autoFocus
                />
              </Field>
            )}

            <div className="divide-y divide-line rounded-lg border border-line bg-surface">
              {openInvoices.map((inv) => {
                const alloc = validPlan?.allocations.find((a) => a.invoiceId === inv.id);
                const afterPaise = Math.max(0, inv.balanceDue - (alloc?.allocatedAmount ?? 0));
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-brand">{inv.invoiceNumber}</span>
                      <span className="text-ink-muted ml-2">{formatDateIN(inv.invoiceDate)}</span>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      {mode === 'partial' && alloc && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-success">
                          <BadgeCheck className="w-3.5 h-3.5" />
                          {formatINR(alloc.allocatedAmount)}
                        </span>
                      )}
                      <Badge tone="warning">{inv.paymentStatus.replace('_', ' ')}</Badge>
                      <span className="font-semibold tabular-nums text-ink w-24 text-right">
                        {formatINR(inv.balanceDue)}
                      </span>
                      {mode === 'partial' && (
                        <span
                          className={`w-24 text-right tabular-nums text-[11px] ${
                            afterPaise <= 0.001 ? 'text-success font-semibold' : 'text-danger'
                          }`}
                        >
                          {afterPaise <= 0.001 ? 'Cleared' : `Due ${formatINR(afterPaise)}`}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live summary */}
            {validPlan && (
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-center">
                <div>
                  <div className="text-[9px] uppercase tracking-wider text-ink-muted font-bold">
                    {mode === 'full' ? 'Settling' : 'Allocating'}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-ink">
                    {formatINR(validPlan.totalAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-wider text-ink-muted font-bold">
                    Invoices
                  </div>
                  <div className="text-sm font-bold tabular-nums text-ink">
                    {validPlan.invoiceCount}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-wider text-ink-muted font-bold">
                    Remaining Due
                  </div>
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      validPlan.remainingOutstanding > 0 ? 'text-danger' : 'text-success'
                    }`}
                  >
                    {formatINR(validPlan.remainingOutstanding)}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-gold/35 bg-gold-soft/40 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Responsible Admin (Mandatory)" required>
              <Select
                required
                value={responsibleAdminId}
                onChange={(e) => setResponsibleAdminId(e.target.value)}
                className="font-medium"
              >
                <option value="">-- Select Father / Rishi / Wife / Jeeva --</option>
                {db.admins
                  .filter((a) => a.isActive)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.displayName}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Payment Handler (Physical Handover)">
              <Select
                value={paymentHandlerId}
                onChange={(e) => setPaymentHandlerId(e.target.value)}
              >
                <option value="">-- Optional handler --</option>
                {(db.settings.paymentHandlers ?? [])
                  .filter((h) => h.isActive)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Receipt Date">
              <Input
                type="date"
                value={receiptDate}
                onChange={(e) => setReceiptDate(e.target.value)}
                required
              />
            </Field>
            <Field label="Payment Method">
              <Select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as Exclude<PaymentMethod, 'split'>)
                }
              >
                {SETTLE_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Transaction Ref">
              <Input
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="UTR / Cheque # (optional)"
              />
            </Field>
          </div>

          <Field label="Remarks">
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              placeholder={
                mode === 'full'
                  ? `Outstanding cleared against ${
                      openInvoices.length === 1
                        ? `invoice ${openInvoices[0].invoiceNumber}`
                        : `${openInvoices.length} open invoices`
                    }.`
                  : 'Partial payment allocated oldest-first; remaining balance stays due.'
              }
            />
          </Field>

          <div className="rounded-lg border border-line bg-subtle/30 px-3 py-2 text-[11px] text-ink-secondary flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" />
            <span>
              {mode === 'full'
                ? 'A single receipt is generated for the full outstanding amount and permanently allocated to the listed invoice(s).'
                : 'A receipt is generated for the amount entered and allocated oldest invoice first. Invoices not fully paid stay open with their reduced balance.'}{' '}
              Every action is recorded in the audit log and customer timeline.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="gold"
              type="submit"
              disabled={submitting || (mode === 'partial' && !validPlan)}
            >
              <BadgeCheck className="w-3.5 h-3.5" />
              {submitting ? 'Recording...' : submitLabel}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

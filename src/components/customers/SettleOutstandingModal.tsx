import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Wallet } from 'lucide-react';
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
import { formatDateIN, todayISO } from '@/lib/utils';
import type { PaymentMethod } from '@/lib/domain/payments';

const SETTLE_METHODS: { value: Exclude<PaymentMethod, 'split'>; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

interface SettleOutstandingModalProps {
  open: boolean;
  onClose: () => void;
  customerId: string | null;
  /** When provided, only this invoice is settled; otherwise all open invoices are cleared. */
  invoiceId?: string;
}

export const SettleOutstandingModal: React.FC<SettleOutstandingModalProps> = ({
  open,
  onClose,
  customerId,
  invoiceId,
}) => {
  const { db, settleOutstanding } = useCrm();
  const toast = useToast();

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

  const resetForm = () => {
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
    setSubmitting(true);
    const res = settleOutstanding({
      customerId,
      invoiceId,
      receiptDate,
      paymentMethod,
      transactionRef,
      remarks,
      responsibleAdminId,
      paymentHandlerId: paymentHandlerId || undefined,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not clear outstanding balance.');
      return;
    }
    toast.success(
      `Cleared ${formatINR(res.settledAmount ?? totalOutstanding)} outstanding across ${res.invoiceCount ?? openInvoices.length} invoice(s). Receipt ${res.receipt?.receiptNumber}.`
    );
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={invoiceId ? 'Settle Invoice Balance' : 'Clear Customer Outstanding'}
      subtitle="Records a full audited receipt allocated against every open invoice balance."
      maxWidth="max-w-xl"
    >
      {!customer ? (
        <p className="text-sm text-ink-secondary">Select a customer to clear outstanding balance.</p>
      ) : openInvoices.length === 0 ? (
        <div className="rounded-lg border border-success/25 bg-success-soft p-4 text-xs text-success flex items-start gap-2">
          <BadgeCheck className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            <strong>{customer.fullName}</strong> has no outstanding balance on issued invoices.
          </span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-line bg-subtle/40 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-ink">{customer.fullName}</div>
                <div className="text-[11px] text-ink-muted">
                  {customer.customerCode} · {openInvoices.length} open invoice
                  {openInvoices.length > 1 ? 's' : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wide text-ink-muted">Amount to clear</div>
                <div className="text-lg font-bold tabular-nums text-danger">
                  {formatINR(totalOutstanding)}
                </div>
              </div>
            </div>
            <div className="divide-y divide-line rounded-lg border border-line bg-surface">
              {openInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-brand">{inv.invoiceNumber}</span>
                    <span className="text-ink-muted ml-2">{formatDateIN(inv.invoiceDate)}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone="warning">{inv.paymentStatus.replace('_', ' ')}</Badge>
                    <span className="font-semibold tabular-nums text-ink">
                      {formatINR(inv.balanceDue)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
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
              placeholder={`Outstanding cleared against ${
                openInvoices.length === 1
                  ? `invoice ${openInvoices[0].invoiceNumber}`
                  : `${openInvoices.length} open invoices`
              }.`}
            />
          </Field>

          <div className="rounded-lg border border-line bg-subtle/30 px-3 py-2 text-[11px] text-ink-secondary flex items-center gap-2">
            <Wallet className="w-3.5 h-3.5 text-gold shrink-0" />
            A single receipt will be generated for the full amount and permanently allocated to the
            listed invoice(s). The action is recorded in the audit log and customer timeline.
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="gold" type="submit" disabled={submitting}>
              <BadgeCheck className="w-3.5 h-3.5" />
              {submitting ? 'Recording...' : `Clear ${formatINR(totalOutstanding)}`}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};

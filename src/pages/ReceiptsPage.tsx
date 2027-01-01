import React, { useMemo, useState } from 'react';
import { Plus, Wallet, Printer, Ban, Search, CheckCircle2 } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { getEffectiveDailyRates } from '@/lib/domain/dailyRates';
import { formatDateIN, parseNumberInput, todayISO } from '@/lib/utils';
import { nextCustomerDocumentNumber } from '@/lib/domain/numbering';
import type { PaymentMethod, SplitPaymentPart } from '@/lib/domain/payments';

export const ReceiptsPage: React.FC = () => {
  const { db, globalSearch, createReceipt, cancelReceipt, setPrintReceiptId } = useCrm();
  const toast = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [adminFilter, setAdminFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state
  const [customerId, setCustomerId] = useState('');
  const [receiptDate, setReceiptDate] = useState(todayISO());
  const [amountReceived, setAmountReceived] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [splitParts, setSplitParts] = useState<SplitPaymentPart[]>([
    { method: 'cash', amount: 0 },
    { method: 'upi', amount: 0 },
  ]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [remarks, setRemarks] = useState('');
  // Optional admin manual metal rate override recorded on this receipt (does not alter daily rates)
  const [manualGoldRate, setManualGoldRate] = useState('');
  const [manualSilverRate, setManualSilverRate] = useState('');
  const [manualRateNote, setManualRateNote] = useState('');
  /** MANDATORY: Never auto-filled! Operator must explicitly pick Admin 01–04. */
  const [responsibleAdminId, setResponsibleAdminId] = useState('');
  /** 3rd distinct identity: Person who physically handled the payment (Father, Rishi, Jeeva, Wife). */
  const [paymentHandlerId, setPaymentHandlerId] = useState('');

  // Cancellation state
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const customerOpenInvoices = useMemo(
    () =>
      db.invoices.filter(
        (i) => i.customerId === customerId && i.status === 'issued' && i.balanceDue > 0
      ),
    [db.invoices, customerId]
  );
  const today = todayISO();
  const effectiveRates = useMemo(
    () => getEffectiveDailyRates(db.settings, today),
    [db.settings, today]
  );
  const nextReceiptNumber = useMemo(() => {
    if (!customerId) return '';
    return nextCustomerDocumentNumber(db, customerId, 'receipt')?.number ?? '';
  }, [db, customerId]);

  const query = (localSearch || globalSearch).trim().toLowerCase();
  const filtered = useMemo(() => {
    return db.receipts.filter((r) => {
      if (adminFilter !== 'ALL' && r.responsibleAdminId !== adminFilter) return false;
      if (!query) return true;
      return (
        r.receiptNumber.toLowerCase().includes(query) ||
        (r.customerName ?? '').toLowerCase().includes(query) ||
        (r.responsibleAdminName ?? '').toLowerCase().includes(query) ||
        (r.primaryInvoiceNumber ?? '').toLowerCase().includes(query)
      );
    });
  }, [db.receipts, query, adminFilter]);

  const handleOpenCreate = () => {
    setCustomerId('');
    setReceiptDate(todayISO());
    setAmountReceived(0);
    setPaymentMethod('cash');
    setSplitParts([
      { method: 'cash', amount: 0 },
      { method: 'upi', amount: 0 },
    ]);
    setSelectedInvoiceId('');
    setTransactionRef('');
    setRemarks('');
    setManualGoldRate('');
    setManualSilverRate('');
    setManualRateNote('');
    setResponsibleAdminId(''); // Strictly empty on every new receipt
    setPaymentHandlerId('');
    setCreateOpen(true);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptDate) {
      toast.error('Please select a receipt date.');
      return;
    }
    if (!responsibleAdminId) {
      toast.error('Please manually select a Responsible Administrator (Admin 01–04).');
      return;
    }
    const parsedGold =
      manualGoldRate.trim() === '' ? undefined : Number(manualGoldRate);
    const parsedSilver =
      manualSilverRate.trim() === '' ? undefined : Number(manualSilverRate);
    if (parsedGold !== undefined && (!Number.isFinite(parsedGold) || parsedGold < 0)) {
      toast.error('Manual gold rate must be a valid non-negative number.');
      return;
    }
    if (parsedSilver !== undefined && (!Number.isFinite(parsedSilver) || parsedSilver < 0)) {
      toast.error('Manual silver rate must be a valid non-negative number.');
      return;
    }
    const targetInv = db.invoices.find((i) => i.id === selectedInvoiceId);
    const allocations = targetInv
      ? [
          {
            invoiceId: targetInv.id,
            invoiceNumber: targetInv.invoiceNumber,
            allocatedAmount: Math.min(amountReceived, targetInv.balanceDue || amountReceived),
          },
        ]
      : [];

    const res = createReceipt({
      receiptDate,
      customerId,
      allocations,
      amountReceived,
      paymentMethod,
      splitPayments:
        paymentMethod === 'split'
          ? splitParts
          : [{ method: paymentMethod, amount: amountReceived, reference: transactionRef || undefined }],
      transactionRef: transactionRef || undefined,
      remarks: remarks || undefined,
      manualGoldRate: parsedGold,
      manualSilverRate: parsedSilver,
      manualRateNote: manualRateNote.trim() || undefined,
      responsibleAdminId,
      paymentHandlerId: paymentHandlerId || undefined,
    });

    if (!res.ok) {
      toast.error(res.error || 'Could not generate receipt.');
      return;
    }
    toast.success(`Generated receipt ${res.receipt?.receiptNumber} (${res.receipt?.responsibleAdminName}).`);
    setCreateOpen(false);
    if (res.receipt) setPrintReceiptId(res.receipt.id);
  };

  const handleCancelConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelId) return;
    const res = cancelReceipt(cancelId, cancelReason);
    if (!res.ok) {
      toast.error(res.error || 'Cancellation failed.');
      return;
    }
    toast.success('Receipt cancelled and reversal entry recorded. Invoice balance updated.');
    setCancelId(null);
    setCancelReason('');
  };

  const openCancel = (id: string) => {
    setCancelReason('');
    setCancelId(id);
  };

  const closeCancel = () => {
    setCancelId(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Receipts & Payments"
        description="Dedicated receipt register with mandatory four-administrator attribution (Admin 01–04), split payments, and reversal audit trail."
        actions={
          <Button variant="gold" size="sm" onClick={handleOpenCreate}>
            <Plus className="w-3.5 h-3.5" /> Generate Receipt
          </Button>
        }
      />

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-line">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search receipt #, customer, invoice #, admin..."
              className="pl-9"
            />
          </div>
          <Select value={adminFilter} onChange={(e) => setAdminFilter(e.target.value)} className="sm:w-52">
            <option value="ALL">All Responsible Admins</option>
            {db.admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.displayName}
              </option>
            ))}
          </Select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Wallet className="w-5 h-5" />}
            title="No payment receipts yet"
            description="Generate receipts against issued invoices or as customer advances. Every receipt requires manual selection of Admin 01–04."
            action={
              <Button variant="gold" size="sm" onClick={handleOpenCreate}>
                <Plus className="w-3.5 h-3.5" /> Generate Receipt
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Receipt #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Invoice Ref</th>
                  <th className="px-4 py-2.5">Method</th>
                  <th className="px-4 py-2.5">Responsible Admin</th>
                  <th className="px-4 py-2.5">Entered By</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((r) => {
                  const allocated = r.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
                  const unallocated = Math.max(0, r.amountReceived - allocated);
                  const receiptDone = r.status === 'valid' && unallocated <= 0.001 && allocated > 0;
                  return (
                  <tr
                    key={r.id}
                    className={`hover:bg-subtle/40 ${
                      r.status === 'cancelled'
                        ? 'opacity-55'
                        : receiptDone
                        ? 'bg-success-soft/25 hover:bg-success-soft/45'
                        : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 font-semibold text-brand">
                      <span className={r.status === 'cancelled' ? 'line-through decoration-danger/60' : ''}>
                        {r.receiptNumber}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{formatDateIN(r.receiptDate)}</td>
                    <td className="px-4 py-2.5 font-medium">{r.customerName}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{r.primaryInvoiceNumber || 'On Account'}</td>
                    <td className="px-4 py-2.5 uppercase text-[11px]">{r.paymentMethod.replace('_', ' ')}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone="gold">{r.responsibleAdminName}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-ink-muted">{r.createdBy}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatINR(r.amountReceived)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={r.status === 'valid' ? 'success' : 'danger'}>
                          {r.status === 'valid' ? 'Valid' : 'Reversed'}
                        </Badge>
                        {r.status === 'valid' &&
                          (r.allocations.length === 0 ? (
                            <Badge tone="gold">Advance / On-Account</Badge>
                          ) : unallocated > 0.01 ? (
                            <Badge tone="warning">
                              Part Allocated · {formatINR(unallocated, { decimals: 0 })} adv.
                            </Badge>
                          ) : (
                            <Badge tone="success">
                              <CheckCircle2 className="w-3 h-3 mr-0.5" /> Fully Allocated
                            </Badge>
                          ))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="outline" size="sm" onClick={() => setPrintReceiptId(r.id)}>
                          <Printer className="w-3.5 h-3.5" /> Print
                        </Button>
                        {r.status === 'valid' && (
                          <Button variant="ghost" size="sm" onClick={() => openCancel(r.id)} title="Reverse / Cancel">
                            <Ban className="w-3.5 h-3.5 text-danger" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Generate Receipt Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate Payment Receipt"
        subtitle="Responsible Administrator (Admin 01–04) must be selected manually and is permanently stored with this receipt."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="rounded-lg border border-gold/40 bg-gold-soft/50 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <Field label="Customer" required>
              <Select
                required
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setSelectedInvoiceId('');
                  setAmountReceived(0);
                }}
              >
                <option value="">Select customer...</option>
                {db.customers
                  .filter((c) => !c.archived)
                  .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerCode} — {c.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            {nextReceiptNumber && (
              <Field label="Next Receipt No (per customer)">
                <div className="h-9 px-3 rounded-lg border border-line bg-subtle flex items-center text-xs font-semibold tabular-nums text-ink">
                  {nextReceiptNumber}
                </div>
              </Field>
            )}
            <Field label="Receipt Date" required>
              <Input required type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} />
            </Field>
            <Field label="Link to Open Invoice (Optional)">
              <Select
                value={selectedInvoiceId}
                onChange={(e) => {
                  setSelectedInvoiceId(e.target.value);
                  if (!e.target.value) {
                    setAmountReceived(0);
                    return;
                  }
                  const inv = customerOpenInvoices.find((i) => i.id === e.target.value);
                  if (inv) setAmountReceived(inv.balanceDue);
                }}
              >
                <option value="">On-account / advance</option>
                {customerOpenInvoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} — Balance: {formatINR(inv.balanceDue)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Amount Received (₹)" required>
              <Input
                required
                type="number"
                min="0"
                step="0.01"
                value={amountReceived || ''}
                onChange={(e) => setAmountReceived(parseNumberInput(e.target.value))}
                placeholder="0"
                className="font-semibold tabular-nums"
              />
            </Field>
            <Field label="Payment Method">
              <Select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="split">Split Payment</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Transaction Ref (Optional)">
              <Input
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="UTR / Card last 4 / Cheque #"
              />
            </Field>
          </div>

          {paymentMethod === 'split' && (
            <div className="rounded-lg border border-line bg-subtle/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Split Payment Components</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSplitParts((p) => [...p, { method: 'card', amount: 0 }])}
                >
                  + Add Row
                </Button>
              </div>
              {splitParts.map((part, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <Select
                    value={part.method}
                    onChange={(e) =>
                      setSplitParts((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, method: e.target.value as SplitPaymentPart['method'] }
                            : x
                        )
                      )
                    }
                    className="h-8 text-xs w-36"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </Select>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={part.amount || ''}
                    onChange={(e) =>
                      setSplitParts((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, amount: parseNumberInput(e.target.value) } : x
                        )
                      )
                    }
                    className="h-8 text-xs tabular-nums flex-1"
                    placeholder="Amount"
                  />
                  {splitParts.length > 2 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSplitParts((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              ))}
              <div className="text-[11px] text-ink-secondary tabular-nums">
                Split Sum:{' '}
                <strong>
                  {formatINR(splitParts.reduce((s, p) => s + (p.amount || 0), 0))}
                </strong>{' '}
                / Receipt Amount: <strong>{formatINR(amountReceived)}</strong>
              </div>
            </div>
          )}

          {/* Admin manual metal rate override (optional, recorded on the receipt only) */}
          <div className="rounded-lg border border-line bg-subtle/30 p-3 space-y-2.5">
            <div className="text-xs font-semibold text-ink">
              Manual Metal Rate Override — Admin (Optional)
            </div>
            <p className="text-[11px] text-ink-muted leading-snug">
              Record a manually agreed gold/silver rate on this receipt when needed. This does not
              change today&apos;s daily rates or any existing invoice valuation.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Manual Gold Rate (₹/g)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={manualGoldRate}
                  onChange={(e) => setManualGoldRate(e.target.value)}
                  placeholder={
                    effectiveRates.goldRate > 0
                      ? `Today: ${effectiveRates.goldRate}`
                      : 'e.g., 7500'
                  }
                  className="tabular-nums"
                />
              </Field>
              <Field label="Manual Silver Rate (₹/g)">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={manualSilverRate}
                  onChange={(e) => setManualSilverRate(e.target.value)}
                  placeholder={
                    effectiveRates.silverRate > 0
                      ? `Today: ${effectiveRates.silverRate}`
                      : 'e.g., 95'
                  }
                  className="tabular-nums"
                />
              </Field>
            </div>
            <Field label="Rate Note / Reason (Optional)">
              <Input
                value={manualRateNote}
                onChange={(e) => setManualRateNote(e.target.value)}
                placeholder="e.g., Agreed rate for old gold settlement"
              />
            </Field>
          </div>

          <Field label="Remarks">
            <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} />
          </Field>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Generate Receipt</Button>
          </div>
        </form>
      </Modal>

      {/* Cancel / Reversal Modal */}
      <Modal
        open={Boolean(cancelId)}
        onClose={closeCancel}
        title="Cancel & Reverse Receipt"
        subtitle="Original financial record is preserved and a reversal entry is created."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCancelConfirm} className="space-y-3">
          <Field label="Reversal Reason" required>
            <Textarea
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Explain why this receipt is being reversed..."
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeCancel}>Close</Button>
            <Button variant="danger" type="submit">Confirm Reversal</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

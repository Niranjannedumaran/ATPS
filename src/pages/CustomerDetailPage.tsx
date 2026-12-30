import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Phone,
  MapPin,
  FileText,
  Wallet,
  MessageSquare,
  BadgeCheck,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { formatDateIN, formatDateTimeIN } from '@/lib/utils';
import { SettleOutstandingModal } from '@/components/customers/SettleOutstandingModal';
import { StarRating } from '@/components/customers/StarRating';
import {
  customerQualityTier,
  QUALITY_TIER_LABEL,
} from '@/lib/domain/customerRatings';

type TabKey = 'invoices' | 'estimates' | 'receipts' | 'notes' | 'activity';

export const CustomerDetailPage: React.FC = () => {
  const {
    db,
    selectedCustomerId,
    setActivePage,
    setBillingDraft,
    setPrintInvoiceId,
    setPrintReceiptId,
    addCustomerNote,
    rateCustomer,
    allocateAdvanceToOutstanding,
  } = useCrm();
  const toast = useToast();

  const [tab, setTab] = useState<TabKey>('invoices');
  const [noteType, setNoteType] = useState<'note' | 'follow_up' | 'call' | 'visit'>('note');
  const [noteContent, setNoteContent] = useState('');
  const [settleTarget, setSettleTarget] = useState<{ invoiceId?: string } | null>(null);
  const [confirmAdvance, setConfirmAdvance] = useState(false);

  const customer = db.customers.find((c) => c.id === selectedCustomerId);

  const invoices = useMemo(
    () => db.invoices.filter((i) => i.customerId === selectedCustomerId),
    [db.invoices, selectedCustomerId]
  );
  const estimates = useMemo(
    () => db.estimates.filter((e) => e.customerId === selectedCustomerId),
    [db.estimates, selectedCustomerId]
  );
  const receipts = useMemo(
    () => db.receipts.filter((r) => r.customerId === selectedCustomerId),
    [db.receipts, selectedCustomerId]
  );
  const notes = useMemo(
    () => db.customerNotes.filter((n) => n.customerId === selectedCustomerId),
    [db.customerNotes, selectedCustomerId]
  );
  const activities = useMemo(
    () => db.customerActivities.filter((a) => a.customerId === selectedCustomerId),
    [db.customerActivities, selectedCustomerId]
  );

  const monthlyActivity = useMemo(() => {
    const now = new Date();
    const months: { key: string; label: string }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleString('en-IN', { month: 'short' }),
      });
    }
    return months.map((m) => ({
      month: m.label,
      purchases: invoices
        .filter((i) => i.status === 'issued' && i.invoiceDate.startsWith(m.key))
        .reduce((s, i) => s + i.grandTotal, 0),
      payments: receipts
        .filter((r) => r.status === 'valid' && r.receiptDate.startsWith(m.key))
        .reduce((s, r) => s + r.amountReceived, 0),
    }));
  }, [invoices, receipts]);

  if (!customer) {
    return (
      <EmptyState
        icon={<FileText className="w-5 h-5" />}
        title="Customer not selected"
        description="Select a customer from the Customers list to inspect their complete profile."
        action={
          <Button variant="primary" size="sm" onClick={() => setActivePage('customers')}>
            Back to Customers
          </Button>
        }
      />
    );
  }

  const lifetime = invoices
    .filter((i) => i.status === 'issued')
    .reduce((s, i) => s + i.grandTotal, 0);
  const outstanding = invoices
    .filter((i) => i.status === 'issued')
    .reduce((s, i) => s + i.balanceDue, 0);
  const totalNetWeightPurchased = invoices
    .filter((i) => i.status === 'issued')
    .reduce((s, i) => s + i.totalNetWeight, 0);
  const advanceBalance = receipts
    .filter((r) => r.status === 'valid')
    .reduce((s, r) => {
      const alloc = r.allocations.reduce((a, x) => a + x.allocatedAmount, 0);
      return s + Math.max(0, r.amountReceived - alloc);
    }, 0);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    addCustomerNote(customer.id, noteType, noteContent);
    setNoteContent('');
    toast.success('Follow-up note added to customer timeline.');
  };

  const handleAdjustAdvance = () => {
    if (!confirmAdvance) {
      setConfirmAdvance(true);
      return;
    }
    const res = allocateAdvanceToOutstanding(customer.id);
    setConfirmAdvance(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not adjust advance.');
      return;
    }
    toast.success(
      `Adjusted ${formatINR(res.allocatedAmount ?? 0)} advance across ${res.invoiceCount ?? 0} invoice(s); ${formatINR(res.remainingOutstanding ?? 0)} still due.`
    );
  };

  const handleRate = (dimension: 'loyaltyStars' | 'behaviourStars', value: number) => {
    const res = rateCustomer(customer.id, { [dimension]: value });
    if (!res.ok) {
      toast.error(res.error || 'Could not save rating.');
      return;
    }
    toast.success(
      value > 0
        ? `${dimension === 'loyaltyStars' ? 'Loyalty' : 'Behaviour'} rating saved (${value}/5).`
        : 'Rating cleared.'
    );
  };

  const qualityTier = customerQualityTier(customer);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setActivePage('customers')}>
          <ArrowLeft className="w-4 h-4" /> Customers
        </Button>
      </div>

      <PageHeader
        title={`${customer.fullName} (${customer.customerCode})`}
        description={`Category: ${customer.category}${customer.ratingStatus ? ` · Status: ${customer.ratingStatus}` : ''}`}
        actions={
          <>
            {outstanding > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setSettleTarget({})}
                title="Settle outstanding balance with a full or partial audited receipt"
              >
                <BadgeCheck className="w-3.5 h-3.5" /> Settle ({formatINR(outstanding)})
              </Button>
            )}
            <Button
              variant="gold"
              size="sm"
              onClick={() => {
                setBillingDraft({ customerId: customer.id, items: [] });
                setActivePage('billing');
              }}
            >
              <Plus className="w-3.5 h-3.5" /> New Invoice for Customer
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
        <Card className="md:col-span-2">
          <CardBody className="p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-ink">
              <Phone className="w-3.5 h-3.5 text-ink-muted" />
              <span className="font-medium tabular-nums">{customer.phone}</span>
              {customer.altPhone && <span className="text-ink-muted">/ {customer.altPhone}</span>}
            </div>
            <div className="flex items-start gap-2 text-ink-secondary">
              <MapPin className="w-3.5 h-3.5 text-ink-muted mt-0.5 shrink-0" />
              <span>
                {[customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ') || '—'}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-ink-secondary">
              {customer.fathersName && <span>Father: {customer.fathersName}</span>}
              {customer.mothersName && <span>Mother: {customer.mothersName}</span>}
              {customer.gstin && <span>GSTIN: {customer.gstin}</span>}
              {customer.pan && <span>PAN: {customer.pan}</span>}
            </div>

            {/* Admin-assigned quality ratings */}
            <div className="mt-3 rounded-lg border border-line bg-subtle/40 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-muted">
                  Customer Quality Rating
                </span>
                <Badge
                  tone={
                    qualityTier === 'excellent'
                      ? 'gold'
                      : qualityTier === 'good'
                      ? 'success'
                      : qualityTier === 'poor'
                      ? 'danger'
                      : qualityTier === 'fair'
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {QUALITY_TIER_LABEL[qualityTier]}
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex items-center justify-between gap-2 rounded-md bg-surface border border-line px-2.5 py-1.5">
                  <span className="text-[11px] font-medium text-ink-secondary">Loyalty</span>
                  <StarRating
                    value={customer.loyaltyStars}
                    editable
                    size="md"
                    showValue
                    onChange={(v) => handleRate('loyaltyStars', v)}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-md bg-surface border border-line px-2.5 py-1.5">
                  <span className="text-[11px] font-medium text-ink-secondary">Behaviour</span>
                  <StarRating
                    value={customer.behaviourStars}
                    editable
                    size="md"
                    showValue
                    onChange={(v) => handleRate('behaviourStars', v)}
                  />
                </div>
              </div>
              <p className="mt-1.5 text-[10px] text-ink-muted">
                Admin-only rating for loyalty and payment behaviour. Click a lit star again to clear.
              </p>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-ink-muted">Lifetime Purchase Value</p>
            <p className="text-xl font-semibold text-ink tabular-nums mt-1">{formatINR(lifetime)}</p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {invoices.filter((i) => i.status === 'issued').length} bill(s) · {totalNetWeightPurchased.toFixed(3)} g net wt
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4">
            <p className="text-xs text-ink-muted">Outstanding / Advance</p>
            <p className={`text-xl font-semibold tabular-nums mt-1 ${outstanding > 0 ? 'text-danger' : 'text-success'}`}>
              {formatINR(outstanding)}
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Advance credit: {formatINR(advanceBalance)}
            </p>
            {advanceBalance > 0.001 && outstanding > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {confirmAdvance ? (
                  <div className="flex items-center gap-1.5">
                    <Button variant="gold" size="sm" onClick={handleAdjustAdvance}>
                      Confirm Adjust
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmAdvance(false)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" size="sm" onClick={handleAdjustAdvance}>
                    <Wallet className="w-3.5 h-3.5 text-gold" /> Adjust Advance Against Dues
                  </Button>
                )}
                <p className="text-[10px] text-ink-muted leading-snug">
                  Applies {formatINR(advanceBalance)} of unallocated advance to the oldest unpaid
                  invoices.
                </p>
              </div>
            )}
            {outstanding > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-2.5"
                onClick={() => setSettleTarget({})}
              >
                <BadgeCheck className="w-3.5 h-3.5 text-success" /> Settle Outstanding
              </Button>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Customer Purchase vs Payment Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Purchases vs Payments — Last 6 Months</CardTitle>
          <Badge tone="neutral">Real ledger data</Badge>
        </CardHeader>
        <CardBody className="h-[250px]">
          {monthlyActivity.every((m) => m.purchases === 0 && m.payments === 0) ? (
            <EmptyState
              icon={<TrendingUp className="w-5 h-5" />}
              title="No purchase or payment activity yet"
              description="Issued invoices and valid receipts for this customer will appear here by month."
            />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyActivity} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="purchases" name="Purchases" fill="#0c3b4e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="payments" name="Payments" fill="#a67c2e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardBody>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-line">
        {(
          [
            ['invoices', `Invoices & Purchases (${invoices.length})`],
            ['estimates', `Estimates (${estimates.length})`],
            ['receipts', `Receipts (${receipts.length})`],
            ['notes', `Contact Diary & Notes (${notes.length})`],
            ['activity', `Activity Timeline (${activities.length})`],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === key ? 'border-gold text-ink' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'invoices' && (
        <Card>
          {invoices.length === 0 ? (
            <EmptyState icon={<FileText className="w-5 h-5" />} title="No invoices yet" description="Issued invoices for this customer will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-2.5">Invoice #</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Items</th>
                    <th className="px-4 py-2.5 text-right">Net Wt</th>
                    <th className="px-4 py-2.5 text-right">Grand Total</th>
                    <th className="px-4 py-2.5 text-right">Balance</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-subtle/40">
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => setPrintInvoiceId(inv.id)} className="font-medium text-brand hover:underline cursor-pointer">
                          {inv.invoiceNumber}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{formatDateIN(inv.invoiceDate)}</td>
                      <td className="px-4 py-2.5 text-ink-secondary">{inv.items.map((i) => i.description).join(', ')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{inv.totalNetWeight.toFixed(3)} g</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatINR(inv.grandTotal)}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium tabular-nums ${
                          inv.balanceDue > 0 ? 'text-danger' : 'text-ink-muted'
                        }`}
                      >
                        {formatINR(inv.balanceDue)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          tone={
                            inv.status === 'cancelled'
                              ? 'danger'
                              : inv.paymentStatus === 'paid' || inv.paymentStatus === 'overpaid'
                              ? 'success'
                              : 'warning'
                          }
                        >
                          {inv.status === 'cancelled' ? 'Cancelled' : inv.paymentStatus.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {inv.status === 'issued' && inv.balanceDue > 0 && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSettleTarget({ invoiceId: inv.id })}
                          >
                            <BadgeCheck className="w-3.5 h-3.5 text-success" /> Settle
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'estimates' && (
        <Card>
          {estimates.length === 0 ? (
            <EmptyState icon={<FileText className="w-5 h-5" />} title="No estimates" description="Quotations created for this customer appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-2.5">Estimate #</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {estimates.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 font-medium">{e.estimateNumber}</td>
                      <td className="px-4 py-2.5 tabular-nums">{formatDateIN(e.estimateDate)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(e.grandTotal)}</td>
                      <td className="px-4 py-2.5"><Badge tone="gold">{e.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'receipts' && (
        <Card>
          {receipts.length === 0 ? (
            <EmptyState icon={<Wallet className="w-5 h-5" />} title="No receipts" description="Payments collected from this customer will be listed here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-2.5">Receipt #</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5">Responsible Admin</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => setPrintReceiptId(r.id)} className="font-medium text-brand hover:underline cursor-pointer">
                          {r.receiptNumber}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{formatDateIN(r.receiptDate)}</td>
                      <td className="px-4 py-2.5 uppercase">{r.paymentMethod}</td>
                      <td className="px-4 py-2.5">{r.responsibleAdminName}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatINR(r.amountReceived)}</td>
                      <td className="px-4 py-2.5"><Badge tone={r.status === 'valid' ? 'success' : 'danger'}>{r.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'notes' && (
        <Card>
          <CardHeader><CardTitle>Contact Diary &amp; Follow-Up Notes</CardTitle></CardHeader>
          <CardBody className="space-y-4">
            <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-2">
              <Select value={noteType} onChange={(e) => setNoteType(e.target.value as 'note' | 'follow_up' | 'call' | 'visit')} className="sm:w-36">
                <option value="note">Note</option>
                <option value="follow_up">Follow-up</option>
                <option value="call">Call</option>
                <option value="visit">Shop Visit</option>
              </Select>
              <Input
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Write a follow-up note or contact diary entry..."
                className="flex-1"
              />
              <Button variant="gold" type="submit">Add Note</Button>
            </form>
            {notes.length === 0 ? (
              <EmptyState icon={<MessageSquare className="w-5 h-5" />} title="No notes yet" description="Keep track of customer preferences, follow-up calls, and special orders." />
            ) : (
              <div className="divide-y divide-line">
                {notes.map((n) => (
                  <div key={n.id} className="py-3 flex justify-between gap-3 text-xs">
                    <div>
                      <Badge tone="neutral" className="mr-2 capitalize">{n.noteType.replace('_', ' ')}</Badge>
                      <span className="text-ink">{n.content}</span>
                      <div className="text-[11px] text-ink-muted mt-1">By {n.createdBy}</div>
                    </div>
                    <span className="text-[11px] text-ink-muted whitespace-nowrap tabular-nums">{formatDateTimeIN(n.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {tab === 'activity' && (
        <Card>
          <CardBody className="divide-y divide-line p-0">
            {activities.map((a) => (
              <div key={a.id} className="px-5 py-3 flex justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-ink">{a.title}</div>
                  <div className="text-ink-secondary">{a.description}</div>
                  <div className="text-[11px] text-ink-muted mt-0.5">By {a.createdBy}</div>
                </div>
                <span className="text-[11px] text-ink-muted whitespace-nowrap tabular-nums">{formatDateTimeIN(a.createdAt)}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <SettleOutstandingModal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        customerId={customer.id}
        invoiceId={settleTarget?.invoiceId}
      />
    </div>
  );
};

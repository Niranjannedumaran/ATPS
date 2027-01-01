import React, { useMemo, useState } from 'react';
import { FileText, Printer, Ban, Search, Plus, BadgeCheck, CheckCircle2 } from 'lucide-react';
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
import { formatDateIN } from '@/lib/utils';
import { SettleOutstandingModal } from '@/components/customers/SettleOutstandingModal';

export const InvoicesPage: React.FC = () => {
  const { db, globalSearch, setPrintInvoiceId, setActivePage, cancelInvoice, openCustomerDetail } = useCrm();
  const toast = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [settleTarget, setSettleTarget] = useState<{ customerId: string; invoiceId: string } | null>(
    null
  );

  const query = (localSearch || globalSearch).trim().toLowerCase();
  const filtered = useMemo(() => {
    return db.invoices.filter((inv) => {
      if (statusFilter === 'CANCELLED' && inv.status !== 'cancelled') return false;
      if (
        statusFilter === 'PAID' &&
        (inv.status === 'cancelled' ||
          (inv.paymentStatus !== 'paid' && inv.paymentStatus !== 'overpaid'))
      )
        return false;
      if (statusFilter === 'PENDING' && (inv.status === 'cancelled' || inv.balanceDue <= 0)) return false;
      if (!query) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(query) ||
        (inv.orderRef ?? '').toLowerCase().includes(query) ||
        (inv.salespersonName ?? '').toLowerCase().includes(query) ||
        (inv.responsibleAdminName ?? '').toLowerCase().includes(query) ||
        inv.customerSnapshot.fullName.toLowerCase().includes(query) ||
        inv.customerSnapshot.customerCode.toLowerCase().includes(query) ||
        inv.customerSnapshot.phone.toLowerCase().includes(query) ||
        inv.items.some((it) =>
          `${it.description} ${it.huid ?? ''} ${it.quality}`.toLowerCase().includes(query)
        )
      );
    });
  }, [db.invoices, query, statusFilter]);

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTargetId) return;
    const res = cancelInvoice(cancelTargetId, cancelReason);
    if (!res.ok) {
      toast.error(res.error || 'Could not cancel invoice.');
      return;
    }
    toast.success('Invoice cancelled. Number preserved (never reused) and stock restored.');
    setCancelTargetId(null);
    setCancelReason('');
  };

  const openCancel = (id: string) => {
    setCancelReason('');
    setCancelTargetId(id);
  };

  const closeCancel = () => {
    setCancelTargetId(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices Register"
        description="Search, print A4 GST tax invoices, track pending balances, and cancel with audit reason (no silent deletes)."
        actions={
          <Button variant="gold" size="sm" onClick={() => setActivePage('billing')}>
            <Plus className="w-3.5 h-3.5" /> New GST Invoice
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
              placeholder="Search invoice #, customer, or phone..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:w-44">
            <option value="ALL">All Invoices</option>
            <option value="PENDING">Pending Balance</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="No invoices found"
            description="Create a GST tax invoice in Sales & Billing."
            action={
              <Button variant="gold" size="sm" onClick={() => setActivePage('billing')}>
                <Plus className="w-3.5 h-3.5" /> Create Invoice
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Supply</th>
                  <th className="px-4 py-2.5 text-right">Net Wt</th>
                  <th className="px-4 py-2.5 text-right">Grand Total</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((inv) => {
                  const isCancelled = inv.status === 'cancelled';
                  const isPaid =
                    !isCancelled &&
                    (inv.paymentStatus === 'paid' || inv.paymentStatus === 'overpaid') &&
                    inv.balanceDue <= 0.001;
                  const isPartial = !isCancelled && inv.balanceDue > 0.001 && inv.paidAmount > 0;
                  return (
                  <tr
                    key={inv.id}
                    className={`hover:bg-subtle/40 ${
                      isCancelled
                        ? 'opacity-55'
                        : isPaid
                        ? 'bg-success-soft/30 hover:bg-success-soft/50'
                        : isPartial
                        ? 'bg-warning-soft/25'
                        : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 font-semibold text-brand">
                      <span className={isCancelled ? 'line-through decoration-danger/60' : ''}>
                        {inv.invoiceNumber}
                      </span>
                      {isPaid && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-success-soft px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-success align-middle">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Done
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-ink-secondary">{formatDateIN(inv.invoiceDate)}</td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => openCustomerDetail(inv.customerId)}
                        className="font-medium hover:text-gold hover:underline cursor-pointer"
                      >
                        {inv.customerSnapshot.fullName}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-ink-secondary">
                      {inv.supplyType === 'intra_state' ? 'CGST+SGST' : 'IGST'}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{inv.totalNetWeight.toFixed(3)} g</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(inv.grandTotal)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-success">{formatINR(inv.paidAmount)}</td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                        inv.balanceDue > 0 ? 'text-danger' : 'text-ink-muted'
                      }`}
                    >
                      {formatINR(inv.balanceDue)}
                    </td>
                    <td className="px-4 py-2.5">
                      {inv.status === 'cancelled' ? (
                        <Badge tone="danger">Cancelled</Badge>
                      ) : inv.paymentStatus === 'paid' ? (
                        <Badge tone="success">Paid</Badge>
                      ) : inv.paymentStatus === 'overpaid' ? (
                        <Badge tone="success">Overpaid</Badge>
                      ) : inv.paymentStatus === 'partially_paid' ? (
                        <Badge tone="warning">Partial</Badge>
                      ) : (
                        <Badge tone="neutral">Unpaid</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {inv.status === 'issued' && inv.balanceDue > 0 && (
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={() =>
                              setSettleTarget({ customerId: inv.customerId, invoiceId: inv.id })
                            }
                            title="Clear Outstanding / Settle Invoice"
                          >
                            <BadgeCheck className="w-3.5 h-3.5" /> Settle
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => setPrintInvoiceId(inv.id)}>
                          <Printer className="w-3.5 h-3.5" /> Print
                        </Button>
                        {inv.status === 'issued' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openCancel(inv.id)}
                            title="Cancel Invoice"
                          >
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

      <Modal
        open={Boolean(cancelTargetId)}
        onClose={closeCancel}
        title="Cancel Invoice (Audited)"
        subtitle="Cancelled invoices are preserved for GST audit and their number is never reused."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmCancel} className="space-y-3">
          <Field label="Cancellation Reason" required>
            <Textarea
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Enter mandatory reason for cancellation..."
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeCancel}>Close</Button>
            <Button variant="danger" type="submit">Confirm Cancel</Button>
          </div>
        </form>
      </Modal>

      <SettleOutstandingModal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        customerId={settleTarget?.customerId ?? null}
        invoiceId={settleTarget?.invoiceId}
      />
    </div>
  );
};

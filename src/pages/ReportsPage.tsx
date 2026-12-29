import React, { useMemo, useState } from 'react';
import { Download, Printer, BarChart3 } from 'lucide-react';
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
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { exportToCsv } from '@/lib/utils';

type ReportTab = 'sales' | 'metal' | 'gst' | 'admins' | 'collections' | 'outstanding';

export const ReportsPage: React.FC = () => {
  const { db } = useCrm();
  const toast = useToast();

  const [tab, setTab] = useState<ReportTab>('sales');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const filteredInvoices = useMemo(() => {
    return db.invoices.filter((i) => {
      if (i.status !== 'issued') return false;
      if (fromDate && i.invoiceDate < fromDate) return false;
      if (toDate && i.invoiceDate > toDate) return false;
      return true;
    });
  }, [db.invoices, fromDate, toDate]);

  const filteredReceipts = useMemo(() => {
    return db.receipts.filter((r) => {
      if (r.status !== 'valid') return false;
      if (fromDate && r.receiptDate < fromDate) return false;
      if (toDate && r.receiptDate > toDate) return false;
      return true;
    });
  }, [db.receipts, fromDate, toDate]);

  const hsnSummary = useMemo(() => {
    const map = new Map<
      string,
      { hsnCode: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number }
    >();
    for (const inv of filteredInvoices) {
      for (const l of inv.taxSummaryLines) {
        const key = `${l.hsnCode}::${l.gstRatePercent}`;
        const cur = map.get(key) ?? {
          hsnCode: l.hsnCode,
          rate: l.gstRatePercent,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          tax: 0,
        };
        cur.taxable += l.taxableValue;
        cur.cgst += l.cgst;
        cur.sgst += l.sgst;
        cur.igst += l.igst;
        cur.tax += l.totalTax;
        map.set(key, cur);
      }
    }
    return Array.from(map.values());
  }, [filteredInvoices]);

  const adminReport = useMemo(() => {
    return db.admins.map((a) => {
      const recs = filteredReceipts.filter((r) => r.responsibleAdminId === a.id);
      const invs = filteredInvoices.filter((i) => i.responsibleAdminId === a.id);
      let cash = 0;
      let upi = 0;
      let card = 0;
      let bank = 0;
      for (const r of recs) {
        for (const sp of r.splitPayments) {
          if (sp.method === 'cash') cash += sp.amount;
          else if (sp.method === 'upi') upi += sp.amount;
          else if (sp.method === 'card') card += sp.amount;
          else bank += sp.amount;
        }
      }
      return {
        code: a.code,
        name: a.displayName,
        receiptCount: recs.length,
        collectionTotal: recs.reduce((s, r) => s + r.amountReceived, 0),
        cash,
        upi,
        card,
        bank,
        invoiceCount: invs.length,
        salesTotal: invs.reduce((s, i) => s + i.grandTotal, 0),
      };
    });
  }, [db.admins, filteredReceipts, filteredInvoices]);

  const metalPurityReport = useMemo(() => {
    const byMetal = new Map<
      string,
      { metal: string; items: number; grossWt: number; stoneWt: number; netWt: number; value: number; making: number }
    >();
    const byPurity = new Map<string, { purity: string; items: number; netWt: number; value: number }>();
    let goldVal = 0;
    let wastageTotal = 0;
    let labourTotal = 0;
    let stoneTotal = 0;
    let otherTotal = 0;
    let discountTotal = 0;

    for (const inv of filteredInvoices) {
      goldVal += inv.totalGoldValue;
      wastageTotal += inv.totalWastage;
      labourTotal += inv.totalLabour;
      stoneTotal += inv.totalStoneCharges;
      otherTotal += inv.totalOtherCharges;
      discountTotal += inv.totalItemDiscounts + inv.invoiceDiscount;

      for (const it of inv.items) {
        const mk = it.metalType;
        const mCur = byMetal.get(mk) ?? {
          metal: mk,
          items: 0,
          grossWt: 0,
          stoneWt: 0,
          netWt: 0,
          value: 0,
          making: 0,
        };
        mCur.items += it.quantity || 1;
        mCur.grossWt += it.grossWeight || 0;
        mCur.stoneWt += it.stoneWeight || 0;
        mCur.netWt += it.computed.netWeight || 0;
        mCur.value += it.computed.lineTotal || 0;
        mCur.making += (it.computed.wastage || 0) + (it.computed.labour || 0);
        byMetal.set(mk, mCur);

        const pk = it.quality || 'Unspecified';
        const pCur = byPurity.get(pk) ?? { purity: pk, items: 0, netWt: 0, value: 0 };
        pCur.items += it.quantity || 1;
        pCur.netWt += it.computed.netWeight || 0;
        pCur.value += it.computed.lineTotal || 0;
        byPurity.set(pk, pCur);
      }
    }
    return {
      metals: Array.from(byMetal.values()),
      purities: Array.from(byPurity.values()),
      revenue: { goldVal, wastageTotal, labourTotal, stoneTotal, otherTotal, discountTotal },
    };
  }, [filteredInvoices]);

  const outstandingReport = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; billed: number; paid: number; outstanding: number; advances: number }
    >();
    for (const inv of db.invoices) {
      if (inv.status === 'cancelled') continue;
      const cur = map.get(inv.customerId) ?? {
        code: inv.customerSnapshot.customerCode,
        name: inv.customerSnapshot.fullName,
        billed: 0,
        paid: 0,
        outstanding: 0,
        advances: 0,
      };
      cur.billed += inv.grandTotal;
      cur.paid += inv.paidAmount;
      cur.outstanding += inv.balanceDue;
      map.set(inv.customerId, cur);
    }
    for (const r of db.receipts) {
      if (r.status !== 'valid') continue;
      const allocated = r.allocations.reduce((s, a) => s + a.allocatedAmount, 0);
      const unallocated = Math.max(0, r.amountReceived - allocated);
      if (unallocated <= 0) continue;
      const cur = map.get(r.customerId) ?? {
        code: r.customerCode,
        name: r.customerName,
        billed: 0,
        paid: 0,
        outstanding: 0,
        advances: 0,
      };
      cur.advances += unallocated;
      map.set(r.customerId, cur);
    }
    return Array.from(map.values()).filter((c) => c.outstanding > 0 || c.advances > 0 || c.billed > 0);
  }, [db.invoices, db.receipts]);

  const exportCurrent = () => {
    if (tab === 'sales') {
      exportToCsv(
        'apts-sales-report.csv',
        filteredInvoices.map((i) => ({
          invoiceNumber: i.invoiceNumber,
          date: i.invoiceDate,
          customer: i.customerSnapshot.fullName,
          netWeight: i.totalNetWeight,
          taxable: i.taxableSubtotal,
          tax: i.totalTax,
          grandTotal: i.grandTotal,
          paid: i.paidAmount,
          balance: i.balanceDue,
        }))
      );
    } else if (tab === 'metal') {
      exportToCsv('apts-metal-sales-report.csv', metalPurityReport.metals);
    } else if (tab === 'outstanding') {
      exportToCsv('apts-customer-outstanding-report.csv', outstandingReport);
    } else if (tab === 'gst') {
      exportToCsv('apts-gst-hsn-report.csv', hsnSummary);
    } else if (tab === 'admins') {
      exportToCsv('apts-admin-report.csv', adminReport);
    } else {
      exportToCsv(
        'apts-collections-report.csv',
        filteredReceipts.map((r) => ({
          receiptNumber: r.receiptNumber,
          date: r.receiptDate,
          customer: r.customerName,
          method: r.paymentMethod,
          amount: r.amountReceived,
          responsibleAdmin: r.responsibleAdminName,
          enteredBy: r.createdBy,
        }))
      );
    }
    toast.success('Report exported to CSV.');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Analytics"
        description="Real database-driven Sales, GST/HSN Summary, Collections, and Four-Admin comparison reports."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button variant="gold" size="sm" onClick={exportCurrent}>
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
          </>
        }
      />

      <Card>
        <div className="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['sales', 'Sales Summary'],
                ['metal', 'Metal & Purity'],
                ['gst', 'GST / HSN'],
                ['admins', '4-Admin Comparison'],
                ['collections', 'Collections'],
                ['outstanding', 'Outstanding & Advances'],
              ] as [ReportTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  tab === k ? 'bg-brand text-white' : 'bg-subtle text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 text-xs w-36" />
            <span className="text-ink-muted">to</span>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 text-xs w-36" />
          </div>
        </div>

        {tab === 'sales' && (
          <>
            {filteredInvoices.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No issued invoices in range" description="Sales metrics appear here once invoices are issued." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">Invoice #</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5 text-right">Net Wt</th>
                      <th className="px-4 py-2.5 text-right">Taxable</th>
                      <th className="px-4 py-2.5 text-right">Tax</th>
                      <th className="px-4 py-2.5 text-right">Grand Total</th>
                      <th className="px-4 py-2.5 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredInvoices.map((i) => (
                      <tr key={i.id}>
                        <td className="px-4 py-2.5 font-medium text-brand">{i.invoiceNumber}</td>
                        <td className="px-4 py-2.5 tabular-nums">{i.invoiceDate}</td>
                        <td className="px-4 py-2.5">{i.customerSnapshot.fullName}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{i.totalNetWeight.toFixed(3)} g</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(i.taxableSubtotal)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(i.totalTax)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(i.grandTotal)}</td>
                        <td className="px-4 py-2.5 text-right text-danger tabular-nums">{formatINR(i.balanceDue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'metal' && (
          <CardBody className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              {[
                ['Gold Value', metalPurityReport.revenue.goldVal],
                ['Wastage / KDM', metalPurityReport.revenue.wastageTotal],
                ['Labour / Making', metalPurityReport.revenue.labourTotal],
                ['Stone Charges', metalPurityReport.revenue.stoneTotal],
                ['Other Charges', metalPurityReport.revenue.otherTotal],
                ['Discounts', metalPurityReport.revenue.discountTotal],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="rounded-lg border border-line bg-subtle/40 p-3">
                  <div className="text-[10px] uppercase text-ink-muted">{lbl}</div>
                  <div className="font-bold tabular-nums mt-0.5">{formatINR(Number(val), { decimals: 0 })}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-line rounded-lg overflow-hidden">
                <div className="bg-subtle px-4 py-2 text-xs font-semibold">Metal-Wise Weight &amp; Sales</div>
                {metalPurityReport.metals.length === 0 ? (
                  <p className="p-4 text-xs text-ink-muted">No sales in selected range.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line text-[10px] uppercase text-ink-muted">
                      <tr>
                        <th className="px-3 py-2">Metal</th>
                        <th className="px-3 py-2 text-right">Gross Wt</th>
                        <th className="px-3 py-2 text-right">Net Wt</th>
                        <th className="px-3 py-2 text-right">Making/Wast.</th>
                        <th className="px-3 py-2 text-right">Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {metalPurityReport.metals.map((m) => (
                        <tr key={m.metal}>
                          <td className="px-3 py-2 capitalize font-semibold">{m.metal}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{m.grossWt.toFixed(3)} g</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{m.netWt.toFixed(3)} g</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatINR(m.making, { decimals: 0 })}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold">{formatINR(m.value, { decimals: 0 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="border border-line rounded-lg overflow-hidden">
                <div className="bg-subtle px-4 py-2 text-xs font-semibold">Purity-Wise Weight &amp; Sales</div>
                {metalPurityReport.purities.length === 0 ? (
                  <p className="p-4 text-xs text-ink-muted">No sales in selected range.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-line text-[10px] uppercase text-ink-muted">
                      <tr>
                        <th className="px-3 py-2">Purity / Quality</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Net Wt</th>
                        <th className="px-3 py-2 text-right">Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {metalPurityReport.purities.map((p) => (
                        <tr key={p.purity}>
                          <td className="px-3 py-2 font-semibold">{p.purity}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{p.items}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium">{p.netWt.toFixed(3)} g</td>
                          <td className="px-3 py-2 text-right tabular-nums font-bold">{formatINR(p.value, { decimals: 0 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </CardBody>
        )}

        {tab === 'outstanding' && (
          <>
            {outstandingReport.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No customer balances yet" description="Issued invoices and advance receipts will reconcile here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">Customer ID</th>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5 text-right">Total Billed</th>
                      <th className="px-4 py-2.5 text-right">Paid</th>
                      <th className="px-4 py-2.5 text-right">Advance (On-Account)</th>
                      <th className="px-4 py-2.5 text-right">Outstanding Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {outstandingReport.map((c) => (
                      <tr key={c.code}>
                        <td className="px-4 py-2.5 font-medium text-brand">{c.code}</td>
                        <td className="px-4 py-2.5 font-medium">{c.name}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(c.billed)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-success">{formatINR(c.paid)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-gold font-medium">{formatINR(c.advances)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-danger font-bold">{formatINR(c.outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'gst' && (
          <CardBody className="p-0">
            <div className="px-5 py-2.5 text-[11px] text-ink-muted bg-gold-soft/40 border-b border-line">
              For accounting &amp; GST review. Does not perform automated GSTR filing.
            </div>
            {hsnSummary.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No GST summary rows" description="Issue GST invoices to populate HSN-wise CGST, SGST, and IGST summaries." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">HSN Code</th>
                      <th className="px-4 py-2.5 text-right">GST Rate</th>
                      <th className="px-4 py-2.5 text-right">Taxable Value</th>
                      <th className="px-4 py-2.5 text-right">CGST</th>
                      <th className="px-4 py-2.5 text-right">SGST</th>
                      <th className="px-4 py-2.5 text-right">IGST</th>
                      <th className="px-4 py-2.5 text-right">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {hsnSummary.map((h) => (
                      <tr key={`${h.hsnCode}-${h.rate}`}>
                        <td className="px-4 py-2.5 font-semibold">{h.hsnCode}</td>
                        <td className="px-4 py-2.5 text-right">{h.rate}%</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(h.taxable)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(h.cgst)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(h.sgst)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(h.igst)}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(h.tax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        )}

        {tab === 'admins' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Admin</th>
                  <th className="px-4 py-2.5 text-right">Receipts</th>
                  <th className="px-4 py-2.5 text-right">Cash</th>
                  <th className="px-4 py-2.5 text-right">UPI</th>
                  <th className="px-4 py-2.5 text-right">Card</th>
                  <th className="px-4 py-2.5 text-right">Bank / Other</th>
                  <th className="px-4 py-2.5 text-right">Total Collected</th>
                  <th className="px-4 py-2.5 text-right">Attributed Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {adminReport.map((a) => (
                  <tr key={a.code}>
                    <td className="px-4 py-2.5 font-semibold">
                      {a.name} <span className="text-ink-muted font-normal">({a.code})</span>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{a.receiptCount}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.cash, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.upi, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.card, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.bank, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-success tabular-nums">
                      {formatINR(a.collectionTotal)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.salesTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'collections' && (
          <>
            {filteredReceipts.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No receipts in range" description="Generate receipts to view detailed collection reports." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">Receipt #</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5">Responsible Admin</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredReceipts.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2.5 font-medium text-brand">{r.receiptNumber}</td>
                        <td className="px-4 py-2.5 tabular-nums">{r.receiptDate}</td>
                        <td className="px-4 py-2.5">{r.customerName}</td>
                        <td className="px-4 py-2.5 uppercase">{r.paymentMethod.replace('_', ' ')}</td>
                        <td className="px-4 py-2.5"><Badge tone="gold">{r.responsibleAdminName}</Badge></td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(r.amountReceived)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

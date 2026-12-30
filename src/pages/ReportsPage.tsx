import React, { useMemo, useState } from 'react';
import { Download, Printer, BarChart3, BadgeCheck } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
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
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { receiptPaymentParts } from '@/lib/domain/payments';
import { exportToCsv } from '@/lib/utils';
import { SettleOutstandingModal } from '@/components/customers/SettleOutstandingModal';

type ReportTab = 'sales' | 'metal' | 'gst' | 'admins' | 'collections' | 'outstanding';

export const ReportsPage: React.FC = () => {
  const { db } = useCrm();
  const toast = useToast();

  const [tab, setTab] = useState<ReportTab>('sales');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [settleTarget, setSettleTarget] = useState<{ customerId: string } | null>(null);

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
        for (const sp of receiptPaymentParts(r)) {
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
      {
        customerId: string;
        code: string;
        name: string;
        billed: number;
        paid: number;
        outstanding: number;
        advances: number;
      }
    >();
    for (const inv of db.invoices) {
      if (inv.status === 'cancelled') continue;
      const cur = map.get(inv.customerId) ?? {
        customerId: inv.customerId,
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
        customerId: r.customerId,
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

  const salesChartData = useMemo(() => {
    const map = new Map<string, { date: string; sales: number; collections: number }>();
    for (const inv of filteredInvoices) {
      const cur = map.get(inv.invoiceDate) ?? {
        date: inv.invoiceDate.slice(5),
        sales: 0,
        collections: 0,
      };
      cur.sales += inv.grandTotal;
      map.set(inv.invoiceDate, cur);
    }
    for (const r of filteredReceipts) {
      const cur = map.get(r.receiptDate) ?? {
        date: r.receiptDate.slice(5),
        sales: 0,
        collections: 0,
      };
      cur.collections += r.amountReceived;
      map.set(r.receiptDate, cur);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, value]) => value);
  }, [filteredInvoices, filteredReceipts]);

  const metalChartData = useMemo(
    () =>
      metalPurityReport.metals.map((m) => ({
        name: m.metal.charAt(0).toUpperCase() + m.metal.slice(1),
        sales: m.value,
        weight: m.netWt,
      })),
    [metalPurityReport.metals]
  );

  const purityChartData = useMemo(
    () =>
      [...metalPurityReport.purities]
        .sort((a, b) => b.value - a.value)
        .slice(0, 8)
        .map((p) => ({ name: p.purity, sales: p.value, weight: p.netWt })),
    [metalPurityReport.purities]
  );

  const adminChartData = useMemo(
    () =>
      adminReport.map((a) => ({
        name: a.name,
        collections: a.collectionTotal,
        sales: a.salesTotal,
      })),
    [adminReport]
  );

  const collectionsByMethodData = useMemo(() => {
    const totals = { cash: 0, upi: 0, card: 0, bank_transfer: 0, cheque: 0, other: 0 };
    for (const r of filteredReceipts) {
      for (const sp of receiptPaymentParts(r)) {
        totals[sp.method] = (totals[sp.method] ?? 0) + sp.amount;
      }
    }
    return [
      { name: 'Cash', value: totals.cash, color: '#1b6b45' },
      { name: 'UPI', value: totals.upi, color: '#0c3b4e' },
      { name: 'Card', value: totals.card, color: '#a67c2e' },
      { name: 'Bank', value: totals.bank_transfer, color: '#1d4ed8' },
      { name: 'Cheque/Other', value: totals.cheque + totals.other, color: '#78808c' },
    ].filter((d) => d.value > 0);
  }, [filteredReceipts]);

  const outstandingChartData = useMemo(
    () =>
      outstandingReport
        .filter((c) => c.outstanding > 0)
        .sort((a, b) => b.outstanding - a.outstanding)
        .slice(0, 8)
        .map((c) => ({ name: c.code, outstanding: c.outstanding })),
    [outstandingReport]
  );

  const hsnChartData = useMemo(
    () =>
      hsnSummary.map((h) => ({
        name: `${h.hsnCode} @${h.rate}%`,
        taxable: h.taxable,
        tax: h.tax,
      })),
    [hsnSummary]
  );

  const exportCurrent = () => {
    let exported = false;
    if (tab === 'sales') {
      exported = exportToCsv(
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
      exported = exportToCsv('apts-metal-sales-report.csv', metalPurityReport.metals);
    } else if (tab === 'outstanding') {
      exported = exportToCsv('apts-customer-outstanding-report.csv', outstandingReport);
    } else if (tab === 'gst') {
      exported = exportToCsv('apts-gst-hsn-report.csv', hsnSummary);
    } else if (tab === 'admins') {
      exported = exportToCsv('apts-admin-report.csv', adminReport);
    } else {
      exported = exportToCsv(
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
    if (exported) toast.success('Report exported to CSV.');
    else toast.error('Nothing to export for the current filters.');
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
          {tab === 'outstanding' ? (
            <span className="text-[11px] text-ink-muted font-medium">
              Balances are live as of today (date range applies to sales &amp; collections only).
            </span>
          ) : (
            <div className="flex items-center gap-2 text-xs">
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8 text-xs w-36" aria-label="From date" />
              <span className="text-ink-muted">to</span>
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8 text-xs w-36" aria-label="To date" />
              {(fromDate || toDate) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          )}
        </div>

        {tab === 'sales' && (
          <>
            {filteredInvoices.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No issued invoices in range" description="Sales metrics appear here once invoices are issued." />
            ) : (
              <>
                <div className="p-4 border-b border-line">
                  <div className="text-xs font-semibold text-ink mb-2">Daily Sales &amp; Collections in Range</div>
                  <div className="h-[230px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={salesChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val: number) => formatINR(val)} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="sales" name="Sales" fill="#0c3b4e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="collections" name="Collections" fill="#a67c2e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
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
              </>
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
              <div className="border border-line rounded-lg p-3">
                <div className="text-xs font-semibold mb-2">Sales by Metal (₹)</div>
                <div className="h-[220px]">
                  {metalChartData.length === 0 ? (
                    <p className="text-xs text-ink-muted">No sales in selected range.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={metalChartData} layout="vertical" margin={{ left: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={76} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val: number) => formatINR(val)} />
                        <Bar dataKey="sales" name="Sales" fill="#0c3b4e" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
              <div className="border border-line rounded-lg p-3">
                <div className="text-xs font-semibold mb-2">Sales by Purity / Quality (₹)</div>
                <div className="h-[220px]">
                  {purityChartData.length === 0 ? (
                    <p className="text-xs text-ink-muted">No sales in selected range.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={purityChartData} layout="vertical" margin={{ left: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                        <XAxis type="number" tick={{ fontSize: 11 }} />
                        <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val: number) => formatINR(val)} />
                        <Bar dataKey="sales" name="Sales" fill="#a67c2e" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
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
              <>
                {outstandingChartData.length > 0 && (
                  <div className="p-4 border-b border-line">
                    <div className="text-xs font-semibold text-ink mb-2">Top Outstanding Balances (₹)</div>
                    <div className="h-[230px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={outstandingChartData} layout="vertical" margin={{ left: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                          <XAxis type="number" tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={82} tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(val: number) => formatINR(val)} />
                          <Bar dataKey="outstanding" name="Outstanding" fill="#b42318" radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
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
                        <th className="px-4 py-2.5 text-right">Actions</th>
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
                          <td className="px-4 py-2.5 text-right">
                            {c.outstanding > 0 && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSettleTarget({ customerId: c.customerId })}
                                title="Settle Outstanding (full or partial)"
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
              </>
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
              <>
                <div className="p-4 border-b border-line">
                  <div className="text-xs font-semibold text-ink mb-2">Taxable Value vs Tax by HSN</div>
                  <div className="h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={hsnChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val: number) => formatINR(val)} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="taxable" name="Taxable Value" fill="#0c3b4e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="tax" name="Total Tax" fill="#a67c2e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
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
              </>
            )}
          </CardBody>
        )}

        {tab === 'admins' && (
          <>
            <div className="p-4 border-b border-line">
              <div className="text-xs font-semibold text-ink mb-2">
                Admin Collections vs Attributed Sales (₹)
              </div>
              <div className="h-[230px]">
                {adminChartData.every((a) => a.collections === 0 && a.sales === 0) ? (
                  <p className="text-xs text-ink-muted">No admin activity in selected range.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={adminChartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: number) => formatINR(val)} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="collections" name="Collected" fill="#1b6b45" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="sales" name="Attributed Sales" fill="#0c3b4e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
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
          </>
        )}

        {tab === 'collections' && (
          <>
            {filteredReceipts.length === 0 ? (
              <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No receipts in range" description="Generate receipts to view detailed collection reports." />
            ) : (
              <>
                {collectionsByMethodData.length > 0 && (
                  <div className="p-4 border-b border-line grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                    <div>
                      <div className="text-xs font-semibold text-ink mb-2">
                        Collections by Payment Method (₹)
                      </div>
                      <div className="h-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={collectionsByMethodData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={48}
                              outerRadius={78}
                              paddingAngle={2}
                            >
                              {collectionsByMethodData.map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val: number) => formatINR(val)} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {collectionsByMethodData.map((m) => {
                        const total = collectionsByMethodData.reduce((s, d) => s + d.value, 0);
                        const pct = total > 0 ? Math.round((m.value / total) * 100) : 0;
                        return (
                          <div key={m.name}>
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="font-medium text-ink">{m.name}</span>
                              <span className="tabular-nums text-ink-secondary">
                                {formatINR(m.value)} · {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${pct}%`, backgroundColor: m.color }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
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
              </>
            )}
          </>
        )}
      </Card>

      <SettleOutstandingModal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        customerId={settleTarget?.customerId ?? null}
      />
    </div>
  );
};

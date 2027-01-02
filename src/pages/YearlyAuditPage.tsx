import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Download,
  History,
  Printer,
  Wallet,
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
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { currentFinancialYear, exportToCsv, formatDateIN } from '@/lib/utils';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fyFromISO(date: string): string {
  const [yStr, mStr] = date.slice(0, 10).split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return currentFinancialYear();
  const startYear = m >= 4 ? y : y - 1;
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
}

function fyStartYear(fy: string): number {
  const match = fy.match(/^(\d{2})-(\d{2})$/);
  if (!match) return new Date().getFullYear();
  const yy = Number(match[1]);
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

function fyDateRange(fy: string): { from: string; to: string; label: string } {
  const startYear = fyStartYear(fy);
  return {
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
  };
}

interface MonthRow {
  monthKey: string;
  label: string;
  invoices: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  sales: number;
  receipts: number;
  collections: number;
  expenses: number;
  netCash: number;
  outstanding: number;
}

export const YearlyAuditPage: React.FC = () => {
  const { db, setActivePage } = useCrm();
  const toast = useToast();
  const currentFy = currentFinancialYear();
  const [fy, setFy] = useState(currentFy);

  const fyOptions = useMemo(() => {
    const set = new Set<string>([currentFy, db.settings.financialYear].filter(Boolean));
    for (const inv of db.invoices) if (inv.invoiceDate) set.add(fyFromISO(inv.invoiceDate));
    for (const rec of db.receipts) if (rec.receiptDate) set.add(fyFromISO(rec.receiptDate));
    for (const exp of db.expenses) if (exp.expenseDate) set.add(fyFromISO(exp.expenseDate));
    for (const h of db.rateHistory) if (h.effectiveDate) set.add(fyFromISO(h.effectiveDate));
    return Array.from(set).sort((a, b) => fyStartYear(b) - fyStartYear(a));
  }, [currentFy, db.settings.financialYear, db.invoices, db.receipts, db.expenses, db.rateHistory]);

  const range = fyDateRange(fy);

  const fydata = useMemo(() => {
    const issuedInvoices = db.invoices.filter(
      (i) => i.status === 'issued' && i.invoiceDate >= range.from && i.invoiceDate <= range.to
    );
    const cancelledInvoices = db.invoices.filter(
      (i) => i.status === 'cancelled' && i.invoiceDate >= range.from && i.invoiceDate <= range.to
    );
    const validReceipts = db.receipts.filter(
      (r) => r.status === 'valid' && r.receiptDate >= range.from && r.receiptDate <= range.to
    );
    const cancelledReceipts = db.receipts.filter(
      (r) => r.status === 'cancelled' && r.receiptDate >= range.from && r.receiptDate <= range.to
    );
    const expenses = db.expenses.filter(
      (e) => e.expenseDate >= range.from && e.expenseDate <= range.to
    );
    const archivedDailyRates = db.rateHistory.filter(
      (h) =>
        h.effectiveDate >= range.from &&
        h.effectiveDate <= range.to &&
        h.qualityLabel.toLowerCase().startsWith('daily')
    );

    const startYear = fyStartYear(fy);
    const months: MonthRow[] = [];
    for (let i = 0; i < 12; i += 1) {
      const monthIndex = (3 + i) % 12; // financial year starts in April
      const year = monthIndex >= 3 ? startYear : startYear + 1;
      const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      months.push({
        monthKey,
        label: `${MONTH_LABELS[monthIndex]} ${String(year).slice(-2)}`,
        invoices: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        tax: 0,
        sales: 0,
        receipts: 0,
        collections: 0,
        expenses: 0,
        netCash: 0,
        outstanding: 0,
      });
    }
    const byMonth = new Map(months.map((m) => [m.monthKey, m]));
    for (const inv of issuedInvoices) {
      const row = byMonth.get(inv.invoiceDate.slice(0, 7));
      if (!row) continue;
      row.invoices += 1;
      row.taxable += inv.taxableSubtotal;
      row.cgst += inv.cgstTotal;
      row.sgst += inv.sgstTotal;
      row.igst += inv.igstTotal;
      row.tax += inv.totalTax;
      row.sales += inv.grandTotal;
      row.outstanding += inv.balanceDue;
    }
    for (const rec of validReceipts) {
      const row = byMonth.get(rec.receiptDate.slice(0, 7));
      if (!row) continue;
      row.receipts += 1;
      row.collections += rec.amountReceived;
    }
    for (const exp of expenses) {
      const row = byMonth.get(exp.expenseDate.slice(0, 7));
      if (!row) continue;
      row.expenses += exp.amount;
    }
    for (const row of months) row.netCash = row.collections - row.expenses;

    const totals = months.reduce(
      (acc, m) => ({
        invoices: acc.invoices + m.invoices,
        taxable: acc.taxable + m.taxable,
        cgst: acc.cgst + m.cgst,
        sgst: acc.sgst + m.sgst,
        igst: acc.igst + m.igst,
        tax: acc.tax + m.tax,
        sales: acc.sales + m.sales,
        receipts: acc.receipts + m.receipts,
        collections: acc.collections + m.collections,
        expenses: acc.expenses + m.expenses,
        netCash: acc.netCash + m.netCash,
        outstanding: acc.outstanding + m.outstanding,
      }),
      {
        invoices: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        tax: 0,
        sales: 0,
        receipts: 0,
        collections: 0,
        expenses: 0,
        netCash: 0,
        outstanding: 0,
      }
    );

    const adminRows = db.admins.map((a) => {
      const invs = issuedInvoices.filter((i) => i.responsibleAdminId === a.id);
      const recs = validReceipts.filter((r) => r.responsibleAdminId === a.id);
      const exps = expenses.filter((e) => e.responsibleAdminId === a.id);
      return {
        id: a.id,
        code: a.code,
        name: a.displayName,
        invoices: invs.length,
        sales: invs.reduce((s, i) => s + i.grandTotal, 0),
        receipts: recs.length,
        collections: recs.reduce((s, r) => s + r.amountReceived, 0),
        expenses: exps.reduce((s, e) => s + e.amount, 0),
      };
    });

    return {
      issuedInvoices,
      cancelledInvoices,
      validReceipts,
      cancelledReceipts,
      expenses,
      archivedDailyRates,
      months,
      totals,
      adminRows,
    };
  }, [db.invoices, db.receipts, db.expenses, db.rateHistory, db.admins, range.from, range.to, fy]);

  const handleExport = () => {
    const ok = exportToCsv(
      `apts-yearly-audit-${fy}.csv`,
      fydata.months.map((m) => ({
        financialYear: fy,
        month: m.monthKey,
        invoices: m.invoices,
        taxable: m.taxable.toFixed(2),
        cgst: m.cgst.toFixed(2),
        sgst: m.sgst.toFixed(2),
        igst: m.igst.toFixed(2),
        totalGst: m.tax.toFixed(2),
        sales: m.sales.toFixed(2),
        receipts: m.receipts,
        collections: m.collections.toFixed(2),
        expenses: m.expenses.toFixed(2),
        netCash: m.netCash.toFixed(2),
        outstanding: m.outstanding.toFixed(2),
      }))
    );
    if (ok) toast.success(`Yearly audit for ${fy} exported to CSV.`);
    else toast.error('Nothing to export for this financial year.');
  };

  const kpis = [
    { label: 'Total Sales (Issued)', value: formatINR(fydata.totals.sales), tone: 'text-brand' },
    { label: 'Total Collections', value: formatINR(fydata.totals.collections), tone: 'text-success' },
    { label: 'GST Collected', value: formatINR(fydata.totals.tax), tone: 'text-gold' },
    { label: 'Total Expenses', value: formatINR(fydata.totals.expenses), tone: 'text-danger' },
    { label: 'Net Cash Flow', value: formatINR(fydata.totals.netCash), tone: 'text-ink' },
    { label: 'Year-End Outstanding', value: formatINR(fydata.totals.outstanding), tone: 'text-danger' },
  ];

  const hasActivity =
    fydata.totals.invoices > 0 ||
    fydata.totals.receipts > 0 ||
    fydata.totals.expenses > 0 ||
    fydata.cancelledInvoices.length > 0 ||
    fydata.cancelledReceipts.length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Yearly Audit (Financial Year)"
        description={`Separate full-year audit for ${range.label} (1 Apr – 31 Mar): month-wise sales, GST, collections, expenses, admin accountability, and audit exceptions.`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button variant="gold" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-xs text-ink-secondary">
            <CalendarRange className="w-4 h-4 text-brand" />
            <span>
              Audit period: <strong className="text-ink">{formatDateIN(range.from)}</strong> to{' '}
              <strong className="text-ink">{formatDateIN(range.to)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-ink-muted">Financial Year</span>
            <Select
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              className="h-8 w-32 text-xs"
              aria-label="Financial year"
            >
              {fyOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
            <Badge tone="neutral">{fydata.months.filter((m) => m.invoices > 0 || m.receipts > 0 || m.expenses > 0).length} active months</Badge>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardBody className="p-4">
              <p className="text-xs font-medium text-ink-muted">{k.label}</p>
              <p className={`text-xl font-semibold tabular-nums mt-1 ${k.tone}`}>{k.value}</p>
            </CardBody>
          </Card>
        ))}
      </div>

      {!hasActivity ? (
        <Card>
          <EmptyState
            icon={<CalendarRange className="w-5 h-5" />}
            title={`No activity in ${range.label}`}
            description="Issued invoices, valid receipts, expenses, and audit exceptions for the selected financial year will appear here."
          />
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Month-Wise Sales, Collections &amp; Expenses (₹)</CardTitle>
              <Badge tone="neutral">{range.label}</Badge>
            </CardHeader>
            <CardBody className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fydata.months} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="sales" name="Sales" fill="#0c3b4e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collections" name="Collections" fill="#1b6b45" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses" fill="#b42318" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Monthly Audit Statement — {range.label}</CardTitle>
              <Badge tone="neutral">1 Apr – 31 Mar</Badge>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5 text-right">Invoices</th>
                    <th className="px-4 py-2.5 text-right">Taxable</th>
                    <th className="px-4 py-2.5 text-right">GST</th>
                    <th className="px-4 py-2.5 text-right">Sales</th>
                    <th className="px-4 py-2.5 text-right">Collections</th>
                    <th className="px-4 py-2.5 text-right">Expenses</th>
                    <th className="px-4 py-2.5 text-right">Net Cash</th>
                    <th className="px-4 py-2.5 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fydata.months.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-subtle/40">
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">{m.label}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{m.invoices}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(m.taxable, { decimals: 0 })}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(m.tax, { decimals: 0 })}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatINR(m.sales, { decimals: 0 })}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-success">{formatINR(m.collections, { decimals: 0 })}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-danger">{formatINR(m.expenses, { decimals: 0 })}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-medium ${m.netCash < 0 ? 'text-danger' : 'text-ink'}`}>
                        {formatINR(m.netCash, { decimals: 0 })}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-danger">{formatINR(m.outstanding, { decimals: 0 })}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-subtle/70 border-t-2 border-line font-semibold">
                  <tr>
                    <td className="px-4 py-2.5">TOTAL</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{fydata.totals.invoices}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(fydata.totals.taxable, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(fydata.totals.tax, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(fydata.totals.sales, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-success">{formatINR(fydata.totals.collections, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-danger">{formatINR(fydata.totals.expenses, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(fydata.totals.netCash, { decimals: 0 })}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-danger">{formatINR(fydata.totals.outstanding, { decimals: 0 })}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <Card>
              <CardHeader>
                <CardTitle>GST Summary — {range.label}</CardTitle>
              </CardHeader>
              <CardBody className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                  ['Taxable Value', fydata.totals.taxable],
                  ['CGST', fydata.totals.cgst],
                  ['SGST', fydata.totals.sgst],
                  ['IGST', fydata.totals.igst],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg border border-line bg-subtle/40 p-3">
                    <div className="text-[10px] uppercase text-ink-muted">{label}</div>
                    <div className="font-bold tabular-nums mt-0.5">{formatINR(Number(value), { decimals: 0 })}</div>
                  </div>
                ))}
                <div className="col-span-2 sm:col-span-4 rounded-lg border border-gold/30 bg-gold-soft/50 p-3 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink-secondary">Total GST Collected (FY)</span>
                  <span className="text-base font-bold text-gold tabular-nums">
                    {formatINR(fydata.totals.tax)}
                  </span>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Four-Admin Yearly Accountability</CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">Admin</th>
                      <th className="px-4 py-2.5 text-right">Invoices</th>
                      <th className="px-4 py-2.5 text-right">Sales</th>
                      <th className="px-4 py-2.5 text-right">Receipts</th>
                      <th className="px-4 py-2.5 text-right">Collected</th>
                      <th className="px-4 py-2.5 text-right">Expenses</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {fydata.adminRows.map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                          {a.name} <span className="text-ink-muted font-normal">({a.code})</span>
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{a.invoices}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(a.sales, { decimals: 0 })}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{a.receipts}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-success">{formatINR(a.collections, { decimals: 0 })}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-danger">{formatINR(a.expenses, { decimals: 0 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning" /> Audit Exceptions — Cancelled Documents
                </CardTitle>
                <Badge tone={fydata.cancelledInvoices.length + fydata.cancelledReceipts.length > 0 ? 'warning' : 'success'}>
                  {fydata.cancelledInvoices.length + fydata.cancelledReceipts.length} cancelled
                </Badge>
              </CardHeader>
              {fydata.cancelledInvoices.length === 0 && fydata.cancelledReceipts.length === 0 ? (
                <EmptyState
                  icon={<History className="w-5 h-5" />}
                  title="No cancelled documents in this year"
                  description="Cancelled invoices and receipts (with reasons) appear here for audit review."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                      <tr>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Document</th>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Party</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {fydata.cancelledInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-4 py-2.5"><Badge tone="danger">Invoice</Badge></td>
                          <td className="px-4 py-2.5 font-medium text-brand">{inv.invoiceNumber}</td>
                          <td className="px-4 py-2.5 tabular-nums">{formatDateIN(inv.invoiceDate)}</td>
                          <td className="px-4 py-2.5">{inv.customerSnapshot.fullName}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(inv.grandTotal, { decimals: 0 })}</td>
                          <td className="px-4 py-2.5 text-ink-muted">{inv.cancellationReason || '—'}</td>
                        </tr>
                      ))}
                      {fydata.cancelledReceipts.map((rec) => (
                        <tr key={rec.id}>
                          <td className="px-4 py-2.5"><Badge tone="danger">Receipt</Badge></td>
                          <td className="px-4 py-2.5 font-medium text-brand">{rec.receiptNumber}</td>
                          <td className="px-4 py-2.5 tabular-nums">{formatDateIN(rec.receiptDate)}</td>
                          <td className="px-4 py-2.5">{rec.customerName}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatINR(rec.amountReceived, { decimals: 0 })}</td>
                          <td className="px-4 py-2.5 text-ink-muted">{rec.cancellationReason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-ink-muted" /> Year-End Audit Notes
                </CardTitle>
              </CardHeader>
              <CardBody className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Issued invoices</span>
                  <span className="font-semibold tabular-nums">{fydata.issuedInvoices.length}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Cancelled invoices</span>
                  <span className="font-semibold tabular-nums">{fydata.cancelledInvoices.length}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Valid receipts</span>
                  <span className="font-semibold tabular-nums">{fydata.validReceipts.length}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Cancelled receipts</span>
                  <span className="font-semibold tabular-nums">{fydata.cancelledReceipts.length}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Expense entries</span>
                  <span className="font-semibold tabular-nums">{fydata.expenses.length}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Daily rates archived</span>
                  <span className="font-semibold tabular-nums">{fydata.archivedDailyRates.length}</span>
                </div>
                <div className="pt-2 border-t border-line">
                  <Button variant="outline" size="sm" className="w-full" onClick={() => setActivePage('audit')}>
                    <History className="w-3.5 h-3.5" /> Open Full Activity Audit Log
                  </Button>
                </div>
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

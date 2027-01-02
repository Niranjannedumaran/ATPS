import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  IndianRupee,
  Wallet,
  Users,
  FileText,
  FileSpreadsheet,
  AlertCircle,
  Ban,
  TrendingUp,
  Plus,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, PageHeader } from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { receiptPaymentParts } from '@/lib/domain/payments';
import { getEffectiveDailyRates } from '@/lib/domain/dailyRates';
import { formatDateIN, formatDateTimeIN, todayISO } from '@/lib/utils';

type RangeKey = '7d' | '30d' | 'month' | 'all';

export const DashboardPage: React.FC = () => {
  const { db, setActivePage, openCustomerDetail, setPrintInvoiceId } = useCrm();
  // Dashboard defaults to the monthly view; the full financial-year audit lives on its own page.
  const [range, setRange] = useState<RangeKey>('month');

  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  const dailyRates = getEffectiveDailyRates(db.settings, today);

  const metrics = useMemo(() => {
    const validInvoices = db.invoices.filter((i) => i.status === 'issued');
    const cancelledInvoices = db.invoices.filter((i) => i.status === 'cancelled');
    const validReceipts = db.receipts.filter((r) => r.status === 'valid');

    const todaySales = validInvoices
      .filter((i) => i.invoiceDate === today)
      .reduce((s, i) => s + i.grandTotal, 0);
    const todayCollections = validReceipts
      .filter((r) => r.receiptDate === today)
      .reduce((s, r) => s + r.amountReceived, 0);

    const monthSales = validInvoices
      .filter((i) => i.invoiceDate.startsWith(monthPrefix))
      .reduce((s, i) => s + i.grandTotal, 0);
    const monthCollections = validReceipts
      .filter((r) => r.receiptDate.startsWith(monthPrefix))
      .reduce((s, r) => s + r.amountReceived, 0);

    const totalOutstanding = validInvoices.reduce((s, i) => s + i.balanceDue, 0);
    const pendingEstimates = db.estimates.filter(
      (e) => e.status === 'draft' || e.status === 'sent' || e.status === 'approved'
    ).length;

    const inventoryValuation = db.products.reduce((s, p) => {
      if (p.unitCost && p.unitCost > 0) return s + p.unitCost * p.stockQuantity;
      return s;
    }, 0);

    return {
      todaySales,
      todayCollections,
      monthSales,
      monthCollections,
      totalOutstanding,
      totalCustomers: db.customers.filter((c) => !c.archived).length,
      totalInvoices: validInvoices.length,
      pendingEstimates,
      cancelledCount: cancelledInvoices.length,
      inventoryValuation,
    };
  }, [db, today, monthPrefix]);

  const paymentBreakdown = useMemo(() => {
    const totals = { cash: 0, upi: 0, card: 0, bank_transfer: 0, cheque: 0, other: 0 };
    for (const r of db.receipts) {
      if (r.status !== 'valid') continue;
      for (const sp of receiptPaymentParts(r)) {
        totals[sp.method] = (totals[sp.method] ?? 0) + sp.amount;
      }
    }
    return [
      { label: 'Cash', amount: totals.cash },
      { label: 'UPI', amount: totals.upi },
      { label: 'Card', amount: totals.card },
      { label: 'Bank', amount: totals.bank_transfer },
      { label: 'Cheque/Other', amount: totals.cheque + totals.other },
    ];
  }, [db.receipts]);

  const salesTrend = useMemo(() => {
    const cutoff = new Date();
    if (range === '7d') cutoff.setDate(cutoff.getDate() - 6);
    else if (range === '30d') cutoff.setDate(cutoff.getDate() - 29);
    else if (range === 'month') cutoff.setDate(1);
    else cutoff.setFullYear(2000);
    // Format in LOCAL time: toISOString() is UTC and shifts the cutoff back one
    // day during early-morning IST, which leaked the previous day/month in.
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(
      cutoff.getDate()
    ).padStart(2, '0')}`;

    const map = new Map<string, { date: string; sales: number; collections: number }>();
    for (const inv of db.invoices) {
      if (inv.status !== 'issued' || inv.invoiceDate < cutoffStr) continue;
      const e = map.get(inv.invoiceDate) ?? { date: inv.invoiceDate, sales: 0, collections: 0 };
      e.sales += inv.grandTotal;
      map.set(inv.invoiceDate, e);
    }
    for (const rec of db.receipts) {
      if (rec.status !== 'valid' || rec.receiptDate < cutoffStr) continue;
      const e = map.get(rec.receiptDate) ?? { date: rec.receiptDate, sales: 0, collections: 0 };
      e.collections += rec.amountReceived;
      map.set(rec.receiptDate, e);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [db.invoices, db.receipts, range]);

  const invoiceStatusData = useMemo(() => {
    let paid = 0;
    let partial = 0;
    let unpaid = 0;
    let cancelled = 0;
    for (const inv of db.invoices) {
      if (inv.status === 'cancelled') {
        cancelled += 1;
        continue;
      }
      if (inv.paymentStatus === 'paid' || inv.paymentStatus === 'overpaid') paid += 1;
      else if (inv.paymentStatus === 'partially_paid') partial += 1;
      else unpaid += 1;
    }
    return [
      { name: 'Paid', value: paid, color: '#1b6b45' },
      { name: 'Partial', value: partial, color: '#a67c2e' },
      { name: 'Unpaid', value: unpaid, color: '#b42318' },
      { name: 'Cancelled', value: cancelled, color: '#78808c' },
    ].filter((d) => d.value > 0);
  }, [db.invoices]);

  const metalSalesData = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of db.invoices) {
      if (inv.status !== 'issued') continue;
      for (const it of inv.items) {
        const key = it.metalType || 'other';
        map.set(key, (map.get(key) ?? 0) + (it.computed?.lineTotal ?? 0));
      }
    }
    return Array.from(map.entries())
      .map(([metal, amount]) => ({
        name: metal.charAt(0).toUpperCase() + metal.slice(1),
        amount,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [db.invoices]);

  const topOutstanding = useMemo(() => {
    const map = new Map<string, { name: string; code: string; amount: number }>();
    for (const inv of db.invoices) {
      if (inv.status !== 'issued' || inv.balanceDue <= 0) continue;
      const cur = map.get(inv.customerId) ?? {
        name: inv.customerSnapshot.fullName,
        code: inv.customerSnapshot.customerCode,
        amount: 0,
      };
      cur.amount += inv.balanceDue;
      map.set(inv.customerId, cur);
    }
    return Array.from(map.entries())
      .map(([customerId, value]) => ({ customerId, ...value }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [db.invoices]);

  const adminPerf = useMemo(() => {
    return db.admins.map((adm) => {
      const receipts = db.receipts.filter(
        (r) => r.status === 'valid' && r.responsibleAdminId === adm.id
      );
      const sales = db.invoices.filter(
        (i) => i.status === 'issued' && i.responsibleAdminId === adm.id
      );
      return {
        admin: adm,
        receiptCount: receipts.length,
        collectionTotal: receipts.reduce((s, r) => s + r.amountReceived, 0),
        salesTotal: sales.reduce((s, i) => s + i.grandTotal, 0),
        invoiceCount: sales.length,
      };
    });
  }, [db.admins, db.receipts, db.invoices]);

  const recentInvoices = db.invoices.slice(0, 6);
  const recentAudit = db.auditLogs.slice(0, 6);

  const kpis = [
    { label: "Today's Sales", value: formatINR(metrics.todaySales), icon: IndianRupee, tone: 'text-brand' },
    { label: "Today's Collections", value: formatINR(metrics.todayCollections), icon: Wallet, tone: 'text-success' },
    { label: 'Monthly Sales', value: formatINR(metrics.monthSales), icon: TrendingUp, tone: 'text-gold' },
    { label: 'Monthly Collections', value: formatINR(metrics.monthCollections), icon: Wallet, tone: 'text-success' },
    { label: 'Total Outstanding', value: formatINR(metrics.totalOutstanding), icon: AlertCircle, tone: 'text-danger' },
    { label: 'Active Customers', value: String(metrics.totalCustomers), icon: Users, tone: 'text-brand' },
    { label: 'Issued Invoices', value: String(metrics.totalInvoices), icon: FileText, tone: 'text-ink' },
    { label: 'Pending Estimates', value: String(metrics.pendingEstimates), icon: FileSpreadsheet, tone: 'text-warning' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${db.settings.shopName} — Operations`}
        description="Live KPIs, daily rates, sales, collections, and four-admin accountability from persisted records."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setActivePage('rates')}>
              <TrendingUp className="w-3.5 h-3.5" />
              Gold Rates
            </Button>
            <Button variant="gold" size="sm" onClick={() => setActivePage('billing')}>
              <Plus className="w-3.5 h-3.5" />
              New GST Invoice
            </Button>
          </>
        }
      />

      {/* Today's Metal Rates Strip — resets automatically each day; yesterday's price stays in history */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Today&apos;s Metal Rates
            </span>
            {dailyRates.hasRates ? (
              <>
                {dailyRates.goldRate > 0 && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <Badge tone="gold">Gold</Badge>
                    <span className="font-medium text-ink-secondary">Today&apos;s Rate</span>
                    <span className="font-bold text-ink tabular-nums">
                      {formatINR(dailyRates.goldRate, { decimals: 0 })}/g
                    </span>
                  </div>
                )}
                {dailyRates.silverRate > 0 && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <Badge tone="neutral">Silver</Badge>
                    <span className="font-medium text-ink-secondary">Today&apos;s Rate</span>
                    <span className="font-bold text-ink tabular-nums">
                      {formatINR(dailyRates.silverRate, { decimals: 0 })}/g
                    </span>
                  </div>
                )}
              </>
            ) : (
              <span className="text-xs text-ink-secondary">
                {dailyRates.expired
                  ? "Yesterday's rates were reset and saved to Rate History. Enter today's rates in Gold & Silver Rates."
                  : "No rates set for today. Enter today's rates in Gold & Silver Rates."}
              </span>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setActivePage('rates')}>
            Manage Rates <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </Card>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="hover:border-line-strong transition-colors">
              <CardBody className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink-muted truncate">{k.label}</p>
                  <p className="text-xl font-semibold text-ink tabular-nums mt-1 truncate">
                    {k.value}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-lg bg-subtle flex items-center justify-center shrink-0">
                  <Icon className={`w-4 h-4 ${k.tone}`} />
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>

      {/* Secondary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardBody className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted">Cancelled Transactions</p>
              <p className="text-lg font-semibold tabular-nums mt-0.5">{metrics.cancelledCount}</p>
            </div>
            <Ban className="w-4 h-4 text-ink-muted" />
          </CardBody>
        </Card>
        <Card>
          <CardBody className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-ink-muted">Inventory Valuation (Cost Basis)</p>
              <p className="text-lg font-semibold tabular-nums mt-0.5">
                {metrics.inventoryValuation > 0
                  ? formatINR(metrics.inventoryValuation)
                  : 'Add unit cost on products'}
              </p>
            </div>
            <Badge tone="neutral">{db.products.length} catalogue items</Badge>
          </CardBody>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Sales &amp; Collection Trend</CardTitle>
            <div className="flex items-center gap-1">
              {(['7d', '30d', 'month', 'all'] as RangeKey[]).map((rk) => (
                <button
                  key={rk}
                  type="button"
                  onClick={() => setRange(rk)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    range === rk ? 'bg-brand text-white' : 'text-ink-secondary hover:bg-subtle'
                  }`}
                >
                  {rk === '7d' ? '7D' : rk === '30d' ? '30D' : rk === 'month' ? 'Month' : 'All'}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardBody className="h-[260px]">
            {salesTrend.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" />}
                title="No sales data in selected range"
                description="Create your first invoice or payment receipt to populate live sales and collection trends."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={salesTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Area type="monotone" dataKey="sales" name="Sales" stroke="#0c3b4e" fill="#0c3b4e22" strokeWidth={2} />
                  <Area type="monotone" dataKey="collections" name="Collections" stroke="#a67c2e" fill="#a67c2e22" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Collections by Method</CardTitle>
          </CardHeader>
          <CardBody className="h-[260px]">
            {paymentBreakdown.every((p) => p.amount === 0) ? (
              <EmptyState
                icon={<Wallet className="w-5 h-5" />}
                title="No collections recorded"
                description="Generate payment receipts to view Cash, UPI, Card, and Bank breakdowns."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentBreakdown} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="label" width={75} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Bar dataKey="amount" fill="#a67c2e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Visual Analytics Row: Status, Metal Mix, Outstanding */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Invoice Payment Status</CardTitle>
          </CardHeader>
          <CardBody className="h-[250px]">
            {invoiceStatusData.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No invoices yet"
                description="Issued and cancelled invoices will be summarised here by payment status."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={invoiceStatusData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {invoiceStatusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: number) => `${val} invoice${val === 1 ? '' : 's'}`} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sales Mix by Metal</CardTitle>
          </CardHeader>
          <CardBody className="h-[250px]">
            {metalSalesData.length === 0 ? (
              <EmptyState
                icon={<IndianRupee className="w-5 h-5" />}
                title="No metal sales yet"
                description="Line item values from issued invoices populate this metal-wise breakdown."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metalSalesData} layout="vertical" margin={{ left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-line)" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={72} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatINR(val)} />
                  <Bar dataKey="amount" name="Sales" fill="#0c3b4e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Outstanding Customers</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setActivePage('reports')}>
              Reports
            </Button>
          </CardHeader>
          <CardBody className="space-y-3">
            {topOutstanding.length === 0 ? (
              <EmptyState
                icon={<AlertCircle className="w-5 h-5" />}
                title="No outstanding balances"
                description="Every issued invoice is fully settled."
              />
            ) : (
              topOutstanding.map((o) => {
                const pct = Math.max(6, Math.round((o.amount / topOutstanding[0].amount) * 100));
                return (
                  <button
                    key={o.customerId}
                    type="button"
                    onClick={() => openCustomerDetail(o.customerId)}
                    className="w-full text-left group cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-medium text-ink group-hover:text-gold truncate">
                        {o.name}{' '}
                        <span className="text-ink-muted font-normal">({o.code})</span>
                      </span>
                      <span className="font-semibold tabular-nums text-danger shrink-0">
                        {formatINR(o.amount, { decimals: 0 })}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full bg-danger/70"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </CardBody>
        </Card>
      </div>

      {/* Admin Performance + Recent Transactions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Four-Admin Accountability</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setActivePage('admins')}>
              Details
            </Button>
          </CardHeader>
          <CardBody className="space-y-3">
            {adminPerf.map(({ admin, receiptCount, collectionTotal, invoiceCount }) => (
              <div
                key={admin.id}
                className="flex items-center justify-between rounded-lg border border-line bg-subtle/40 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink truncate">{admin.displayName}</div>
                  <div className="text-[11px] text-ink-muted">
                    {admin.code} · {receiptCount} receipts · {invoiceCount} invoices
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-semibold text-success">{formatINR(collectionTotal, { decimals: 0 })}</div>
                  <div className="text-[10px] text-ink-muted">Collected</div>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Recent Invoices</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setActivePage('invoices')}>
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </CardHeader>
          {recentInvoices.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="No invoices yet"
              description="Issue your first GST tax invoice from Sales & Billing."
              action={
                <Button variant="primary" size="sm" onClick={() => setActivePage('billing')}>
                  Go to Sales &amp; Billing
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-2.5">Invoice #</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {recentInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-subtle/40">
                      <td className="px-4 py-2.5 font-medium text-brand">
                        <button
                          type="button"
                          onClick={() => setPrintInvoiceId(inv.id)}
                          className="hover:underline cursor-pointer"
                        >
                          {inv.invoiceNumber}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => openCustomerDetail(inv.customerId)}
                          className="hover:underline cursor-pointer"
                        >
                          {inv.customerSnapshot.fullName}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-ink-secondary">
                        {formatDateIN(inv.invoiceDate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        {formatINR(inv.grandTotal)}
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
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {inv.responsibleAdminName || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setActivePage('audit')}>
            Full Audit Log
          </Button>
        </CardHeader>
        <CardBody className="divide-y divide-line p-0">
          {recentAudit.map((log) => (
            <div key={log.id} className="px-5 py-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Clock className="w-3.5 h-3.5 text-ink-muted mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink">{log.summary}</p>
                  <p className="text-[11px] text-ink-muted">
                    {log.performedBy} · {log.entityType}
                  </p>
                </div>
              </div>
              <span className="text-[11px] text-ink-muted whitespace-nowrap tabular-nums">
                {formatDateTimeIN(log.createdAt)}
              </span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { Badge, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui/Primitives';
import { formatDateTimeIN } from '@/lib/utils';

export const AuditLogsPage: React.FC = () => {
  const { db } = useCrm();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.auditLogs.filter((l) => {
      if (entityFilter !== 'ALL' && l.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.entityLabel.toLowerCase().includes(q) ||
        l.performedBy.toLowerCase().includes(q)
      );
    });
  }, [db.auditLogs, search, entityFilter]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Activity & Audit Logs"
        description="Immutable trail of customer registrations, rate changes, invoices, receipts, reversals, and backup events."
      />

      <Card>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-line">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search audit summary, user, document..."
              className="pl-9"
            />
          </div>
          <Select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} className="sm:w-44">
            <option value="ALL">All Modules</option>
            <option value="invoice">Invoices</option>
            <option value="receipt">Receipts</option>
            <option value="estimate">Estimates</option>
            <option value="customer">Customers</option>
            <option value="product">Products</option>
            <option value="expense">Expenses</option>
            <option value="rate">Gold Rates</option>
            <option value="inventory">Inventory</option>
            <option value="admin">Admins</option>
            <option value="settings">Settings</option>
            <option value="backup">Backup</option>
          </Select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<History className="w-5 h-5" />} title="No matching logs" description="Try adjusting your search or filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Module</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Summary</th>
                  <th className="px-4 py-2.5">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-2.5 tabular-nums whitespace-nowrap text-ink-secondary">
                      {formatDateTimeIN(l.createdAt)}
                    </td>
                    <td className="px-4 py-2.5"><Badge tone="neutral">{l.entityType}</Badge></td>
                    <td className="px-4 py-2.5">
                      <Badge tone={l.action === 'cancel' ? 'danger' : l.action === 'create' ? 'success' : 'info'}>
                        {l.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-ink">{l.summary}</div>
                      {l.reason && <div className="text-[11px] text-danger mt-0.5">Reason: {l.reason}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{l.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};

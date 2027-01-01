import React, { useMemo, useState } from 'react';
import { ShieldCheck, Edit3 } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { ALL_PERMISSIONS } from '@/lib/db/defaults';
import { formatINR } from '@/lib/domain/money';
import { receiptPaymentParts } from '@/lib/domain/payments';
import type { AdminProfile, AdminRole, PermissionKey } from '@/types/models';

export const AdminsPage: React.FC = () => {
  const { db, updateAdminProfile, activeAdmin, switchAdmin, hasPermission } = useCrm();
  const toast = useToast();

  const [editing, setEditing] = useState<AdminProfile | null>(null);
  const [switchTarget, setSwitchTarget] = useState<AdminProfile | null>(null);
  const [switchPw, setSwitchPw] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [form, setForm] = useState<{
    displayName: string;
    username: string;
    password: string;
    email: string;
    phone: string;
    role: AdminRole;
    isActive: boolean;
    permissions: PermissionKey[];
  }>({
    displayName: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    role: 'admin',
    isActive: true,
    permissions: [],
  });

  const statsByAdmin = useMemo(() => {
    const map = new Map<
      string,
      { receipts: number; collections: number; cash: number; digital: number; sales: number; invCount: number }
    >();
    for (const a of db.admins) {
      map.set(a.id, { receipts: 0, collections: 0, cash: 0, digital: 0, sales: 0, invCount: 0 });
    }
    for (const r of db.receipts) {
      if (r.status !== 'valid') continue;
      const s = map.get(r.responsibleAdminId);
      if (!s) continue;
      s.receipts += 1;
      s.collections += r.amountReceived;
      for (const sp of receiptPaymentParts(r)) {
        if (sp.method === 'cash') s.cash += sp.amount;
        else s.digital += sp.amount;
      }
    }
    for (const i of db.invoices) {
      if (i.status !== 'issued' || !i.responsibleAdminId) continue;
      const s = map.get(i.responsibleAdminId);
      if (!s) continue;
      s.invCount += 1;
      s.sales += i.grandTotal;
    }
    return map;
  }, [db.admins, db.receipts, db.invoices]);

  const openEdit = (adm: AdminProfile) => {
    setEditing(adm);
    setForm({
      displayName: adm.displayName,
      username: adm.username,
      password: '',
      email: adm.email,
      phone: adm.phone,
      role: adm.role,
      isActive: adm.isActive,
      permissions: [...adm.permissions],
    });
  };

  const togglePerm = (perm: PermissionKey) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = await updateAdminProfile(editing.id, form);
    if (!res.ok) {
      toast.error(res.error || 'Could not update admin.');
      return;
    }
    toast.success(`Updated ${editing.code} (${form.displayName}).`);
    setEditing(null);
  };

  const handleSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!switchTarget) return;
    const res = await switchAdmin(switchTarget.id, switchPw);
    if (!res.ok) {
      setSwitchError(res.error || 'Could not switch administrator.');
      return;
    }
    toast.success(`Now operating as ${switchTarget.displayName}.`);
    setSwitchTarget(null);
    setSwitchPw('');
    setSwitchError('');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Four Administrators & Accountability"
        description="Configure Admin 01–04 display names, roles, and permissions. Review cash vs. digital collections attributed to each administrator."
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {db.admins.map((adm) => {
          const st = statsByAdmin.get(adm.id)!;
          return (
            <Card key={adm.id} className={adm.id === activeAdmin.id ? 'border-gold' : ''}>
              <CardHeader>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-gold-soft text-gold font-bold text-xs flex items-center justify-center">
                    {adm.code.slice(-2)}
                  </div>
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      {adm.displayName}
                      {adm.isOwner && <Badge tone="gold">Owner</Badge>}
                      {adm.id === activeAdmin.id && <Badge tone="brand">Active Operator</Badge>}
                    </CardTitle>
                    <p className="text-[11px] text-ink-muted">
                      {adm.code} · @{adm.username} · {adm.role.replace('_', ' ')}
                    </p>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {adm.id !== activeAdmin.id && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSwitchPw('');
                        setSwitchError('');
                        setSwitchTarget(adm);
                      }}
                    >
                      Switch
                    </Button>
                  )}
                  {hasPermission('manage_admins') && (
                    <Button variant="outline" size="sm" onClick={() => openEdit(adm)}>
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardBody className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-subtle p-2.5">
                    <div className="text-[10px] text-ink-muted uppercase">Collections</div>
                    <div className="font-bold text-success tabular-nums mt-0.5">
                      {formatINR(st.collections, { decimals: 0 })}
                    </div>
                  </div>
                  <div className="rounded-lg bg-subtle p-2.5">
                    <div className="text-[10px] text-ink-muted uppercase">Cash / Digital</div>
                    <div className="font-semibold tabular-nums mt-0.5">
                      {formatINR(st.cash, { decimals: 0 })} / {formatINR(st.digital, { decimals: 0 })}
                    </div>
                  </div>
                  <div className="rounded-lg bg-subtle p-2.5">
                    <div className="text-[10px] text-ink-muted uppercase">Receipts / Bills</div>
                    <div className="font-bold text-ink tabular-nums mt-0.5">
                      {st.receipts} / {st.invCount}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {adm.permissions.map((p) => (
                    <Badge key={p} tone="neutral">
                      {p.replace('_', ' ')}
                    </Badge>
                  ))}
                </div>
              </CardBody>
            </Card>
          );
        })}
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Configure ${editing?.code ?? ''}`}
        subtitle="Changes apply immediately across receipt attribution selectors and reports."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Display Name" required>
              <Input
                required
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
              />
            </Field>
            <Field label="Admin Login ID (Username)">
              <Input
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase() }))}
              />
            </Field>
            <Field label="Reset Login Password">
              <Input
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Leave blank to keep current password"
              />
            </Field>
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </Field>
            <Field label="Role">
              <Select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as AdminRole }))}
                disabled={editing?.isOwner}
              >
                <option value="owner">Owner</option>
                <option value="admin">Administrator</option>
                <option value="billing_operator">Billing Operator</option>
                <option value="sales_staff">Sales Staff</option>
              </Select>
            </Field>
          </div>
          <Field label="Email">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </Field>

          <div>
            <div className="text-xs font-medium text-ink-secondary mb-2 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-gold" /> Permissions
            </div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_PERMISSIONS.map((perm) => (
                <label
                  key={perm}
                  className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs cursor-pointer hover:bg-subtle"
                >
                  <input
                    type="checkbox"
                    checked={form.permissions.includes(perm)}
                    disabled={editing?.isOwner}
                    onChange={() => togglePerm(perm)}
                  />
                  <span className="capitalize">{perm.replace('_', ' ')}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="gold" type="submit">Save Profile</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(switchTarget)}
        onClose={() => {
          setSwitchTarget(null);
          setSwitchPw('');
          setSwitchError('');
        }}
        title={`Switch Operator — ${switchTarget?.displayName ?? ''}`}
        subtitle="Enter that administrator's password to continue. All actions will be attributed to them."
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleSwitch} className="space-y-3">
          <Field label={`Password for @${switchTarget?.username ?? ''}`} required>
            <Input
              required
              autoFocus
              type="password"
              value={switchPw}
              onChange={(e) => setSwitchPw(e.target.value)}
            />
          </Field>
          {switchError && <p className="text-xs text-danger">{switchError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => {
                setSwitchTarget(null);
                setSwitchPw('');
                setSwitchError('');
              }}
            >
              Cancel
            </Button>
            <Button variant="gold" type="submit">Switch Operator</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

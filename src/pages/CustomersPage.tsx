import React, { useMemo, useState } from 'react';
import { Plus, Search, Download, User, Archive, RotateCcw, Eye, BadgeCheck, Star, CheckCircle2 } from 'lucide-react';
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
import { INDIAN_STATES, isValidGSTIN, isValidPAN } from '@/lib/domain/gst';
import { formatINR } from '@/lib/domain/money';
import { exportToCsv, formatDateIN } from '@/lib/utils';
import { SettleOutstandingModal } from '@/components/customers/SettleOutstandingModal';
import { StarRating } from '@/components/customers/StarRating';
import {
  customerQualityRank,
  customerQualityTier,
  QUALITY_TIER_LABEL,
} from '@/lib/domain/customerRatings';
import type { Customer, CustomerCategory } from '@/types/models';

const CATEGORIES: CustomerCategory[] = ['Regular', 'New', 'Premium', 'Wholesale', 'Business', 'Inactive'];

type SortKey = 'recent' | 'name' | 'outstanding' | 'lifetime' | 'quality';
type QualityFilter = 'ALL' | 'rated' | 'unrated' | 'top' | 'good' | 'watch';

export const CustomersPage: React.FC = () => {
  const { db, globalSearch, addCustomer, updateCustomer, archiveCustomer, openCustomerDetail } = useCrm();
  const toast = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [settleCustomerId, setSettleCustomerId] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    gender: '' as '' | 'Male' | 'Female' | 'Other',
    fathersName: '',
    mothersName: '',
    phone: '',
    altPhone: '',
    email: '',
    address: '',
    city: 'Tirupattur',
    state: 'Tamil Nadu',
    stateCode: '33',
    pincode: '635601',
    gstin: '',
    pan: '',
    category: 'Regular' as CustomerCategory,
    ratingStatus: 'Good',
    loyaltyStars: 0,
    behaviourStars: 0,
    notes: '',
  });

  const customerStats = useMemo(() => {
    const map = new Map<string, { lifetime: number; outstanding: number; count: number }>();
    for (const inv of db.invoices) {
      if (inv.status === 'cancelled') continue;
      const cur = map.get(inv.customerId) ?? { lifetime: 0, outstanding: 0, count: 0 };
      cur.lifetime += inv.grandTotal;
      cur.outstanding += inv.balanceDue;
      cur.count += 1;
      map.set(inv.customerId, cur);
    }
    return map;
  }, [db.invoices]);

  const query = (localSearch || globalSearch).trim().toLowerCase();
  const filtered = useMemo(() => {
    const matchesQuality = (c: Customer): boolean => {
      const tier = customerQualityTier(c);
      switch (qualityFilter) {
        case 'rated':
          return tier !== 'unrated';
        case 'unrated':
          return tier === 'unrated';
        case 'top':
          return tier === 'excellent';
        case 'good':
          return tier === 'good' || tier === 'excellent';
        case 'watch':
          return tier === 'poor' || tier === 'fair';
        default:
          return true;
      }
    };

    const list = db.customers.filter((c) => {
      if (!showArchived && c.archived) return false;
      if (showArchived && !c.archived) return false;
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (!matchesQuality(c)) return false;
      if (!query) return true;
      return (
        c.fullName.toLowerCase().includes(query) ||
        c.phone.toLowerCase().includes(query) ||
        c.customerCode.toLowerCase().includes(query) ||
        (c.altPhone ?? '').toLowerCase().includes(query) ||
        (c.fathersName ?? '').toLowerCase().includes(query) ||
        (c.mothersName ?? '').toLowerCase().includes(query) ||
        (c.address ?? '').toLowerCase().includes(query) ||
        (c.email ?? '').toLowerCase().includes(query) ||
        (c.gstin ?? '').toLowerCase().includes(query) ||
        (c.pan ?? '').toLowerCase().includes(query) ||
        (c.city ?? '').toLowerCase().includes(query)
      );
    });

    const stats = customerStats;
    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.fullName.localeCompare(b.fullName);
        case 'outstanding':
          return (stats.get(b.id)?.outstanding ?? 0) - (stats.get(a.id)?.outstanding ?? 0);
        case 'lifetime':
          return (stats.get(b.id)?.lifetime ?? 0) - (stats.get(a.id)?.lifetime ?? 0);
        case 'quality':
          return customerQualityRank(b) - customerQualityRank(a);
        case 'recent':
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
    return sorted;
  }, [db.customers, query, catFilter, qualityFilter, sortKey, showArchived, customerStats]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      fullName: '',
      gender: '',
      fathersName: '',
      mothersName: '',
      phone: '',
      altPhone: '',
      email: '',
      address: '',
      city: db.settings.city || 'Tirupattur',
      state: db.settings.state || 'Tamil Nadu',
      stateCode: db.settings.stateCode || '33',
      pincode: db.settings.pincode || '',
      gstin: '',
      pan: '',
      category: 'Regular',
      ratingStatus: 'Good',
      loyaltyStars: 0,
      behaviourStars: 0,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      fullName: c.fullName,
      gender: c.gender ?? '',
      fathersName: c.fathersName ?? '',
      mothersName: c.mothersName ?? '',
      phone: c.phone,
      altPhone: c.altPhone ?? '',
      email: c.email ?? '',
      address: c.address ?? '',
      city: c.city ?? '',
      state: c.state ?? 'Tamil Nadu',
      stateCode: c.stateCode ?? '33',
      pincode: c.pincode ?? '',
      gstin: c.gstin ?? '',
      pan: c.pan ?? '',
      category: c.category,
      ratingStatus: c.ratingStatus ?? '',
      loyaltyStars: c.loyaltyStars ?? 0,
      behaviourStars: c.behaviourStars ?? 0,
      notes: c.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.gstin && !isValidGSTIN(form.gstin)) {
      toast.error('Invalid GSTIN format.');
      return;
    }
    if (form.pan && !isValidPAN(form.pan)) {
      toast.error('Invalid PAN format (expected e.g., ABCDE1234F).');
      return;
    }
    const payload = {
      ...form,
      gender: form.gender || undefined,
      gstin: form.gstin.trim().toUpperCase() || undefined,
      pan: form.pan.trim().toUpperCase() || undefined,
    };
    if (editing) {
      const res = updateCustomer(editing.id, payload);
      if (!res.ok) {
        toast.error(res.error || 'Update failed.');
        return;
      }
      toast.success('Customer profile updated.');
    } else {
      const res = addCustomer(payload);
      if (!res.ok) {
        toast.error(res.error || 'Could not add customer.');
        return;
      }
      toast.success(res.duplicateWarning ? `Customer added. ${res.duplicateWarning}` : 'Customer registered successfully.');
    }
    setModalOpen(false);
  };

  const handleExport = () => {
    const exported = exportToCsv(
      `apts-customers-${new Date().toISOString().slice(0, 10)}.csv`,
      filtered.map((c) => ({
        customerCode: c.customerCode,
        fullName: c.fullName,
        phone: c.phone,
        fathersName: c.fathersName ?? '',
        category: c.category,
        qualityTier: QUALITY_TIER_LABEL[customerQualityTier(c)],
        loyaltyStars: c.loyaltyStars ?? 0,
        behaviourStars: c.behaviourStars ?? 0,
        city: c.city ?? '',
        gstin: c.gstin ?? '',
        pan: c.pan ?? '',
        lifetimeValue: customerStats.get(c.id)?.lifetime ?? 0,
        outstanding: customerStats.get(c.id)?.outstanding ?? 0,
      }))
    );
    if (exported) toast.success('Exported customer list to CSV.');
    else toast.error('No customers to export.');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers & Contact Diary"
        description="Manage customer registrations, legacy family references, GSTIN/PAN details, and lifetime purchase history."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={filtered.length === 0}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button variant="gold" size="sm" onClick={openCreate}>
              <Plus className="w-3.5 h-3.5" />
              Register Customer
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 border-b border-line">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search by name, phone, or #CU ID..."
              className="pl-9"
            />
          </div>
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="sm:w-40">
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select
            value={qualityFilter}
            onChange={(e) => setQualityFilter(e.target.value as QualityFilter)}
            className="sm:w-44"
            title="Filter by admin quality rating"
          >
            <option value="ALL">All Quality Ratings</option>
            <option value="top">VIP / Excellent (4.5+)</option>
            <option value="good">Good &amp; VIP (3.5+)</option>
            <option value="watch">Average / Needs Attention</option>
            <option value="rated">Rated Only</option>
            <option value="unrated">Unrated Only</option>
          </Select>
          <Select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="sm:w-44"
            title="Sort customers"
          >
            <option value="recent">Sort: Newest First</option>
            <option value="name">Sort: Name A–Z</option>
            <option value="quality">Sort: Quality Stars</option>
            <option value="lifetime">Sort: Lifetime Spend</option>
            <option value="outstanding">Sort: Outstanding</option>
          </Select>
          <Button
            variant={showArchived ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setShowArchived((s) => !s)}
          >
            <Archive className="w-3.5 h-3.5" />
            {showArchived ? 'Showing Archived' : 'Active Only'}
          </Button>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<User className="w-5 h-5" />}
            title="No customers found"
            description="Register your first customer to start creating estimates, invoices, and payment receipts."
            action={
              <Button variant="gold" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" /> Register Customer
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Customer ID</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Phone</th>
                  <th className="px-4 py-2.5">Father’s Name</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Quality Rating</th>
                  <th className="px-4 py-2.5 text-right">Lifetime Spend</th>
                  <th className="px-4 py-2.5 text-right">Outstanding</th>
                  <th className="px-4 py-2.5">Registered</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((c) => {
                  const st = customerStats.get(c.id) ?? { lifetime: 0, outstanding: 0, count: 0 };
                  const isSettled = st.count > 0 && st.outstanding <= 0.001;
                  return (
                    <tr
                      key={c.id}
                      className={`hover:bg-subtle/40 ${
                        c.archived ? 'opacity-50' : isSettled ? 'bg-success-soft/20 hover:bg-success-soft/40' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium text-brand tabular-nums">
                        {c.customerCode}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => openCustomerDetail(c.id)}
                          className="font-medium text-ink hover:text-gold hover:underline cursor-pointer text-left"
                        >
                          {c.fullName}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-ink-secondary">{c.phone}</td>
                      <td className="px-4 py-2.5 text-ink-secondary">{c.fathersName || '—'}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={c.category === 'Premium' ? 'gold' : 'neutral'}>{c.category}</Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <div
                          className="flex flex-col gap-0.5"
                          title={`Loyalty: ${c.loyaltyStars ?? 0}/5 · Behaviour: ${c.behaviourStars ?? 0}/5 · ${QUALITY_TIER_LABEL[customerQualityTier(c)]}`}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-400" />
                            <StarRating value={c.loyaltyStars} size="xs" />
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-2.5 h-2.5 text-sky-600 fill-sky-400" />
                            <StarRating value={c.behaviourStars} size="xs" />
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        {formatINR(st.lifetime, { decimals: 0 })}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className={st.outstanding > 0 ? 'text-danger' : 'text-success'}>
                            {formatINR(st.outstanding, { decimals: 0 })}
                          </span>
                          {isSettled && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-success-soft px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-success">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Settled
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-ink-muted">
                        {formatDateIN(c.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => openCustomerDetail(c.id)} title="View Profile">
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                            Edit
                          </Button>
                          {st.outstanding > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSettleCustomerId(c.id)}
                              title="Settle Outstanding (full or partial)"
                            >
                              <BadgeCheck className="w-3.5 h-3.5 text-success" />
                              Settle
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => archiveCustomer(c.id, !c.archived)}
                            title={c.archived ? 'Restore' : 'Archive'}
                          >
                            {c.archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          </Button>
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Customer (${editing.customerCode})` : 'Register New Customer'}
        subtitle="Fields preserve legacy Contact Diary details plus GSTIN/PAN compliance fields."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Full Name" required>
              <Input
                required
                value={form.fullName}
                onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                placeholder="e.g., Rishi S"
              />
            </Field>
            <Field label="Phone Number" required>
              <Input
                required
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="10-digit mobile number"
              />
            </Field>
            <Field label="Father's Name">
              <Input
                value={form.fathersName}
                onChange={(e) => setForm((f) => ({ ...f, fathersName: e.target.value }))}
              />
            </Field>
            <Field label="Mother's Name">
              <Input
                value={form.mothersName}
                onChange={(e) => setForm((f) => ({ ...f, mothersName: e.target.value }))}
              />
            </Field>
            <Field label="Gender">
              <Select
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value as '' | 'Male' | 'Female' | 'Other' }))}
              >
                <option value="">Not specified</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </Select>
            </Field>
            <Field label="Alternative Phone">
              <Input
                value={form.altPhone}
                onChange={(e) => setForm((f) => ({ ...f, altPhone: e.target.value }))}
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </Field>
            <Field label="Customer Category">
              <Select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="City">
              <Input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
            </Field>
            <Field label="State">
              <Select
                value={form.stateCode}
                onChange={(e) => {
                  const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                  setForm((f) => ({ ...f, stateCode: e.target.value, state: st?.name ?? f.state }));
                }}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="PIN Code">
              <Input
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
              />
            </Field>
            <Field label="Diary Rating / Status">
              <Select
                value={form.ratingStatus}
                onChange={(e) => setForm((f) => ({ ...f, ratingStatus: e.target.value }))}
              >
                <option value="Excellent">Excellent</option>
                <option value="Good">Good</option>
                <option value="Normal">Normal</option>
              </Select>
            </Field>
            <Field
              label="Loyalty Stars"
              hint="Repeat business & long-term trust. Click the lit star again to clear."
            >
              <div className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3">
                <StarRating
                  value={form.loyaltyStars}
                  editable
                  size="md"
                  showValue
                  onChange={(v) => setForm((f) => ({ ...f, loyaltyStars: v }))}
                />
              </div>
            </Field>
            <Field
              label="Behaviour Stars"
              hint="Conduct, cooperation & payment discipline."
            >
              <div className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-3">
                <StarRating
                  value={form.behaviourStars}
                  editable
                  size="md"
                  showValue
                  onChange={(v) => setForm((f) => ({ ...f, behaviourStars: v }))}
                />
              </div>
            </Field>
            <Field label="GSTIN (Optional)">
              <Input
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                placeholder="33ABCDE1234F1Z5"
              />
            </Field>
            <Field label="PAN (Optional)">
              <Input
                value={form.pan}
                onChange={(e) => setForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))}
                placeholder="ABCDE1234F"
              />
            </Field>
          </div>
          <Field label="Address">
            <Textarea
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              rows={2}
            />
          </Field>
          <Field label="Notes">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="gold" type="submit">
              {editing ? 'Save Changes' : 'Register Customer'}
            </Button>
          </div>
        </form>
      </Modal>

      <SettleOutstandingModal
        open={Boolean(settleCustomerId)}
        onClose={() => setSettleCustomerId(null)}
        customerId={settleCustomerId}
      />
    </div>
  );
};

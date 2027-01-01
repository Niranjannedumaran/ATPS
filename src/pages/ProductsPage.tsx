import React, { useMemo, useState } from 'react';
import { Plus, Search, Gem, ArrowRightCircle } from 'lucide-react';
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
import { DEFAULT_PRODUCT_CATEGORIES } from '@/lib/db/defaults';
import { ALL_PURITY_PRESETS, COIN_WEIGHT_PRESETS } from '@/lib/domain/purity';
import type { MetalType } from '@/lib/domain/valuation';
import type { Product } from '@/types/models';
import { formatINR } from '@/lib/domain/money';
import { parseNumberInput } from '@/lib/utils';

const PRODUCT_TYPES = ['Normal', 'GOD', 'Casting', 'Antique', 'Stone', 'Stud', 'Coin', 'Custom'];

export const ProductsPage: React.FC = () => {
  const { db, globalSearch, addProduct, updateProduct, moveProductToEstimate } = useCrm();
  const toast = useToast();

  const [localSearch, setLocalSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const [form, setForm] = useState({
    name: '',
    category: 'Chains',
    productType: 'Normal',
    metalType: 'gold' as MetalType,
    quality: '22K / 916',
    purityPercent: 91.6,
    hsnCode: '7113',
    defaultGrossWeight: 0,
    defaultStoneWeight: 0,
    huid: '',
    designNumber: '',
    sku: '',
    barcode: '',
    serialNumber: '',
    batchNumber: '',
    stoneOrigin: '' as '' | 'natural' | 'lab_grown',
    caratWeight: 0,
    stoneColor: '',
    stoneClarity: '',
    certificateNo: '',
    supplier: '',
    stockQuantity: 1,
    location: 'Counter A',
    unitCost: 0,
    description: '',
    notes: '',
  });

  const query = (localSearch || globalSearch).trim().toLowerCase();
  const filtered = useMemo(() => {
    return db.products.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (!query) return true;
      const haystack = [
        p.name,
        p.productCode,
        p.category,
        p.productType,
        p.metalType,
        p.quality,
        p.hsnCode,
        p.huid,
        p.sku,
        p.barcode,
        p.designNumber,
        p.serialNumber,
        p.batchNumber,
        p.supplier,
        p.certificateNo,
        p.description,
        p.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return query.split(/\s+/).filter(Boolean).every((t) => haystack.includes(t));
    });
  }, [db.products, query, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'Chains',
      productType: 'Normal',
      metalType: 'gold',
      quality: '22K / 916',
      purityPercent: 91.6,
      hsnCode: '7113',
      defaultGrossWeight: 0,
      defaultStoneWeight: 0,
      huid: '',
      designNumber: '',
      sku: '',
      barcode: '',
      serialNumber: '',
      batchNumber: '',
      stoneOrigin: '',
      caratWeight: 0,
      stoneColor: '',
      stoneClarity: '',
      certificateNo: '',
      supplier: '',
      stockQuantity: 1,
      location: 'Counter A',
      unitCost: 0,
      description: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      category: p.category,
      productType: p.productType ?? 'Normal',
      metalType: p.metalType,
      quality: p.quality,
      purityPercent: p.purityPercent,
      hsnCode: p.hsnCode,
      defaultGrossWeight: p.defaultGrossWeight,
      defaultStoneWeight: p.defaultStoneWeight,
      huid: p.huid ?? '',
      designNumber: p.designNumber ?? '',
      sku: p.sku ?? '',
      barcode: p.barcode ?? '',
      serialNumber: p.serialNumber ?? '',
      batchNumber: p.batchNumber ?? '',
      stoneOrigin: p.stoneOrigin ?? '',
      caratWeight: p.caratWeight ?? 0,
      stoneColor: p.stoneColor ?? '',
      stoneClarity: p.stoneClarity ?? '',
      certificateNo: p.certificateNo ?? '',
      supplier: p.supplier ?? '',
      stockQuantity: p.stockQuantity,
      location: p.location ?? '',
      unitCost: p.unitCost ?? 0,
      description: p.description ?? '',
      notes: p.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.defaultStoneWeight > form.defaultGrossWeight) {
      toast.error('Stone weight cannot exceed gross weight.');
      return;
    }
    if (editing) {
      const res = updateProduct(editing.id, form);
      if (!res.ok) {
        toast.error(res.error || 'Failed to update product.');
        return;
      }
      toast.success('Product updated.');
    } else {
      const res = addProduct(form);
      if (!res.ok) {
        toast.error(res.error || 'Failed to add product.');
        return;
      }
      toast.success(`Added ${res.product?.productCode} ${res.product?.name} to catalogue.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Products & Jewellery Catalogue"
        description="Manage jewellery items, HUID traceability, default weights, purity, and stock status. Send items directly to Estimate."
        actions={
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" /> Add Product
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
              placeholder="Search by product name, #PR ID, HUID..."
              className="pl-9"
            />
          </div>
          <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="sm:w-48">
            <option value="ALL">All Categories</option>
            {DEFAULT_PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Gem className="w-5 h-5" />}
            title="No jewellery products yet"
            description="Add catalogue items for quick selection and stock tracking, or enter custom jewellery manually during billing."
            action={
              <Button variant="gold" size="sm" onClick={openCreate}>
                <Plus className="w-3.5 h-3.5" /> Add First Product
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Product ID</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Category / Type</th>
                  <th className="px-4 py-2.5">Metal &amp; Quality</th>
                  <th className="px-4 py-2.5 text-right">Net Wt</th>
                  <th className="px-4 py-2.5">HUID</th>
                  <th className="px-4 py-2.5 text-right">Stock Qty</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-2.5 font-medium text-brand tabular-nums">{p.productCode}</td>
                    <td className="px-4 py-2.5 font-medium text-ink">{p.name}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">
                      {p.category} {p.productType ? `· ${p.productType}` : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone="gold">
                        {p.metalType.toUpperCase()} · {p.quality}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {p.defaultNetWeight.toFixed(3)} g
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-ink-secondary">
                      {p.huid || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {p.stockQuantity}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        tone={
                          p.stockStatus === 'in_stock'
                            ? 'success'
                            : p.stockStatus === 'low_stock'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {p.stockStatus.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            moveProductToEstimate(p);
                            toast.info(`Added ${p.name} to Estimate builder.`);
                          }}
                          title="Move to Estimate"
                        >
                          <ArrowRightCircle className="w-3.5 h-3.5 text-gold" />
                          Estimate
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>
                          Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Product (${editing.productCode})` : 'Add Jewellery Product'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Product Name" required>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g., G_Chain_M"
              />
            </Field>
            <Field label="Category">
              <Select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {DEFAULT_PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Design / Style Type">
              <Select
                value={form.productType}
                onChange={(e) => setForm((f) => ({ ...f, productType: e.target.value }))}
              >
                {PRODUCT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Metal Type">
              <Select
                value={form.metalType}
                onChange={(e) => setForm((f) => ({ ...f, metalType: e.target.value as MetalType }))}
              >
                <option value="gold">Gold</option>
                <option value="silver">Silver</option>
                <option value="platinum">Platinum</option>
                <option value="diamond">Diamond</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Quality / Purity Label">
              <Input
                list="product-purity-presets"
                value={form.quality}
                onChange={(e) => setForm((f) => ({ ...f, quality: e.target.value }))}
                placeholder="e.g., 22K / 916, 999, 925, or 906"
              />
              <datalist id="product-purity-presets">
                {ALL_PURITY_PRESETS.map((p) => (
                  <option key={`${p.metal}-${p.label}`} value={p.label} />
                ))}
              </datalist>
            </Field>
            <Field label="Purity %">
              <Input
                type="number"
                step="0.01"
                placeholder="e.g., 91.6"
                value={form.purityPercent === 0 ? '' : form.purityPercent}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    purityPercent: parseNumberInput(e.target.value),
                  }))
                }
              />
            </Field>
            <Field label="HSN Code">
              <Input
                value={form.hsnCode}
                onChange={(e) => setForm((f) => ({ ...f, hsnCode: e.target.value }))}
              />
            </Field>
            <Field label="HUID (Optional)">
              <Input
                value={form.huid}
                onChange={(e) => setForm((f) => ({ ...f, huid: e.target.value.toUpperCase() }))}
                placeholder="6-char Hallmark ID"
              />
            </Field>
            <Field label="Default Gross Weight (g)">
              <Input
                type="number"
                step="0.001"
                min="0"
                placeholder="0"
                value={form.defaultGrossWeight === 0 ? '' : form.defaultGrossWeight}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    defaultGrossWeight: parseNumberInput(e.target.value),
                  }))
                }
              />
              <div className="flex flex-wrap gap-1 pt-1">
                {COIN_WEIGHT_PRESETS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, defaultGrossWeight: w }))}
                    className="px-1.5 py-0.5 rounded border border-line bg-subtle text-[10px] tabular-nums hover:border-gold cursor-pointer"
                  >
                    {w}g
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Default Stone Weight (g)">
              <Input
                type="number"
                step="0.001"
                min="0"
                placeholder="0"
                value={form.defaultStoneWeight === 0 ? '' : form.defaultStoneWeight}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    defaultStoneWeight: parseNumberInput(e.target.value),
                  }))
                }
              />
            </Field>
            <Field
              label="Opening / Current Stock Qty"
              hint={editing ? 'Use Inventory Ledger to adjust stock.' : undefined}
            >
              <Input
                type="number"
                min="0"
                placeholder="0"
                value={form.stockQuantity === 0 ? '' : form.stockQuantity}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    stockQuantity: parseNumberInput(e.target.value),
                  }))
                }
                disabled={Boolean(editing)}
              />
            </Field>
            <Field
              label="Unit Cost (Optional, INR)"
              hint={`Used for inventory valuation (${formatINR(form.unitCost * form.stockQuantity, { decimals: 0 })})`}
            >
              <Input
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={form.unitCost === 0 ? '' : form.unitCost}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    unitCost: parseNumberInput(e.target.value),
                  }))
                }
              />
            </Field>
            <Field label="Supplier">
              <Input
                list="product-supplier-suggestions"
                value={form.supplier}
                onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
              />
              <datalist id="product-supplier-suggestions">
                {Array.from(new Set(db.products.map((p) => (p.supplier ?? '').trim()).filter(Boolean))).map(
                  (s) => (
                    <option key={s} value={s} />
                  )
                )}
              </datalist>
            </Field>
            <Field label="Counter / Location">
              <Input
                list="product-location-suggestions"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              />
              <datalist id="product-location-suggestions">
                {Array.from(new Set(db.products.map((p) => (p.location ?? '').trim()).filter(Boolean))).map(
                  (loc) => (
                    <option key={loc} value={loc} />
                  )
                )}
              </datalist>
            </Field>
          </div>
          <details className="rounded-lg border border-line bg-subtle/30 p-3">
            <summary className="text-xs font-semibold text-ink cursor-pointer select-none">
              Advanced Identifiers &amp; Diamond / Gemstone Details (Optional)
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
              <Field label="Design Number">
                <Input
                  value={form.designNumber}
                  onChange={(e) => setForm((f) => ({ ...f, designNumber: e.target.value }))}
                />
              </Field>
              <Field label="SKU (Global Code)">
                <Input
                  value={form.sku}
                  onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                />
              </Field>
              <Field label="Barcode">
                <Input
                  value={form.barcode}
                  onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                />
              </Field>
              <Field label="Serial No">
                <Input
                  value={form.serialNumber}
                  onChange={(e) => setForm((f) => ({ ...f, serialNumber: e.target.value }))}
                />
              </Field>
              <Field label="Batch No">
                <Input
                  value={form.batchNumber}
                  onChange={(e) => setForm((f) => ({ ...f, batchNumber: e.target.value }))}
                />
              </Field>
              <Field label="Stone Origin">
                <Select
                  value={form.stoneOrigin}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, stoneOrigin: e.target.value as '' | 'natural' | 'lab_grown' }))
                  }
                >
                  <option value="">Not applicable</option>
                  <option value="natural">Natural</option>
                  <option value="lab_grown">Lab-grown</option>
                </Select>
              </Field>
              <Field label="Carat Weight (ct)">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={form.caratWeight === 0 ? '' : form.caratWeight}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, caratWeight: parseNumberInput(e.target.value) }))
                  }
                />
              </Field>
              <Field label="Color">
                <Input
                  value={form.stoneColor}
                  onChange={(e) => setForm((f) => ({ ...f, stoneColor: e.target.value }))}
                />
              </Field>
              <Field label="Clarity">
                <Input
                  value={form.stoneClarity}
                  onChange={(e) => setForm((f) => ({ ...f, stoneClarity: e.target.value }))}
                />
              </Field>
              <Field label="Certificate No">
                <Input
                  value={form.certificateNo}
                  onChange={(e) => setForm((f) => ({ ...f, certificateNo: e.target.value }))}
                />
              </Field>
            </div>
          </details>
          <Field label="Description">
            <Textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={2}
            />
          </Field>
          <Field label="Internal Notes">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={2}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">{editing ? 'Save Changes' : 'Add Product'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

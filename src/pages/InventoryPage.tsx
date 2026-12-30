import React, { useState } from 'react';
import { Boxes, Plus } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { formatDateTimeIN } from '@/lib/utils';
import type { InventoryMovementType } from '@/types/models';

export const InventoryPage: React.FC = () => {
  const { db, recordInventoryMovement } = useCrm();
  const toast = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [movementType, setMovementType] = useState<InventoryMovementType>('stock_in');
  const [quantityDelta, setQuantityDelta] = useState<number>(1);
  const [weightDelta, setWeightDelta] = useState<number>(0);
  const [remarks, setRemarks] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const isOut = movementType === 'stock_out' || movementType === 'sale';
    const qty = isOut ? -Math.abs(quantityDelta) : quantityDelta;
    const wt = isOut ? -Math.abs(weightDelta) : weightDelta;
    const res = recordInventoryMovement({
      productId,
      movementType,
      quantityDelta: qty,
      weightDelta: wt,
      remarks,
    });
    if (!res.ok) {
      toast.error(res.error || 'Movement failed.');
      return;
    }
    toast.success('Inventory movement recorded in ledger.');
    setModalOpen(false);
    setRemarks('');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory Movement Ledger"
        description="Every stock addition, sale deduction, return, exchange, and manual adjustment is recorded as an immutable ledger entry."
        actions={
          <Button
            variant="gold"
            size="sm"
            onClick={() => {
              setProductId(db.products[0]?.id ?? '');
              setModalOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" /> Record Stock Movement
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Movement History ({db.inventoryMovements.length})</CardTitle>
        </CardHeader>
        {db.inventoryMovements.length === 0 ? (
          <EmptyState
            icon={<Boxes className="w-5 h-5" />}
            title="No inventory movements yet"
            description="Stock movements are created automatically when products are added, invoices are issued/cancelled, or manual adjustments are logged."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5 text-right">Qty Δ</th>
                  <th className="px-4 py-2.5 text-right">Weight Δ</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5">By</th>
                  <th className="px-4 py-2.5">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {db.inventoryMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-subtle/40">
                    <td className="px-4 py-2.5 tabular-nums text-ink-secondary whitespace-nowrap">
                      {formatDateTimeIN(m.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium">
                      {m.productCode} — {m.productName}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        tone={
                          m.quantityDelta > 0
                            ? 'success'
                            : m.quantityDelta < 0
                            ? 'warning'
                            : 'neutral'
                        }
                      >
                        {m.movementType.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {m.weightDelta > 0 ? `+${m.weightDelta.toFixed(3)}` : m.weightDelta.toFixed(3)} g
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{m.referenceNumber || 'Manual'}</td>
                    <td className="px-4 py-2.5 text-ink-muted">{m.createdBy}</td>
                    <td className="px-4 py-2.5 text-ink-muted">{m.remarks || '—'}</td>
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
        title="Record Inventory Movement"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Field label="Product" required>
            <Select required value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Select product...</option>
              {db.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.productCode} — {p.name} (Stock: {p.stockQuantity})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Movement Type">
            <Select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as InventoryMovementType)}
            >
              <option value="stock_in">Stock In / Received</option>
              <option value="purchase">Purchase Entry</option>
              <option value="return">Customer Return</option>
              <option value="exchange">Exchange In</option>
              <option value="stock_out">Stock Out</option>
              <option value="adjustment">Manual Adjustment (+/-)</option>
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity Delta">
              <Input
                type="number"
                placeholder="0"
                value={quantityDelta === 0 ? '' : quantityDelta}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setQuantityDelta(e.target.value === '' || !Number.isFinite(n) ? 0 : n);
                }}
              />
            </Field>
            <Field label="Weight Delta (g)">
              <Input
                type="number"
                step="0.001"
                placeholder="0"
                value={weightDelta === 0 ? '' : weightDelta}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setWeightDelta(e.target.value === '' || !Number.isFinite(n) ? 0 : n);
                }}
              />
            </Field>
          </div>
          <Field label="Remarks">
            <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Save Movement</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

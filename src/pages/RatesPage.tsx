import React, { useState } from 'react';
import { TrendingUp, Plus, History, ShieldAlert, Pencil, Trash2, X } from 'lucide-react';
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
  Field,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/Primitives';
import { DailyRatesCard } from '@/components/rates/DailyRatesCard';
import { formatINR } from '@/lib/domain/money';
import { formatDateIN, parseNumberInput, todayISO } from '@/lib/utils';
import type { MetalType } from '@/lib/domain/valuation';
import type { MetalRate } from '@/types/models';

const PRESETS: { metalType: MetalType; qualityLabel: string; purityPercent: number }[] = [
  { metalType: 'gold', qualityLabel: '24K Gold', purityPercent: 99.9 },
  { metalType: 'gold', qualityLabel: '22K / 916 Gold', purityPercent: 91.6 },
  { metalType: 'gold', qualityLabel: '18K Gold', purityPercent: 75.0 },
  { metalType: 'gold', qualityLabel: '14K Gold', purityPercent: 58.5 },
  { metalType: 'silver', qualityLabel: 'Silver 999', purityPercent: 99.9 },
  { metalType: 'silver', qualityLabel: 'Silver 92.5', purityPercent: 92.5 },
];

export const RatesPage: React.FC = () => {
  const { db, upsertMetalRate, deleteMetalRate } = useCrm();
  const toast = useToast();

  const [editingId, setEditingId] = useState<string | undefined>();
  const [metalType, setMetalType] = useState<MetalType>('gold');
  const [qualityLabel, setQualityLabel] = useState('22K / 916 Gold');
  const [purityPercent, setPurityPercent] = useState(91.6);
  const [ratePerGram, setRatePerGram] = useState<number>(0);
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [effectiveTime, setEffectiveTime] = useState('');
  const [remarks, setRemarks] = useState('');

  const resetForm = () => {
    setEditingId(undefined);
    setMetalType('gold');
    setQualityLabel('22K / 916 Gold');
    setPurityPercent(91.6);
    setRatePerGram(0);
    setEffectiveDate(todayISO());
    setEffectiveTime('');
    setRemarks('');
  };

  const startEdit = (r: MetalRate) => {
    setEditingId(r.id);
    setMetalType(r.metalType);
    setQualityLabel(r.qualityLabel);
    setPurityPercent(r.purityPercent);
    setRatePerGram(r.ratePerGram);
    setEffectiveDate(r.effectiveDate || todayISO());
    setEffectiveTime(r.effectiveTime || '');
    setRemarks(r.remarks ?? '');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDate) {
      toast.error('Please select an effective date.');
      return;
    }
    const res = upsertMetalRate({
      id: editingId,
      metalType,
      qualityLabel,
      purityPercent,
      ratePerGram,
      effectiveDate,
      effectiveTime: effectiveTime || undefined,
      remarks,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not update rate.');
      return;
    }
    toast.success(
      `${editingId ? 'Updated' : 'Saved'} ${qualityLabel} rate to ${formatINR(ratePerGram)}/g. Past invoices remain unchanged.`
    );
    resetForm();
  };

  const handleDelete = (r: MetalRate) => {
    if (
      !window.confirm(
        `Delete active ${r.qualityLabel} rate (${formatINR(r.ratePerGram)}/g)? Rate history is preserved and past invoices are never changed.`
      )
    ) {
      return;
    }
    const res = deleteMetalRate(r.id);
    if (!res.ok) {
      toast.error(res.error || 'Could not delete rate.');
      return;
    }
    toast.success(`Deleted active ${r.qualityLabel} rate. Rate history preserved.`);
    if (editingId === r.id) resetForm();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gold & Silver Rate Management"
        description="Set today's gold & silver rates (editable/deletable, auto-expires next day), and maintain quality-wise 24K / 22K / 18K / Silver rates with immutable history."
      />

      {/* Today's daily rates: valid today only, auto-expire next day, editable & deletable */}
      <DailyRatesCard />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>
              {editingId ? 'Edit Saved Quality Rate' : 'Add / Update Quality-Wise Rate'}
            </CardTitle>
          </CardHeader>
          <CardBody className="space-y-4">
            <div>
              <div className="text-[11px] font-medium text-ink-muted mb-1.5">Quick Presets</div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.qualityLabel}
                    type="button"
                    onClick={() => {
                      const cur = db.metalRates.find(
                        (r) =>
                          r.metalType === p.metalType &&
                          r.qualityLabel.toLowerCase() === p.qualityLabel.toLowerCase()
                      );
                      setEditingId(cur?.id);
                      setMetalType(p.metalType);
                      setQualityLabel(p.qualityLabel);
                      setPurityPercent(p.purityPercent);
                      setRatePerGram(cur?.ratePerGram ?? 0);
                      setEffectiveDate(cur?.effectiveDate || todayISO());
                      setEffectiveTime(cur?.effectiveTime || '');
                      setRemarks(cur?.remarks ?? '');
                    }}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-line bg-subtle hover:border-gold cursor-pointer"
                  >
                    {p.qualityLabel}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <Field label="Metal Type">
                <Select
                  value={metalType}
                  onChange={(e) => setMetalType(e.target.value as MetalType)}
                >
                  <option value="gold">Gold</option>
                  <option value="silver">Silver</option>
                  <option value="platinum">Platinum</option>
                  <option value="other">Custom Metal</option>
                </Select>
              </Field>
              <Field label="Quality / Purity Label" required>
                <Input
                  required
                  value={qualityLabel}
                  onChange={(e) => setQualityLabel(e.target.value)}
                  placeholder="e.g., 22K / 916 Gold or Custom"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Purity %">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    placeholder="e.g., 91.6"
                    value={purityPercent === 0 ? '' : purityPercent}
                    onChange={(e) => setPurityPercent(parseNumberInput(e.target.value))}
                  />
                </Field>
                <Field label="Effective Date">
                  <Input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Rate per Gram (INR)" required>
                <Input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={ratePerGram || ''}
                  onChange={(e) => setRatePerGram(parseNumberInput(e.target.value))}
                  placeholder="Enter rate manually"
                  className="font-semibold tabular-nums"
                />
              </Field>
              <Field label="Remarks (Optional)">
                <Input
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g., Morning board rate"
                />
              </Field>
              <div className="flex gap-2">
                <Button variant="gold" type="submit" className="flex-1">
                  {editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {editingId ? 'Update Saved Rate' : 'Save & Record History'}
                </Button>
                {editingId && (
                  <Button variant="outline" type="button" onClick={resetForm} title="Cancel edit">
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </form>

            <div className="flex items-start gap-2 rounded-lg border border-gold/25 bg-gold-soft/60 p-3 text-[11px] text-ink-secondary">
              <ShieldAlert className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                Rate Snapshot Protection: Updating or deleting a saved rate never changes past estimates or issued GST invoices. Rate per gram is for the stated quality (purity is not multiplied again).
              </span>
            </div>
          </CardBody>
        </Card>

        <div className="lg:col-span-2 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Saved Quality-Wise Rates (24K / 22K / 18K / Silver)</CardTitle>
              <Badge tone="neutral">{db.metalRates.length} configured</Badge>
            </CardHeader>
            {db.metalRates.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" />}
                title="No quality-wise rates saved yet"
                description="Use the panel on the left to enter your shop’s 24K, 22K/916, 18K, or Silver rates manually."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
                {db.metalRates.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-line bg-subtle/40 p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Badge tone="gold">{r.metalType.toUpperCase()}</Badge>
                        <div className="text-sm font-semibold text-ink mt-1.5">{r.qualityLabel}</div>
                        <div className="text-[11px] text-ink-muted">
                          Purity {r.purityPercent}% · {formatDateIN(r.effectiveDate)} {r.effectiveTime}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-ink tabular-nums">
                          {formatINR(r.ratePerGram, { decimals: 0 })}
                        </div>
                        <div className="text-[11px] text-ink-muted">per gram</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 border-t border-line/70">
                      <Button variant="outline" size="sm" onClick={() => startEdit(r)}>
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(r)}
                        title="Delete this active rate (history & past invoices preserved)"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-danger" /> Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="w-4 h-4 text-ink-muted" /> Rate History Ledger
              </CardTitle>
            </CardHeader>
            {db.rateHistory.length === 0 ? (
              <EmptyState
                icon={<History className="w-5 h-5" />}
                title="No rate history yet"
                description="Every manual rate update is permanently recorded here with date, time, and operator."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-2.5">Effective Date</th>
                      <th className="px-4 py-2.5">Quality</th>
                      <th className="px-4 py-2.5 text-right">Purity</th>
                      <th className="px-4 py-2.5 text-right">Rate / g</th>
                      <th className="px-4 py-2.5">Updated By</th>
                      <th className="px-4 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {db.rateHistory.map((h) => (
                      <tr key={h.id} className="hover:bg-subtle/40">
                        <td className="px-4 py-2.5 tabular-nums">
                          {formatDateIN(h.effectiveDate)} · {h.effectiveTime}
                        </td>
                        <td className="px-4 py-2.5 font-medium">{h.qualityLabel}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">
                          {h.purityPercent > 0 ? `${h.purityPercent}%` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatINR(h.ratePerGram)}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary">{h.updatedBy}</td>
                        <td className="px-4 py-2.5 text-ink-muted">{h.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { TrendingUp, Plus, History, ShieldAlert } from 'lucide-react';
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
import { formatINR } from '@/lib/domain/money';
import { formatDateIN, todayISO } from '@/lib/utils';
import type { MetalType } from '@/lib/domain/valuation';

const PRESETS: { metalType: MetalType; qualityLabel: string; purityPercent: number }[] = [
  { metalType: 'gold', qualityLabel: '24K Gold', purityPercent: 99.9 },
  { metalType: 'gold', qualityLabel: '22K / 916 Gold', purityPercent: 91.6 },
  { metalType: 'gold', qualityLabel: '18K Gold', purityPercent: 75.0 },
  { metalType: 'gold', qualityLabel: '14K Gold', purityPercent: 58.5 },
  { metalType: 'silver', qualityLabel: 'Silver 999', purityPercent: 99.9 },
  { metalType: 'silver', qualityLabel: 'Silver 92.5', purityPercent: 92.5 },
];

export const RatesPage: React.FC = () => {
  const { db, upsertMetalRate } = useCrm();
  const toast = useToast();

  const [metalType, setMetalType] = useState<MetalType>('gold');
  const [qualityLabel, setQualityLabel] = useState('22K / 916 Gold');
  const [purityPercent, setPurityPercent] = useState(91.6);
  const [ratePerGram, setRatePerGram] = useState<number>(0);
  const [effectiveDate, setEffectiveDate] = useState(todayISO());
  const [remarks, setRemarks] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = upsertMetalRate({
      metalType,
      qualityLabel,
      purityPercent,
      ratePerGram,
      effectiveDate,
      remarks,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not update rate.');
      return;
    }
    toast.success(`Updated ${qualityLabel} rate to ${formatINR(ratePerGram)}/g. Past invoices remain unchanged.`);
    setRemarks('');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gold & Silver Rate Management"
        description="Manually configure daily metal rates. Every update creates an immutable history record; existing invoices are snapshotted and never altered."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Update Daily Rate</CardTitle>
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
                      setMetalType(p.metalType);
                      setQualityLabel(p.qualityLabel);
                      setPurityPercent(p.purityPercent);
                      const cur = db.metalRates.find(
                        (r) => r.qualityLabel.toLowerCase() === p.qualityLabel.toLowerCase()
                      );
                      setRatePerGram(cur?.ratePerGram ?? 0);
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
                    onChange={(e) =>
                      setPurityPercent(e.target.value === '' ? 0 : Number(e.target.value))
                    }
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
                  min="1"
                  step="0.01"
                  value={ratePerGram || ''}
                  onChange={(e) => setRatePerGram(Number(e.target.value))}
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
              <Button variant="gold" type="submit" className="w-full">
                <Plus className="w-4 h-4" /> Save &amp; Record History
              </Button>
            </form>

            <div className="flex items-start gap-2 rounded-lg border border-gold/25 bg-gold-soft/60 p-3 text-[11px] text-ink-secondary">
              <ShieldAlert className="w-4 h-4 text-gold shrink-0 mt-0.5" />
              <span>
                Rate Snapshot Protection: Updating today’s rate never changes past estimates or issued GST invoices.
              </span>
            </div>
          </CardBody>
        </Card>

        <div className="lg:col-span-2 space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Active Daily Rates</CardTitle>
              <Badge tone="neutral">{db.metalRates.length} configured</Badge>
            </CardHeader>
            {db.metalRates.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" />}
                title="No daily rates saved yet"
                description="Use the panel on the left to enter your shop’s 24K, 22K/916, 18K, or Silver rates manually."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
                {db.metalRates.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-line bg-subtle/40 p-4 flex items-center justify-between gap-3"
                  >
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
                        <td className="px-4 py-2.5 text-right tabular-nums">{h.purityPercent}%</td>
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

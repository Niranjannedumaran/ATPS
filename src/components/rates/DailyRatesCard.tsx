import React, { useEffect, useState } from 'react';
import { Save, Trash2, TrendingUp, Clock } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import { Badge, Button, Card, CardBody, Field, Input } from '@/components/ui/Primitives';
import { getEffectiveDailyRates } from '@/lib/domain/dailyRates';
import { todayISO } from '@/lib/utils';

interface DailyRatesCardProps {
  /** Compact layout for embedding inside Billing / Estimate screens. */
  compact?: boolean;
}

export const DailyRatesCard: React.FC<DailyRatesCardProps> = ({ compact = false }) => {
  const { db, saveDailyRates, clearDailyRates } = useCrm();
  const toast = useToast();

  const today = todayISO();
  const effective = getEffectiveDailyRates(db.settings, today);

  const [goldInput, setGoldInput] = useState(
    effective.goldRate > 0 ? String(effective.goldRate) : ''
  );
  const [silverInput, setSilverInput] = useState(
    effective.silverRate > 0 ? String(effective.silverRate) : ''
  );

  const savedKey = `${db.settings.dailyRateDate}|${db.settings.dailyGoldRate}|${db.settings.dailySilverRate}`;

  // Keep inputs in sync when saved rates change (save / delete / auto-expire / cloud pull)
  useEffect(() => {
    const eff = getEffectiveDailyRates(db.settings, today);
    setGoldInput(eff.goldRate > 0 ? String(eff.goldRate) : '');
    setSilverInput(eff.silverRate > 0 ? String(eff.silverRate) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, today]);

  const parseInput = (raw: string): number => (raw.trim() === '' ? 0 : Number(raw));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const gold = parseInput(goldInput);
    const silver = parseInput(silverInput);
    if (!Number.isFinite(gold) || gold < 0 || !Number.isFinite(silver) || silver < 0) {
      toast.error('Enter valid non-negative numbers for gold and silver rates.');
      return;
    }
    const res = saveDailyRates({ goldRate: gold, silverRate: silver });
    if (!res.ok) {
      toast.error(res.error || 'Could not save daily rates.');
      return;
    }
    const parts: string[] = [];
    if (gold > 0) parts.push(`Gold ₹${gold.toLocaleString('en-IN')}/g`);
    if (silver > 0) parts.push(`Silver ₹${silver.toLocaleString('en-IN')}/g`);
    toast.success(
      `${parts.join(' · ')} saved for today. New billing & estimate items will use this automatically.`
    );
  };

  const handleDelete = () => {
    if (
      !window.confirm(
        "Delete today's gold and silver rates? They will be moved to Rate History and new items will fall back to the default (not set / ₹0) until fresh rates are entered."
      )
    ) {
      return;
    }
    const res = clearDailyRates();
    if (!res.ok) {
      toast.error(res.error || 'Could not delete daily rates.');
      return;
    }
    toast.success("Today's daily rates deleted and saved to Rate History. Default (not set) restored.");
  };

  return (
    <Card className={compact ? '@container/daily border-gold/25 bg-gold-soft/40' : 'border-gold/25 bg-gold-soft/40'}>
      <CardBody className={compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <TrendingUp className="w-3.5 h-3.5 text-gold" />
              Today&apos;s Gold &amp; Silver Rates
            </span>
            <Badge tone={effective.hasRates ? 'success' : effective.expired ? 'warning' : 'neutral'}>
              {effective.hasRates ? 'Active Today' : effective.expired ? 'Expired' : 'Not Set (Default 0)'}
            </Badge>
            <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-muted tabular-nums">
              <Clock className="w-3 h-3" /> {today}
            </span>
          </div>
          {!compact && (
            <span className="text-[10.5px] text-ink-muted">
              Auto-clears next day and archives to history · Editable &amp; deletable anytime today
            </span>
          )}
        </div>

        {effective.expired && (
          <div className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-[11px] text-warning">
            Previous day&apos;s rates expired automatically, were saved to Rate History, and fell
            back to the default. Enter today&apos;s rates below if needed, or type a manual rate on
            each line item.
          </div>
        )}

        <form
          onSubmit={handleSave}
          className={
            compact
              ? 'grid grid-cols-2 @md/daily:grid-cols-[1fr_1fr_auto] gap-2 items-end'
              : 'grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end'
          }
        >
          <Field label={compact ? 'Gold Rate (₹/g)' : 'Gold Rate (₹ per gram)'}>
            <Input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={goldInput}
              onChange={(e) => setGoldInput(e.target.value)}
              placeholder="e.g., 7500"
              className={compact ? 'h-8 text-xs tabular-nums font-medium' : 'tabular-nums font-medium'}
            />
          </Field>
          <Field label={compact ? 'Silver Rate (₹/g)' : 'Silver Rate (₹ per gram)'}>
            <Input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={silverInput}
              onChange={(e) => setSilverInput(e.target.value)}
              placeholder="e.g., 95"
              className={compact ? 'h-8 text-xs tabular-nums font-medium' : 'tabular-nums font-medium'}
            />
          </Field>
          <div className={compact ? 'flex items-center gap-2 col-span-2 @md/daily:col-span-1' : 'flex items-center gap-2'}>
            <Button
              variant="gold"
              size="sm"
              type="submit"
              title="Save or update today's rates"
            >
              <Save className="w-3.5 h-3.5" /> {effective.hasRates ? 'Update' : 'Save'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={handleDelete}
              disabled={!effective.hasRates}
              title="Delete today's rates and fall back to default"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </Button>
          </div>
        </form>

        <p className="text-[10.5px] leading-snug text-ink-muted">
          Saved values are valid only for {today}. On the next day (or when deleted) they reset to
          default (not set) and yesterday&apos;s price is preserved in Rate History. Updating/deleting
          them never alters already-issued invoices or receipts.
        </p>
      </CardBody>
    </Card>
  );
};

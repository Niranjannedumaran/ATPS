import React, { useEffect, useRef, useState } from 'react';
import { Save, Download, Upload, ShieldCheck, AlertTriangle, Cloud, RefreshCw } from 'lucide-react';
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
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { INDIAN_STATES, isValidGSTIN } from '@/lib/domain/gst';
import {
  createBackupPayload,
  validateBackupJson,
  type BackupValidationResult,
} from '@/lib/domain/backup';
import { downloadFile, parseNumberInput } from '@/lib/utils';
import { DailyRatesCard } from '@/components/rates/DailyRatesCard';

export const SettingsPage: React.FC = () => {
  const {
    db,
    updateSettings,
    restoreBackup,
    mergeBackup,
    supabaseConfigured,
    supabaseUrl,
    cloudStatus,
    cloudMessage,
    liveSyncMode,
    lastSyncedAt,
    checkCloudConnection,
    pushToCloud,
    pullFromCloud,
  } = useCrm();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({ ...db.settings });
  const [backupPreview, setBackupPreview] = useState<BackupValidationResult | null>(null);
  const lastDbSettingsRef = useRef(db.settings);
  const baselineRef = useRef({ ...db.settings });

  // Keep the form synchronized with external settings changes (cloud pull,
  // realtime updates, restore) without discarding fields the user is editing.
  useEffect(() => {
    if (lastDbSettingsRef.current === db.settings) return;
    const prevBaseline = baselineRef.current;
    const nextSettings = db.settings;
    lastDbSettingsRef.current = nextSettings;
    baselineRef.current = { ...nextSettings };
    setForm((prev) => {
      const merged = { ...prev };
      for (const key of Object.keys(nextSettings) as (keyof typeof nextSettings)[]) {
        if (prev[key] === prevBaseline[key]) {
          (merged as Record<string, unknown>)[key] = nextSettings[key];
        }
      }
      return merged;
    });
  }, [db.settings]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.gstin && !isValidGSTIN(form.gstin)) {
      toast.error('Invalid GSTIN format. Please verify or leave blank until ready.');
      return;
    }
    if (!Number.isFinite(form.defaultGstRate) || form.defaultGstRate < 0 || form.defaultGstRate > 100) {
      toast.error('Default GST % must be a number between 0 and 100.');
      return;
    }
    if (!Number.isFinite(form.panThresholdRupees) || form.panThresholdRupees < 0) {
      toast.error('PAN reminder threshold must be a valid non-negative amount.');
      return;
    }
    // Daily gold/silver rates are managed by the dedicated DailyRatesCard (editable/deletable,
    // auto-expire next day) so a stale settings form can never overwrite an expiry/reset.
    const {
      dailyGoldRate: _dailyGoldRate,
      dailySilverRate: _dailySilverRate,
      dailyRateDate: _dailyRateDate,
      ...settingsWithoutDailyRates
    } = form;
    updateSettings({
      ...settingsWithoutDailyRates,
      customerPadding: Math.min(6, Math.max(1, Math.round(Number(form.customerPadding) || 2))),
      customerItemPadding: Math.min(
        6,
        Math.max(1, Math.round(Number(form.customerItemPadding) || 3))
      ),
      qrExpiryDays: Math.min(3650, Math.max(1, Math.round(Number(form.qrExpiryDays) || 365))),
    });
    toast.success('Shop profile, GST, and numbering settings saved.');
  };

  const handleExportBackup = () => {
    const payload = createBackupPayload(db);
    const json = JSON.stringify(payload, null, 2);
    downloadFile(
      `apts-jewellers-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json'
    );
    toast.success('Full versioned JSON backup exported.');
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const result = validateBackupJson(text);
      setBackupPreview(result);
    };
    reader.readAsText(file);
    // Allow re-selecting the same file after preview/cancel/validation failure.
    e.target.value = '';
  };

  const handleRestore = () => {
    if (!backupPreview?.valid || !backupPreview.payload) return;
    const confirmed = window.confirm(
      'Replace ALL current local data (customers, invoices, receipts, products, admins and settings) with this backup? This cannot be undone.'
    );
    if (!confirmed) return;
    const restoredSettings = backupPreview.payload.data.settings;
    restoreBackup(backupPreview.payload.data);
    // Re-sync the open settings form with the restored configuration so a later
    // Save cannot silently clobber restored shop/GST/bank/numbering fields.
    if (restoredSettings) {
      baselineRef.current = { ...restoredSettings };
      lastDbSettingsRef.current = restoredSettings;
      setForm({ ...restoredSettings });
    }
    setBackupPreview(null);
    toast.success('Full backup restored safely.');
  };

  const handleMerge = () => {
    if (!backupPreview?.valid || !backupPreview.payload) return;
    const res = mergeBackup(backupPreview.payload.data);
    setBackupPreview(null);
    toast.success(`Backup merged: added ${res.addedTotal} record(s), skipped ${res.skippedTotal} duplicate(s).`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings, Supplier Profile & Backup"
        description="Configure APTS Jewellers business details, GSTIN, bank/UPI details, financial-year invoice numbering, and versioned JSON backup/recovery."
      />

      <DailyRatesCard />

      <form onSubmit={handleSaveSettings} className="space-y-5">
        <Card>
          <CardHeader><CardTitle>Supplier Profile (Printed on GST Invoices &amp; Receipts)</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <Field label="Business / Shop Name" required>
              <Input
                required
                value={form.shopName}
                onChange={(e) => setForm((f) => ({ ...f, shopName: e.target.value }))}
              />
            </Field>
            <Field label="Primary Tagline">
              <Input
                value={form.tagline}
                onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
              />
            </Field>
            <Field label="GSTIN (Optional)">
              <Input
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                placeholder="33ABCDE1234F1Z5"
              />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </Field>
            <Field label="City">
              <Input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
            </Field>
            <Field label="State / Code">
              <Select
                value={form.stateCode}
                onChange={(e) => {
                  const st = INDIAN_STATES.find((s) => s.code === e.target.value);
                  setForm((f) => ({ ...f, stateCode: e.target.value, state: st?.name ?? f.state }));
                }}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>{s.code} — {s.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="PIN Code">
              <Input value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} />
            </Field>
            <Field label="Primary Phone">
              <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </Field>
            <Field label="Secondary Phone">
              <Input
                value={form.secondaryPhone ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, secondaryPhone: e.target.value }))}
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Bank &amp; UPI Details</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <Field label="Bank Name">
              <Input value={form.bankName} onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))} />
            </Field>
            <Field label="Account Name">
              <Input value={form.accountName} onChange={(e) => setForm((f) => ({ ...f, accountName: e.target.value }))} />
            </Field>
            <Field label="Account Number">
              <Input value={form.accountNumber} onChange={(e) => setForm((f) => ({ ...f, accountNumber: e.target.value }))} />
            </Field>
            <Field label="IFSC Code">
              <Input value={form.ifscCode} onChange={(e) => setForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))} />
            </Field>
            <Field label="Branch">
              <Input value={form.branch} onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))} />
            </Field>
            <Field label="UPI ID">
              <Input value={form.upiId} onChange={(e) => setForm((f) => ({ ...f, upiId: e.target.value }))} placeholder="aptsjewellers@upi" />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Numbering Sequences &amp; Compliance Rules</CardTitle></CardHeader>
          <CardBody className="space-y-4">
            <div className="text-xs text-ink-secondary rounded-lg border border-line bg-subtle px-3 py-2">
              Every customer gets an independent sequence: Order / Ref, Estimate, Invoice and Receipt
              numbers use <strong>PREFIX/CUSTOMER_CODE/SEQ</strong> (e.g., <strong>INV/APTS-01/001</strong>),
              and line items get customer-unique item refs (e.g., <strong>APTS-01-001</strong>).
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              <Field label="Financial Year">
                <Input value={form.financialYear} onChange={(e) => setForm((f) => ({ ...f, financialYear: e.target.value }))} />
              </Field>
              <Field label="Invoice Prefix" hint="Max 6 letters; GST number stays within 16 chars.">
                <Input maxLength={6} value={form.invoicePrefix} onChange={(e) => setForm((f) => ({ ...f, invoicePrefix: e.target.value.toUpperCase() }))} />
              </Field>
              <Field label="Order Ref Prefix">
                <Input
                  maxLength={6}
                  value={form.orderPrefix ?? 'ORD'}
                  onChange={(e) => setForm((f) => ({ ...f, orderPrefix: e.target.value.toUpperCase() }))}
                />
              </Field>
              <Field label="Estimate Prefix">
                <Input maxLength={6} value={form.estimatePrefix} onChange={(e) => setForm((f) => ({ ...f, estimatePrefix: e.target.value.toUpperCase() }))} />
              </Field>
              <Field label="Receipt Prefix">
                <Input maxLength={6} value={form.receiptPrefix} onChange={(e) => setForm((f) => ({ ...f, receiptPrefix: e.target.value.toUpperCase() }))} />
              </Field>
              <Field label="Default GST %">
                <Input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  placeholder="0"
                  value={form.defaultGstRate === 0 ? '' : form.defaultGstRate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, defaultGstRate: parseNumberInput(e.target.value) }))
                  }
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
              <Field label="PAN Reminder Threshold (₹)">
                <Input
                  type="number"
                  min={0}
                  placeholder="0"
                  value={form.panThresholdRupees === 0 ? '' : form.panThresholdRupees}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      panThresholdRupees: parseNumberInput(e.target.value),
                    }))
                  }
                />
              </Field>
              <Field label="Default Old Gold Exchange Tax Treatment">
                <Select
                  value={form.defaultExchangeTreatment}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, defaultExchangeTreatment: e.target.value as 'after_gst' | 'before_gst' }))
                  }
                >
                  <option value="after_gst">Deduct After GST</option>
                  <option value="before_gst">Deduct Before GST</option>
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-line">
              <Field label="Customer Code Prefix">
                <Input
                  value={form.customerPrefix ?? 'APTS'}
                  onChange={(e) => setForm((f) => ({ ...f, customerPrefix: e.target.value.toUpperCase() }))}
                />
              </Field>
              <Field label="Separator">
                <Input
                  value={form.customerSeparator ?? '-'}
                  onChange={(e) => setForm((f) => ({ ...f, customerSeparator: e.target.value }))}
                />
              </Field>
              <Field label="Cust. Padding" hint="e.g., 2 → APTS-01">
                <Input
                  type="number"
                  min={0}
                  max={6}
                  placeholder="2"
                  value={form.customerPadding || ''}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, customerPadding: parseNumberInput(e.target.value) }))
                  }
                />
              </Field>
              <Field label="Item Ref Prefix" hint="Used only if customer code is blank">
                <Input
                  value={form.customerItemPrefix ?? 'APTS'}
                  onChange={(e) => setForm((f) => ({ ...f, customerItemPrefix: e.target.value.toUpperCase() }))}
                />
              </Field>
              <Field label="Item Padding" hint="e.g., APTS-01-005">
                <Input
                  type="number"
                  min={0}
                  max={6}
                  placeholder="3"
                  value={form.customerItemPadding || ''}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      customerItemPadding: parseNumberInput(e.target.value),
                    }))
                  }
                />
              </Field>
            </div>
            <div className="pt-2 border-t border-line space-y-2">
              <div className="text-xs font-medium text-ink-secondary">
                Physical Payment Handlers (3rd identity separate from Creator &amp; Responsible Admin)
              </div>
              <div className="flex flex-wrap gap-2">
                {(form.paymentHandlers ?? []).map((h, idx) => (
                  <div
                    key={h.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs"
                  >
                    <input
                      value={h.name}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          paymentHandlers: (f.paymentHandlers ?? []).map((x, i) =>
                            i === idx ? { ...x, name: e.target.value } : x
                          ),
                        }))
                      }
                      className="bg-transparent w-24 focus:outline-none text-ink font-medium"
                    />
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      paymentHandlers: [
                        ...(f.paymentHandlers ?? []),
                        { id: `handler-${Date.now()}`, name: 'New Handler', isActive: true },
                      ],
                    }))
                  }
                >
                  + Add Handler
                </Button>
              </div>
            </div>
            <div className="pt-2 border-t border-line space-y-3">
              <div className="text-xs font-medium text-ink-secondary">
                Digital Customer Portal &amp; QR Code Controls (Separate Purposes)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.digitalPortalEnabled !== false}
                    onChange={(e) => setForm((f) => ({ ...f, digitalPortalEnabled: e.target.checked }))}
                  />
                  <span>Digital Customer Portal</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.customerQrEnabled !== false}
                    onChange={(e) => setForm((f) => ({ ...f, customerQrEnabled: e.target.checked }))}
                  />
                  <span>Invoice Save QR</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.upiQrEnabled !== false}
                    onChange={(e) => setForm((f) => ({ ...f, upiQrEnabled: e.target.checked }))}
                  />
                  <span>UPI Payment QR</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-line bg-subtle/50 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.contactQrEnabled)}
                    onChange={(e) => setForm((f) => ({ ...f, contactQrEnabled: e.target.checked }))}
                  />
                  <span>Shop Contact vCard QR</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Digital QR Token Expiry (Days)">
                  <Input
                    type="number"
                    min={0}
                    max={3650}
                    placeholder="365"
                    value={form.qrExpiryDays || ''}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, qrExpiryDays: parseNumberInput(e.target.value) }))
                    }
                  />
                </Field>
                <Field
                  label="Public Portal / LAN URL for Phone QR Scans"
                  hint="Leave blank for current URL, or enter e.g. http://10.174.86.42:5173 or https://aptsjewellers.in"
                >
                  <Input
                    value={form.publicPortalUrl ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, publicPortalUrl: e.target.value }))}
                    placeholder="https://aptsjewellers.in"
                  />
                </Field>
              </div>
            </div>
            <Field label="Invoice Terms & Conditions">
              <Textarea
                rows={3}
                value={form.termsAndConditions}
                onChange={(e) => setForm((f) => ({ ...f, termsAndConditions: e.target.value }))}
              />
            </Field>
            <div className="flex justify-end">
              <Button variant="gold" type="submit">
                <Save className="w-4 h-4" /> Save Settings
              </Button>
            </div>
          </CardBody>
        </Card>
      </form>

      {/* Supabase Cloud Sync */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-brand" /> Supabase Cloud Connection
          </CardTitle>
          <Badge
            tone={
              cloudStatus === 'connected'
                ? 'success'
                : cloudStatus === 'needs_migration'
                ? 'warning'
                : cloudStatus === 'error'
                ? 'danger'
                : 'neutral'
            }
          >
            {cloudStatus === 'connected'
              ? 'Connected'
              : cloudStatus === 'syncing'
              ? 'Syncing...'
              : cloudStatus === 'needs_migration'
              ? 'Run SQL Migration'
              : cloudStatus === 'error'
              ? 'Connection Error'
              : supabaseConfigured
              ? 'Configured'
              : 'Local Only'}
          </Badge>
        </CardHeader>
        <CardBody className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-ink-secondary">
            <span>
              Endpoint: <code className="text-ink font-medium">{supabaseUrl || 'Not configured'}</code>
            </span>
            {lastSyncedAt && (
              <span className="tabular-nums text-ink-muted">
                Last synced: {new Date(lastSyncedAt).toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
            <span>Live updates:</span>
            <Badge
              tone={
                liveSyncMode === 'realtime'
                  ? 'success'
                  : liveSyncMode === 'polling'
                  ? 'warning'
                  : liveSyncMode === 'connecting'
                  ? 'neutral'
                  : 'neutral'
              }
            >
              {liveSyncMode === 'realtime'
                ? 'Realtime websocket active'
                : liveSyncMode === 'polling'
                ? 'Polling fallback (8s) — run migration 004 for Realtime'
                : liveSyncMode === 'connecting'
                ? 'Connecting...'
                : 'Inactive'}
            </Badge>
          </div>
          <p className="text-ink-secondary">{cloudMessage}</p>
          {cloudStatus === 'needs_migration' && (
            <div className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-warning">
              Open your Supabase SQL Editor and run{' '}
              <code>supabase/migrations/001_initial_schema.sql</code>,{' '}
              <code>supabase/migrations/002_crm_sync_table.sql</code>, then{' '}
              <code>supabase/migrations/004_realtime_workspace.sql</code>.
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!supabaseConfigured || cloudStatus === 'syncing'}
              onClick={async () => {
                const res = await checkCloudConnection();
                res.ok ? toast.success(res.message) : toast.error(res.message);
              }}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Test Connection
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!supabaseConfigured || cloudStatus === 'syncing'}
              onClick={async () => {
                const res = await pushToCloud();
                res.ok ? toast.success(res.message) : toast.error(res.message);
              }}
            >
              Push Local → Supabase
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!supabaseConfigured || cloudStatus === 'syncing'}
              onClick={async () => {
                const res = await pullFromCloud();
                res.ok ? toast.success(res.message) : toast.error(res.message);
              }}
            >
              Pull Supabase → Local
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* Versioned JSON Backup & Recovery */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-gold" /> Data Backup &amp; Recovery (Versioned JSON)
          </CardTitle>
        </CardHeader>
        <CardBody className="space-y-4">
          <p className="text-xs text-ink-secondary">
            Export all settings, admins, customers, products, gold rates, history, estimates, invoices, receipts, inventory ledger, and expenses with integrity checksum metadata.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={handleExportBackup}>
              <Download className="w-3.5 h-3.5" /> Export Full JSON Backup
            </Button>
            <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleFileSelect} className="hidden" />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" /> Select Backup to Preview / Import
            </Button>
          </div>

          {backupPreview && (
            <div className="rounded-xl border border-line bg-subtle/40 p-4 space-y-3 text-xs">
              {!backupPreview.valid ? (
                <div className="text-danger space-y-1">
                  <div className="font-semibold">Backup validation failed:</div>
                  {backupPreview.errors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="font-semibold text-success">
                    Valid Backup Detected (Schema v{backupPreview.payload?.schemaVersion} · Checksum {backupPreview.payload?.integrity.checksum})
                  </div>
                  {backupPreview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2 text-warning">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {Object.entries(backupPreview.summary ?? {}).map(([k, v]) => (
                      <div key={k} className="rounded border border-line bg-surface px-2.5 py-2">
                        <div className="text-[10px] uppercase text-ink-muted">{k}</div>
                        <div className="font-bold tabular-nums">{v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button variant="gold" size="sm" onClick={handleMerge}>
                      Merge (Skip Duplicates)
                    </Button>
                    <Button variant="danger" size="sm" onClick={handleRestore}>
                      Replace &amp; Restore Full Backup
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setBackupPreview(null)}>
                      Cancel Preview
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
};

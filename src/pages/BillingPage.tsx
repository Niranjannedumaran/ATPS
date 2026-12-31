import React, { useEffect, useMemo, useState } from 'react';
import { Plus, UserPlus, AlertTriangle, CheckCircle2, RefreshCw, PackageOpen } from 'lucide-react';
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
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { LineItemEditor } from '@/components/billing/LineItemEditor';
import { DailyRatesCard } from '@/components/rates/DailyRatesCard';
import {
  calculateDocumentValuation,
  type ExchangeTaxTreatment,
  type MetalType,
  type OldGoldExchangeInput,
  type ValuationItemInput,
} from '@/lib/domain/valuation';
import {
  getEffectiveDailyRates,
  rateForMetal,
  type EffectiveDailyRates,
} from '@/lib/domain/dailyRates';
import { checkPanThreshold, INDIAN_STATES, isIntraStateSupply } from '@/lib/domain/gst';
import { formatINR } from '@/lib/domain/money';
import { amountToIndianWords } from '@/lib/domain/numberToWords';
import { createId, parseNumberInput, todayISO } from '@/lib/utils';
import { nextCustomerDocumentNumber } from '@/lib/domain/numbering';
import type { PaymentMethod } from '@/lib/domain/payments';

function newBlankItem(
  defaultGst = 3,
  rates?: EffectiveDailyRates,
  metalType: MetalType = 'gold'
): ValuationItemInput {
  return {
    id: createId(),
    description: '',
    metalType,
    quality: '',
    hsnCode: '7113',
    quantity: 0,
    grossWeight: 0,
    stoneWeight: 0,
    ratePerGram: rates ? rateForMetal(metalType, rates) : 0,
    wastageMode: 'flat',
    wastageInput: 0,
    labourMode: 'flat',
    labourInput: 0,
    stoneCharges: 0,
    otherCharges: 0,
    discount: 0,
    gstRatePercent: defaultGst,
    taxInclusive: false,
  };
}

function blankExchange(treatment: OldGoldExchangeInput['taxTreatment']): OldGoldExchangeInput {
  return {
    enabled: false,
    description: 'Old Gold Exchange',
    grossWeight: 0,
    purity: '',
    touchPercent: 90,
    ratePerGram: 0,
    deductionAmount: 0,
    deductionReason: '',
    taxTreatment: treatment,
  };
}

const blankConsignee = (state: string) => ({
  recipientName: '',
  phone: '',
  address: '',
  city: '',
  state,
  pincode: '',
});

export const BillingPage: React.FC = () => {
  const {
    db,
    activeAdmin,
    billingDraft,
    setBillingDraft,
    addCustomer,
    createInvoice,
    createReceipt,
    setPrintInvoiceId,
    setActivePage,
  } = useCrm();
  const toast = useToast();

  const today = todayISO();
  const effectiveRates = useMemo(() => getEffectiveDailyRates(db.settings, today), [db.settings, today]);

  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(db.settings.stateCode || '33');
  const [items, setItems] = useState<ValuationItemInput[]>(() => [
    newBlankItem(db.settings.defaultGstRate, getEffectiveDailyRates(db.settings, todayISO())),
  ]);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [notes, setNotes] = useState('');

  const [sourceEstimateId, setSourceEstimateId] = useState<string | undefined>();
  const [sourceEstimateNumber, setSourceEstimateNumber] = useState<string | undefined>();
  // Auto-generated Order / Ref No is unique and sequential per selected customer.
  const autoOrderRef = useMemo(() => {
    if (!customerId) return '';
    return nextCustomerDocumentNumber(db, customerId, 'order')?.number ?? '';
  }, [db, customerId]);
  const [orderRefManual, setOrderRefManual] = useState<string | null>(null);
  const orderRef = orderRefManual ?? autoOrderRef;
  // Automatically fill logged-in admin as seller & managing admin
  const [salespersonName, setSalespersonName] = useState(() => activeAdmin?.displayName || '');
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [consignee, setConsignee] = useState(() =>
    blankConsignee(db.settings.state || 'Tamil Nadu')
  );

  // Optional Old Gold Exchange
  const [exchange, setExchange] = useState<OldGoldExchangeInput>(() =>
    blankExchange(db.settings.defaultExchangeTreatment)
  );

  // Optional Immediate Receipt Collection (with MANDATORY manual Admin 01-04 selector!)
  const [collectNow, setCollectNow] = useState(false);
  const [paidNow, setPaidNow] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [responsibleAdminId, setResponsibleAdminId] = useState(() => activeAdmin?.id || '');

  // Quick-Add Customer Modal
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcCity, setQcCity] = useState(db.settings.city || 'Tirupattur');
  const [qcPan, setQcPan] = useState('');

  useEffect(() => {
    if (!billingDraft) return;
    const rates = getEffectiveDailyRates(db.settings, todayISO());
    setCustomerId(billingDraft.customerId ?? '');
    setOrderRefManual(null);
    setItems(
      billingDraft.items && billingDraft.items.length > 0
        ? billingDraft.items
        : [newBlankItem(db.settings.defaultGstRate, rates)]
    );
    setInvoiceDiscount(billingDraft.invoiceDiscount ?? 0);
    setExchange(billingDraft.exchange ?? blankExchange(db.settings.defaultExchangeTreatment));
    setNotes(billingDraft.notes ?? '');
    setSourceEstimateId(billingDraft.sourceEstimateId);
    setSourceEstimateNumber(billingDraft.sourceEstimateNumber);
    setSameAsBilling(true);
    setConsignee(blankConsignee(db.settings.state || 'Tamil Nadu'));
    setCollectNow(false);
    setPaidNow(0);
    setPayMethod('cash');
    setPayRef('');
    setSalespersonName(activeAdmin?.displayName || '');
    setResponsibleAdminId(activeAdmin?.id || '');
    setBillingDraft(null);
  }, [billingDraft, setBillingDraft, db.settings, activeAdmin]);

  const selectedCustomer = db.customers.find((c) => c.id === customerId);
  const isIntra = isIntraStateSupply(db.settings.stateCode, placeOfSupplyCode);

  const valuation = useMemo(
    () =>
      calculateDocumentValuation({
        items,
        supplierStateCode: db.settings.stateCode,
        placeOfSupplyCode,
        invoiceDiscount,
        exchange,
      }),
    [items, db.settings.stateCode, placeOfSupplyCode, invoiceDiscount, exchange]
  );

  const panCheck = checkPanThreshold(
    valuation.grandTotal,
    selectedCustomer?.pan,
    db.settings.panThresholdRupees,
    db.settings.panWarningEnabled
  );

  // Existing unallocated advance / on-account money for the chosen customer.
  const existingAdvance = useMemo(() => {
    if (!customerId) return 0;
    return db.receipts
      .filter((r) => r.customerId === customerId && r.status === 'valid')
      .reduce(
        (sum, r) =>
          sum +
          Math.max(
            0,
            r.amountReceived - r.allocations.reduce((a, x) => a + x.allocatedAmount, 0)
          ),
        0
      );
  }, [db.receipts, customerId]);

  const paidNowEffective = collectNow && Number.isFinite(paidNow) ? Math.max(0, paidNow) : 0;
  const balancePayable = Math.max(0, valuation.grandTotal - paidNowEffective);

  /**
   * Effective tax rate represented by a CGST/SGST/IGST amount over the taxable
   * base. Returns null while the bill has no taxable value so a blank bill
   * doesn't misleadingly read "0%" for a configured 3% rate.
   */
  const gstRateLabel = (taxPart: number): string | null => {
    if (valuation.taxableSubtotal <= 0 || taxPart <= 0) return null;
    const pct = (taxPart / valuation.taxableSubtotal) * 100;
    return (Math.round(pct * 100) / 100).toString();
  };
  const gstLabel = (name: 'CGST' | 'SGST' | 'IGST', part: number) => {
    const rate = gstRateLabel(part);
    return rate ? `${name} @ ${rate}%` : name;
  };

  /** Apply one GST rate to every line (0 = exclude GST from the whole bill). */
  const applyGstToAll = (ratePercent: number) => {
    const rate = Number.isFinite(ratePercent) ? Math.max(0, Math.min(100, ratePercent)) : 0;
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        gstRatePercent: rate,
        // No-GST lines don't need tax-inclusive extraction.
        taxInclusive: rate > 0 ? it.taxInclusive : false,
      }))
    );
    if (rate === 0) toast.success('GST excluded from all items — CGST/SGST set to ₹0.');
  };

  const handleQuickCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addCustomer({
      fullName: qcName,
      phone: qcPhone,
      city: qcCity,
      state: db.settings.state,
      stateCode: db.settings.stateCode,
      pan: qcPan.trim().toUpperCase() || undefined,
      category: 'New',
      ratingStatus: 'Good',
    });
    if (!res.ok || !res.customer) {
      toast.error(res.error || 'Could not register customer.');
      return;
    }
    setCustomerId(res.customer.id);
    setOrderRefManual(null);
    setQuickCustOpen(false);
    setQcName('');
    setQcPhone('');
    setQcPan('');
    toast.success(`Registered & selected ${res.customer.fullName}.`);
  };

  const addBlankItem = () => {
    const latestRates = getEffectiveDailyRates(db.settings, todayISO());
    setItems((prev) => [
      ...prev,
      newBlankItem(db.settings.defaultGstRate, latestRates),
    ]);
  };

  const resetForm = () => {
    const latestRates = getEffectiveDailyRates(db.settings, todayISO());
    setCustomerId('');
    setInvoiceDate(todayISO());
    setPlaceOfSupplyCode(db.settings.stateCode || '33');
    setItems([newBlankItem(db.settings.defaultGstRate, latestRates)]);
    setInvoiceDiscount(0);
    setNotes('');
    setSourceEstimateId(undefined);
    setSourceEstimateNumber(undefined);
    setOrderRefManual(null);
    setSameAsBilling(true);
    setConsignee(blankConsignee(db.settings.state || 'Tamil Nadu'));
    setExchange(blankExchange(db.settings.defaultExchangeTreatment));
    setCollectNow(false);
    setPaidNow(0);
    setPayMethod('cash');
    setPayRef('');
    setSalespersonName(activeAdmin?.displayName || '');
    setResponsibleAdminId(activeAdmin?.id || '');
    setQcName('');
    setQcPhone('');
    setQcPan('');
  };

  const handleIssueInvoice = () => {
    if (!customerId) {
      toast.error('Please select or quick-add a customer.');
      return;
    }
    if (valuation.validationErrors.length > 0) {
      toast.error(valuation.validationErrors[0]);
      return;
    }
    if (collectNow && (!Number.isFinite(paidNow) || paidNow < 0)) {
      toast.error('Initial payment amount must be a valid non-negative number.');
      return;
    }
    if (collectNow && paidNow > valuation.grandTotal + 0.001) {
      toast.error(
        `Amount paid (${formatINR(paidNow)}) exceeds the invoice total (${formatINR(
          valuation.grandTotal
        )}). Reduce it, or record the excess as an advance from Receipts.`
      );
      return;
    }
    if (collectNow && paidNow > 0 && !responsibleAdminId) {
      toast.error('Please manually select Responsible Admin (Admin 01–04) for the payment receipt.');
      return;
    }

    const res = createInvoice({
      customerId,
      invoiceDate,
      placeOfSupplyCode,
      items,
      invoiceDiscount,
      exchange: exchange.enabled ? exchange : undefined,
      notes,
      sourceEstimateId,
      sourceEstimateNumber,
      sameAsBilling,
      consigneeSnapshot: sameAsBilling ? undefined : consignee,
      orderRef: orderRef.trim() || undefined,
      salespersonName: salespersonName.trim() || undefined,
      responsibleAdminId: responsibleAdminId || undefined,
    });

    if (!res.ok || !res.invoice) {
      toast.error(res.error || 'Could not issue invoice.');
      return;
    }

    const inv = res.invoice;
    if (collectNow && paidNow > 0) {
      const recRes = createReceipt({
        receiptDate: invoiceDate,
        customerId,
        allocations: [
          {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            allocatedAmount: Math.min(paidNow, inv.grandTotal),
          },
        ],
        amountReceived: paidNow,
        paymentMethod: payMethod,
        splitPayments: [{ method: payMethod === 'split' ? 'cash' : payMethod, amount: paidNow, reference: payRef }],
        transactionRef: payRef || undefined,
        remarks: `Initial payment against ${inv.invoiceNumber}`,
        responsibleAdminId,
      });
      if (!recRes.ok) {
        toast.error(`Invoice ${inv.invoiceNumber} saved, but receipt failed: ${recRes.error}`);
      } else {
        toast.success(`Issued ${inv.invoiceNumber} & Receipt ${recRes.receipt?.receiptNumber}.`);
      }
    } else {
      toast.success(`Issued GST Invoice ${inv.invoiceNumber}.`);
    }

    setPrintInvoiceId(inv.id);
    resetForm();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sales & GST Billing"
        description="Manual jewellery valuation, rate snapshotting, old gold exchange, GST calculation, and live invoice summary."
        actions={
          <Button variant="outline" size="sm" onClick={resetForm}>
            <RefreshCw className="w-3.5 h-3.5" /> Reset Form
          </Button>
        }
      />

      {sourceEstimateNumber && (
        <div className="rounded-lg border border-gold/30 bg-gold-soft px-4 py-2 text-xs text-ink">
          Loaded from Estimate <strong>{sourceEstimateNumber}</strong>. Exact rates &amp; valuations preserved.
        </div>
      )}

      {/* Daily Gold & Silver Rates — editable/deletable today, auto-expires next day */}
      <DailyRatesCard compact />
      <div className="-mt-2 flex justify-end">
        <button
          type="button"
          onClick={() => setActivePage('rates')}
          className="text-[11px] font-medium text-ink-secondary hover:text-gold hover:underline cursor-pointer"
        >
          Open Rates Manager (quality-wise 24K / 22K / 18K / Silver) →
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Entry Form */}
        <div className="lg:col-span-8 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Customer &amp; Supply Details</CardTitle>
              <Button variant="outline" size="sm" onClick={() => setQuickCustOpen(true)}>
                <UserPlus className="w-3.5 h-3.5" /> Quick-Add Customer
              </Button>
            </CardHeader>
            <CardBody className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Customer" required className="sm:col-span-1">
                  <Select
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value);
                      setOrderRefManual(null);
                    }}
                  >
                    <option value="">Select customer...</option>
                    {db.customers
                      .filter((c) => !c.archived)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.customerCode} — {c.fullName} ({c.phone})
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="Invoice Date">
                  <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
                </Field>
                <Field label="Place of Supply">
                  <Select value={placeOfSupplyCode} onChange={(e) => setPlaceOfSupplyCode(e.target.value)}>
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line items-end">
                <Field label="Order / Ref No (Auto per Customer)">
                  <div className="flex gap-1.5">
                    <Input
                      value={orderRef}
                      onChange={(e) => setOrderRefManual(e.target.value)}
                      placeholder="Select customer to auto-generate"
                      className="h-8 text-xs font-medium tabular-nums flex-1"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setOrderRefManual(null)}
                      title="Regenerate next per-customer Order / Ref Number"
                    >
                      Auto
                    </Button>
                  </div>
                </Field>
                <Field label="Salesperson (Optional)">
                  <Input
                    list="salesperson-suggestions"
                    value={salespersonName}
                    onChange={(e) => setSalespersonName(e.target.value)}
                    placeholder="e.g., Rishi / Father"
                    className="h-8 text-xs"
                  />
                  <datalist id="salesperson-suggestions">
                    {Array.from(
                      new Set(
                        db.invoices
                          .map((inv) => (inv.salespersonName ?? '').trim())
                          .filter(Boolean)
                      )
                    ).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </Field>
                <label className="flex items-center gap-2 text-xs text-ink-secondary h-8 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameAsBilling}
                    onChange={(e) => setSameAsBilling(e.target.checked)}
                  />
                  <span>Consignee same as billing address</span>
                </label>
              </div>
              {!sameAsBilling && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line bg-subtle/40 -mx-6 px-6 pb-2">
                  <Field label="Consignee Name">
                    <Input
                      value={consignee.recipientName}
                      onChange={(e) => setConsignee((c) => ({ ...c, recipientName: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="Delivery Phone">
                    <Input
                      value={consignee.phone}
                      onChange={(e) => setConsignee((c) => ({ ...c, phone: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="Delivery City / PIN">
                    <Input
                      value={consignee.city}
                      onChange={(e) => setConsignee((c) => ({ ...c, city: e.target.value }))}
                      placeholder="City"
                      className="h-8 text-xs"
                    />
                  </Field>
                  <Field label="Delivery Address" className="sm:col-span-3">
                    <Input
                      value={consignee.address}
                      onChange={(e) => setConsignee((c) => ({ ...c, address: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </Field>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Line Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Jewellery Line Items ({items.length})</h3>
              <Button variant="outline" size="sm" onClick={addBlankItem}>
                <Plus className="w-3.5 h-3.5" /> Add Item
              </Button>
            </div>
            {items.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<PackageOpen className="w-5 h-5" />}
                  title="No jewellery line items"
                  description="This invoice is empty. Add a line item to continue billing, or reset the form to start over."
                  action={
                    <Button variant="gold" size="sm" onClick={addBlankItem}>
                      <Plus className="w-3.5 h-3.5" /> Add First Item
                    </Button>
                  }
                />
              </Card>
            ) : (
              items.map((it, idx) => (
                <LineItemEditor
                  key={it.id}
                  item={it}
                  index={idx}
                  totalCount={items.length}
                  isIntraState={isIntra}
                  products={db.products}
                  metalRates={db.metalRates}
                  dailyRates={effectiveRates}
                  defaultGstRate={db.settings.defaultGstRate}
                  onChange={(u) => setItems((prev) => prev.map((x, i) => (i === idx ? u : x)))}
                  onRemove={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  onDuplicate={() =>
                    setItems((prev) => [...prev, { ...it, id: createId(), customerItemRef: undefined }])
                  }
                  onMoveUp={() => {
                    if (idx === 0) return;
                    setItems((prev) => {
                      const copy = [...prev];
                      [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                      return copy;
                    });
                  }}
                  onMoveDown={() => {
                    if (idx === items.length - 1) return;
                    setItems((prev) => {
                      const copy = [...prev];
                      [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                      return copy;
                    });
                  }}
                />
              ))
            )}
          </div>

          {/* Old Gold Exchange */}
          <Card>
            <CardHeader>
              <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={exchange.enabled}
                  onChange={(e) => setExchange((ex) => ({ ...ex, enabled: e.target.checked }))}
                />
                Old Gold Exchange (Optional)
              </label>
              {exchange.enabled && (
                <Badge tone="gold">
                  Assessed: {formatINR(valuation.exchangeAssessedValue)}
                </Badge>
              )}
            </CardHeader>
            {exchange.enabled && (
              <CardBody className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Field label="Old Wt (g)">
                    <Input
                      type="number"
                      step="0.001"
                      min="0"
                      value={exchange.grossWeight || ''}
                      onChange={(e) =>
                        setExchange((ex) => ({ ...ex, grossWeight: parseNumberInput(e.target.value) }))
                      }
                    />
                  </Field>
                  <Field label="Touch %">
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={exchange.touchPercent || ''}
                      onChange={(e) =>
                        setExchange((ex) => ({ ...ex, touchPercent: parseNumberInput(e.target.value) }))
                      }
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Rate / g (₹)">
                    <Input
                      type="number"
                      min="0"
                      value={exchange.ratePerGram || ''}
                      onChange={(e) =>
                        setExchange((ex) => ({ ...ex, ratePerGram: parseNumberInput(e.target.value) }))
                      }
                    />
                  </Field>
                  <Field label="Deduction (₹)">
                    <Input
                      type="number"
                      min="0"
                      value={exchange.deductionAmount || ''}
                      onChange={(e) =>
                        setExchange((ex) => ({ ...ex, deductionAmount: parseNumberInput(e.target.value) }))
                      }
                    />
                  </Field>
                </div>

                {/* Old gold is a settlement/credit by default, NOT a GST discount.
                    The pre-GST mode is an explicit accountant-configurable exception. */}
                <details className="group rounded-lg border border-line bg-subtle/40 px-3 py-2">
                  <summary className="cursor-pointer list-none text-[11px] font-semibold text-ink-secondary flex items-center justify-between gap-2">
                    <span>
                      GST / Settlement treatment:{' '}
                      <span className={exchange.taxTreatment === 'after_gst' ? 'text-success' : 'text-warning'}>
                        {exchange.taxTreatment === 'after_gst'
                          ? 'Credit applied AFTER GST (recommended)'
                          : 'Reduce taxable value BEFORE GST (advanced)'}
                      </span>
                    </span>
                    <span className="text-ink-muted group-open:rotate-180 transition-transform">▾</span>
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    <Field label="Tax Treatment (auditable)">
                      <Select
                        value={exchange.taxTreatment}
                        onChange={(e) =>
                          setExchange((ex) => ({
                            ...ex,
                            taxTreatment: e.target.value as ExchangeTaxTreatment,
                          }))
                        }
                      >
                        <option value="after_gst">
                          After GST — old gold is a payment/credit, GST charged fully on new jewellery
                        </option>
                        <option value="before_gst">
                          Before GST — reduce taxable value (only if your accountant confirms this treatment)
                        </option>
                      </Select>
                    </Field>
                    <p className="text-[10.5px] leading-relaxed text-ink-muted">
                      For an individual customer exchanging personal old jewellery, the old-gold purchase and
                      the new jewellery sale are normally separate considerations, so the exchange credit is
                      applied <strong>after</strong> GST and shown under Settlement. The Before-GST option is
                      retained only for a documented, accountant-approved scheme and is recorded on the invoice.
                    </p>
                  </div>
                </details>
              </CardBody>
            )}
          </Card>

          <Card>
            <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Invoice-Level Discount (₹)">
                <Input
                  type="number"
                  min="0"
                  value={invoiceDiscount || ''}
                  onChange={(e) => setInvoiceDiscount(parseNumberInput(e.target.value))}
                  placeholder="0"
                />
              </Field>
              <Field label="Invoice Notes / Remarks">
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={1}
                  placeholder="Optional delivery or stone remarks"
                />
              </Field>
            </CardBody>
          </Card>
        </div>

        {/* RIGHT: Live Invoice Preview & Payment.
            On desktop this is a fixed-height sticky panel: the summary body scrolls
            internally while the GST / grand-total footer stays permanently visible. */}
        <div className="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-[68px] lg:h-[calc(100vh-84px)]">
          <Card className="border-brand/25 flex flex-col lg:flex-1 lg:min-h-0">
            <div className="bg-brand text-white px-4 py-3 flex items-center justify-between rounded-t-xl">
              <div>
                <div className="text-xs font-semibold">{db.settings.shopName}</div>
                <div className="text-[10px] text-slate-300">Live GST Invoice Summary</div>
              </div>
              <Badge tone={valuation.totalTax > 0 ? 'gold' : 'neutral'}>
                {valuation.totalTax > 0 ? (isIntra ? 'CGST + SGST' : 'IGST') : 'GST Excluded'}
              </Badge>
            </div>
            <CardBody className="p-4 space-y-2.5 text-xs tabular-nums lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-subtle/60 px-2.5 py-2 text-center">
                <div>
                  <div className="text-[9px] uppercase tracking-wide text-ink-muted">Gross</div>
                  <div className="text-[11px] font-bold text-ink tabular-nums">{valuation.totalGrossWeight.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-wide text-ink-muted">Stone</div>
                  <div className="text-[11px] font-bold text-ink tabular-nums">{valuation.totalStoneWeight.toFixed(3)}</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-wide text-ink-muted">Net</div>
                  <div className="text-[11px] font-bold text-ink tabular-nums">{valuation.totalNetWeight.toFixed(3)}</div>
                </div>
              </div>
              {valuation.totalWastageWeight > 0 && (
                <div className="flex justify-between text-ink-secondary">
                  <span>Wastage Weight</span>
                  <span className="font-semibold text-ink">
                    +{valuation.totalWastageWeight.toFixed(3)} g
                  </span>
                </div>
              )}
              <div className="flex justify-between text-ink-secondary">
                <span>Billable Weight (Net + Wastage)</span>
                <span className="font-semibold text-ink">
                  {valuation.totalBillableWeight.toFixed(3)} g
                </span>
              </div>
              {valuation.metalWeightSubtotals.length > 0 && (
                <div className="rounded-lg bg-subtle/60 px-2.5 py-1.5 space-y-1 text-[10.5px]">
                  {valuation.metalWeightSubtotals.map((m) => (
                    <div key={m.metalType} className="flex justify-between text-ink-secondary">
                      <span className="capitalize font-medium">{m.metalType} Net Wt</span>
                      <span className="tabular-nums">
                        {m.netWeight.toFixed(3)} {m.unit}
                        <span className="text-ink-muted ml-1">(Grs {m.grossWeight.toFixed(3)})</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between text-ink-secondary">
                <span>Metal Value</span>
                <span>{formatINR(valuation.totalGoldValue)}</span>
              </div>
              {valuation.totalWastage > 0 && (
                <div className="flex justify-between text-ink-secondary">
                  <span>Wastage / KDM</span>
                  <span>{formatINR(valuation.totalWastage)}</span>
                </div>
              )}
              {valuation.totalLabour > 0 && (
                <div className="flex justify-between text-ink-secondary">
                  <span>Labour / Making</span>
                  <span>{formatINR(valuation.totalLabour)}</span>
                </div>
              )}
              {(valuation.totalStoneCharges + valuation.totalOtherCharges) > 0 && (
                <div className="flex justify-between text-ink-secondary">
                  <span>Stone + Other Charges</span>
                  <span>{formatINR(valuation.totalStoneCharges + valuation.totalOtherCharges)}</span>
                </div>
              )}
              {valuation.totalItemDiscounts > 0 && (
                <div className="flex justify-between text-danger">
                  <span>Item Discounts</span>
                  <span>-{formatINR(valuation.totalItemDiscounts)}</span>
                </div>
              )}
              {valuation.invoiceDiscount > 0 && (
                <div className="flex justify-between text-danger">
                  <span>Invoice Discount</span>
                  <span>-{formatINR(valuation.invoiceDiscount)}</span>
                </div>
              )}
              {panCheck.requiredWarning && (
                <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft p-2.5 text-[11px] text-warning">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{panCheck.message}</span>
                </div>
              )}
            </CardBody>

            {/* GST + TOTAL FOOTER — fixed flex child, always visible (never scrolls away) */}
            <div className="shrink-0 rounded-b-xl border-t border-line bg-surface px-4 py-3 space-y-1.5 text-xs tabular-nums shadow-[0_-10px_24px_-20px_rgba(12,59,78,0.55)]">
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-0.5 border-b border-dashed border-line">
                <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-muted">
                  GST on all items
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => applyGstToAll(db.settings.defaultGstRate)}
                    title={`Set every item's GST rate to ${db.settings.defaultGstRate}% (each item keeps its Extra/Included mode)`}
                    className="h-6 px-2 rounded-md border border-line-strong bg-surface text-[10px] font-semibold text-ink-secondary hover:bg-subtle cursor-pointer"
                  >
                    Default {db.settings.defaultGstRate}%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyGstToAll(0)}
                    title="Exclude GST from every item — CGST/SGST become ₹0"
                    className="h-6 px-2 rounded-md border border-gold/50 bg-gold-soft text-[10px] font-bold text-gold hover:bg-gold/15 cursor-pointer"
                  >
                    Exclude GST (0%)
                  </button>
                </div>
              </div>

              <div className="flex justify-between font-medium text-ink">
                <span>Taxable Subtotal</span>
                <span>{formatINR(valuation.taxableSubtotal)}</span>
              </div>
              {isIntra ? (
                <>
                  <div className="flex justify-between text-ink-secondary">
                    <span>{gstLabel('CGST', valuation.cgstTotal)}</span>
                    <span>{formatINR(valuation.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between text-ink-secondary">
                    <span>{gstLabel('SGST', valuation.sgstTotal)}</span>
                    <span>{formatINR(valuation.sgstTotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-ink-secondary">
                  <span>{gstLabel('IGST', valuation.igstTotal)}</span>
                  <span>{formatINR(valuation.igstTotal)}</span>
                </div>
              )}
              <div className="flex justify-between text-ink-secondary">
                <span>Total GST</span>
                <span className={valuation.totalTax > 0 ? 'font-semibold text-ink' : 'text-success font-semibold'}>
                  {formatINR(valuation.totalTax)}
                </span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Round Off</span>
                <span>{formatINR(valuation.roundOff)}</span>
              </div>
              <div className="border-t border-line pt-2 flex justify-between items-center text-base font-bold text-ink">
                <span>Grand Total</span>
                <span className="text-brand">{formatINR(valuation.grandTotal)}</span>
              </div>
              <p className="text-[11px] text-ink-muted italic leading-snug">
                {amountToIndianWords(valuation.grandTotal)}
              </p>

              {/* Settlement: credits and final payable — all from the same engine result */}
              <div className="rounded-lg border border-line bg-subtle/40 px-2.5 py-2 space-y-1">
                <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-ink-muted">
                  Settlement
                </div>
                {exchange.enabled && valuation.exchangeAssessedValue > 0 && (
                  <div className="flex justify-between text-[11px] text-gold font-semibold">
                    <span>Old Gold Exchange Credit</span>
                    <span>-{formatINR(valuation.exchangeAssessedValue)}</span>
                  </div>
                )}
                {existingAdvance > 0 && (
                  <div
                    className="flex justify-between text-[11px] text-ink-secondary"
                    title="Customer's unallocated advance. It is not auto-applied to this new bill; use Settle Outstanding after invoicing to allocate it."
                  >
                    <span>Advance on Account (not auto-applied)</span>
                    <span>{formatINR(existingAdvance)}</span>
                  </div>
                )}
                {paidNowEffective > 0 && (
                  <div className="flex justify-between text-[11px] text-success font-semibold">
                    <span>Paid Now ({payMethod.replace('_', ' ')})</span>
                    <span>-{formatINR(paidNowEffective)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center border-t border-line pt-1.5 text-sm font-extrabold">
                  <span className="text-ink">Balance Payable</span>
                  <span className={balancePayable > 0 ? 'text-danger' : 'text-success'}>
                    {formatINR(balancePayable)}
                  </span>
                </div>
              </div>

              {valuation.totalTax <= 0 && (
                <p className="flex items-center gap-1 text-[10.5px] font-semibold text-success not-italic">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  GST excluded — CGST/SGST are ₹0.00 on this bill.
                </p>
              )}
              <Button variant="gold" size="lg" className="w-full !mt-2" onClick={handleIssueInvoice}>
                <CheckCircle2 className="w-4 h-4" /> Issue GST Invoice &amp; Print
              </Button>
            </div>
          </Card>

          {/* Optional Immediate Receipt */}
          <Card className="shrink-0">
            <CardHeader>
              <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={collectNow}
                  onChange={(e) => {
                    setCollectNow(e.target.checked);
                    if (e.target.checked) setPaidNow(valuation.grandTotal);
                  }}
                />
                Collect Payment Receipt Now
              </label>
            </CardHeader>
            {collectNow && (
              <CardBody className="p-4 space-y-3">
                <Field label="Responsible Admin (Mandatory)" required>
                  <Select
                    required
                    value={responsibleAdminId}
                    onChange={(e) => setResponsibleAdminId(e.target.value)}
                  >
                    <option value="">-- Select Admin 01–04 --</option>
                    {db.admins.filter((a) => a.isActive).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.displayName}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 gap-2.5">
                  <Field label="Amount Paid (₹)">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={paidNow || ''}
                      onChange={(e) => setPaidNow(parseNumberInput(e.target.value))}
                      placeholder="0"
                      className="tabular-nums font-semibold"
                    />
                  </Field>
                  <Field label="Method">
                    <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="cheque">Cheque</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Reference (Optional)">
                  <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI / Card / Cheque Ref" />
                </Field>
              </CardBody>
            )}
          </Card>
        </div>
      </div>

      {/* Quick-Add Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick-Add Customer"
        subtitle="Register a customer without leaving Sales & Billing."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickCustomer} className="space-y-3">
          <Field label="Full Name" required>
            <Input required value={qcName} onChange={(e) => setQcName(e.target.value)} />
          </Field>
          <Field label="Phone Number" required>
            <Input required value={qcPhone} onChange={(e) => setQcPhone(e.target.value)} />
          </Field>
          <Field label="City">
            <Input value={qcCity} onChange={(e) => setQcCity(e.target.value)} />
          </Field>
          <Field label="PAN (Optional)">
            <Input value={qcPan} onChange={(e) => setQcPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setQuickCustOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Add &amp; Select</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

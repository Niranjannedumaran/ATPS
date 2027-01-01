import React, { useEffect, useMemo, useState } from 'react';
import { Plus, FileSpreadsheet, ArrowRightCircle, Copy, CheckCircle2, FileText } from 'lucide-react';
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
import {
  calculateDocumentValuation,
  type MetalType,
  type ValuationItemInput,
} from '@/lib/domain/valuation';
import {
  getEffectiveDailyRates,
  rateForMetal,
  type EffectiveDailyRates,
} from '@/lib/domain/dailyRates';
import { INDIAN_STATES, isIntraStateSupply } from '@/lib/domain/gst';
import { formatINR } from '@/lib/domain/money';
import { nextCustomerDocumentNumber } from '@/lib/domain/numbering';
import { createId, formatDateIN, parseNumberInput, todayISO } from '@/lib/utils';
import type { EstimateStatus } from '@/types/models';

function createBlankItem(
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

export const EstimatesPage: React.FC = () => {
  const {
    db,
    saveEstimate,
    updateEstimateStatus,
    convertEstimateToInvoice,
    estimatePrefillProducts,
    clearEstimatePrefill,
    setPrintInvoiceId,
    activeAdmin,
    globalSearch,
  } = useCrm();
  const toast = useToast();

  const today = todayISO();
  const effectiveRates = useMemo(() => getEffectiveDailyRates(db.settings, today), [db.settings, today]);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [customerId, setCustomerId] = useState('');
  const [estimateDate, setEstimateDate] = useState(today);
  const [validUntil, setValidUntil] = useState('');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(db.settings.stateCode || '33');
  const [items, setItems] = useState<ValuationItemInput[]>(() => [
    createBlankItem(db.settings.defaultGstRate, getEffectiveDailyRates(db.settings, todayISO())),
  ]);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [notes, setNotes] = useState('');

  // Handle "Move to Estimate" from Products page
  useEffect(() => {
    if (estimatePrefillProducts.length === 0) return;
    const rates = getEffectiveDailyRates(db.settings, todayISO());
    const prefilled: ValuationItemInput[] = estimatePrefillProducts.map((p) => ({
      ...createBlankItem(db.settings.defaultGstRate, rates, p.metalType),
      productId: p.id,
      description: p.name,
      metalType: p.metalType,
      quality: p.quality,
      purityPercent: p.purityPercent,
      hsnCode: p.hsnCode,
      huid: p.huid,
      grossWeight: p.defaultGrossWeight,
      stoneWeight: p.defaultStoneWeight,
    }));
    setEditingId(undefined);
    setCustomerId('');
    setEstimateDate(todayISO());
    setValidUntil('');
    setPlaceOfSupplyCode(db.settings.stateCode || '33');
    setInvoiceDiscount(0);
    setNotes('');
    setItems(prefilled);
    setBuilderOpen(true);
    clearEstimatePrefill();
  }, [estimatePrefillProducts, clearEstimatePrefill, db.settings]);

  const isIntra = isIntraStateSupply(db.settings.stateCode, placeOfSupplyCode);
  const nextEstimateNumber = useMemo(() => {
    if (editingId || !customerId) return '';
    return nextCustomerDocumentNumber(db, customerId, 'estimate')?.number ?? '';
  }, [db, customerId, editingId]);
  const valuation = useMemo(
    () =>
      calculateDocumentValuation({
        items,
        supplierStateCode: db.settings.stateCode,
        placeOfSupplyCode,
        invoiceDiscount,
      }),
    [items, db.settings.stateCode, placeOfSupplyCode, invoiceDiscount]
  );

  const openNew = () => {
    setEditingId(undefined);
    setCustomerId('');
    setEstimateDate(todayISO());
    setValidUntil('');
    setPlaceOfSupplyCode(db.settings.stateCode || '33');
    setItems([
      createBlankItem(
        db.settings.defaultGstRate,
        getEffectiveDailyRates(db.settings, todayISO())
      ),
    ]);
    setInvoiceDiscount(0);
    setNotes('');
    setBuilderOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!estimateDate) {
      toast.error('Please select an estimate date.');
      return;
    }
    if (validUntil && validUntil < estimateDate) {
      toast.error('Valid Until date cannot be earlier than the estimate date.');
      return;
    }
    if (items.length === 0) {
      toast.error('Add at least one jewellery item to this estimate.');
      return;
    }
    const res = saveEstimate({
      id: editingId,
      customerId,
      estimateDate,
      validUntil: validUntil || undefined,
      placeOfSupplyCode,
      items,
      invoiceDiscount,
      notes,
      responsibleAdminId: activeAdmin?.id,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not save estimate.');
      return;
    }
    toast.success(`Saved estimate ${res.estimate?.estimateNumber}.`);
    setBuilderOpen(false);
  };

  const handleConvert = (estimateId: string) => {
    const res = convertEstimateToInvoice(estimateId, activeAdmin?.id);
    if (!res.ok) {
      toast.error(res.error || 'Conversion failed.');
      return;
    }
    toast.success(`Converted to Invoice ${res.invoice?.invoiceNumber}. Original estimate preserved.`);
    if (res.invoice) setPrintInvoiceId(res.invoice.id);
  };

  const estimateQuery = globalSearch.trim().toLowerCase();
  const visibleEstimates = useMemo(() => {
    if (!estimateQuery) return db.estimates;
    const terms = estimateQuery.split(/\s+/).filter(Boolean);
    return db.estimates.filter((est) => {
      const haystack = [
        est.estimateNumber,
        est.customerSnapshot.fullName,
        est.customerSnapshot.phone,
        est.customerSnapshot.customerCode,
        est.notes,
        ...est.items.flatMap((it) => [it.description, it.huid, it.quality]),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }, [db.estimates, estimateQuery]);

  const statusTone = (s: EstimateStatus) => {
    if (s === 'converted') return 'success';
    if (s === 'approved') return 'brand';
    if (s === 'rejected' || s === 'expired') return 'danger';
    if (s === 'sent') return 'info';
    return 'neutral';
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Estimates & Quotations"
        description="Prepare jewellery quotations with manual rates and convert directly to GST invoices without altering snapshotted valuations."
        actions={
          <Button variant="gold" size="sm" onClick={openNew}>
            <Plus className="w-3.5 h-3.5" /> New Estimate
          </Button>
        }
      />

      <Card>
        {db.estimates.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="w-5 h-5" />}
            title="No estimates yet"
            description="Create a quotation for a customer or send an item from Products & Jewellery."
            action={
              <Button variant="gold" size="sm" onClick={openNew}>
                <Plus className="w-3.5 h-3.5" /> Create Estimate
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle/70 text-[11px] uppercase text-ink-muted border-b border-line">
                <tr>
                  <th className="px-4 py-2.5">Estimate #</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5 text-right">Net Wt</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visibleEstimates.map((est) => (
                  <tr
                    key={est.id}
                    className={`hover:bg-subtle/40 ${
                      est.status === 'converted'
                        ? 'bg-success-soft/25 hover:bg-success-soft/45'
                        : est.status === 'rejected' || est.status === 'expired'
                        ? 'opacity-60'
                        : ''
                    }`}
                  >
                    <td className="px-4 py-2.5 font-semibold text-brand">
                      <span className={est.status === 'converted' ? 'inline-flex items-center gap-1.5' : ''}>
                        {est.status === 'converted' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />
                        )}
                        {est.estimateNumber}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{est.customerSnapshot.fullName}</td>
                    <td className="px-4 py-2.5 tabular-nums text-ink-secondary">
                      {formatDateIN(est.estimateDate)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {est.totalNetWeight.toFixed(3)} g
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                      {formatINR(est.grandTotal)}
                    </td>
                    <td className="px-4 py-2.5">
                      {est.status === 'converted' ? (
                        <Badge tone="success">Converted → {est.convertedInvoiceNumber}</Badge>
                      ) : (
                        <Select
                          value={est.status}
                          onChange={(e) => updateEstimateStatus(est.id, e.target.value as EstimateStatus)}
                          className="h-7 text-[11px] w-28"
                        >
                          <option value="draft">Draft</option>
                          <option value="sent">Sent</option>
                          <option value="approved">Approved</option>
                          <option value="rejected">Rejected</option>
                          <option value="expired">Expired</option>
                        </Select>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {est.status === 'converted' && est.convertedInvoiceId && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPrintInvoiceId(est.convertedInvoiceId!)}
                            title={`View invoice ${est.convertedInvoiceNumber ?? ''}`}
                          >
                            <FileText className="w-3.5 h-3.5 text-brand" /> Invoice
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingId(undefined);
                            setCustomerId(est.customerId);
                            setEstimateDate(todayISO());
                            setPlaceOfSupplyCode(est.placeOfSupplyCode);
                            setItems(
                              est.items.map(({ computed: _c, ...rest }) => ({
                                ...rest,
                                id: createId(),
                                customerItemRef: undefined,
                              }))
                            );
                            setInvoiceDiscount(est.invoiceDiscount);
                            setValidUntil('');
                            setNotes(est.notes ?? '');
                            setBuilderOpen(true);
                          }}
                          title="Duplicate as new estimate"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </Button>
                        {est.status !== 'converted' &&
                          (est.status === 'rejected' || est.status === 'expired' ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled
                              title={`A ${est.status} estimate cannot be converted. Reopen it by changing its status first.`}
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5" /> Move to Invoice
                            </Button>
                          ) : (
                            <Button variant="gold" size="sm" onClick={() => handleConvert(est.id)}>
                              <ArrowRightCircle className="w-3.5 h-3.5" /> Move to Invoice
                            </Button>
                          ))}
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
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingId ? 'Edit Estimate' : 'Create Jewellery Estimate'}
        maxWidth="max-w-5xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Field label="Customer" required className="sm:col-span-2">
              <Select required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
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
            {!editingId && nextEstimateNumber && (
              <Field label="Next Estimate No (per customer)">
                <div className="h-9 px-3 rounded-lg border border-line bg-subtle flex items-center text-xs font-semibold tabular-nums text-ink">
                  {nextEstimateNumber}
                </div>
              </Field>
            )}
            <Field label="Estimate Date" required>
              <Input required type="date" value={estimateDate} onChange={(e) => setEstimateDate(e.target.value)} />
            </Field>
            <Field label="Valid Until">
              <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Place of Supply">
              <Select value={placeOfSupplyCode} onChange={(e) => setPlaceOfSupplyCode(e.target.value)}>
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Estimate Discount (₹)">
              <Input
                type="number"
                min="0"
                value={invoiceDiscount || ''}
                onChange={(e) => setInvoiceDiscount(parseNumberInput(e.target.value))}
                placeholder="0"
              />
            </Field>
            <Field label="Notes">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional remarks" />
            </Field>
          </div>

          <div className="space-y-3">
            {items.length === 0 ? (
              <div className="rounded-xl border border-line bg-surface">
                <EmptyState
                  icon={<FileSpreadsheet className="w-5 h-5" />}
                  title="No line items in this estimate"
                  description="Add a jewellery item to build the quotation."
                  action={
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={() =>
                        setItems([
                          createBlankItem(
                            db.settings.defaultGstRate,
                            getEffectiveDailyRates(db.settings, todayISO())
                          ),
                        ])
                      }
                    >
                      <Plus className="w-3.5 h-3.5" /> Add First Item
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                {items.map((it, idx) => (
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
                    adjustedResult={valuation.items[idx]}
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
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      createBlankItem(
                        db.settings.defaultGstRate,
                        getEffectiveDailyRates(db.settings, todayISO())
                      ),
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" /> Add Another Item
                </Button>
              </>
            )}
          </div>

          <Card className="bg-subtle/40">
            <CardBody className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs tabular-nums">
              <div>
                Net Wt: <strong>{valuation.totalNetWeight.toFixed(3)} g</strong>
                {valuation.totalWastageWeight > 0 && (
                  <>
                    {' '}· Wastage Wt: <strong>{valuation.totalWastageWeight.toFixed(3)} g</strong> · Billable Wt:{' '}
                    <strong>{valuation.totalBillableWeight.toFixed(3)} g</strong>
                  </>
                )}
                {' '}· Taxable: <strong>{formatINR(valuation.taxableSubtotal)}</strong> · Tax:{' '}
                <strong>{formatINR(valuation.totalTax)}</strong>
              </div>
              <div className="text-base font-bold text-brand">
                Estimated Total: {formatINR(valuation.grandTotal)}
              </div>
            </CardBody>
          </Card>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBuilderOpen(false)}>Cancel</Button>
            <Button variant="gold" type="submit">Save Estimate</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

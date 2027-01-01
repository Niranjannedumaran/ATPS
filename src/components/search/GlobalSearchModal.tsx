import React, { useMemo } from 'react';
import {
  Users,
  FileText,
  Wallet,
  Gem,
  FileSpreadsheet,
  Search,
  X,
} from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { formatINR } from '@/lib/domain/money';
import { formatDateIN } from '@/lib/utils';

interface GlobalSearchOverlayProps {
  onClose: () => void;
}

function matchesQuery(query: string, fields: Array<string | number | undefined | null>): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return false;
  const haystack = fields
    .filter((f) => f !== undefined && f !== null && f !== '')
    .map((f) => String(f).toLowerCase())
    .join(' ');
  // Every entered word must match somewhere in the record (supports single word or multi-word partial search)
  return terms.every((t) => haystack.includes(t));
}

export const GlobalSearchOverlay: React.FC<GlobalSearchOverlayProps> = ({ onClose }) => {
  const {
    db,
    globalSearch,
    setGlobalSearch,
    openCustomerDetail,
    setPrintInvoiceId,
    setPrintReceiptId,
    setActivePage,
  } = useCrm();

  const q = globalSearch.trim();

  const results = useMemo(() => {
    const emptyTotals = { customers: 0, invoices: 0, receipts: 0, products: 0, estimates: 0 };
    if (!q) {
      return {
        customers: [],
        invoices: [],
        receipts: [],
        products: [],
        estimates: [],
        totals: emptyTotals,
      };
    }

    const customerMatches = db.customers
      .filter((c) =>
        matchesQuery(q, [
          c.customerCode,
          c.id,
          c.fullName,
          c.phone,
          c.altPhone,
          c.fathersName,
          c.mothersName,
          c.email,
          c.address,
          c.city,
          c.state,
          c.pincode,
          c.gstin,
          c.pan,
          c.category,
          c.notes,
        ])
      );

    const invoiceMatches = db.invoices
      .filter((i) =>
        matchesQuery(q, [
          i.invoiceNumber,
          i.orderRef,
          i.sourceEstimateNumber,
          i.salespersonName,
          i.responsibleAdminName,
          i.createdBy,
          i.customerSnapshot.customerCode,
          i.customerSnapshot.fullName,
          i.customerSnapshot.phone,
          i.customerSnapshot.gstin,
          i.customerSnapshot.pan,
          i.consigneeSnapshot?.recipientName,
          i.consigneeSnapshot?.phone,
          i.notes,
          ...i.items.flatMap((it) => [it.description, it.huid, it.quality, it.hsnCode, it.metalType]),
        ])
      );

    const receiptMatches = db.receipts
      .filter((r) =>
        matchesQuery(q, [
          r.receiptNumber,
          r.primaryInvoiceNumber,
          r.customerName,
          r.customerCode,
          r.paymentMethod,
          r.transactionRef,
          r.responsibleAdminName,
          r.paymentHandlerName,
          r.createdBy,
          r.remarks,
        ])
      );

    const productMatches = db.products
      .filter((p) =>
        matchesQuery(q, [
          p.productCode,
          p.id,
          p.name,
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
          p.notes,
        ])
      );

    const estimateMatches = db.estimates
      .filter((e) =>
        matchesQuery(q, [
          e.estimateNumber,
          e.customerSnapshot.fullName,
          e.customerSnapshot.phone,
          e.customerSnapshot.customerCode,
          e.notes,
          ...e.items.flatMap((it) => [it.description, it.huid, it.quality]),
        ])
      );

    return {
      customers: customerMatches.slice(0, 8),
      invoices: invoiceMatches.slice(0, 8),
      receipts: receiptMatches.slice(0, 8),
      products: productMatches.slice(0, 8),
      estimates: estimateMatches.slice(0, 5),
      totals: {
        customers: customerMatches.length,
        invoices: invoiceMatches.length,
        receipts: receiptMatches.length,
        products: productMatches.length,
        estimates: estimateMatches.length,
      },
    };
  }, [db, q]);

  if (!q) return null;

  const totalCount =
    results.totals.customers +
    results.totals.invoices +
    results.totals.receipts +
    results.totals.products +
    results.totals.estimates;

  const finish = () => {
    setGlobalSearch('');
    onClose();
  };

  return (
    <div className="no-print absolute left-0 right-0 top-[60px] z-40 px-3 sm:px-6 pointer-events-none">
      <div className="pointer-events-auto max-w-3xl mx-auto rounded-xl border border-line-strong bg-surface shadow-2xl overflow-hidden max-h-[75vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-line bg-subtle/60 text-xs">
          <div className="flex items-center gap-2 text-ink-secondary">
            <Search className="w-3.5 h-3.5 text-gold" />
            <span>
              <strong>{totalCount}</strong> match(es) for “<strong className="text-ink">{q}</strong>” across all tabs
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setGlobalSearch('');
              onClose();
            }}
            className="p-1 rounded hover:bg-line text-ink-muted hover:text-ink cursor-pointer"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-y-auto divide-y divide-line p-2 space-y-1">
          {totalCount === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              No customers, invoices, receipts, products, or estimates matched “{q}”.
            </div>
          ) : (
            <>
              {results.customers.length > 0 && (
                <div className="pb-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Users className="w-3 h-3" /> Customers ({results.customers.length}
                    {results.totals.customers > results.customers.length
                      ? ` of ${results.totals.customers}`
                      : ''}
                    )
                  </div>
                  {results.customers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        openCustomerDetail(c.id);
                        finish();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-subtle flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">
                          {c.fullName}{' '}
                          <span className="text-brand font-normal">({c.customerCode})</span>
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          Ph: {c.phone}
                          {c.fathersName ? ` · Father: ${c.fathersName}` : ''}
                          {c.mothersName ? ` · Mother: ${c.mothersName}` : ''}
                          {c.city ? ` · ${c.city}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] text-gold shrink-0">Open Profile</span>
                    </button>
                  ))}
                </div>
              )}

              {results.invoices.length > 0 && (
                <div className="py-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <FileText className="w-3 h-3" /> Invoices &amp; Order Refs ({results.invoices.length}
                    {results.totals.invoices > results.invoices.length
                      ? ` of ${results.totals.invoices}`
                      : ''}
                    )
                  </div>
                  {results.invoices.map((inv) => (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => {
                        setPrintInvoiceId(inv.id);
                        finish();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-subtle flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">
                          <span className="text-brand">{inv.invoiceNumber}</span>
                          {inv.orderRef && (
                            <span className="ml-1.5 text-[11px] font-normal text-gold">
                              [Order: {inv.orderRef}]
                            </span>
                          )}
                          <span className="ml-1.5 font-normal">— {inv.customerSnapshot.fullName}</span>
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {formatDateIN(inv.invoiceDate)} · {inv.items.map((i) => i.description).join(', ')}
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums shrink-0">
                        {formatINR(inv.grandTotal, { decimals: 0 })}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.receipts.length > 0 && (
                <div className="py-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Wallet className="w-3 h-3" /> Receipts ({results.receipts.length}
                    {results.totals.receipts > results.receipts.length
                      ? ` of ${results.totals.receipts}`
                      : ''}
                    )
                  </div>
                  {results.receipts.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setPrintReceiptId(r.id);
                        finish();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-subtle flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">
                          <span className="text-brand">{r.receiptNumber}</span> — {r.customerName}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {formatDateIN(r.receiptDate)} · Admin: {r.responsibleAdminName}
                          {r.paymentHandlerName ? ` · Handler: ${r.paymentHandlerName}` : ''}
                          {r.transactionRef ? ` · Ref: ${r.transactionRef}` : ''}
                        </div>
                      </div>
                      <span className="font-semibold text-success tabular-nums shrink-0">
                        {formatINR(r.amountReceived, { decimals: 0 })}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.products.length > 0 && (
                <div className="py-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Gem className="w-3 h-3" /> Products ({results.products.length}
                    {results.totals.products > results.products.length
                      ? ` of ${results.totals.products}`
                      : ''}
                    )
                  </div>
                  {results.products.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActivePage('products');
                        setGlobalSearch(p.productCode);
                        onClose();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-subtle flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">
                          {p.name} <span className="text-brand font-normal">({p.productCode})</span>
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {p.quality} · {p.category}
                          {p.huid ? ` · HUID: ${p.huid}` : ''}
                          {p.sku ? ` · SKU: ${p.sku}` : ''}
                        </div>
                      </div>
                      <span className="text-[11px] text-ink-secondary shrink-0">
                        Stock: {p.stockQuantity}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.estimates.length > 0 && (
                <div className="py-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <FileSpreadsheet className="w-3 h-3" /> Estimates ({results.estimates.length}
                    {results.totals.estimates > results.estimates.length
                      ? ` of ${results.totals.estimates}`
                      : ''}
                    )
                  </div>
                  {results.estimates.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        setActivePage('estimates');
                        setGlobalSearch(e.estimateNumber);
                        onClose();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-subtle flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">
                          <span className="text-brand">{e.estimateNumber}</span> — {e.customerSnapshot.fullName}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {formatDateIN(e.estimateDate)} · {e.status}
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums shrink-0">
                        {formatINR(e.grandTotal, { decimals: 0 })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

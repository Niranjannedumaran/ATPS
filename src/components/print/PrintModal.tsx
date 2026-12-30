import React, { useState } from 'react';
import { Printer, X, Diamond, ExternalLink, RefreshCw, Ban, Share2, Copy } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { amountToIndianWords } from '@/lib/domain/numberToWords';
import { formatDateIN } from '@/lib/utils';
import { BisHallmarkLogo } from './BisHallmarkLogo';
import { QrCodeSvg } from '@/components/qr/QrCodeSvg';
import {
  buildDigitalInvoiceQrUrl,
  buildShopVCard,
  buildUpiPaymentUri,
} from '@/lib/domain/qr';

/** Strip any legacy "Admin 01 —" prefix so signature & bill show ONLY the person's name. */
function cleanAdminName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Admin\s*0?\d+\s*[—\-:]\s*/i, '').trim();
}

/** Minimal geometric diamond crest for authentic white-paper jewellery bill header. */
const JewelleryCrest: React.FC = () => (
  <div className="w-12 h-12 rounded-full border border-slate-300 bg-slate-50 flex items-center justify-center shrink-0">
    <Diamond className="w-6 h-6 text-[#0c3b4e]" strokeWidth={1.6} />
  </div>
);

/** Clean UPI Scan-to-Pay box rendered when shop has a UPI ID configured. */
const UpiScanBox: React.FC<{ upiId?: string; qrDataUrl?: string }> = ({ upiId, qrDataUrl }) => {
  if (!upiId && !qrDataUrl) return null;
  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="text-[10px] font-bold text-slate-700 mb-1.5">Scan to Pay</div>
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt="UPI QR Code"
          className="w-[74px] h-[74px] border border-slate-300 p-1 bg-white object-contain"
        />
      ) : (
        <div className="w-[74px] h-[74px] border border-dashed border-slate-400 bg-slate-50 flex flex-col items-center justify-center p-1 text-[8px] text-slate-500 leading-tight">
          <span className="font-bold text-slate-700">UPI</span>
          <span className="mt-0.5 break-all">{upiId}</span>
        </div>
      )}
    </div>
  );
};

export const PrintOverlays: React.FC = () => {
  const {
    db,
    printInvoiceId,
    setPrintInvoiceId,
    printReceiptId,
    setPrintReceiptId,
    getActiveQrTokenForInvoice,
    regenerateInvoiceQrToken,
    revokeInvoiceQrToken,
  } = useCrm();
  const toast = useToast();

  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [copyLabel, setCopyLabel] = useState<
    'Original for Recipient' | 'Duplicate for Transporter' | 'Triplicate for Supplier'
  >('Original for Recipient');

  const invoice = printInvoiceId ? db.invoices.find((i) => i.id === printInvoiceId) : null;
  const receipt = printReceiptId ? db.receipts.find((r) => r.id === printReceiptId) : null;

  if (!invoice && !receipt) return null;

  const activeQrToken = invoice ? getActiveQrTokenForInvoice(invoice.id) : undefined;
  const qrBaseOrigin = db.settings.publicPortalUrl?.trim()
    ? db.settings.publicPortalUrl.trim().replace(/\/+$/, '')
    : undefined;
  const digitalQrUrl = activeQrToken
    ? buildDigitalInvoiceQrUrl(activeQrToken.token, qrBaseOrigin)
    : '';
  const upiQrUri =
    invoice && db.settings.upiQrEnabled !== false && invoice.shopSnapshot.upiId
      ? buildUpiPaymentUri({
          upiId: invoice.shopSnapshot.upiId,
          payeeName: invoice.shopSnapshot.shopName,
          amount: invoice.balanceDue > 0 ? invoice.balanceDue : undefined,
          transactionNote: invoice.invoiceNumber,
        })
      : '';
  const contactQrData =
    invoice && db.settings.contactQrEnabled
      ? buildShopVCard({
          shopName: db.settings.shopName,
          phone: db.settings.phone,
          secondaryPhone: db.settings.secondaryPhone,
          email: db.settings.email,
          address: `${db.settings.address}, ${db.settings.city} - ${db.settings.pincode}`,
        })
      : '';

  const handlePrint = () => {
    window.print();
  };

  const handlePreviewPortal = () => {
    if (!invoice) return;
    const tok = activeQrToken ?? regenerateInvoiceQrToken(invoice.id);
    if (!tok) return;
    const url = buildDigitalInvoiceQrUrl(tok.token, qrBaseOrigin);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleShareBillLink = async () => {
    if (!invoice) return;
    const tok = activeQrToken ?? regenerateInvoiceQrToken(invoice.id);
    if (!tok) return;
    const url = buildDigitalInvoiceQrUrl(tok.token, qrBaseOrigin);
    const shareText = `${db.settings.shopName} — Digital GST Invoice ${invoice.invoiceNumber} (${formatINR(invoice.grandTotal)}): ${url}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${db.settings.shopName} — ${invoice.invoiceNumber}`,
          text: `Your digital jewellery bill from ${db.settings.shopName}`,
          url,
        });
        return;
      } catch {
        // User cancelled or share sheet rejected — fall back cleanly
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        toast.success('Digital bill QR link copied! Paste in WhatsApp or SMS to share.');
        return;
      }
    } catch {
      // Fallback below
    }
    // Ultimate mobile-friendly fallback: open WhatsApp share directly
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyBillLink = async () => {
    if (!invoice) return;
    const tok = activeQrToken ?? regenerateInvoiceQrToken(invoice.id);
    if (!tok) return;
    const url = buildDigitalInvoiceQrUrl(tok.token, qrBaseOrigin);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Bill QR link copied to clipboard.');
    } catch {
      window.prompt('Copy this digital bill link:', url);
    }
  };

  // Keep compact ruled rows so the entire GST invoice fits cleanly on 1 A4 page
  const invoiceBlankRows = invoice ? Math.max(0, 4 - invoice.items.length) : 0;
  // Look up linked invoice for Payment Receipt so CGST / SGST / Taxable breakdown shows clearly
  const receiptLinkedInvoice = receipt?.primaryInvoiceId
    ? db.invoices.find((i) => i.id === receipt.primaryInvoiceId)
    : null;

  const sheetMaxWidth = paperSize === 'A5' ? 'max-w-[148mm]' : 'max-w-[210mm]';

  return (
    <div className="fixed inset-0 z-50 bg-black/65 overflow-y-auto flex flex-col items-center p-4 sm:p-8 print:static print:bg-white print:p-0 print:block">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print sticky top-0 z-10 w-full max-w-[210mm] flex flex-wrap items-center justify-between gap-2.5 bg-surface border border-line rounded-xl px-4 py-2.5 mb-4 shadow-lg">
        <div className="text-xs sm:text-sm font-semibold text-ink">
          {invoice
            ? `${invoice.invoiceNumber} (${paperSize} GST Invoice)`
            : `${receipt?.receiptNumber} (${paperSize} Payment Receipt)`}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as 'A4' | 'A5')}
            className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-xs text-ink cursor-pointer"
          >
            <option value="A4">A4 Size</option>
            <option value="A5">A5 Compact</option>
          </select>
          {invoice && (
            <>
              <select
                value={copyLabel}
                onChange={(e) =>
                  setCopyLabel(
                    e.target.value as
                      | 'Original for Recipient'
                      | 'Duplicate for Transporter'
                      | 'Triplicate for Supplier'
                  )
                }
                className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-xs text-ink cursor-pointer"
              >
                <option value="Original for Recipient">Original for Recipient</option>
                <option value="Duplicate for Transporter">Duplicate for Transporter</option>
                <option value="Triplicate for Supplier">Triplicate for Supplier</option>
              </select>
              <Button variant="outline" size="sm" onClick={handleShareBillLink} title="Share Bill QR Link on Phone / WhatsApp">
                <Share2 className="w-3.5 h-3.5" /> Share QR
              </Button>
              <Button variant="ghost" size="sm" onClick={handleCopyBillLink} title="Copy Bill QR Link">
                <Copy className="w-3.5 h-3.5" />
              </Button>
              <Button variant="outline" size="sm" onClick={handlePreviewPortal} title="Open Digital Customer Portal">
                <ExternalLink className="w-3.5 h-3.5" /> Open Bill
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => regenerateInvoiceQrToken(invoice.id)}
                title="Regenerate Digital QR Token"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </Button>
              {activeQrToken && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => revokeInvoiceQrToken(invoice.id)}
                  title="Revoke Digital QR Token"
                >
                  <Ban className="w-3.5 h-3.5 text-danger" />
                </Button>
              )}
            </>
          )}
          <Button variant="gold" size="sm" onClick={handlePrint}>
            <Printer className="w-4 h-4" /> Print / PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPrintInvoiceId(null);
              setPrintReceiptId(null);
            }}
          >
            <X className="w-4 h-4" /> Close
          </Button>
        </div>
      </div>

      {/* Clear warning if printing QR from localhost without a public URL */}
      {invoice &&
        !db.settings.publicPortalUrl?.trim() &&
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
          <div className="no-print w-full max-w-[210mm] mb-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-2 text-xs text-warning">
            <strong>Phone QR Notice:</strong> You are on <code>localhost</code>, which phones cannot reach. Print from your <strong>Vercel URL</strong> (<code>https://...vercel.app</code>) or set <strong>Settings → Public Portal / LAN URL</strong> so phones open the bill immediately.
          </div>
        )}

      {/* ====================================================================
          1. AUTHENTIC INDIAN JEWELLERY SHOWROOM — GST TAX INVOICE (A4 / A5)
         ==================================================================== */}
      {invoice && (
        <div
          className={`print-sheet w-full ${sheetMaxWidth} bg-white text-slate-900 border-[1.5px] border-slate-800 shadow-2xl font-sans text-[11px] leading-snug`}
        >
          {/* Top micro bar: GSTIN | Document Title | Copy Label */}
          <div className="grid grid-cols-3 items-center px-5 py-1.5 border-b border-slate-300 text-[10px]">
            <div className="font-semibold text-slate-700">
              GSTIN: <span className="text-slate-900">{invoice.shopSnapshot.gstin || '—'}</span>
            </div>
            <div className="text-center font-bold tracking-[0.14em] uppercase text-slate-900">
              GST INVOICE {invoice.status === 'cancelled' ? '• CANCELLED' : ''}
            </div>
            <div className="text-right text-slate-600 font-medium">{copyLabel}</div>
          </div>

          {/* Centered Showroom Header flanked by Crest & BIS Hallmark */}
          <div className="flex items-center justify-between gap-4 px-5 py-2.5 border-b-[1.5px] border-slate-800">
            <JewelleryCrest />
            <div className="text-center flex-1 space-y-0.5">
              <h1 className="text-[21px] font-bold tracking-wide text-[#0c3b4e] leading-tight">
                {invoice.shopSnapshot.shopName}
              </h1>
              <div className="text-[9px] font-bold tracking-[0.22em] uppercase text-slate-700">
                GOLD • SILVER • DIAMOND
              </div>
              <p className="text-[10px] text-slate-700">{invoice.shopSnapshot.address}</p>
              <p className="text-[9.5px] text-slate-600">
                {db.settings.tagline} · Ph: <strong className="text-slate-800">{invoice.shopSnapshot.phone}</strong>
              </p>
            </div>
            <div className="flex flex-col items-end shrink-0">
              <BisHallmarkLogo className="w-14 h-12" showLabel={false} />
            </div>
          </div>

          {/* Customer & Consignee (left) | Invoice Metadata (right) */}
          <div className="grid grid-cols-12 border-b border-slate-400">
            <div className="col-span-7 border-r border-slate-400">
              <div className="bg-[#eef5f8] px-4 py-1 text-[10px] font-bold text-[#0c3b4e] border-b border-slate-300">
                Details of Receiver | Billed to:
              </div>
              <div className="px-4 py-2 space-y-0.5">
                <div className="text-[12px] font-bold text-slate-900">
                  {invoice.customerSnapshot.fullName}
                  <span className="ml-2 text-[10px] font-normal text-slate-500">
                    ({invoice.customerSnapshot.customerCode})
                  </span>
                </div>
                {(invoice.customerSnapshot.address || invoice.customerSnapshot.city) && (
                  <div className="text-slate-700">
                    {[
                      invoice.customerSnapshot.address,
                      invoice.customerSnapshot.city,
                      invoice.customerSnapshot.state,
                      invoice.customerSnapshot.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
                <div className="text-slate-800">
                  <strong>Contact:</strong> {invoice.customerSnapshot.phone}
                  <span className="ml-4">
                    <strong>State:</strong> {invoice.placeOfSupplyName} - {invoice.placeOfSupplyCode}
                  </span>
                </div>
                {(invoice.customerSnapshot.gstin || invoice.customerSnapshot.pan) && (
                  <div className="flex flex-wrap gap-x-5 text-slate-800 pt-0.5">
                    {invoice.customerSnapshot.gstin && (
                      <span><strong>GSTIN:</strong> {invoice.customerSnapshot.gstin}</span>
                    )}
                    {invoice.customerSnapshot.pan && (
                      <span><strong>PAN:</strong> {invoice.customerSnapshot.pan}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Consignee / Shipped To Panel */}
              <div className="bg-[#eef5f8] px-4 py-1 text-[9.5px] font-bold text-[#0c3b4e] border-y border-slate-300">
                Details of Consignee | Shipped to:
              </div>
              <div className="px-4 py-1.5 text-[10px] text-slate-700">
                {invoice.sameAsBilling === false && invoice.consigneeSnapshot?.recipientName ? (
                  <>
                    <div className="font-semibold text-slate-900">
                      {invoice.consigneeSnapshot.recipientName}
                      {invoice.consigneeSnapshot.phone ? ` · Ph: ${invoice.consigneeSnapshot.phone}` : ''}
                    </div>
                    <div>
                      {[
                        invoice.consigneeSnapshot.address,
                        invoice.consigneeSnapshot.city,
                        invoice.consigneeSnapshot.state,
                        invoice.consigneeSnapshot.pincode,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </div>
                  </>
                ) : (
                  <div>
                    <strong>{invoice.customerSnapshot.fullName}</strong> — Same as billing address ({invoice.placeOfSupplyName} - {invoice.placeOfSupplyCode})
                  </div>
                )}
              </div>
            </div>

            <div className="col-span-5 px-4 py-2 text-[10px]">
              <table className="w-full border-separate border-spacing-y-0.5">
                <tbody>
                  <tr>
                    <td className="font-semibold text-slate-700 w-[46%]">Invoice No</td>
                    <td className="w-2.5 text-slate-500">:</td>
                    <td className="font-bold text-slate-900 tabular-nums">{invoice.invoiceNumber}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Date</td>
                    <td className="text-slate-500">:</td>
                    <td className="tabular-nums text-slate-900">{formatDateIN(invoice.invoiceDate)}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Supply Type</td>
                    <td className="text-slate-500">:</td>
                    <td className="text-slate-900">
                      {invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'}
                    </td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Place of Supply</td>
                    <td className="text-slate-500">:</td>
                    <td className="text-slate-900">{invoice.placeOfSupplyName} ({invoice.placeOfSupplyCode})</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Reverse Charge</td>
                    <td className="text-slate-500">:</td>
                    <td className="text-slate-900">{invoice.reverseCharge ? 'Yes' : 'No'}</td>
                  </tr>
                  {invoice.orderRef && (
                    <tr>
                      <td className="font-semibold text-slate-700">Order / Ref No</td>
                      <td className="text-slate-500">:</td>
                      <td className="text-slate-900">{invoice.orderRef}</td>
                    </tr>
                  )}
                  {invoice.salespersonName && (
                    <tr>
                      <td className="font-semibold text-slate-700">Salesperson</td>
                      <td className="text-slate-500">:</td>
                      <td className="text-slate-900">{invoice.salespersonName}</td>
                    </tr>
                  )}
                  {invoice.responsibleAdminName && (
                    <tr>
                      <td className="font-semibold text-slate-700">Managed By</td>
                      <td className="text-slate-500">:</td>
                      <td className="font-semibold text-slate-900">
                        {cleanAdminName(invoice.responsibleAdminName)}
                      </td>
                    </tr>
                  )}
                  {invoice.sourceEstimateNumber && (
                    <tr>
                      <td className="font-semibold text-slate-700">Ref Estimate</td>
                      <td className="text-slate-500">:</td>
                      <td className="text-slate-900">{invoice.sourceEstimateNumber}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tall Ruled Jewellery Item Table */}
          <div className="px-4 pt-3 pb-2">
            <table className="w-full border-collapse border border-slate-500 text-[10px]">
              <thead>
                <tr className="bg-[#eef5f8] text-slate-900">
                  <th className="border border-slate-400 px-1.5 py-2 text-center w-7">#</th>
                  <th className="border border-slate-400 px-2 py-2 text-left">Name of Product / Description</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center w-12">HSN<div className="text-[7.5px] font-normal text-slate-600">(Code)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center w-14">Purity<div className="text-[7.5px] font-normal text-slate-600">(Quality)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-14">Grs. Wt<div className="text-[7.5px] font-normal text-slate-600">(Total g)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-12">Stone<div className="text-[7.5px] font-normal text-slate-600">(Wt g)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-14">Net Wt<div className="text-[7.5px] font-normal text-slate-600">(Metal g)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-16">Rate/g</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-16">Mkg. Chg.<div className="text-[7.5px] font-normal text-slate-600">(Wast./Lab.)</div></th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-18">Taxable</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center w-10">GST%</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right w-16">GST Amt</th>
                  <th className="border border-slate-400 px-2 py-2 text-right w-18">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((it, i) => (
                  <tr key={it.id} className="align-top">
                    <td className="border-x border-slate-300 px-1.5 py-2 text-center tabular-nums">{i + 1}</td>
                    <td className="border-x border-slate-300 px-2 py-2">
                      <div className="font-semibold text-slate-900">
                        {it.description}
                        <span className="ml-1.5 text-[8.5px] font-normal uppercase text-slate-500">
                          [{it.metalType}]
                        </span>
                      </div>
                      <div className="text-[8px] text-slate-500 mt-0.5 leading-snug">
                        {it.quantity > 1 ? `Qty: ${it.quantity} · ` : ''}
                        {it.huid ? `HUID: ${it.huid} · ` : ''}
                        Wastage({it.wastageMode}): {formatINR(it.computed.wastage, { decimals: 0 })}
                        {it.computed.wastageWeight > 0
                          ? ` · Wastage Wt: ${it.computed.wastageWeight.toFixed(3)} g · Billable Wt: ${it.computed.billableWeight.toFixed(3)} g`
                          : ''}
                        {' · '}Labour({it.labourMode}): {formatINR(it.computed.labour, { decimals: 0 })}
                        {it.computed.stoneCharges > 0 ? ` · Stone: ${formatINR(it.computed.stoneCharges, { decimals: 0 })}` : ''}
                        {it.computed.otherCharges > 0 ? ` · Other: ${formatINR(it.computed.otherCharges, { decimals: 0 })}` : ''}
                        {it.discount > 0 ? ` · Disc: ${formatINR(it.discount, { decimals: 0 })}` : ''}
                        {it.useManualOverride ? ` · Override Adj: ${formatINR(it.computed.overrideAdjustment)}` : ''}
                      </div>
                    </td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-center">{it.hsnCode}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-center font-medium">{it.quality}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.grossWeight.toFixed(3)}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.stoneWeight.toFixed(3)}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums font-semibold">{it.computed.netWeight.toFixed(3)}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.ratePerGram.toFixed(0)}</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums">
                      {(it.computed.wastage + it.computed.labour + it.computed.stoneCharges + it.computed.otherCharges).toFixed(0)}
                    </td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums font-medium">
                      {it.computed.taxableValue.toFixed(2)}
                    </td>
                    <td className="border-x border-slate-300 px-1 py-2 text-center tabular-nums">{it.gstRatePercent}%</td>
                    <td className="border-x border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.computed.totalTax.toFixed(2)}</td>
                    <td className="border-x border-slate-300 px-2 py-2 text-right tabular-nums font-semibold">
                      {it.computed.lineTotal.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {/* Authentic vertical blank ruled rows */}
                {Array.from({ length: invoiceBlankRows }).map((_, idx) => (
                  <tr key={`blank-${idx}`} className="h-[20px]">
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                    <td className="border-x border-slate-300" />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#eef5f8] font-bold text-slate-900 border-t border-slate-500">
                  <td colSpan={4} className="border border-slate-400 px-2 py-2 text-right">
                    Total :
                  </td>
                  <td className="border border-slate-400 px-1.5 py-2 text-right tabular-nums">
                    {invoice.totalGrossWeight.toFixed(3)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-2 text-right tabular-nums">
                    {invoice.totalStoneWeight.toFixed(3)}
                  </td>
                  <td className="border border-slate-400 px-1.5 py-2 text-right tabular-nums">
                    {invoice.totalNetWeight.toFixed(3)}
                  </td>
                  <td colSpan={2} className="border border-slate-400 px-1.5 py-2" />
                  <td className="border border-slate-400 px-1.5 py-2 text-right tabular-nums">
                    {invoice.taxableSubtotal.toFixed(2)}
                  </td>
                  <td className="border border-slate-400 px-1 py-2" />
                  <td className="border border-slate-400 px-1.5 py-2 text-right tabular-nums">
                    {invoice.totalTax.toFixed(2)}
                  </td>
                  <td className="border border-slate-400 px-2 py-2 text-right tabular-nums">
                    {invoice.grandTotal.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Metal-Wise Weight Subtotals */}
          {invoice.metalWeightSubtotals && invoice.metalWeightSubtotals.length > 0 && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 px-4 py-1.5 bg-slate-50 border-b border-slate-300 text-[9.5px] tabular-nums">
              <span className="font-bold uppercase tracking-wider text-slate-600">
                Weight Summary:
              </span>
              {invoice.metalWeightSubtotals.map((m) => (
                <span key={m.metalType} className="text-slate-700">
                  <strong className="capitalize">{m.metalType}</strong>: Grs {m.grossWeight.toFixed(3)} {m.unit}
                  {' | '}Stone {m.stoneWeight.toFixed(3)} {m.unit}
                  {' | '}Net <strong>{m.netWeight.toFixed(3)} {m.unit}</strong>
                </span>
              ))}
              {(invoice.totalWastageWeight ?? 0) > 0 && (
                <span className="text-slate-700">
                  <strong>Wastage Wt</strong>: {(invoice.totalWastageWeight ?? 0).toFixed(3)} g
                  {' | '}Net + Wastage <strong>{(invoice.totalBillableWeight ?? invoice.totalNetWeight).toFixed(3)} g</strong>
                </span>
              )}
            </div>
          )}

          {/* Amount in Words */}
          <div className="px-4 py-1.5 text-[10.5px] border-b border-slate-300">
            <span className="text-slate-600 font-semibold">Amount in Words: </span>
            <span className="font-bold text-slate-900">{amountToIndianWords(invoice.grandTotal)}</span>
          </div>

          {/* Bottom Split: Bank Details | Scan to Pay | Totals Box */}
          <div className="print-break-avoid grid grid-cols-12 gap-3 px-4 py-2 border-b border-slate-300 items-start">
            <div className="col-span-4 space-y-1 text-[10px] text-slate-700">
              <div className="font-bold text-slate-900 text-[10.5px] mb-1">Bank Details:</div>
              {invoice.shopSnapshot.bankName ? (
                <>
                  <div><strong>Bank:</strong> {invoice.shopSnapshot.bankName}</div>
                  <div><strong>A/C No:</strong> {invoice.shopSnapshot.accountNumber || '—'}</div>
                  <div><strong>IFSC:</strong> {invoice.shopSnapshot.ifscCode || '—'}</div>
                  <div><strong>Branch:</strong> {invoice.shopSnapshot.branch || '—'}</div>
                </>
              ) : (
                <div className="text-slate-500 italic">Configure bank details in Settings.</div>
              )}
              {invoice.shopSnapshot.upiId && (
                <div><strong>UPI ID:</strong> {invoice.shopSnapshot.upiId}</div>
              )}
            </div>

            <div className="col-span-3 flex flex-wrap items-start justify-center gap-3">
              {db.settings.digitalPortalEnabled !== false &&
                db.settings.customerQrEnabled !== false &&
                digitalQrUrl && (
                  <QrCodeSvg
                    value={digitalQrUrl}
                    size={paperSize === 'A5' ? 78 : 96}
                    label="Scan to Save Your Bill Digitally"
                    sublabel="Instant PDF"
                  />
                )}
              {upiQrUri ? (
                <QrCodeSvg
                  value={upiQrUri}
                  size={72}
                  label="Scan to Pay (UPI)"
                  sublabel={invoice.shopSnapshot.upiId}
                />
              ) : (
                <UpiScanBox upiId={invoice.shopSnapshot.upiId} qrDataUrl={db.settings.upiQrDataUrl} />
              )}
              {contactQrData && (
                <QrCodeSvg
                  value={contactQrData}
                  size={66}
                  label="Save Our Contact"
                />
              )}
            </div>

            <div className="col-span-5">
              <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
                <tbody>
                  {(invoice.invoiceDiscount > 0 || invoice.totalItemDiscounts > 0) && (
                    <tr className="text-rose-700">
                      <td className="border border-slate-300 px-3 py-1.5">
                        Total Discount
                      </td>
                      <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums">
                        -{(invoice.invoiceDiscount + invoice.totalItemDiscounts).toFixed(2)}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-700">Taxable Amount</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums font-medium">
                      {invoice.taxableSubtotal.toFixed(2)}
                    </td>
                  </tr>
                  {invoice.supplyType === 'intra_state' ? (
                    <>
                      <tr>
                        <td className="border border-slate-300 px-3 py-1.5 text-slate-700">CGST</td>
                        <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums">
                          {invoice.cgstTotal.toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-1.5 text-slate-700">SGST</td>
                        <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums">
                          {invoice.sgstTotal.toFixed(2)}
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td className="border border-slate-300 px-3 py-1.5 text-slate-700">IGST</td>
                      <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums">
                        {invoice.igstTotal.toFixed(2)}
                      </td>
                    </tr>
                  )}
                  {invoice.exchange?.enabled && (
                    <tr className="bg-amber-50/70">
                      <td className="border border-slate-300 px-3 py-1.5 text-amber-900">
                        Old Gold Exchange
                      </td>
                      <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums text-amber-900">
                        -{invoice.exchange.assessedValue.toFixed(2)}
                      </td>
                    </tr>
                  )}
                  {invoice.roundOff !== 0 && (
                    <tr>
                      <td className="border border-slate-300 px-3 py-1.5 text-slate-700">Round Off</td>
                      <td className="border border-slate-300 px-3 py-1.5 text-right tabular-nums">
                        {invoice.roundOff.toFixed(2)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-[#eef5f8] font-bold text-slate-900 text-[12px]">
                    <td className="border border-slate-400 px-3 py-2">Grand Total</td>
                    <td className="border border-slate-400 px-3 py-2 text-right tabular-nums">
                      {formatINR(invoice.grandTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1 text-emerald-700">Paid</td>
                    <td className="border border-slate-300 px-3 py-1 text-right tabular-nums text-emerald-700 font-semibold">
                      {formatINR(invoice.paidAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1 text-rose-700 font-semibold">Balance Pending</td>
                    <td className="border border-slate-300 px-3 py-1 text-right tabular-nums text-rose-700 font-bold">
                      {formatINR(invoice.balanceDue)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Declaration & Authorised Signatory ONLY (No Customer Signature on GST Invoice per Section 12) */}
          <div className="print-break-avoid grid grid-cols-12 gap-4 px-5 py-2.5 items-end">
            <div className="col-span-8 text-[9px] text-slate-600 leading-snug space-y-0.5">
              <div className="font-bold text-slate-900 text-[9.5px]">
                Declaration &amp; Legal Terms (E. &amp; O.E.):
              </div>
              <div className="whitespace-pre-line">{db.settings.termsAndConditions}</div>
              <div className="text-slate-700 pt-0.5">
                • <strong>Tax Payable on Reverse Charge:</strong> {invoice.reverseCharge ? 'Yes' : 'No (Forward Charge)'}.
                {' '}• BIS Hallmark purity applies where marked with HUID.
                {' '}• <em>E. &amp; O.E.</em> (Errors &amp; Omissions Excepted).
              </div>
            </div>
            <div className="col-span-4 text-right pt-3">
              <div className="inline-block min-w-[175px] text-center">
                <div className="text-[12px] font-semibold text-[#0c3b4e] pb-1 min-h-[20px]">
                  {cleanAdminName(invoice.responsibleAdminName || invoice.createdBy)}
                </div>
                <div className="border-t border-slate-500 pt-1 text-[10px] text-slate-800">
                  For <strong>{invoice.shopSnapshot.shopName}</strong>
                  <div className="text-[9.5px] font-semibold text-slate-700 mt-0.5">
                    Authorised Signatory
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-center text-[9px] text-slate-500 pb-2">
            This is a computer-generated GST Tax Invoice.
          </div>
        </div>
      )}

      {/* ====================================================================
          2. AUTHENTIC INDIAN JEWELLERY SHOWROOM — PAYMENT RECEIPT (A4)
         ==================================================================== */}
      {receipt && (
        <div className="print-sheet w-full max-w-[196mm] bg-white text-slate-900 border-[1.5px] border-slate-800 shadow-2xl font-sans text-[11px] leading-snug">
          {/* Top micro bar */}
          <div className="grid grid-cols-3 items-center px-5 py-1.5 border-b border-slate-300 text-[10px]">
            <div className="font-semibold text-slate-700">
              GSTIN: <span className="text-slate-900">{db.settings.gstin || '—'}</span>
            </div>
            <div className="text-center font-bold tracking-[0.16em] uppercase text-slate-900">
              PAYMENT RECEIPT {receipt.status === 'cancelled' ? '• REVERSED' : ''}
            </div>
            <div className="text-right text-slate-600 font-medium">Original Customer Copy</div>
          </div>

          {/* Showroom Header flanked by Crest & BIS Hallmark */}
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b-[1.5px] border-slate-800">
            <JewelleryCrest />
            <div className="text-center flex-1 space-y-0.5">
              <h1 className="text-[24px] font-bold tracking-wide text-[#0c3b4e] leading-tight">
                {db.settings.shopName}
              </h1>
              <div className="text-[9.5px] font-bold tracking-[0.22em] uppercase text-slate-700">
                GOLD • SILVER • DIAMOND
              </div>
              <p className="text-[10.5px] text-slate-700 pt-0.5">
                {db.settings.address}, {db.settings.city} - {db.settings.pincode}
              </p>
              <p className="text-[10px] text-slate-600">
                {db.settings.tagline} · Ph:{' '}
                <strong className="text-slate-800">
                  {db.settings.phone}
                  {db.settings.secondaryPhone ? ` / ${db.settings.secondaryPhone}` : ''}
                </strong>
              </p>
            </div>
            <BisHallmarkLogo className="w-16 h-14" showLabel={false} />
          </div>

          {/* Received From | Receipt Details */}
          <div className="grid grid-cols-12 border-b border-slate-400">
            <div className="col-span-7 border-r border-slate-400">
              <div className="bg-[#eef5f8] px-4 py-1 text-[10px] font-bold text-[#0c3b4e] border-b border-slate-300">
                Received With Thanks From:
              </div>
              <div className="px-4 py-3 space-y-1">
                <div className="text-[14px] font-bold text-slate-900">{receipt.customerName}</div>
                <div className="text-[10.5px] text-slate-600">
                  Customer ID: <strong className="text-slate-800">{receipt.customerCode}</strong>
                </div>
                <div className="text-[10.5px] text-slate-600">
                  Purpose / Allocation (For):{' '}
                  <strong className="text-slate-800">
                    {receipt.primaryInvoiceNumber
                      ? `Against Invoice ${receipt.primaryInvoiceNumber}`
                      : 'On-Account / Advance (Future Purchase)'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="col-span-5 px-4 py-2.5 text-[10.5px]">
              <table className="w-full border-separate border-spacing-y-1">
                <tbody>
                  <tr>
                    <td className="font-semibold text-slate-700 w-[45%]">Receipt No</td>
                    <td className="w-3 text-slate-500">:</td>
                    <td className="font-bold text-slate-900 tabular-nums">{receipt.receiptNumber}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Date</td>
                    <td className="text-slate-500">:</td>
                    <td className="tabular-nums text-slate-900">{formatDateIN(receipt.receiptDate)}</td>
                  </tr>
                  <tr>
                    <td className="font-semibold text-slate-700">Payment Mode</td>
                    <td className="text-slate-500">:</td>
                    <td className="uppercase font-semibold text-slate-900">
                      {receipt.paymentMethod.replace('_', ' ')}
                    </td>
                  </tr>
                  {receipt.transactionRef && (
                    <tr>
                      <td className="font-semibold text-slate-700">Ref / UTR</td>
                      <td className="text-slate-500">:</td>
                      <td className="text-slate-900">{receipt.transactionRef}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Formal Amount Box + Indian Words */}
          <div className="px-5 py-4 border-b border-slate-300 space-y-3">
            <div className="flex items-center justify-between border border-slate-400 bg-[#eef5f8] px-5 py-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Amount Received (INR)
                </div>
                <div className="text-[11px] font-semibold text-slate-900 mt-1">
                  {amountToIndianWords(receipt.amountReceived)}
                </div>
              </div>
              <div className="text-[22px] font-bold text-[#0c3b4e] tabular-nums pl-5 border-l border-slate-400">
                {formatINR(receipt.amountReceived)}
              </div>
            </div>

            {/* Ruled Payment Particulars Table */}
            <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-400 px-3 py-1.5 text-left w-10">#</th>
                  <th className="border border-slate-400 px-3 py-1.5 text-left">Payment Mode (How Paid)</th>
                  <th className="border border-slate-400 px-3 py-1.5 text-left">Reference (Txn / Cheque #)</th>
                  <th className="border border-slate-400 px-3 py-1.5 text-right w-36">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                {receipt.splitPayments.map((sp, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-300 px-3 py-2 uppercase font-medium">
                      {sp.method.replace('_', ' ')}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-slate-600">
                      {sp.reference || receipt.transactionRef || '—'}
                    </td>
                    <td className="border border-slate-300 px-3 py-2 text-right font-semibold tabular-nums">
                      {sp.amount.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Previous / Received / Remaining Balance Row */}
            {(receipt.previousBalance !== undefined || receipt.remainingBalance !== undefined) && (
              <div className="grid grid-cols-3 border border-slate-400 text-[11px] tabular-nums">
                <div className="px-4 py-2 border-r border-slate-300">
                  <div className="text-[9.5px] uppercase font-semibold text-slate-500">Previous Balance (Before)</div>
                  <div className="font-bold text-slate-900 mt-0.5">{formatINR(receipt.previousBalance ?? 0)}</div>
                </div>
                <div className="px-4 py-2 border-r border-slate-300 text-center bg-emerald-50/60">
                  <div className="text-[9.5px] uppercase font-semibold text-emerald-700">Paid Now (Received)</div>
                  <div className="font-bold text-emerald-800 mt-0.5">{formatINR(receipt.amountReceived)}</div>
                </div>
                <div className="px-4 py-2 text-right bg-rose-50/60">
                  <div className="text-[9.5px] uppercase font-semibold text-rose-700">Remaining Balance (Due)</div>
                  <div className="font-bold text-rose-800 mt-0.5">{formatINR(receipt.remainingBalance ?? 0)}</div>
                </div>
              </div>
            )}

            {/* Linked Invoice GST / CGST / SGST Breakdown (when linked to an invoice) */}
            {receiptLinkedInvoice ? (
              <div className="border border-slate-400 rounded-sm overflow-hidden">
                <div className="bg-[#eef5f8] px-3 py-1 text-[9.5px] font-bold uppercase tracking-wider text-[#0c3b4e] border-b border-slate-300">
                  GST / Tax Breakdown — Linked Invoice {receiptLinkedInvoice.invoiceNumber}
                </div>
                <table className="w-full border-collapse text-[10px] tabular-nums">
                  <tbody>
                    <tr>
                      <td className="border-b border-r border-slate-300 px-3 py-1.5 text-slate-600">
                        Taxable Value (Before Tax)
                      </td>
                      <td className="border-b border-r border-slate-300 px-3 py-1.5 text-right font-medium">
                        {formatINR(receiptLinkedInvoice.taxableSubtotal)}
                      </td>
                      {receiptLinkedInvoice.supplyType === 'intra_state' ? (
                        <>
                          <td className="border-b border-r border-slate-300 px-3 py-1.5 text-slate-600">
                            CGST (Central Tax)
                          </td>
                          <td className="border-b border-r border-slate-300 px-3 py-1.5 text-right">
                            {formatINR(receiptLinkedInvoice.cgstTotal)}
                          </td>
                          <td className="border-b border-r border-slate-300 px-3 py-1.5 text-slate-600">
                            SGST (State Tax)
                          </td>
                          <td className="border-b border-slate-300 px-3 py-1.5 text-right">
                            {formatINR(receiptLinkedInvoice.sgstTotal)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td colSpan={3} className="border-b border-r border-slate-300 px-3 py-1.5 text-slate-600">
                            IGST (Inter-State Tax)
                          </td>
                          <td className="border-b border-slate-300 px-3 py-1.5 text-right">
                            {formatINR(receiptLinkedInvoice.igstTotal)}
                          </td>
                        </>
                      )}
                    </tr>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="border-r border-slate-300 px-3 py-1.5">
                        Total GST ({receiptLinkedInvoice.supplyType === 'intra_state' ? 'CGST + SGST' : 'IGST'})
                      </td>
                      <td className="border-r border-slate-300 px-3 py-1.5 text-right">
                        {formatINR(receiptLinkedInvoice.totalTax)}
                      </td>
                      <td className="border-r border-slate-300 px-3 py-1.5 text-rose-700">
                        Discount
                      </td>
                      <td className="border-r border-slate-300 px-3 py-1.5 text-right text-rose-700">
                        {formatINR(receiptLinkedInvoice.invoiceDiscount + receiptLinkedInvoice.totalItemDiscounts)}
                      </td>
                      <td className="border-r border-slate-300 px-3 py-1.5">Invoice Grand Total</td>
                      <td className="px-3 py-1.5 text-right text-[#0c3b4e] font-bold">
                        {formatINR(receiptLinkedInvoice.grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="border border-slate-300 bg-slate-50 px-3 py-2 text-[9.5px] text-slate-600">
                <strong>GST / Tax Note (Advance / On-Account Receipt):</strong> No invoice linked yet. Applicable CGST / SGST (or IGST) will be itemized on the final GST Tax Invoice upon delivery/billing.
              </div>
            )}

            {/* Accountability Strip */}
            <div className="grid grid-cols-3 gap-3 border border-slate-300 bg-slate-50 px-4 py-2 text-[10px]">
              <div>
                <span className="text-slate-500">Managed By: </span>
                <strong className="text-[#0c3b4e]">{cleanAdminName(receipt.responsibleAdminName)}</strong>
              </div>
              <div className="text-center">
                <span className="text-slate-500">Handler (Collected By): </span>
                <strong className="text-slate-800">{cleanAdminName(receipt.paymentHandlerName) || '—'}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Entered By (Typed By): </span>
                <strong className="text-slate-800">{cleanAdminName(receipt.createdBy)}</strong>
              </div>
            </div>

            {receipt.manualRates &&
              (receipt.manualRates.goldRate ||
                receipt.manualRates.silverRate ||
                receipt.manualRates.note) && (
                <div className="border border-slate-300 bg-slate-50 px-3 py-2 text-[10px] text-slate-700">
                  <strong className="text-slate-900">Manual Metal Rates (Admin Record):</strong>{' '}
                  {[
                    receipt.manualRates.goldRate
                      ? `Gold ₹${receipt.manualRates.goldRate.toLocaleString('en-IN')}/g`
                      : null,
                    receipt.manualRates.silverRate
                      ? `Silver ₹${receipt.manualRates.silverRate.toLocaleString('en-IN')}/g`
                      : null,
                    receipt.manualRates.note,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}

            {receipt.remarks && (
              <div className="text-[10.5px] text-slate-700 pt-1">
                <strong>Remarks:</strong> {receipt.remarks}
              </div>
            )}

            {/* Real Scannable UPI / Digital Receipt QRs on Payment Receipt */}
            {(db.settings.upiId || (receipt.primaryInvoiceId && getActiveQrTokenForInvoice(receipt.primaryInvoiceId))) && (
              <div className="flex flex-wrap items-start justify-end gap-4 pt-2 border-t border-slate-200">
                {receipt.primaryInvoiceId &&
                  db.settings.digitalPortalEnabled !== false &&
                  db.settings.customerQrEnabled !== false &&
                  (() => {
                    const rt = getActiveQrTokenForInvoice(receipt.primaryInvoiceId!);
                    if (!rt) return null;
                    return (
                      <QrCodeSvg
                        value={buildDigitalInvoiceQrUrl(rt.token, qrBaseOrigin)}
                        size={68}
                        label="Save Linked Bill"
                        sublabel="Instant PDF"
                      />
                    );
                  })()}
                {db.settings.upiQrEnabled !== false && db.settings.upiId && (
                  <QrCodeSvg
                    value={buildUpiPaymentUri({
                      upiId: db.settings.upiId,
                      payeeName: db.settings.shopName,
                      transactionNote: receipt.receiptNumber,
                    })}
                    size={68}
                    label="Scan to Pay (UPI)"
                    sublabel={db.settings.upiId}
                  />
                )}
              </div>
            )}

            {/* Legal Disclosures for Indian Jewellery Payment Receipt */}
            <div className="rounded-sm border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-[9px] text-slate-600 leading-relaxed space-y-0.5">
              <div className="font-bold text-slate-800 uppercase tracking-wider text-[9px]">
                Legal Declaration &amp; Terms (E. &amp; O.E.)
              </div>
              <div>
                • <strong>State &amp; Code:</strong> {db.settings.state} ({db.settings.stateCode}) ·{' '}
                <strong>Reverse Charge:</strong> No (Not Applicable).
              </div>
              <div>
                • Payment received subject to realization (for cheque / bank transfer / UPI).
                {' '}• For cash/purchases exceeding statutory threshold (₹2,00,000), please verify applicable PAN requirement.
              </div>
              <div>
                • All disputes subject to <strong>{db.settings.city} Jurisdiction</strong> only.
                {' '}• Certified BIS Hallmark jewellery standards apply where marked with HUID.
              </div>
            </div>
          </div>

          {/* Generous Physical Signing Area */}
          <div className="print-break-avoid px-6 pt-16 pb-5 grid grid-cols-3 gap-6 items-end text-[10px]">
            <div className="text-center">
              <div className="border-t border-slate-500 pt-1.5 font-medium text-slate-700">
                Customer Signature
              </div>
            </div>
            <div className="flex flex-col items-center gap-1 text-[9px] text-slate-500">
              <BisHallmarkLogo className="w-12 h-10" showLabel={false} />
              <span>BIS 916 Hallmark</span>
            </div>
            <div className="text-center">
              <div className="text-[12px] font-semibold text-[#0c3b4e] pb-1.5 min-h-[22px]">
                {cleanAdminName(receipt.responsibleAdminName || receipt.createdBy)}
              </div>
              <div className="border-t border-slate-500 pt-1.5 text-slate-700">
                For <strong>{db.settings.shopName}</strong>
                <div className="text-[9px] text-slate-500">Authorised Signatory</div>
              </div>
            </div>
          </div>

          <div className="text-center text-[9px] text-slate-500 pb-2">
            Thank you for choosing {db.settings.shopName}. This is a computer-generated payment receipt.
          </div>
        </div>
      )}
    </div>
  );
};

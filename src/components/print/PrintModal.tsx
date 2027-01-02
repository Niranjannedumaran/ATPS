import React, { useState } from 'react';
import { Printer, X, Diamond, ExternalLink, RefreshCw, Ban, Share2, Copy, CheckCircle2 } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/Primitives';
import { formatINR } from '@/lib/domain/money';
import { receiptPaymentParts } from '@/lib/domain/payments';
import { amountToIndianWords } from '@/lib/domain/numberToWords';
import { NIL, joinOrNil, nilIfBlank, qtyDisplay } from '@/lib/domain/display';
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

function dateOrNil(iso?: string): string {
  if (!iso) return NIL;
  const formatted = formatDateIN(iso);
  return formatted && formatted !== '-' ? formatted : NIL;
}

/** Minimal geometric diamond crest for authentic white-paper jewellery bill header. */
const JewelleryCrest: React.FC<{ className?: string }> = ({ className }) => (
  <div
    className={`w-14 h-14 rounded-2xl border border-[#c5a059]/50 bg-gradient-to-br from-[#fdfaf3] to-[#f4ead4] flex items-center justify-center shrink-0 shadow-sm ${className ?? ''}`}
  >
    <Diamond className="w-7 h-7 text-[#0c3b4e]" strokeWidth={1.4} />
  </div>
);

/** Show the shop's real uploaded logo when available, otherwise the diamond crest. */
const ShopBrandMark: React.FC<{ logoDataUrl?: string; className?: string }> = ({
  logoDataUrl,
  className,
}) => {
  if (logoDataUrl) {
    return (
      <div
        className={`w-14 h-14 rounded-2xl border border-[#e5d9bd] bg-white flex items-center justify-center shrink-0 overflow-hidden shadow-sm ${className ?? ''}`}
      >
        <img
          src={logoDataUrl}
          alt="Shop logo"
          className="max-w-full max-h-full object-contain"
        />
      </div>
    );
  }
  return <JewelleryCrest className={className} />;
};

/** Requested devotional artwork shown on the left side of every printed invoice/receipt. */
const DeityBrandMark: React.FC<{ className?: string }> = ({ className }) => (
  <div
    className={`w-[60px] h-[72px] rounded-xl border border-[#c5a059]/60 bg-transparent overflow-hidden shrink-0 shadow-sm ${className ?? ''}`}
  >
    <img
      src="/deity-logo.webp"
      alt="Temple deity"
      className="block w-full h-full object-contain print:hidden"
    />
    <img
      src="/deity-logo-print.jpg"
      alt=""
      aria-hidden="true"
      className="hidden print:block w-full h-full object-contain"
    />
  </div>
);

/** Section heading with a small gold rule, used across invoice & receipt sheets. */
const DocSectionTitle: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <div
    className={`flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.18em] text-[#0c3b4e]/80 ${className ?? ''}`}
  >
    <span className="inline-block w-4 h-[2px] rounded-full bg-gradient-to-r from-[#c5a059] to-[#e3c98c]" />
    {children}
  </div>
);

/** Clean UPI Scan-to-Pay box rendered when shop has a UPI ID configured. */
const UpiScanBox: React.FC<{ upiId?: string; qrDataUrl?: string }> = ({ upiId, qrDataUrl }) => {
  if (!upiId && !qrDataUrl) return null;
  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="text-[8.5px] font-bold uppercase tracking-[0.14em] text-[#0c3b4e]/75 mb-1 leading-tight">
        Scan to Pay
      </div>
      {qrDataUrl ? (
        <img
          src={qrDataUrl}
          alt="UPI QR Code"
          className="w-[74px] h-[74px] border border-slate-200 p-1 bg-white object-contain rounded"
        />
      ) : (
        <div className="w-[74px] h-[74px] border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-1 text-[8px] text-slate-500 leading-tight rounded">
          <span className="font-bold text-slate-700">UPI</span>
          <span className="mt-0.5 break-all">{upiId}</span>
        </div>
      )}
    </div>
  );
};

/** Small label/value pair used in metadata grids. */
const DetailRow: React.FC<{ label: string; value: React.ReactNode; strong?: boolean }> = ({
  label,
  value,
  strong,
}) => (
  <>
    <td className="w-[44%] py-[1px] pr-1 align-top text-[10.5px] font-medium text-slate-500">{label}</td>
    <td className="w-2.5 py-[1px] align-top text-[10.5px] text-slate-400">:</td>
    <td
      className={`py-[1px] align-top text-[11px] tabular-nums ${
        strong ? 'font-bold text-[#0c3b4e]' : 'font-semibold text-slate-800'
      }`}
    >
      {value}
    </td>
  </>
);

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

  const invoiceMetaRows: Array<[string, string]> = invoice
    ? [
        ['Invoice No', nilIfBlank(invoice.invoiceNumber)],
        ['Date', dateOrNil(invoice.invoiceDate)],
        ['Supply Type', invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'],
        [
          'Place of Supply',
          `${nilIfBlank(invoice.placeOfSupplyName)} (${nilIfBlank(invoice.placeOfSupplyCode)})`,
        ],
        ['Reverse Charge', invoice.reverseCharge ? 'Yes' : 'No'],
        ['Order / Ref No', nilIfBlank(invoice.orderRef)],
        ['Salesperson', nilIfBlank(invoice.salespersonName)],
        ['Managed By', nilIfBlank(cleanAdminName(invoice.responsibleAdminName || invoice.createdBy))],
        ['Ref Estimate', nilIfBlank(invoice.sourceEstimateNumber)],
      ]
    : [];

  const receiptMetaRows: Array<[string, string]> = receipt
    ? [
        ['Receipt No', nilIfBlank(receipt.receiptNumber)],
        ['Date', dateOrNil(receipt.receiptDate)],
        ['Payment Mode', nilIfBlank(receipt.paymentMethod.replace('_', ' ')).toUpperCase()],
        ['Ref / UTR', nilIfBlank(receipt.transactionRef)],
        ['Linked Invoice', nilIfBlank(receipt.primaryInvoiceNumber)],
      ]
    : [];

  return (
    <div className="print-overlay-root fixed inset-0 z-50 bg-black/70 overflow-y-auto overflow-x-hidden overscroll-contain [-webkit-overflow-scrolling:touch] flex flex-col items-center px-3 py-4 sm:px-6 sm:py-6 print:static print:overflow-visible print:bg-white print:p-0 print:block">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print sticky top-0 z-10 shrink-0 w-full max-w-[210mm] mx-auto flex flex-wrap items-center justify-between gap-2.5 bg-surface border border-line rounded-xl px-4 py-2.5 mb-4 shadow-lg">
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

      {/* Info notice when printing QR from localhost without a public URL */}
      {invoice &&
        !db.settings.publicPortalUrl?.trim() &&
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
          <div className="no-print shrink-0 w-full max-w-[210mm] mx-auto mb-3 rounded-lg border border-info/40 bg-info-soft px-4 py-2 text-xs text-info">
            <strong>Phone QR Notice:</strong> You are on <code>localhost</code>, so the printed QR uses the public deployment URL (<code>https://atps-kappa.vercel.app</code>) and works on phones. To use a custom or LAN domain, set <strong>Settings → Public Portal / LAN URL</strong>.
          </div>
        )}

      {/* ====================================================================
          1. PREMIUM JEWELLERY SHOWROOM — GST TAX INVOICE (A4 / A5)
         ==================================================================== */}
      {invoice && (
        <div
          data-paper-size={paperSize}
          className={`print-sheet print-invoice-sheet shrink-0 w-full ${sheetMaxWidth} mx-auto bg-white text-slate-900 shadow-2xl font-sans text-[11.5px] leading-snug border border-slate-200 overflow-hidden`}
        >
          {/* Brand accent bar */}
          <div className="h-1.5 bg-gradient-to-r from-[#0c3b4e] via-[#155873] to-[#c5a059]" />

          {/* Top micro bar: GSTIN | Document Title | Copy Label */}
          <div className="grid grid-cols-3 items-center gap-2 px-4 py-1.5 border-b border-slate-200 text-[10px]">
            <div className="text-slate-500">
              GSTIN: <span className="font-semibold text-slate-900">{nilIfBlank(invoice.shopSnapshot.gstin)}</span>
            </div>
            <div className="text-center font-bold tracking-[0.2em] uppercase text-[#0c3b4e] text-[10.5px]">
              GST Tax Invoice
              {invoice.status === 'cancelled' && <span className="text-rose-600"> • Cancelled</span>}
            </div>
            <div className="text-right text-slate-500 font-medium">{copyLabel}</div>
          </div>

          {/* Showroom Header flanked by Deity Artwork & BIS Hallmark */}
          <div className="flex items-center justify-between gap-4 px-4 py-2 border-b border-slate-200">
            <div className="flex items-center gap-2 shrink-0">
              <DeityBrandMark />
              {db.settings.logoDataUrl && (
                <ShopBrandMark logoDataUrl={db.settings.logoDataUrl} className="w-10 h-10 rounded-xl" />
              )}
            </div>
            <div className="text-center flex-1 space-y-0.5">
              <h1 className="text-[27px] font-bold tracking-wide text-[#0c3b4e] leading-tight">
                {nilIfBlank(invoice.shopSnapshot.shopName)}
              </h1>
              <div className="text-[9px] font-bold tracking-[0.26em] uppercase text-[#b28a3d]">
                Gold • Silver • Diamond • Platinum
              </div>
              <p className="text-[10.5px] text-slate-600 pt-0.5">{nilIfBlank(invoice.shopSnapshot.address)}</p>
              <p className="text-[10px] text-slate-500">
                {db.settings.tagline ? `${db.settings.tagline} · ` : ''}Ph:{' '}
                <strong className="text-slate-800">{nilIfBlank(invoice.shopSnapshot.phone)}</strong>
              </p>
            </div>
            <div className="flex flex-col items-end shrink-0">
              <BisHallmarkLogo className="w-16 h-14" showLabel={false} />
            </div>
          </div>

          {/* Customer & Consignee (left) | Invoice Metadata (right) */}
          <div className="grid grid-cols-12 border-b border-slate-200">
            <div className="col-span-7 border-r border-slate-200 px-4 py-3 space-y-1.5">
              <div>
                <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#0c3b4e]/75 mb-0.5">
                  Details of Receiver | Billed To
                </div>
                <div className="text-[14px] font-bold text-slate-900 leading-tight">
                  {nilIfBlank(invoice.customerSnapshot.fullName)}
                  <span className="ml-2 text-[10.5px] font-medium text-slate-500">
                    ({nilIfBlank(invoice.customerSnapshot.customerCode)})
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-600 mt-0.5">
                  {joinOrNil([
                    invoice.customerSnapshot.address,
                    invoice.customerSnapshot.city,
                    invoice.customerSnapshot.state,
                    invoice.customerSnapshot.pincode,
                  ])}
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[10.5px] text-slate-700 mt-1">
                  <div>
                    <span className="text-slate-500">Contact: </span>
                    <strong>{nilIfBlank(invoice.customerSnapshot.phone)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">State: </span>
                    <strong>
                      {nilIfBlank(invoice.placeOfSupplyName)} - {nilIfBlank(invoice.placeOfSupplyCode)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">GSTIN: </span>
                    <strong>{nilIfBlank(invoice.customerSnapshot.gstin)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">PAN: </span>
                    <strong>{nilIfBlank(invoice.customerSnapshot.pan)}</strong>
                  </div>
                </div>
              </div>

              {/* Consignee / Shipped To Panel */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-1">
                <div className="text-[8.5px] font-bold uppercase tracking-[0.14em] text-slate-500 mb-0.5">
                  Details of Consignee | Shipped To
                </div>
                {invoice.sameAsBilling === false && invoice.consigneeSnapshot?.recipientName ? (
                  <div className="text-[10.5px] text-slate-700 space-y-0.5">
                    <div className="font-semibold text-slate-900">
                      {nilIfBlank(invoice.consigneeSnapshot.recipientName)}
                      <span className="font-normal text-slate-500">
                        {' '}· Ph: {nilIfBlank(invoice.consigneeSnapshot.phone)}
                      </span>
                    </div>
                    <div>
                      {joinOrNil([
                        invoice.consigneeSnapshot.address,
                        invoice.consigneeSnapshot.city,
                        invoice.consigneeSnapshot.state,
                        invoice.consigneeSnapshot.pincode,
                      ])}
                    </div>
                  </div>
                ) : (
                  <div className="text-[10.5px] text-slate-700">
                    <strong>{nilIfBlank(invoice.customerSnapshot.fullName)}</strong> — Same as billing
                    address{' '}
                    <span className="text-slate-500">
                      ({nilIfBlank(invoice.placeOfSupplyName)} - {nilIfBlank(invoice.placeOfSupplyCode)})
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="col-span-5 px-4 py-3 text-[10.5px]">
              <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#0c3b4e]/75 mb-0.5">
                Invoice Details
              </div>
              <table className="w-full border-collapse">
                <tbody>
                  {invoiceMetaRows.map(([label, value], idx) => (
                    <tr key={label} className={idx === 0 ? '' : 'border-t border-slate-100'}>
                      <DetailRow label={label} value={value} strong={label === 'Invoice No'} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Clean Jewellery Item Table */}
          <div className="px-4 pt-2 pb-1.5">
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <table className="w-full border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-[#0c3b4e] text-white border-b-2 border-[#c5a059]">
                    <th className="px-1.5 py-1.5 text-center w-6 font-semibold">#</th>
                    <th className="px-2 py-1.5 text-left font-semibold">Name of Product / Description</th>
                    <th className="px-1.5 py-1.5 text-center w-10 font-semibold">
                      HSN
                      <div className="text-[8px] font-normal text-slate-300">(Code)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-center w-12 font-semibold">
                      Purity
                      <div className="text-[8px] font-normal text-slate-300">(Quality)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-right w-12 font-semibold">
                      Grs. Wt
                      <div className="text-[8px] font-normal text-slate-300">(Total g)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-right w-10 font-semibold">
                      Stone
                      <div className="text-[8px] font-normal text-slate-300">(Wt g)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-right w-12 font-semibold">
                      Net Wt
                      <div className="text-[8px] font-normal text-slate-300">(Metal g)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-right w-[50px] font-semibold">Rate/g</th>
                    <th className="px-1.5 py-1.5 text-right w-14 font-semibold">
                      Mkg. Chg.
                      <div className="text-[8px] font-normal text-slate-300">(Wast./Lab.)</div>
                    </th>
                    <th className="px-1.5 py-1.5 text-right w-[62px] font-semibold">Taxable</th>
                    <th className="px-1.5 py-1.5 text-center w-8 font-semibold">GST%</th>
                    <th className="px-1.5 py-1.5 text-right w-14 font-semibold">GST Amt</th>
                    <th className="px-2 py-1.5 text-right w-[68px] font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.items.map((it, i) => (
                    <tr key={it.id} className="align-top even:bg-[#faf7ef]/70">
                      <td className="px-1.5 py-1 text-center tabular-nums text-slate-400 font-semibold">{i + 1}</td>
                      <td className="px-2 py-1">
                        <div className="font-semibold text-slate-900">
                          {nilIfBlank(it.description)}
                          <span className="ml-1.5 text-[8.5px] font-medium uppercase tracking-wide text-slate-400">
                            [{nilIfBlank(it.metalType)}]
                          </span>
                        </div>
                        {(() => {
                          const details: React.ReactNode[] = [];
                          if (it.customerItemRef) {
                            details.push(
                              <span key="ref">
                                Ref:{' '}
                                <strong className="font-medium text-slate-700">{it.customerItemRef}</strong>
                              </span>
                            );
                          }
                          if (it.huid && it.huid.trim()) {
                            details.push(
                              <span key="huid">
                                HUID:{' '}
                                <strong className="font-medium text-slate-700">{it.huid.trim()}</strong>
                              </span>
                            );
                          }
                          if (typeof it.quantity === 'number' && it.quantity > 0) {
                            details.push(
                              <span key="qty">
                                Qty:{' '}
                                <strong className="font-medium text-slate-700">
                                  {qtyDisplay(it.quantity)}
                                </strong>
                              </span>
                            );
                          }
                          if (it.computed.wastageWeight > 0) {
                            details.push(
                              <span key="wastage-wt">
                                Wastage Wt:{' '}
                                <strong className="font-medium text-slate-700">
                                  {it.computed.wastageWeight.toFixed(3)} g
                                </strong>
                              </span>,
                              <span key="billable-wt">
                                Billable Wt:{' '}
                                <strong className="font-medium text-slate-700">
                                  {it.computed.billableWeight.toFixed(3)} g
                                </strong>
                              </span>
                            );
                          }
                          details.push(
                            <span key="labour">
                              Labour({it.labourMode}):{' '}
                              <strong className="font-medium text-slate-700">
                                {formatINR(it.computed.labour, { decimals: 0 })}
                              </strong>
                            </span>
                          );
                          if (it.discount > 0) {
                            details.push(
                              <span key="disc">
                                Disc:{' '}
                                <strong className="font-medium text-slate-700">
                                  {formatINR(it.discount, { decimals: 0 })}
                                </strong>
                              </span>
                            );
                          }
                          if (it.useManualOverride) {
                            details.push(
                              <span key="override">
                                Override Adj:{' '}
                                <strong className="font-medium text-slate-700">
                                  {formatINR(it.computed.overrideAdjustment)}
                                </strong>
                              </span>
                            );
                          }
                          if (details.length === 0) return null;
                          return (
                            <div className="flex flex-col items-start text-[9px] text-slate-500 mt-0.5 leading-[1.25]">
                              {details}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-1.5 py-1 text-center">{nilIfBlank(it.hsnCode)}</td>
                      <td className="px-1.5 py-1 text-center font-medium">{nilIfBlank(it.quality)}</td>
                      <td className="px-1.5 py-1 text-right tabular-nums">{Number(it.grossWeight || 0).toFixed(3)}</td>
                      <td className="px-1.5 py-1 text-right tabular-nums">{Number(it.stoneWeight || 0).toFixed(3)}</td>
                      <td className="px-1.5 py-1 text-right tabular-nums font-semibold">
                        {it.computed.netWeight.toFixed(3)}
                      </td>
                      <td className="px-1.5 py-1 text-right tabular-nums">
                        {it.ratePerGram > 0 ? it.ratePerGram.toFixed(0) : NIL}
                      </td>
                      <td className="px-1.5 py-1 text-right tabular-nums">
                        {(
                          it.computed.wastage +
                          it.computed.labour +
                          it.computed.stoneCharges +
                          it.computed.otherCharges
                        ).toFixed(0)}
                      </td>
                      <td className="px-1.5 py-1 text-right tabular-nums font-medium">
                        {it.computed.taxableValue.toFixed(2)}
                      </td>
                      <td className="px-1 py-1 text-center tabular-nums">{it.gstRatePercent || 0}%</td>
                      <td className="px-1.5 py-1 text-right tabular-nums">{it.computed.totalTax.toFixed(2)}</td>
                      <td className="px-2 py-1 text-right tabular-nums font-semibold text-[#0c3b4e]">
                        {it.computed.lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                  {/* Subtle ruled blank rows */}
                  {Array.from({ length: invoiceBlankRows }).map((_, idx) => (
                    <tr key={`blank-${idx}`} className="h-[16px]">
                      {Array.from({ length: 13 }).map((__, cellIdx) => (
                        <td key={cellIdx} />
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold text-slate-900 border-t border-slate-300">
                    <td colSpan={4} className="px-2 py-1 text-right">
                      Total :
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {invoice.totalGrossWeight.toFixed(3)}
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {invoice.totalStoneWeight.toFixed(3)}
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {invoice.totalNetWeight.toFixed(3)}
                    </td>
                    <td colSpan={2} />
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {invoice.taxableSubtotal.toFixed(2)}
                    </td>
                    <td />
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {invoice.totalTax.toFixed(2)}
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums text-[#0c3b4e]">
                      {invoice.grandTotal.toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Metal-Wise Weight Subtotals */}
          {invoice.metalWeightSubtotals && invoice.metalWeightSubtotals.length > 0 && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 mx-4 mb-1.5 rounded-lg bg-slate-50 border border-slate-200 px-3 py-0.5 text-[10px] tabular-nums">
              <span className="font-bold uppercase tracking-wider text-slate-500">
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
                  {' | '}Net + Wastage{' '}
                  <strong>{(invoice.totalBillableWeight ?? invoice.totalNetWeight).toFixed(3)} g</strong>
                </span>
              )}
            </div>
          )}

          {/* Amount in Words */}
          <div className="mx-4 mb-1.5 rounded-lg border border-[#c5a059]/35 bg-[#fbf7ef] px-3.5 py-1.5 text-[11px]">
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#8c6b2f]">
              Amount in Words:{' '}
            </span>
            <span className="font-bold text-slate-900">{amountToIndianWords(invoice.grandTotal)}</span>
          </div>

          {/* Bottom Split: Bank Details | Scan to Pay | Totals Box */}
          <div className="print-break-avoid grid grid-cols-12 gap-4 px-4 py-2 border-t border-slate-200 items-start">
            <div className="col-span-4 flex flex-col text-[10.5px] text-slate-700">
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0c3b4e]/75 leading-tight">
                Bank Details
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-[0_2px_10px_rgba(12,59,78,0.07)] grid grid-cols-[56px_1fr] gap-x-2 gap-y-1 text-[10.5px] leading-snug">
                <span className="text-slate-500">Bank</span>
                <strong className="font-semibold text-slate-800 break-words">
                  {nilIfBlank(invoice.shopSnapshot.bankName)}
                </strong>
                <span className="text-slate-500">A/C No</span>
                <strong className="font-semibold text-slate-800 break-all tabular-nums">
                  {nilIfBlank(invoice.shopSnapshot.accountNumber)}
                </strong>
                <span className="text-slate-500">IFSC</span>
                <strong className="font-semibold text-slate-800 break-all">
                  {nilIfBlank(invoice.shopSnapshot.ifscCode)}
                </strong>
                <span className="text-slate-500">Branch</span>
                <strong className="font-semibold text-slate-800 break-words">
                  {nilIfBlank(invoice.shopSnapshot.branch)}
                </strong>
                <span className="text-slate-500">UPI ID</span>
                <strong className="font-semibold text-slate-800 break-all">
                  {nilIfBlank(invoice.shopSnapshot.upiId)}
                </strong>
              </div>
            </div>

            <div className="col-span-3 flex flex-wrap items-start justify-center gap-3">
              {db.settings.digitalPortalEnabled !== false &&
                db.settings.customerQrEnabled !== false &&
                digitalQrUrl && (
                  <QrCodeSvg
                    value={digitalQrUrl}
                    size={paperSize === 'A5' ? 78 : 96}
                    label="Digital Bill"
                    sublabel="Instant PDF"
                  />
                )}
              {upiQrUri ? (
                <QrCodeSvg
                  value={upiQrUri}
                  size={72}
                  label="Scan to Pay"
                  sublabel={invoice.shopSnapshot.upiId}
                />
              ) : (
                <UpiScanBox upiId={invoice.shopSnapshot.upiId} qrDataUrl={db.settings.upiQrDataUrl} />
              )}
              {contactQrData && (
                <QrCodeSvg value={contactQrData} size={66} label="Save Contact" />
              )}
            </div>

            <div className="col-span-5 flex flex-col">
              <div className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0c3b4e]/75 leading-tight">
                Invoice Summary
              </div>
              <div className="rounded-xl border border-slate-200 shadow-[0_2px_10px_rgba(12,59,78,0.07)] overflow-hidden bg-white">
              <table className="w-full border-collapse text-[10.5px]">
                <tbody>
                  <tr>
                    <td className="px-3 py-1 text-slate-600 border-b border-slate-100">Taxable Amount</td>
                    <td className="px-3 py-1 text-right tabular-nums font-medium border-b border-slate-100">
                      {invoice.taxableSubtotal.toFixed(2)}
                    </td>
                  </tr>
                  {invoice.supplyType === 'intra_state' ? (
                    <>
                      <tr>
                        <td className="px-3 py-1 text-slate-600 border-b border-slate-100">CGST</td>
                        <td className="px-3 py-1 text-right tabular-nums border-b border-slate-100">
                          {invoice.cgstTotal.toFixed(2)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-1 text-slate-600 border-b border-slate-100">SGST</td>
                        <td className="px-3 py-1 text-right tabular-nums border-b border-slate-100">
                          {invoice.sgstTotal.toFixed(2)}
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td className="px-3 py-1 text-slate-600 border-b border-slate-100">IGST</td>
                      <td className="px-3 py-1 text-right tabular-nums border-b border-slate-100">
                        {invoice.igstTotal.toFixed(2)}
                      </td>
                    </tr>
                  )}
                  {invoice.exchange?.enabled &&
                    (invoice.exchange.taxTreatment ?? 'after_gst') !== 'before_gst' && (
                      <tr className="text-amber-800">
                        <td className="px-3 py-1 border-b border-slate-100">Old Gold Exchange</td>
                        <td className="px-3 py-1 text-right tabular-nums border-b border-slate-100">
                          -{invoice.exchange.assessedValue.toFixed(2)}
                        </td>
                      </tr>
                    )}
                  {invoice.roundOff !== 0 && (
                    <tr>
                      <td className="px-3 py-1 text-slate-600 border-b border-slate-100">Round Off</td>
                      <td className="px-3 py-1 text-right tabular-nums border-b border-slate-100">
                        {invoice.roundOff.toFixed(2)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-[#0c3b4e] text-white">
                    <td className="px-3 py-1 font-bold text-[11.5px] uppercase tracking-wider border-t-2 border-[#c5a059]">
                      Grand Total
                    </td>
                    <td className="px-3 py-1 text-right tabular-nums font-extrabold text-[16px] text-[#f2dca6] border-t-2 border-[#c5a059]">
                      {formatINR(invoice.grandTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1 text-emerald-700">Paid</td>
                    <td className="px-3 py-1 text-right tabular-nums text-emerald-700 font-semibold">
                      {formatINR(invoice.paidAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1 text-rose-700 font-bold">Balance Pending</td>
                    <td className="px-3 py-1 text-right tabular-nums text-rose-700 font-extrabold text-[11.5px]">
                      {formatINR(invoice.balanceDue)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="flex items-center justify-end border-t border-dashed border-slate-200 bg-slate-50/70 px-3 py-1">
                {invoice.status === 'cancelled' ? (
                  <span className="inline-block -rotate-2 rounded-md border-[2.5px] border-rose-700/80 px-2.5 py-0.5 text-[13px] font-black uppercase tracking-[0.2em] text-rose-700/90 [print-color-adjust:exact]">
                    Cancelled
                  </span>
                ) : invoice.balanceDue <= 0.001 ? (
                  <span className="inline-flex items-center gap-1 -rotate-2 rounded-md border-[2.5px] border-emerald-700/80 px-2.5 py-0.5 text-[13px] font-black uppercase tracking-[0.2em] text-emerald-700/90 [print-color-adjust:exact]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Paid
                  </span>
                ) : invoice.paidAmount > 0 ? (
                  <span className="inline-block -rotate-2 rounded-md border-[2.5px] border-[#a67c2e]/80 px-2.5 py-0.5 text-[12px] font-black uppercase tracking-[0.18em] text-[#8c6b2f] [print-color-adjust:exact]">
                    Partially Paid
                  </span>
                ) : (
                  <span className="inline-block rounded-md border border-slate-300 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">
                    Unpaid
                  </span>
                )}
              </div>
              </div>
            </div>
          </div>

          {/* Declaration & Authorised Signatory ONLY (No Customer Signature on GST Invoice per Section 12) */}
          <div className="print-break-avoid grid grid-cols-12 gap-4 mx-4 py-1.5 border-t border-slate-200 items-end">
            <div className="col-span-8 text-[10px] text-slate-600 leading-snug space-y-1">
              <div className="font-bold text-slate-900 text-[10.5px]">
                Declaration &amp; Legal Terms (E. &amp; O.E.):
              </div>
              <div className="whitespace-pre-line">{nilIfBlank(db.settings.termsAndConditions)}</div>
              <div className="text-slate-600">
                • <strong>Tax Payable on Reverse Charge:</strong>{' '}
                {invoice.reverseCharge ? 'Yes' : 'No (Forward Charge)'}. • BIS Hallmark purity applies
                where marked with HUID. • <em>E. &amp; O.E.</em> (Errors &amp; Omissions Excepted).
              </div>
            </div>
            <div className="col-span-4 text-right pt-1.5">
              <div className="inline-block min-w-[175px] text-center">
                <div
                  className="text-[24px] leading-none text-[#0c3b4e] pb-1 min-h-[26px]"
                  style={{ fontFamily: "'Bastliga One', cursive" }}
                >
                  {nilIfBlank(cleanAdminName(invoice.responsibleAdminName || invoice.createdBy))}
                </div>
                <div className="border-t border-slate-400 pt-1 text-[10.5px] text-slate-700">
                  For <strong>{nilIfBlank(invoice.shopSnapshot.shopName)}</strong>
                  <div className="text-[10px] font-semibold text-slate-600 mt-0.5">
                    Authorised Signatory
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-center text-[9.5px] text-slate-400 pb-1.5 pt-0.5 border-t border-slate-100">
            This is a computer-generated GST Tax Invoice.
          </div>
        </div>
      )}

      {/* ====================================================================
          2. PREMIUM JEWELLERY SHOWROOM — PAYMENT RECEIPT (A4 / A5)
         ==================================================================== */}
      {receipt && (
        <div
          data-paper-size={paperSize}
          className={`print-sheet shrink-0 w-full ${sheetMaxWidth} mx-auto bg-white text-slate-900 shadow-2xl font-sans text-[11px] leading-snug border border-slate-200 overflow-hidden`}
        >
          {/* Brand accent bar */}
          <div className="h-1.5 bg-gradient-to-r from-[#0c3b4e] via-[#155873] to-[#c5a059]" />

          {/* Top micro bar */}
          <div className="grid grid-cols-3 items-center gap-2 px-4 py-1.5 border-b border-slate-200 text-[9.5px]">
            <div className="text-slate-500">
              GSTIN: <span className="font-semibold text-slate-900">{nilIfBlank(db.settings.gstin)}</span>
            </div>
            <div className="text-center font-bold tracking-[0.2em] uppercase text-[#0c3b4e] text-[10px]">
              Payment Receipt
              {receipt.status === 'cancelled' && <span className="text-rose-600"> • Reversed</span>}
            </div>
            <div className="text-right text-slate-500 font-medium">Original Customer Copy</div>
          </div>

          {/* Showroom Header flanked by Deity Artwork & BIS Hallmark */}
          <div className="flex items-center justify-between gap-4 px-4 py-2 border-b border-slate-200">
            <div className="flex items-center gap-2 shrink-0">
              <DeityBrandMark />
              {db.settings.logoDataUrl && (
                <ShopBrandMark logoDataUrl={db.settings.logoDataUrl} className="w-10 h-10 rounded-xl" />
              )}
            </div>
            <div className="text-center flex-1 space-y-0.5">
              <h1 className="text-[27px] font-bold tracking-wide text-[#0c3b4e] leading-tight">
                {nilIfBlank(db.settings.shopName)}
              </h1>
              <div className="text-[8.5px] font-bold tracking-[0.26em] uppercase text-[#b28a3d]">
                Gold • Silver • Diamond • Platinum
              </div>
              <p className="text-[10px] text-slate-600 pt-0.5">
                {joinOrNil([db.settings.address, db.settings.city, db.settings.pincode])}
              </p>
              <p className="text-[9.5px] text-slate-500">
                {db.settings.tagline ? `${db.settings.tagline} · ` : ''}Ph:{' '}
                <strong className="text-slate-800">
                  {nilIfBlank(
                    [db.settings.phone, db.settings.secondaryPhone].filter(Boolean).join(' / ')
                  )}
                </strong>
              </p>
            </div>
            <div className="flex items-center justify-end shrink-0">
              <BisHallmarkLogo className="w-16 h-14" showLabel={false} />
            </div>
          </div>

          {/* Received From | Receipt Details */}
          <div className="grid grid-cols-12 border-b border-slate-200">
            <div className="col-span-7 border-r border-slate-200 px-4 py-3 space-y-1.5">
              <div className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-[#0c3b4e]/75">
                Received With Thanks From
              </div>
              <div className="text-[15px] font-bold text-slate-900 leading-tight">
                {nilIfBlank(receipt.customerName)}
              </div>
              <div className="text-[10px] text-slate-600">
                Customer ID: <strong className="text-slate-800">{nilIfBlank(receipt.customerCode)}</strong>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-[10px] text-slate-600">
                <span className="text-slate-500">Purpose / Allocation (For): </span>
                <strong className="text-slate-900">
                  {receipt.primaryInvoiceNumber
                    ? `Against Invoice ${receipt.primaryInvoiceNumber}`
                    : 'On-Account / Advance (Future Purchase)'}
                </strong>
              </div>
            </div>

            <div className="col-span-5 px-4 py-3 text-[10px]">
              <div className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-[#0c3b4e]/75 mb-1">
                Receipt Details
              </div>
              <table className="w-full border-collapse">
                <tbody>
                  {receiptMetaRows.map(([label, value], idx) => (
                    <tr key={label} className={idx === 0 ? '' : 'border-t border-slate-100'}>
                      <DetailRow label={label} value={value} strong={label === 'Receipt No'} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Formal Amount Box + Indian Words */}
          <div className="px-4 py-2 border-b border-slate-200 space-y-2">
            <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#0a3344] via-[#11506a] to-[#0a3344] px-5 py-2 text-white shadow-[0_6px_18px_rgba(12,59,78,0.28)]">
              <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-[#c5a059]/15" />
              <div className="pointer-events-none absolute -right-2 top-6 h-16 w-16 rounded-full border border-[#c5a059]/25" />
              <div className="relative flex items-end justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[9px] font-bold uppercase tracking-[0.24em] text-[#e6cd92]">
                    Amount Received · INR
                  </div>
                  <div className="text-[10.5px] font-medium text-white/85 mt-1 leading-snug">
                    {amountToIndianWords(receipt.amountReceived)}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 pl-5 border-l border-white/20">
                  {receipt.status === 'cancelled' ? (
                    <span className="inline-block -rotate-2 rounded border-2 border-rose-300/90 px-2 py-px text-[10px] font-black uppercase tracking-[0.2em] text-rose-200 [print-color-adjust:exact]">
                      Reversed
                    </span>
                  ) : receipt.remainingBalance !== undefined && receipt.remainingBalance <= 0.001 ? (
                    <span className="inline-flex items-center gap-1 -rotate-2 rounded border-2 border-emerald-300/90 px-2 py-px text-[10px] font-black uppercase tracking-[0.2em] text-emerald-200 [print-color-adjust:exact]">
                      <CheckCircle2 className="w-3 h-3" /> Settled
                    </span>
                  ) : (
                    <span className="inline-block -rotate-2 rounded border-2 border-[#e6cd92]/80 px-2 py-px text-[10px] font-black uppercase tracking-[0.2em] text-[#f2dca6] [print-color-adjust:exact]">
                      Received
                    </span>
                  )}
                  <div className="text-[25px] leading-none font-extrabold text-[#f2dca6] tabular-nums whitespace-nowrap">
                    {formatINR(receipt.amountReceived)}
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Payment Particulars Table */}
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-[#0c3b4e] text-white">
                    <th className="px-3 py-1 text-left w-10 font-semibold">#</th>
                    <th className="px-3 py-1 text-left font-semibold">Payment Mode (How Paid)</th>
                    <th className="px-3 py-1 text-left font-semibold">Reference (Txn / Cheque #)</th>
                    <th className="px-3 py-1 text-right w-36 font-semibold">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {receiptPaymentParts(receipt).map((sp, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-1 text-center tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-1 uppercase font-semibold text-slate-800">
                        {sp.method.replace('_', ' ')}
                      </td>
                      <td className="px-3 py-1 text-slate-600">
                        {nilIfBlank(sp.reference || receipt.transactionRef)}
                      </td>
                      <td className="px-3 py-1 text-right font-semibold tabular-nums">
                        {sp.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Invoice allocation table (one row per bill settled by this receipt) */}
            {receipt.allocations.length > 0 && (
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-[#eef5f8] px-3 py-1 text-[8.5px] font-bold uppercase tracking-wider text-[#0c3b4e] border-b border-slate-200 flex items-center justify-between">
                  <span>Payment Allocation Against Invoices</span>
                  <span className="normal-case tracking-normal text-slate-500">
                    {receipt.allocations.length} bill{receipt.allocations.length > 1 ? 's' : ''}
                  </span>
                </div>
                <table className="w-full border-collapse text-[10px]">
                  <thead>
                    <tr className="text-slate-500">
                      <th className="px-3 py-1 text-left font-semibold">Invoice No</th>
                      <th className="px-3 py-1 text-left font-semibold">Date</th>
                      <th className="px-3 py-1 text-right font-semibold">Allocated Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receipt.allocations.map((a) => {
                      const inv = db.invoices.find((i) => i.id === a.invoiceId);
                      return (
                        <tr key={a.invoiceId}>
                          <td className="px-3 py-1 font-semibold text-[#0c3b4e]">{a.invoiceNumber}</td>
                          <td className="px-3 py-1 text-slate-500">
                            {inv ? dateOrNil(inv.invoiceDate) : NIL}
                          </td>
                          <td className="px-3 py-1 text-right font-bold tabular-nums text-emerald-700">
                            {formatINR(a.allocatedAmount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Previous / Allocated / Remaining Balance Row */}
            {(receipt.previousBalance !== undefined || receipt.remainingBalance !== undefined) && (
              <div className="grid grid-cols-3 rounded-xl border border-slate-200 overflow-hidden text-[11px] tabular-nums shadow-[0_2px_10px_rgba(12,59,78,0.06)]">
                <div className="px-4 py-1.5 border-r border-slate-200">
                  <div className="text-[8.5px] uppercase font-bold tracking-wider text-slate-500">
                    Previous Outstanding
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5 text-[13px]">
                    {formatINR(receipt.previousBalance ?? 0)}
                  </div>
                </div>
                <div className="px-4 py-1.5 border-r border-slate-200 text-center bg-emerald-50/70">
                  <div className="text-[8.5px] uppercase font-bold tracking-wider text-emerald-700">
                    {receipt.allocatedAmount !== undefined &&
                    Math.abs(receipt.allocatedAmount - receipt.amountReceived) > 0.01
                      ? 'Allocated to Bills'
                      : 'Received Now'}
                  </div>
                  <div className="font-extrabold text-emerald-800 mt-0.5 text-[13px]">
                    {formatINR(receipt.allocatedAmount ?? receipt.amountReceived)}
                  </div>
                  {receipt.allocatedAmount !== undefined &&
                    receipt.amountReceived - receipt.allocatedAmount > 0.01 && (
                      <div className="text-[8.5px] font-semibold text-emerald-700/80 mt-0.5">
                        +{formatINR(receipt.amountReceived - receipt.allocatedAmount)} advance
                      </div>
                    )}
                </div>
                <div className="px-4 py-1.5 text-right bg-rose-50/70">
                  <div className="text-[8.5px] uppercase font-bold tracking-wider text-rose-700">
                    Remaining Due
                  </div>
                  <div className="font-extrabold text-rose-800 mt-0.5 text-[13px]">
                    {formatINR(receipt.remainingBalance ?? 0)}
                  </div>
                </div>
              </div>
            )}

            {/* Manual Metal Rates (always present, Nil default) */}
            <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-1.5 text-[10px]">
              <div>
                <div className="text-[8.5px] uppercase font-bold tracking-wider text-slate-500">
                  Manual Gold Rate (₹/g)
                </div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {receipt.manualRates?.goldRate && receipt.manualRates.goldRate > 0
                    ? formatINR(receipt.manualRates.goldRate)
                    : NIL}
                </div>
              </div>
              <div>
                <div className="text-[8.5px] uppercase font-bold tracking-wider text-slate-500">
                  Manual Silver Rate (₹/g)
                </div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {receipt.manualRates?.silverRate && receipt.manualRates.silverRate > 0
                    ? formatINR(receipt.manualRates.silverRate)
                    : NIL}
                </div>
              </div>
              <div>
                <div className="text-[8.5px] uppercase font-bold tracking-wider text-slate-500">
                  Rate Note
                </div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {nilIfBlank(receipt.manualRates?.note)}
                </div>
              </div>
            </div>

            {/* Linked Invoice GST / CGST / SGST Breakdown (when linked to an invoice) */}
            {receiptLinkedInvoice ? (
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-[#eef5f8] px-3 py-1.5 text-[8.5px] font-bold uppercase tracking-wider text-[#0c3b4e] border-b border-slate-200">
                  GST / Tax Breakdown — Linked Invoice {receiptLinkedInvoice.invoiceNumber}
                </div>
                <table className="w-full border-collapse text-[9.5px] tabular-nums">
                  <tbody>
                    <tr>
                      <td className="border-b border-r border-slate-200 px-3 py-1 text-slate-600">
                        Taxable Value (Before Tax)
                      </td>
                      <td className="border-b border-r border-slate-200 px-3 py-1 text-right font-medium">
                        {formatINR(receiptLinkedInvoice.taxableSubtotal)}
                      </td>
                      {receiptLinkedInvoice.supplyType === 'intra_state' ? (
                        <>
                          <td className="border-b border-r border-slate-200 px-3 py-1 text-slate-600">
                            CGST (Central Tax)
                          </td>
                          <td className="border-b border-r border-slate-200 px-3 py-1 text-right">
                            {formatINR(receiptLinkedInvoice.cgstTotal)}
                          </td>
                          <td className="border-b border-r border-slate-200 px-3 py-1 text-slate-600">
                            SGST (State Tax)
                          </td>
                          <td className="border-b border-slate-200 px-3 py-1 text-right">
                            {formatINR(receiptLinkedInvoice.sgstTotal)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td colSpan={3} className="border-b border-r border-slate-200 px-3 py-1 text-slate-600">
                            IGST (Inter-State Tax)
                          </td>
                          <td className="border-b border-slate-200 px-3 py-1 text-right">
                            {formatINR(receiptLinkedInvoice.igstTotal)}
                          </td>
                        </>
                      )}
                    </tr>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="border-r border-slate-200 px-3 py-1">
                        Total GST ({receiptLinkedInvoice.supplyType === 'intra_state' ? 'CGST + SGST' : 'IGST'})
                      </td>
                      <td className="border-r border-slate-200 px-3 py-1 text-right">
                        {formatINR(receiptLinkedInvoice.totalTax)}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-1 text-rose-700">Discount</td>
                      <td className="border-r border-slate-200 px-3 py-1 text-right text-rose-700">
                        {formatINR(receiptLinkedInvoice.invoiceDiscount + receiptLinkedInvoice.totalItemDiscounts)}
                      </td>
                      <td className="border-r border-slate-200 px-3 py-1">Invoice Grand Total</td>
                      <td className="px-3 py-1.5 text-right text-[#0c3b4e] font-bold">
                        {formatINR(receiptLinkedInvoice.grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[9.5px] text-slate-600">
                <strong>Linked Invoice:</strong> {NIL}. <strong>GST / Tax Note:</strong> Advance / on-account
                receipt — applicable CGST / SGST (or IGST) will be itemized on the final GST Tax Invoice upon
                delivery/billing.
              </div>
            )}

            {/* Accountability Strip */}
            <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-1.5 text-[10px]">
              <div>
                <span className="text-slate-500">Managed By: </span>
                <strong className="text-[#0c3b4e]">
                  {nilIfBlank(cleanAdminName(receipt.responsibleAdminName || receipt.createdBy))}
                </strong>
              </div>
              <div className="text-center">
                <span className="text-slate-500">Handler (Collected By): </span>
                <strong className="text-slate-800">{nilIfBlank(cleanAdminName(receipt.paymentHandlerName))}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Entered By (Typed By): </span>
                <strong className="text-slate-800">{nilIfBlank(cleanAdminName(receipt.createdBy))}</strong>
              </div>
            </div>

            <div className="text-[10px] text-slate-700 pt-0.5">
              <strong>Remarks:</strong> {nilIfBlank(receipt.remarks)}
              {receipt.status === 'cancelled' && receipt.cancellationReason && (
                <span className="text-rose-700"> · <strong>Reversal Reason:</strong> {receipt.cancellationReason}</span>
              )}
            </div>

            {/* Real Scannable UPI / Digital Receipt QRs on Payment Receipt */}
            {(db.settings.upiId || (receipt.primaryInvoiceId && getActiveQrTokenForInvoice(receipt.primaryInvoiceId))) && (
              <div className="flex flex-wrap items-start justify-end gap-4 pt-1.5 border-t border-slate-200">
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
                    label="Scan to Pay"
                    sublabel={db.settings.upiId}
                  />
                )}
              </div>
            )}

            {/* Legal Disclosures for Indian Jewellery Payment Receipt */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-1.5 text-[9px] text-slate-600 leading-relaxed space-y-0.5">
              <div className="font-bold text-slate-800 uppercase tracking-wider text-[8.5px]">
                Legal Declaration &amp; Terms (E. &amp; O.E.)
              </div>
              <div>
                • <strong>State &amp; Code:</strong> {nilIfBlank(db.settings.state)} ({nilIfBlank(db.settings.stateCode)}) ·{' '}
                <strong>Reverse Charge:</strong> No (Not Applicable).
              </div>
              <div>
                • Payment received subject to realization (for cheque / bank transfer / UPI). • For
                cash/purchases exceeding statutory threshold (₹2,00,000), please verify applicable PAN requirement.
              </div>
              <div>
                • All disputes subject to <strong>{nilIfBlank(db.settings.city)} Jurisdiction</strong> only. •
                Certified BIS Hallmark jewellery standards apply where marked with HUID.
              </div>
            </div>
          </div>

          {/* Generous Physical Signing Area */}
          <div className="print-break-avoid px-4 pt-4 pb-2 grid grid-cols-3 gap-6 items-end text-[10px] border-t border-slate-100">
            <div className="text-center">
              <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-600">
                Customer Signature
              </div>
            </div>
            <div className="flex flex-col items-center gap-1 text-[9px] text-slate-500">
              <BisHallmarkLogo className="w-12 h-10" showLabel={false} />
              <span>BIS 916 Hallmark</span>
            </div>
            <div className="text-center">
              <div
                className="text-[24px] leading-none text-[#0c3b4e] pb-1.5 min-h-[26px]"
                style={{ fontFamily: "'Bastliga One', cursive" }}
              >
                {nilIfBlank(cleanAdminName(receipt.responsibleAdminName || receipt.createdBy))}
              </div>
              <div className="border-t border-slate-400 pt-1.5 text-slate-700">
                For <strong>{nilIfBlank(db.settings.shopName)}</strong>
                <div className="text-[9px] text-slate-500">Authorised Signatory</div>
              </div>
            </div>
          </div>

          <div className="text-center text-[9px] text-slate-400 pb-1">
            Thank you for choosing {nilIfBlank(db.settings.shopName)}. This is a computer-generated payment receipt.
          </div>
        </div>
      )}
    </div>
  );
};

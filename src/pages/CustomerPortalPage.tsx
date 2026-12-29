import React, { useEffect, useMemo } from 'react';
import { Printer, Share2, AlertCircle, Diamond } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { isTokenValid } from '@/lib/domain/qr';
import { formatINR } from '@/lib/domain/money';
import { amountToIndianWords } from '@/lib/domain/numberToWords';
import { formatDateIN } from '@/lib/utils';
import { BisHallmarkLogo } from '@/components/print/BisHallmarkLogo';
import { Button } from '@/components/ui/Primitives';

interface CustomerPortalPageProps {
  token: string;
  onExit: () => void;
}

function cleanAdminName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Admin\s*0?\d+\s*[—\-:]\s*/i, '').trim();
}

/**
 * Standalone PDF-only Digital Bill view opened when a customer scans the QR code.
 * Strictly isolated: NO Back/Home/Dashboard button, NO CRM navigation, NO other records.
 */
export const CustomerPortalPage: React.FC<CustomerPortalPageProps> = ({ token }) => {
  const { db, loading, logQrAccess } = useCrm();

  const tokenRecord = useMemo(
    () => (db.qrTokens ?? []).find((t) => t.token === token),
    [db.qrTokens, token]
  );

  const tokenCheck = useMemo(() => {
    if (!tokenRecord) return { valid: false as const, reason: 'not_found' as const };
    return isTokenValid({ status: tokenRecord.status, expiresAt: tokenRecord.expiresAt });
  }, [tokenRecord]);

  const invoice = useMemo(
    () => (tokenRecord ? db.invoices.find((i) => i.id === tokenRecord.invoiceId) : undefined),
    [db.invoices, tokenRecord]
  );

  useEffect(() => {
    if (loading || !tokenRecord) return;
    logQrAccess({
      token,
      invoiceNumber: tokenRecord.invoiceNumber,
      eventType: tokenCheck.valid
        ? 'scan_opened'
        : tokenCheck.reason === 'revoked'
        ? 'token_revoked'
        : 'token_expired',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, loading]);

  const handlePrint = () => {
    if (tokenRecord) {
      logQrAccess({ token, invoiceNumber: tokenRecord.invoiceNumber, eventType: 'pdf_downloaded' });
    }
    window.print();
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareText = `${db.settings.shopName} — Invoice ${invoice?.invoiceNumber ?? ''}: ${shareUrl}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${db.settings.shopName} — Invoice ${invoice?.invoiceNumber ?? ''}`,
          text: `Digital jewellery invoice from ${db.settings.shopName}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled share — fall through
      }
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        alert('Digital bill link copied! Paste in WhatsApp or SMS to share.');
        return;
      }
    } catch {
      // Fallback below
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600 text-sm">
        Loading invoice PDF...
      </div>
    );
  }

  if (!tokenCheck.valid || !invoice) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 max-w-md w-full text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-base font-bold text-slate-900">
            {tokenCheck.reason === 'revoked'
              ? 'This Bill Link Has Been Disabled'
              : tokenCheck.reason === 'expired'
              ? 'This Bill Link Has Expired'
              : 'Invoice Not Found'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Please contact <strong>{db.settings.shopName}</strong> ({db.settings.phone}) for an updated copy of your bill.
          </p>
        </div>
      </div>
    );
  }

  const totalDiscount = (invoice.invoiceDiscount || 0) + (invoice.totalItemDiscounts || 0);
  const managingAdmin = cleanAdminName(invoice.responsibleAdminName || invoice.createdBy);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 print:bg-white">
      {/* Minimal PDF Action Bar ONLY — zero CRM / Dashboard navigation */}
      <div className="no-print sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-2 shadow-xs">
        <div className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
          {invoice.invoiceNumber} — {invoice.shopSnapshot.shopName}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={handleShare}>
            <Share2 className="w-3.5 h-3.5" /> Share
          </Button>
          <Button variant="gold" size="sm" onClick={handlePrint}>
            <Printer className="w-3.5 h-3.5" /> Save / Print PDF
          </Button>
        </div>
      </div>

      {/* Standalone Printable A4 GST Invoice PDF Sheet */}
      <div className="p-3 sm:p-6 print:p-0 flex justify-center">
        <div className="print-sheet w-full max-w-[210mm] bg-white text-slate-900 border-[1.5px] border-slate-800 shadow-lg font-sans text-[11px] leading-snug">
          {/* Micro top bar */}
          <div className="grid grid-cols-3 items-center px-5 py-1.5 border-b border-slate-300 text-[10px]">
            <div className="font-semibold text-slate-700">
              GSTIN: <span className="text-slate-900">{invoice.shopSnapshot.gstin || '—'}</span>
            </div>
            <div className="text-center font-bold tracking-[0.14em] uppercase text-slate-900">
              GST TAX INVOICE {invoice.status === 'cancelled' ? '• CANCELLED' : ''}
            </div>
            <div className="text-right text-slate-600 font-medium">Digital Copy</div>
          </div>

          {/* Showroom Header */}
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b-[1.5px] border-slate-800">
            <div className="w-11 h-11 rounded-full border border-slate-300 bg-slate-50 flex items-center justify-center shrink-0">
              <Diamond className="w-5 h-5 text-[#0c3b4e]" strokeWidth={1.6} />
            </div>
            <div className="text-center flex-1 space-y-0.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-wide text-[#0c3b4e] leading-tight">
                {invoice.shopSnapshot.shopName}
              </h1>
              <div className="text-[9px] font-bold tracking-[0.22em] uppercase text-slate-700">
                GOLD • SILVER • DIAMOND
              </div>
              <p className="text-[10px] text-slate-700">{invoice.shopSnapshot.address}</p>
              <p className="text-[10px] text-slate-600">
                {db.settings.tagline} · Ph: <strong className="text-slate-800">{invoice.shopSnapshot.phone}</strong>
              </p>
            </div>
            <BisHallmarkLogo className="w-14 h-12" showLabel={false} />
          </div>

          {/* Billed To & Invoice Details */}
          <div className="grid grid-cols-1 sm:grid-cols-12 border-b border-slate-400">
            <div className="sm:col-span-7 sm:border-r border-slate-400 border-b sm:border-b-0">
              <div className="bg-[#eef5f8] px-4 py-1 text-[10px] font-bold text-[#0c3b4e] border-b border-slate-300">
                Details of Receiver | Billed to:
              </div>
              <div className="px-4 py-2 space-y-0.5 text-[10.5px]">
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
                  <span className="ml-3">
                    <strong>State:</strong> {invoice.placeOfSupplyName} - {invoice.placeOfSupplyCode}
                  </span>
                </div>
              </div>
            </div>
            <div className="sm:col-span-5 px-4 py-2 text-[10px]">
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
                  {invoice.orderRef && (
                    <tr>
                      <td className="font-semibold text-slate-700">Order / Ref No</td>
                      <td className="text-slate-500">:</td>
                      <td className="text-slate-900">{invoice.orderRef}</td>
                    </tr>
                  )}
                  {managingAdmin && (
                    <tr>
                      <td className="font-semibold text-slate-700">Managed By</td>
                      <td className="text-slate-500">:</td>
                      <td className="font-semibold text-slate-900">{managingAdmin}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Item Table */}
          <div className="px-3 sm:px-4 py-3 overflow-x-auto">
            <table className="w-full border-collapse border border-slate-500 text-[10px]">
              <thead>
                <tr className="bg-[#eef5f8] text-slate-900">
                  <th className="border border-slate-400 px-1.5 py-2 text-center w-7">#</th>
                  <th className="border border-slate-400 px-2 py-2 text-left">Description</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center">HSN</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center">Purity</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right">Grs. Wt</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right">Net Wt</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right">Rate/g</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-right">Taxable</th>
                  <th className="border border-slate-400 px-1.5 py-2 text-center">GST%</th>
                  <th className="border border-slate-400 px-2 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((it, i) => (
                  <tr key={it.id} className="align-top">
                    <td className="border border-slate-300 px-1.5 py-2 text-center tabular-nums">{i + 1}</td>
                    <td className="border border-slate-300 px-2 py-2">
                      <div className="font-semibold text-slate-900">{it.description}</div>
                      <div className="text-[8.5px] text-slate-500">
                        {it.huid ? `HUID: ${it.huid} · ` : ''}
                        Wastage: {formatINR(it.computed.wastage, { decimals: 0 })} · Labour: {formatINR(it.computed.labour, { decimals: 0 })}
                        {it.discount > 0 ? ` · Disc: ${formatINR(it.discount, { decimals: 0 })}` : ''}
                      </div>
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center">{it.hsnCode}</td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center">{it.quality}</td>
                    <td className="border border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.grossWeight.toFixed(3)}</td>
                    <td className="border border-slate-300 px-1.5 py-2 text-right tabular-nums font-semibold">{it.computed.netWeight.toFixed(3)}</td>
                    <td className="border border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.ratePerGram.toFixed(0)}</td>
                    <td className="border border-slate-300 px-1.5 py-2 text-right tabular-nums">{it.computed.taxableValue.toFixed(2)}</td>
                    <td className="border border-slate-300 px-1 py-2 text-center tabular-nums">{it.gstRatePercent}%</td>
                    <td className="border border-slate-300 px-2 py-2 text-right tabular-nums font-semibold">{it.computed.lineTotal.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Amount in Words */}
          <div className="px-4 py-1.5 text-[10.5px] border-y border-slate-300">
            <span className="text-slate-600 font-semibold">Amount in Words: </span>
            <span className="font-bold text-slate-900">{amountToIndianWords(invoice.grandTotal)}</span>
          </div>

          {/* Totals Box */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 px-4 py-3 border-b border-slate-300 items-start">
            <div className="sm:col-span-7 text-[9.5px] text-slate-600 leading-relaxed whitespace-pre-line">
              <div className="font-bold text-slate-900 text-[10px] mb-1">Declaration &amp; Terms:</div>
              {db.settings.termsAndConditions}
            </div>
            <div className="sm:col-span-5">
              <table className="w-full border-collapse border border-slate-400 text-[10.5px] tabular-nums">
                <tbody>
                  {totalDiscount > 0 && (
                    <tr className="text-rose-700">
                      <td className="border border-slate-300 px-3 py-1">Total Discount</td>
                      <td className="border border-slate-300 px-3 py-1 text-right">-{totalDiscount.toFixed(2)}</td>
                    </tr>
                  )}
                  <tr>
                    <td className="border border-slate-300 px-3 py-1">Taxable Amount</td>
                    <td className="border border-slate-300 px-3 py-1 text-right">{invoice.taxableSubtotal.toFixed(2)}</td>
                  </tr>
                  {invoice.supplyType === 'intra_state' ? (
                    <>
                      <tr>
                        <td className="border border-slate-300 px-3 py-1">CGST</td>
                        <td className="border border-slate-300 px-3 py-1 text-right">{invoice.cgstTotal.toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-1">SGST</td>
                        <td className="border border-slate-300 px-3 py-1 text-right">{invoice.sgstTotal.toFixed(2)}</td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td className="border border-slate-300 px-3 py-1">IGST</td>
                      <td className="border border-slate-300 px-3 py-1 text-right">{invoice.igstTotal.toFixed(2)}</td>
                    </tr>
                  )}
                  {invoice.roundOff !== 0 && (
                    <tr>
                      <td className="border border-slate-300 px-3 py-1">Round Off</td>
                      <td className="border border-slate-300 px-3 py-1 text-right">{invoice.roundOff.toFixed(2)}</td>
                    </tr>
                  )}
                  <tr className="bg-[#eef5f8] font-bold text-[12px]">
                    <td className="border border-slate-400 px-3 py-2">Grand Total</td>
                    <td className="border border-slate-400 px-3 py-2 text-right">{formatINR(invoice.grandTotal)}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1 text-emerald-700">Paid</td>
                    <td className="border border-slate-300 px-3 py-1 text-right text-emerald-700 font-semibold">{formatINR(invoice.paidAmount)}</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-1 text-rose-700 font-semibold">Balance Due</td>
                    <td className="border border-slate-300 px-3 py-1 text-right text-rose-700 font-bold">{formatINR(invoice.balanceDue)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Authorised Signatory (name only) */}
          <div className="px-5 py-6 flex justify-end">
            <div className="min-w-[175px] text-center">
              <div className="text-[12px] font-semibold text-[#0c3b4e] pb-1.5 min-h-[22px]">
                {managingAdmin}
              </div>
              <div className="border-t border-slate-500 pt-1.5 text-[10px] text-slate-800">
                For <strong>{invoice.shopSnapshot.shopName}</strong>
                <div className="text-[9.5px] font-semibold text-slate-700 mt-0.5">
                  Authorised Signatory
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

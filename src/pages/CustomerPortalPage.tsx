import React, { useEffect, useMemo, useState } from 'react';
import { Download, AlertCircle } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { isTokenValid } from '@/lib/domain/qr';
import { buildInvoicePdfDoc } from '@/lib/domain/pdfInvoice';
import { Button } from '@/components/ui/Primitives';

interface CustomerPortalPageProps {
  token: string;
  onExit: () => void;
}

/**
 * Pure PDF Document Viewer for QR scans.
 * Generates a real binary `application/pdf` file — NO website UI, NO dashboard, NO navigation.
 */
export const CustomerPortalPage: React.FC<CustomerPortalPageProps> = ({ token }) => {
  const { db, loading, logQrAccess } = useCrm();
  const [pdfUrl, setPdfUrl] = useState<string>('');

  const tokenRecord = useMemo(
    () => (db.qrTokens ?? []).find((t) => t.token === token),
    [db.qrTokens, token]
  );

  const [nowMs, setNowMs] = useState(() => Date.now());

  // Re-evaluate expiry while the page stays open and when it returns to foreground.
  useEffect(() => {
    if (!tokenRecord || tokenRecord.status !== 'active' || !tokenRecord.expiresAt) return;
    const expMs = new Date(tokenRecord.expiresAt).getTime();
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      setNowMs(Date.now());
      return;
    }
    const timer = window.setTimeout(
      () => setNowMs(Date.now()),
      Math.max(0, expMs - Date.now()) + 1000
    );
    const onVisibility = () => setNowMs(Date.now());
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tokenRecord]);

  const tokenCheck = useMemo(() => {
    if (!tokenRecord) return { valid: false as const, reason: 'not_found' as const };
    return isTokenValid({
      status: tokenRecord.status,
      expiresAt: tokenRecord.expiresAt,
      now: new Date(nowMs),
    });
  }, [tokenRecord, nowMs]);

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

  useEffect(() => {
    if (!tokenCheck.valid || !invoice) {
      setPdfUrl('');
      return;
    }
    const doc = buildInvoicePdfDoc(invoice, db.settings);
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    setPdfUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [tokenCheck.valid, invoice, db.settings]);

  const handleDownload = () => {
    if (!invoice || !tokenRecord) return;
    const freshCheck = isTokenValid({
      status: tokenRecord.status,
      expiresAt: tokenRecord.expiresAt,
    });
    if (!freshCheck.valid) {
      setNowMs(Date.now());
      logQrAccess({
        token,
        invoiceNumber: tokenRecord.invoiceNumber,
        eventType:
          freshCheck.reason === 'revoked' ? 'token_revoked' : 'token_expired',
      });
      return;
    }
    const doc = buildInvoicePdfDoc(invoice, db.settings);
    doc.save(`APTS-${invoice.invoiceNumber.replace(/\//g, '-')}.pdf`);
    logQrAccess({ token, invoiceNumber: tokenRecord.invoiceNumber, eventType: 'pdf_downloaded' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600 text-sm">
        Opening PDF document...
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
              ? 'PDF Link Disabled'
              : tokenCheck.reason === 'expired'
              ? 'PDF Link Expired'
              : 'PDF Document Not Found'}
          </h1>
          <p className="text-xs text-slate-600">
            Contact <strong>{db.settings.shopName}</strong> ({db.settings.phone}) for a fresh bill copy.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-screen h-screen bg-neutral-800 flex flex-col overflow-hidden">
      {/* Embedded Real Binary PDF Viewer (100% PDF only, zero website UI) */}
      {pdfUrl ? (
        <object
          data={pdfUrl}
          type="application/pdf"
          className="w-full h-full flex-1"
          aria-label={`Invoice ${invoice.invoiceNumber} PDF`}
        >
          {/* Mobile browser fallback when inline PDF plugin isn't active */}
          <div className="h-full flex flex-col items-center justify-center bg-white text-slate-900 p-6 text-center space-y-4">
            <div className="text-lg font-bold text-[#0c3b4e]">{invoice.invoiceNumber}.pdf</div>
            <p className="text-xs text-slate-600 max-w-xs">
              Tap below to open or save your GST Tax Invoice PDF document from {invoice.shopSnapshot.shopName}.
            </p>
            <Button variant="gold" size="lg" onClick={handleDownload}>
              <Download className="w-4 h-4" /> Download Invoice PDF
            </Button>
          </div>
        </object>
      ) : null}

      {/* Minimal floating download pill for quick mobile save */}
      <button
        type="button"
        onClick={handleDownload}
        className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#a67c2e] text-white px-4 py-2 text-xs font-semibold shadow-lg hover:bg-[#8c6621] cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" /> Save PDF
      </button>
    </div>
  );
};

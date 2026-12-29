import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Printer,
  Share2,
  FileText,
  ReceiptIndianRupee,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  UserCheck,
} from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { isTokenValid, maskPhoneNumber } from '@/lib/domain/qr';
import { formatINR } from '@/lib/domain/money';
import { amountToIndianWords } from '@/lib/domain/numberToWords';
import { formatDateIN } from '@/lib/utils';
import { BisHallmarkLogo } from '@/components/print/BisHallmarkLogo';
import { Button, Card, CardBody, Input } from '@/components/ui/Primitives';

interface CustomerPortalPageProps {
  token: string;
  onExit: () => void;
}

export const CustomerPortalPage: React.FC<CustomerPortalPageProps> = ({ token, onExit }) => {
  const { db, loading, updateCustomer, logQrAccess } = useCrm();

  const step = 'verified' as const;
  const [profileSaved, setProfileSaved] = useState(false);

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

  const customer = useMemo(
    () => (tokenRecord ? db.customers.find((c) => c.id === tokenRecord.customerId) : undefined),
    [db.customers, tokenRecord]
  );

  // Strict customer isolation: ONLY records matching tokenRecord.customerId
  const customerInvoices = useMemo(
    () =>
      step === 'verified' && customer
        ? db.invoices.filter((i) => i.customerId === customer.id && i.status === 'issued')
        : [],
    [db.invoices, customer, step]
  );

  const customerReceipts = useMemo(
    () =>
      step === 'verified' && customer
        ? db.receipts.filter((r) => r.customerId === customer.id && r.status === 'valid')
        : [],
    [db.receipts, customer, step]
  );

  const [editEmail, setEditEmail] = useState(customer?.email ?? '');
  const [editAddress, setEditAddress] = useState(customer?.address ?? '');

  useEffect(() => {
    setEditEmail(customer?.email ?? '');
    setEditAddress(customer?.address ?? '');
  }, [customer?.id, customer?.email, customer?.address]);

  useEffect(() => {
    if (!tokenRecord) return;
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
  }, [token]);

  const handlePrint = () => {
    logQrAccess({ token, invoiceNumber: tokenRecord?.invoiceNumber, eventType: 'pdf_downloaded' });
    window.print();
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareText = `${db.settings.shopName} — Digital Invoice ${invoice?.invoiceNumber ?? ''}: ${shareUrl}`;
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

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    updateCustomer(customer.id, {
      email: editEmail.trim() || undefined,
      address: editAddress.trim() || undefined,
    });
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 3000);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink-secondary text-sm">
        Loading your digital bill from {db.settings.shopName}...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Compact mobile-first header (hidden on print) */}
      <header className="no-print sticky top-0 z-20 bg-surface border-b border-line px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BisHallmarkLogo className="w-9 h-8" showLabel={false} />
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink truncate">{db.settings.shopName}</div>
            <div className="text-[10px] text-ink-muted">Digital Bill Portal (Secure Access)</div>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onExit}>
          <ArrowLeft className="w-3.5 h-3.5" /> Back
        </Button>
      </header>

      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Invalid / Revoked / Expired Token State */}
        {!tokenCheck.valid || !invoice || !customer ? (
          <Card>
            <CardBody className="py-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-danger-soft text-danger mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-semibold text-ink">
                {tokenCheck.reason === 'revoked'
                  ? 'This QR Link Has Been Revoked'
                  : tokenCheck.reason === 'expired'
                  ? 'This QR Link Has Expired'
                  : 'Invalid or Unknown Digital Bill Link'}
              </h1>
              <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
                For your privacy and security, expired, revoked, or invalid links cannot display any customer or invoice details. Please contact {db.settings.shopName} ({db.settings.phone}) for a fresh digital bill QR.
              </p>
              <Button variant="outline" size="sm" onClick={onExit}>
                Return to Home
              </Button>
            </CardBody>
          </Card>
        ) : (
          /* Direct Digital Invoice & Customer View (No OTP / Mobile Check Required) */
          <div className="space-y-5">
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-xs text-success">
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Digital Bill Opened — {invoice.invoiceNumber} ({customer.fullName})</span>
              </div>
              <div className="flex gap-2">
                <Button variant="gold" size="sm" onClick={handlePrint}>
                  <Printer className="w-3.5 h-3.5" /> Save / Print PDF
                </Button>
                <Button variant="outline" size="sm" onClick={handleShare}>
                  <Share2 className="w-3.5 h-3.5" /> Share
                </Button>
              </div>
            </div>

            {/* Digital Invoice Sheet */}
            <div className="print-sheet bg-white text-slate-900 border-[1.5px] border-slate-800 rounded-sm p-5 sm:p-6 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#0c3b4e]">{db.settings.shopName}</h2>
                  <p className="text-[10px] text-slate-600">
                    {db.settings.address}, {db.settings.city} - {db.settings.pincode}
                  </p>
                  <p className="text-[10px] text-slate-600">Ph: {db.settings.phone}</p>
                  {db.settings.gstin && (
                    <p className="text-[10px] font-semibold">GSTIN: {db.settings.gstin}</p>
                  )}
                </div>
                <BisHallmarkLogo className="w-12 h-11" showLabel={true} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">Customer</div>
                  <div className="font-bold text-slate-900">{invoice.customerSnapshot.fullName}</div>
                  <div>ID: {invoice.customerSnapshot.customerCode}</div>
                  <div>Ph: {invoice.customerSnapshot.phone}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 text-[10px] uppercase font-semibold">Invoice</div>
                  <div className="font-bold text-[#0c3b4e]">{invoice.invoiceNumber}</div>
                  <div>Date: {formatDateIN(invoice.invoiceDate)}</div>
                  <div>Status: <strong className="uppercase">{invoice.paymentStatus.replace('_', ' ')}</strong></div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-400 text-[10px]">
                <thead>
                  <tr className="bg-[#eef5f8]">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Item</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Purity</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Net Wt</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-200 px-2 py-1.5 font-medium">{it.description}</td>
                      <td className="border border-slate-200 px-2 py-1.5 text-center">{it.quality}</td>
                      <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums">
                        {it.computed.netWeight.toFixed(3)} g
                      </td>
                      <td className="border border-slate-200 px-2 py-1.5 text-right tabular-nums font-semibold">
                        {formatINR(it.computed.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2 border-t border-slate-200 text-[11px]">
                <div className="text-slate-600">
                  <strong>Amount in Words:</strong> {amountToIndianWords(invoice.grandTotal)}
                </div>
                <div className="text-right space-y-0.5 tabular-nums shrink-0">
                  <div>Taxable: {formatINR(invoice.taxableSubtotal)}</div>
                  <div>GST (CGST+SGST / IGST): {formatINR(invoice.totalTax)}</div>
                  <div className="text-sm font-bold text-[#0c3b4e]">
                    Grand Total: {formatINR(invoice.grandTotal)}
                  </div>
                  <div className="text-emerald-700">Paid: {formatINR(invoice.paidAmount)}</div>
                  <div className="text-rose-700 font-semibold">
                    Balance Due: {formatINR(invoice.balanceDue)}
                  </div>
                </div>
              </div>
            </div>

            {/* Customer's Own Purchase History & Receipts (strictly isolated) */}
            <div className="no-print grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card>
                <CardBody className="p-4 space-y-2">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-brand" /> Your Purchase History ({customerInvoices.length})
                  </div>
                  <div className="divide-y divide-line text-xs">
                    {customerInvoices.map((inv) => (
                      <div key={inv.id} className="py-2 flex justify-between">
                        <span>
                          <strong>{inv.invoiceNumber}</strong>
                          <span className="text-ink-muted ml-1.5">{formatDateIN(inv.invoiceDate)}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{formatINR(inv.grandTotal)}</span>
                      </div>
                    ))}
                  </div>
                </CardBody>
              </Card>
              <Card>
                <CardBody className="p-4 space-y-2">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <ReceiptIndianRupee className="w-3.5 h-3.5 text-success" /> Your Payment Receipts ({customerReceipts.length})
                  </div>
                  {customerReceipts.length === 0 ? (
                    <p className="text-xs text-ink-muted">No payment receipts recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-line text-xs">
                      {customerReceipts.map((r) => (
                        <div key={r.id} className="py-2 flex justify-between">
                          <span>
                            <strong>{r.receiptNumber}</strong>
                            <span className="text-ink-muted ml-1.5">{formatDateIN(r.receiptDate)}</span>
                          </span>
                          <span className="font-semibold text-success tabular-nums">
                            {formatINR(r.amountReceived)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            </div>

            {/* Profile Completion / Update */}
            <Card className="no-print">
              <CardBody className="p-4 space-y-3">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-gold" /> Complete or Update Your Contact Details
                </div>
                <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email address (optional)"
                    className="h-8 text-xs"
                  />
                  <Input
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Mailing address"
                    className="h-8 text-xs"
                  />
                  <div className="sm:col-span-2 flex items-center justify-between">
                    <span className="text-[11px] text-success">
                      {profileSaved ? 'Profile details updated successfully.' : ''}
                    </span>
                    <Button variant="outline" size="sm" type="submit">
                      Save Details
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
};

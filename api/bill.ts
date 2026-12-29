import { jsPDF } from 'jspdf';
import fs from 'node:fs';
import path from 'node:path';

interface ReqLike {
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ResLike {
  status: (code: number) => ResLike;
  setHeader: (name: string, value: string) => void;
  send: (body: unknown) => void;
  end?: (body?: unknown) => void;
}

interface InvoiceItemLike {
  description?: string;
  hsnCode?: string;
  quality?: string;
  huid?: string;
  grossWeight?: number;
  stoneWeight?: number;
  ratePerGram?: number;
  gstRatePercent?: number;
  discount?: number;
  computed?: {
    netWeight?: number;
    wastage?: number;
    labour?: number;
    taxableValue?: number;
    lineTotal?: number;
  };
}

interface InvoiceLike {
  id: string;
  invoiceNumber: string;
  invoiceDate?: string;
  supplyType?: 'intra_state' | 'inter_state';
  placeOfSupplyName?: string;
  placeOfSupplyCode?: string;
  orderRef?: string;
  responsibleAdminName?: string;
  createdBy?: string;
  invoiceDiscount?: number;
  totalItemDiscounts?: number;
  taxableSubtotal?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  roundOff?: number;
  grandTotal?: number;
  paidAmount?: number;
  balanceDue?: number;
  status?: string;
  customerSnapshot?: {
    customerCode?: string;
    fullName?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  shopSnapshot?: {
    shopName?: string;
    address?: string;
    phone?: string;
    gstin?: string;
  };
  items?: InvoiceItemLike[];
}

interface QrTokenLike {
  token: string;
  invoiceId: string;
  status: 'active' | 'revoked';
  expiresAt?: string;
}

interface SettingsLike {
  shopName?: string;
  tagline?: string;
  termsAndConditions?: string;
  phone?: string;
}

const DEFAULT_SUPABASE_URL = 'https://uuglbqpqotmbpvoewvaf.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_hCK8PHyGy3GSeaB_JKL5Ng_V0RedSJ7';

function cleanAdminName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Admin\s*0?\d+\s*[—\-:]\s*/i, '').trim();
}

function fmtDate(iso?: string): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function fmtRs(val?: number): string {
  return `Rs. ${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '');
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? twoDigits(r) : ''].filter(Boolean).join(' ');
}

function intToIndianWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const cr = Math.floor(n / 10000000);
  n %= 10000000;
  const lk = Math.floor(n / 100000);
  n %= 100000;
  const th = Math.floor(n / 1000);
  n %= 1000;
  if (cr) parts.push(`${intToIndianWords(cr)} Crore`);
  if (lk) parts.push(`${twoDigits(lk)} Lakh`);
  if (th) parts.push(`${twoDigits(th)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

function amountToWords(amount: number): string {
  const paiseTotal = Math.round(Math.abs(amount) * 100);
  const rs = Math.floor(paiseTotal / 100);
  const ps = paiseTotal % 100;
  if (rs === 0 && ps === 0) return 'Rupees Zero Only';
  const prefix = amount < 0 ? 'Minus ' : '';
  const body = ps > 0
    ? `${intToIndianWords(rs)} and ${twoDigits(ps)} Paise`
    : intToIndianWords(rs);
  return `${prefix}Rupees ${body} Only`;
}

let cachedHallmarkDataUrl: string | null = null;

async function loadHallmarkLogoDataUrl(origin: string): Promise<string | null> {
  if (cachedHallmarkDataUrl) return cachedHallmarkDataUrl;
  try {
    const diskPath = path.join(process.cwd(), 'public', 'bis-hallmark-logo.png');
    if (fs.existsSync(diskPath)) {
      const buf = fs.readFileSync(diskPath);
      cachedHallmarkDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
      return cachedHallmarkDataUrl;
    }
  } catch {
    // Fall back to HTTP fetch from deployed origin
  }
  try {
    const res = await fetch(`${origin}/bis-hallmark-logo.png`);
    if (res.ok) {
      const arr = await res.arrayBuffer();
      cachedHallmarkDataUrl = `data:image/png;base64,${Buffer.from(arr).toString('base64')}`;
      return cachedHallmarkDataUrl;
    }
  } catch {
    // Ignore if unreachable
  }
  return null;
}

function buildPdfBuffer(
  invoice: InvoiceLike,
  settings: SettingsLike,
  hallmarkDataUrl: string | null
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 14;

  // Outer border
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.4);
  doc.rect(margin - 2, 10, contentW + 4, 277);

  // Micro header bar
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85);
  doc.text(`GSTIN: ${invoice.shopSnapshot?.gstin || '—'}`, margin, y);
  doc.text(
    `GST TAX INVOICE${invoice.status === 'cancelled' ? ' (CANCELLED)' : ''}`,
    pageW / 2,
    y,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.text('Digital PDF Copy', pageW - margin, y, { align: 'right' });

  y += 3;
  doc.setLineWidth(0.25);
  doc.line(margin - 2, y, pageW - margin + 2, y);

  // Showroom header
  y += 9;
  // Place official BIS Hallmark logo on top-right of the PDF header
  if (hallmarkDataUrl) {
    try {
      doc.addImage(hallmarkDataUrl, 'PNG', pageW - margin - 20, 17, 19, 17);
    } catch {
      // Skip image only if decoding fails
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(12, 59, 78);
  doc.text(invoice.shopSnapshot?.shopName || settings.shopName || 'APTS JEWELLERS', pageW / 2, y, {
    align: 'center',
  });

  y += 5;
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('GOLD  •  SILVER  •  DIAMOND', pageW / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(invoice.shopSnapshot?.address || '', pageW / 2, y, { align: 'center' });

  y += 4;
  doc.text(
    `${settings.tagline || 'Certified 22K/916 Gold — BIS Hallmark'}  |  Ph: ${
      invoice.shopSnapshot?.phone || settings.phone || ''
    }`,
    pageW / 2,
    y,
    { align: 'center' }
  );

  y += 4;
  doc.setLineWidth(0.5);
  doc.line(margin - 2, y, pageW - margin + 2, y);

  // Customer (left) | Metadata (right)
  y += 6;
  const metaTop = y;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(12, 59, 78);
  doc.text('Details of Receiver (Billed To):', margin, y);
  y += 4.5;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(
    `${invoice.customerSnapshot?.fullName || 'Customer'} (${invoice.customerSnapshot?.customerCode || ''})`,
    margin,
    y
  );
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addr = [
    invoice.customerSnapshot?.address,
    invoice.customerSnapshot?.city,
    invoice.customerSnapshot?.state,
    invoice.customerSnapshot?.pincode,
  ]
    .filter(Boolean)
    .join(', ');
  if (addr) {
    const wrapped = doc.splitTextToSize(addr, 105) as string[];
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4;
  }
  doc.text(
    `Contact: ${invoice.customerSnapshot?.phone || '-'}   |   State: ${
      invoice.placeOfSupplyName || 'Tamil Nadu'
    } (${invoice.placeOfSupplyCode || '33'})`,
    margin,
    y
  );

  const rx = 126;
  let ry = metaTop;
  const managingAdmin = cleanAdminName(invoice.responsibleAdminName || invoice.createdBy);
  const metaRows: Array<[string, string]> = [
    ['Invoice No', invoice.invoiceNumber],
    ['Date', fmtDate(invoice.invoiceDate)],
    ['Supply', invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'],
  ];
  if (invoice.orderRef) metaRows.push(['Order / Ref', invoice.orderRef]);
  if (managingAdmin) metaRows.push(['Managed By', managingAdmin]);

  doc.setFontSize(8.5);
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(label, rx, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${val}`, rx + 24, ry);
    ry += 4.5;
  }

  y = Math.max(y, ry) + 6;

  // Table header
  const colX = [
    margin,
    margin + 7,
    margin + 62,
    margin + 78,
    margin + 96,
    margin + 114,
    margin + 132,
    margin + 150,
  ];
  doc.setFillColor(238, 245, 248);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentW, 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text('#', colX[0] + 1.5, y + 5.3);
  doc.text('Description', colX[1] + 1, y + 5.3);
  doc.text('HSN', colX[2] + 1, y + 5.3);
  doc.text('Purity', colX[3] + 1, y + 5.3);
  doc.text('Grs.Wt', colX[4] + 1, y + 5.3);
  doc.text('Net.Wt', colX[5] + 1, y + 5.3);
  doc.text('Rate/g', colX[6] + 1, y + 5.3);
  doc.text('GST%', colX[7] + 1, y + 5.3);
  doc.text('Total', pageW - margin - 2, y + 5.3, { align: 'right' });
  y += 8;

  // Items
  doc.setFont('helvetica', 'normal');
  (invoice.items ?? []).forEach((it, idx) => {
    if (y > 220) {
      doc.addPage();
      y = 18;
    }
    const rowH = 10;
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, contentW, rowH);
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), colX[0] + 1.5, y + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text((it.description || 'Item').slice(0, 32), colX[1] + 1, y + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    const sub = `Wast:${Math.round(it.computed?.wastage ?? 0)} Lab:${Math.round(
      it.computed?.labour ?? 0
    )}${(it.discount ?? 0) > 0 ? ` Disc:${Math.round(it.discount ?? 0)}` : ''}${
      it.huid ? ` HUID:${it.huid}` : ''
    }`;
    doc.text(sub.slice(0, 44), colX[1] + 1, y + 8);

    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(it.hsnCode || '', colX[2] + 1, y + 5.3);
    doc.text(it.quality || '', colX[3] + 1, y + 5.3);
    doc.text(Number(it.grossWeight ?? 0).toFixed(3), colX[4] + 1, y + 5.3);
    doc.text(Number(it.computed?.netWeight ?? 0).toFixed(3), colX[5] + 1, y + 5.3);
    doc.text(Number(it.ratePerGram ?? 0).toFixed(0), colX[6] + 1, y + 5.3);
    doc.text(`${it.gstRatePercent ?? 0}%`, colX[7] + 1, y + 5.3);
    doc.setFont('helvetica', 'bold');
    doc.text(Number(it.computed?.lineTotal ?? 0).toFixed(2), pageW - margin - 2, y + 5.3, {
      align: 'right',
    });
    doc.setFont('helvetica', 'normal');
    y += rowH;
  });

  // Amount in words
  y += 6;
  doc.setFontSize(8.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Amount in Words:', margin, y);
  doc.setTextColor(15, 23, 42);
  doc.text(amountToWords(Number(invoice.grandTotal ?? 0)), margin + 28, y);

  // Totals box
  y += 6;
  const totalDiscount =
    Number(invoice.invoiceDiscount ?? 0) + Number(invoice.totalItemDiscounts ?? 0);
  const rows: Array<[string, string, boolean?]> = [];
  if (totalDiscount > 0) rows.push(['Total Discount', `-${fmtRs(totalDiscount)}`]);
  rows.push(['Taxable Amount', fmtRs(invoice.taxableSubtotal)]);
  if (invoice.supplyType === 'intra_state') {
    rows.push(['CGST', fmtRs(invoice.cgstTotal)]);
    rows.push(['SGST', fmtRs(invoice.sgstTotal)]);
  } else {
    rows.push(['IGST', fmtRs(invoice.igstTotal)]);
  }
  if (Number(invoice.roundOff ?? 0) !== 0) rows.push(['Round Off', fmtRs(invoice.roundOff)]);
  rows.push(['Grand Total', fmtRs(invoice.grandTotal), true]);
  rows.push(['Paid', fmtRs(invoice.paidAmount)]);
  rows.push(['Balance Due', fmtRs(invoice.balanceDue)]);

  const boxX = 118;
  const boxW = pageW - margin - boxX;
  const termsStartY = y;
  rows.forEach(([lbl, val, isBold]) => {
    const h = isBold ? 7.5 : 6.2;
    if (isBold) {
      doc.setFillColor(238, 245, 248);
      doc.rect(boxX, y, boxW, h, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(12, 59, 78);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
    }
    doc.setDrawColor(180, 190, 200);
    doc.rect(boxX, y, boxW, h);
    doc.text(lbl, boxX + 2.5, y + (isBold ? 5 : 4.2));
    doc.text(val, boxX + boxW - 2.5, y + (isBold ? 5 : 4.2), { align: 'right' });
    y += h;
  });

  // Terms
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Declaration & Terms:', margin, termsStartY + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(
    settings.termsAndConditions || 'Subject to Tirupattur Jurisdiction only.',
    98
  ) as string[];
  doc.text(termsLines, margin, termsStartY + 7.5);

  // Authorised Signatory (name only)
  const sigY = Math.max(y, termsStartY + 38) + 18;
  const sigCenterX = pageW - margin - 28;
  if (managingAdmin) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(12, 59, 78);
    doc.text(managingAdmin, sigCenterX, sigY, { align: 'center' });
  }
  doc.setDrawColor(100, 116, 139);
  doc.line(sigCenterX - 24, sigY + 2, sigCenterX + 24, sigY + 2);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `For ${invoice.shopSnapshot?.shopName || settings.shopName || 'APTS JEWELLERS'}`,
    sigCenterX,
    sigY + 6,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text('Authorised Signatory', sigCenterX, sigY + 10, { align: 'center' });

  // Footer
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('This is a computer-generated GST Tax Invoice PDF.', pageW / 2, 282, {
    align: 'center',
  });

  return Buffer.from(doc.output('arraybuffer'));
}

export default async function handler(req: ReqLike, res: ResLike) {
  try {
    const rawToken = req.query?.token;
    const token = (Array.isArray(rawToken) ? rawToken[0] : rawToken || '').trim();

    if (!token || !/^[A-Za-z0-9_-]{8,128}$/.test(token)) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(400).send('Invalid invoice PDF token.');
      return;
    }

    const supabaseUrl = (process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const supabaseKey =
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      DEFAULT_SUPABASE_KEY;

    const apiRes = await fetch(
      `${supabaseUrl}/rest/v1/crm_workspace_state?workspace_key=eq.apts-jewellers-primary&select=state_json`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Accept: 'application/json',
        },
      }
    );

    if (!apiRes.ok) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(502).send('Unable to reach database for invoice PDF.');
      return;
    }

    const rows = (await apiRes.json()) as Array<{
      state_json?: {
        qrTokens?: QrTokenLike[];
        invoices?: InvoiceLike[];
        settings?: SettingsLike;
      };
    }>;
    const state = rows?.[0]?.state_json;
    if (!state) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(404).send('Invoice data not found.');
      return;
    }

    const tokRec = (state.qrTokens ?? []).find((t) => t.token === token);
    if (!tokRec) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(404).send('This invoice PDF link is invalid or not found.');
      return;
    }
    if (tokRec.status === 'revoked') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(403).send('This invoice PDF link has been revoked.');
      return;
    }
    if (tokRec.expiresAt && Date.now() > new Date(tokRec.expiresAt).getTime()) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(410).send('This invoice PDF link has expired.');
      return;
    }

    const invoice = (state.invoices ?? []).find((i) => i.id === tokRec.invoiceId);
    if (!invoice) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.status(404).send('Invoice not found.');
      return;
    }

    const rawProto = req.headers?.['x-forwarded-proto'];
    const rawHost = req.headers?.['x-forwarded-host'] || req.headers?.host;
    const proto = (Array.isArray(rawProto) ? rawProto[0] : rawProto) || 'https';
    const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost) || 'atps-kappa.vercel.app';
    const origin = `${proto}://${host}`;
    const hallmarkDataUrl = await loadHallmarkLogoDataUrl(origin);

    const pdfBuffer = buildPdfBuffer(invoice, state.settings ?? {}, hallmarkDataUrl);
    const safeName = `APTS-${invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(pdfBuffer);
  } catch (err) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(500).send(err instanceof Error ? err.message : 'Failed to generate PDF.');
  }
}

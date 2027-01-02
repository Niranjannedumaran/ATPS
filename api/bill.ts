import { jsPDF } from 'jspdf';
import fs from 'node:fs';
import path from 'node:path';
import { BASTLIGA_ONE_TTF_BASE64 } from '../src/lib/domain/bastligaFont';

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
  metalType?: string;
  hsnCode?: string;
  quality?: string;
  huid?: string;
  customerItemRef?: string;
  quantity?: number;
  grossWeight?: number;
  stoneWeight?: number;
  ratePerGram?: number;
  gstRatePercent?: number;
  discount?: number;
  wastageMode?: string;
  labourMode?: string;
  stoneCharges?: number;
  otherCharges?: number;
  useManualOverride?: boolean;
  computed?: {
    netWeight?: number;
    wastage?: number;
    labour?: number;
    stoneCharges?: number;
    otherCharges?: number;
    overrideAdjustment?: number;
    wastageWeight?: number;
    billableWeight?: number;
    taxableValue?: number;
    totalTax?: number;
    lineTotal?: number;
    totalTaxableValue?: number;
  };
}

interface InvoiceLike {
  id: string;
  invoiceNumber: string;
  invoiceDate?: string;
  supplyType?: 'intra_state' | 'inter_state';
  placeOfSupplyName?: string;
  placeOfSupplyCode?: string;
  reverseCharge?: boolean;
  orderRef?: string;
  salespersonName?: string;
  sourceEstimateNumber?: string;
  responsibleAdminName?: string;
  createdBy?: string;
  invoiceDiscount?: number;
  totalItemDiscounts?: number;
  taxableSubtotal?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  totalTax?: number;
  totalGrossWeight?: number;
  totalStoneWeight?: number;
  totalNetWeight?: number;
  totalWastageWeight?: number;
  totalBillableWeight?: number;
  roundOff?: number;
  grandTotal?: number;
  paidAmount?: number;
  balanceDue?: number;
  status?: string;
  exchange?: {
    enabled?: boolean;
    assessedValue?: number;
    taxTreatment?: 'before_gst' | 'after_gst';
  };
  metalWeightSubtotals?: Array<{
    metalType?: string;
    grossWeight?: number;
    stoneWeight?: number;
    netWeight?: number;
    unit?: string;
  }>;
  sameAsBilling?: boolean;
  consigneeSnapshot?: {
    recipientName?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  };
  customerSnapshot?: {
    customerCode?: string;
    fullName?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    gstin?: string;
    pan?: string;
  };
  shopSnapshot?: {
    shopName?: string;
    address?: string;
    phone?: string;
    gstin?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    branch?: string;
    upiId?: string;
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

const NIL = 'Nil';

function nilIfBlank(value: unknown): string {
  if (value === null || value === undefined) return NIL;
  const text = String(value).trim();
  return text.length > 0 ? text : NIL;
}

function qtyDisplay(qty?: number): string {
  if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0) return NIL;
  return String(qty);
}

function fmtDate(iso?: string): string {
  if (!iso) return NIL;
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function joinOrNil(parts: Array<string | undefined>, separator = ', '): string {
  const cleaned = parts.map((p) => (p ?? '').trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned.join(separator) : NIL;
}

/** Truncate text so it never spills out of its PDF column/box. */
function truncateToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = String(text ?? '');
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && doc.getTextWidth(`${out}...`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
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

export function buildPdfBuffer(
  invoice: InvoiceLike,
  settings: SettingsLike,
  hallmarkDataUrl: string | null
): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('BastligaOne-Regular.ttf', BASTLIGA_ONE_TTF_BASE64);
  doc.addFont('BastligaOne-Regular.ttf', 'BastligaOne', 'normal');
  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  const rightEdge = pageW - margin;
  let y = 14;

  const shop = invoice.shopSnapshot ?? {};
  const customer = invoice.customerSnapshot ?? {};
  const managingAdmin = cleanAdminName(invoice.responsibleAdminName || invoice.createdBy);
  const shopName = shop.shopName || settings.shopName || 'APTS JEWELLERS';

  const drawMicroHeader = () => {
    doc.setFontSize(7.6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`GSTIN: ${nilIfBlank(shop.gstin)}`, margin, y);
    doc.setTextColor(12, 59, 78);
    doc.text(
      `GST TAX INVOICE${invoice.status === 'cancelled' ? ' (CANCELLED)' : ''}`,
      pageW / 2,
      y,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('Digital PDF Copy', rightEdge, y, { align: 'right' });
    y += 2.4;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, y, rightEdge, y);
  };

  // Brand accent bars
  doc.setFillColor(12, 59, 78);
  doc.rect(margin - 2, 8, contentW + 4, 1.8, 'F');
  doc.setFillColor(197, 160, 89);
  doc.rect(margin - 2, 9.8, contentW + 4, 0.4, 'F');
  y = 16;
  drawMicroHeader();

  // Showroom header
  y += 8.5;
  if (hallmarkDataUrl) {
    try {
      doc.addImage(hallmarkDataUrl, 'PNG', rightEdge - 17, 15, 16, 14.5);
    } catch {
      // Skip image only if decoding fails
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(12, 59, 78);
  doc.text(nilIfBlank(shopName), pageW / 2, y, { align: 'center' });

  y += 4.3;
  doc.setFontSize(7.2);
  doc.setTextColor(178, 138, 61);
  doc.text('GOLD  •  SILVER  •  DIAMOND', pageW / 2, y, { align: 'center' });

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(nilIfBlank(shop.address), pageW / 2, y, { align: 'center' });

  const phoneLine = [settings.tagline, `Ph: ${nilIfBlank(shop.phone || settings.phone)}`]
    .filter(Boolean)
    .join('  |  ');
  y += 3.6;
  doc.text(phoneLine, pageW / 2, y, { align: 'center' });

  y += 3.4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(margin, y, rightEdge, y);

  // Customer (left) | Invoice metadata (right)
  y += 5;
  const metaTop = y;
  const leftW = 104;

  // Soft card behind customer block
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(12, 59, 78);
  doc.text('DETAILS OF RECEIVER  |  BILLED TO', margin, y);
  y += 4.2;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(
    `${nilIfBlank(customer.fullName)}  (${nilIfBlank(customer.customerCode)})`,
    margin,
    y
  );
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const addr = joinOrNil([customer.address, customer.city, customer.state, customer.pincode]);
  const addrWrapped = doc.splitTextToSize(addr, leftW) as string[];
  doc.setTextColor(71, 85, 105);
  doc.text(addrWrapped, margin, y);
  y += addrWrapped.length * 3.6;

  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Contact: ${nilIfBlank(customer.phone)}   |   State: ${nilIfBlank(
      invoice.placeOfSupplyName
    )} (${nilIfBlank(invoice.placeOfSupplyCode)})`,
    margin,
    y
  );
  y += 3.6;
  doc.text(
    `GSTIN: ${nilIfBlank(customer.gstin)}   |   PAN: ${nilIfBlank(customer.pan)}`,
    margin,
    y
  );
  y += 4.2;

  doc.setFontSize(6.9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('CONSIGNEE  |  SHIPPED TO', margin, y);
  y += 3.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const consignee =
    invoice.sameAsBilling === false && invoice.consigneeSnapshot?.recipientName
      ? `${nilIfBlank(invoice.consigneeSnapshot.recipientName)} · Ph: ${nilIfBlank(
          invoice.consigneeSnapshot.phone
        )} · ${joinOrNil([
          invoice.consigneeSnapshot.address,
          invoice.consigneeSnapshot.city,
          invoice.consigneeSnapshot.state,
          invoice.consigneeSnapshot.pincode,
        ])}`
      : `${nilIfBlank(customer.fullName)} — Same as billing address`;
  const consigneeWrapped = doc.splitTextToSize(consignee, leftW) as string[];
  doc.text(consigneeWrapped, margin, y);
  y += consigneeWrapped.length * 3.4;

  // Right metadata column
  const rx = 122;
  let ry = metaTop;
  const metaRows: Array<[string, string]> = [
    ['Invoice No', nilIfBlank(invoice.invoiceNumber)],
    ['Date', fmtDate(invoice.invoiceDate)],
    ['Supply Type', invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'],
    [
      'Place of Supply',
      `${nilIfBlank(invoice.placeOfSupplyName)} (${nilIfBlank(invoice.placeOfSupplyCode)})`,
    ],
    ['Reverse Charge', invoice.reverseCharge ? 'Yes' : 'No'],
    ['Order / Ref No', nilIfBlank(invoice.orderRef)],
    ['Salesperson', nilIfBlank(invoice.salespersonName)],
    ['Managed By', nilIfBlank(managingAdmin)],
    ['Ref Estimate', nilIfBlank(invoice.sourceEstimateNumber)],
  ];

  // Card background for meta
  const metaCardTop = metaTop - 2;
  const metaCardH = metaRows.length * 4 + 3;
  doc.setFillColor(250, 250, 249);
  doc.rect(rx - 3, metaCardTop, rightEdge - (rx - 3), metaCardH, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(rx - 3, metaCardTop, rightEdge - (rx - 3), metaCardH);

  doc.setFontSize(7.4);
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, rx, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(label === 'Invoice No' ? 12 : 15, label === 'Invoice No' ? 59 : 23, label === 'Invoice No' ? 78 : 42);
    doc.text(`: ${truncateToWidth(doc, val, 48)}`, rx + 23, ry);
    ry += 4;
  }

  y = Math.max(y + 2, metaCardTop + metaCardH + 4);

  // Table column boundaries (13 columns across 186mm)
  const bounds = [12, 17, 61, 72, 84, 95, 106, 118, 130, 143, 157, 166, 180, 198];
  const col = (i: number) => bounds[i];

  const drawTableHeader = () => {
    doc.setFillColor(12, 59, 78);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(margin, y + 7.5, contentW, 0.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.setTextColor(255, 255, 255);
    const headers: Array<[string, 'left' | 'center' | 'right']> = [
      ['#', 'center'],
      ['NAME OF PRODUCT / DESCRIPTION', 'left'],
      ['HSN', 'center'],
      ['PURITY', 'center'],
      ['GRS WT', 'right'],
      ['STONE', 'right'],
      ['NET WT', 'right'],
      ['RATE/G', 'right'],
      ['MKNG', 'right'],
      ['TAXABLE', 'right'],
      ['GST%', 'center'],
      ['GST AMT', 'right'],
      ['TOTAL', 'right'],
    ];
    headers.forEach(([label, align], i) => {
      const x =
        align === 'left'
          ? col(i) + 1.4
          : align === 'right'
          ? col(i + 1) - 1.4
          : (col(i) + col(i + 1)) / 2;
      doc.text(label, x, y + 4.8, { align });
    });
    y += 8.2;
  };

  drawTableHeader();

  const items = invoice.items ?? [];
  items.forEach((it, idx) => {
    const rowH = 10.5;
    if (y + rowH > 252) {
      doc.addPage();
      y = 16;
      drawTableHeader();
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(margin, y + rowH, rightEdge, y + rowH);
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);

    doc.text(String(idx + 1), (col(0) + col(1)) / 2, y + 4.2, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(truncateToWidth(doc, nilIfBlank(it.description), 41), col(1) + 1.4, y + 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.7);
    doc.setTextColor(100, 116, 139);
    const subParts: string[] = [];
    if (it.customerItemRef) subParts.push(`Ref:${it.customerItemRef}`);
    if (it.huid && it.huid.trim()) subParts.push(`HUID:${it.huid.trim()}`);
    if (typeof it.quantity === 'number' && it.quantity > 0) {
      subParts.push(`Qty:${qtyDisplay(it.quantity)}`);
    }
    if ((it.computed?.wastageWeight ?? 0) > 0) {
      subParts.push(
        `Wastage Wt:${Number(it.computed?.wastageWeight ?? 0).toFixed(3)}g`,
        `Billable Wt:${Number(it.computed?.billableWeight ?? 0).toFixed(3)}g`
      );
    }
    subParts.push(`Labour(${it.labourMode ?? 'flat'}):${Math.round(it.computed?.labour ?? 0)}`);
    if ((it.discount ?? 0) > 0) subParts.push(`Disc:${Math.round(it.discount ?? 0)}`);
    if (it.useManualOverride) subParts.push('Override');
    if (subParts.length > 0) {
      doc.text(truncateToWidth(doc, subParts.join('  '), 41), col(1) + 1.4, y + 8.1);
    }

    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(truncateToWidth(doc, nilIfBlank(it.hsnCode), 9.5), (col(2) + col(3)) / 2, y + 4.6, {
      align: 'center',
    });
    doc.text(truncateToWidth(doc, nilIfBlank(it.quality), 11), (col(3) + col(4)) / 2, y + 4.6, {
      align: 'center',
    });
    doc.text(Number(it.grossWeight ?? 0).toFixed(3), col(5) - 1.2, y + 4.6, { align: 'right' });
    doc.text(Number(it.stoneWeight ?? 0).toFixed(3), col(6) - 1.2, y + 4.6, { align: 'right' });
    doc.text(
      Number(it.computed?.netWeight ?? 0).toFixed(3),
      col(7) - 1.2,
      y + 4.6,
      { align: 'right' }
    );
    doc.text(
      Number(it.ratePerGram ?? 0) > 0 ? Number(it.ratePerGram).toFixed(0) : NIL,
      col(8) - 1.2,
      y + 4.6,
      { align: 'right' }
    );
    const making =
      Number(it.computed?.wastage ?? 0) +
      Number(it.computed?.labour ?? 0) +
      Number(it.computed?.stoneCharges ?? 0) +
      Number(it.computed?.otherCharges ?? 0);
    doc.text(making.toFixed(0), col(9) - 1.2, y + 4.6, { align: 'right' });
    doc.text(Number(it.computed?.taxableValue ?? 0).toFixed(2), col(10) - 1.2, y + 4.6, {
      align: 'right',
    });
    doc.text(`${it.gstRatePercent ?? 0}%`, (col(10) + col(11)) / 2, y + 4.6, { align: 'center' });
    doc.text(Number(it.computed?.totalTax ?? 0).toFixed(2), col(12) - 1.2, y + 4.6, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(12, 59, 78);
    doc.text(Number(it.computed?.lineTotal ?? 0).toFixed(2), col(13) - 1.2, y + 4.6, {
      align: 'right',
    });
    doc.setFont('helvetica', 'normal');
    y += rowH;
  });

  if (items.length < 3) {
    // Light ruled blank rows to keep a tidy table
    for (let r = items.length; r < 3; r += 1) {
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 8, rightEdge, y + 8);
      y += 8;
    }
  }

  // Totals row
  if (y + 14 > 260) {
    doc.addPage();
    y = 16;
    drawTableHeader();
  }
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 7, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(margin, y, rightEdge, y);
  doc.line(margin, y + 7, rightEdge, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.7);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL', col(4) - 1.4, y + 4.5, { align: 'right' });
  doc.text(Number(invoice.totalGrossWeight ?? 0).toFixed(3), col(5) - 1.2, y + 4.5, {
    align: 'right',
  });
  doc.text(Number(invoice.totalStoneWeight ?? 0).toFixed(3), col(6) - 1.2, y + 4.5, {
    align: 'right',
  });
  doc.text(Number(invoice.totalNetWeight ?? 0).toFixed(3), col(7) - 1.2, y + 4.5, {
    align: 'right',
  });
  doc.text(Number(invoice.taxableSubtotal ?? 0).toFixed(2), col(10) - 1.2, y + 4.5, {
    align: 'right',
  });
  doc.text(Number(invoice.totalTax ?? 0).toFixed(2), col(12) - 1.2, y + 4.5, { align: 'right' });
  doc.setTextColor(12, 59, 78);
  doc.text(Number(invoice.grandTotal ?? 0).toFixed(2), col(13) - 1.2, y + 4.5, {
    align: 'right',
  });
  y += 10;

  // Weight summary band
  const weightSubtotals = invoice.metalWeightSubtotals ?? [];
  if (weightSubtotals.length > 0 || Number(invoice.totalWastageWeight ?? 0) > 0) {
    if (y > 244) {
      doc.addPage();
      y = 18;
    }
    const weightParts = weightSubtotals.map(
      (m) =>
        `${m.metalType ?? NIL}: Grs ${Number(m.grossWeight ?? 0).toFixed(3)}${
          m.unit ?? 'g'
        } | Stone ${Number(m.stoneWeight ?? 0).toFixed(3)}${m.unit ?? 'g'} | Net ${Number(
          m.netWeight ?? 0
        ).toFixed(3)}${m.unit ?? 'g'}`
    );
    if (Number(invoice.totalWastageWeight ?? 0) > 0) {
      weightParts.push(
        `Wastage Wt ${Number(invoice.totalWastageWeight ?? 0).toFixed(3)}g | Net + Wastage ${Number(
          invoice.totalBillableWeight ?? invoice.totalNetWeight ?? 0
        ).toFixed(3)}g`
      );
    }
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 5.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    doc.text(
      truncateToWidth(doc, `Weight Summary:  ${weightParts.join('   |   ')}`, contentW - 3),
      margin + 1.5,
      y + 3.7
    );
    y += 8;
  }

  // Amount in words band
  if (y > 242) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(251, 247, 239);
  doc.rect(margin, y, contentW, 6.2, 'F');
  doc.setDrawColor(197, 160, 89);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentW, 6.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(140, 107, 47);
  doc.text('AMOUNT IN WORDS:', margin + 1.5, y + 4);
  doc.setFontSize(7.6);
  doc.setTextColor(15, 23, 42);
  doc.text(
    truncateToWidth(doc, amountToWords(Number(invoice.grandTotal ?? 0)), contentW - 36),
    margin + 31,
    y + 4
  );
  y += 9.5;

  // Bottom split: bank details | totals box
  if (y > 212) {
    doc.addPage();
    y = 18;
  }
  const boxX = 118;
  const boxW = rightEdge - boxX;
  const totalsStartY = y;

  // Bank details card (left)
  const bankCardH = 33;
  doc.setFillColor(250, 250, 249);
  doc.rect(margin, y, boxX - margin - 4, bankCardH, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, y, boxX - margin - 4, bankCardH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(12, 59, 78);
  doc.text('BANK DETAILS', margin + 2.5, y + 4.3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  const bankRows: Array<[string, string]> = [
    ['Bank', nilIfBlank(shop.bankName)],
    ['A/C No', nilIfBlank(shop.accountNumber)],
    ['IFSC', nilIfBlank(shop.ifscCode)],
    ['Branch', nilIfBlank(shop.branch)],
    ['UPI ID', nilIfBlank(shop.upiId)],
  ];
  bankRows.forEach(([label, val], i) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(`${label}:`, margin + 2.5, y + 9 + i * 4.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(truncateToWidth(doc, val, 46), margin + 16, y + 9 + i * 4.2);
  });

  // Discounts are already netted into taxableSubtotal; only after-GST exchange is
  // shown as a separate deduction row so the totals column reconciles.
  const rows: Array<[string, string, boolean?]> = [];
  rows.push(['Taxable Amount', fmtRs(invoice.taxableSubtotal)]);
  if (invoice.supplyType === 'intra_state') {
    rows.push(['CGST', fmtRs(invoice.cgstTotal)]);
    rows.push(['SGST', fmtRs(invoice.sgstTotal)]);
  } else {
    rows.push(['IGST', fmtRs(invoice.igstTotal)]);
  }
  if (
    invoice.exchange?.enabled &&
    (invoice.exchange.taxTreatment ?? 'after_gst') !== 'before_gst'
  ) {
    rows.push(['Old Gold Exchange', `-${fmtRs(invoice.exchange.assessedValue)}`]);
  }
  if (Number(invoice.roundOff ?? 0) !== 0) rows.push(['Round Off', fmtRs(invoice.roundOff)]);
  rows.push(['Grand Total', fmtRs(invoice.grandTotal), true]);
  rows.push(['Paid', fmtRs(invoice.paidAmount)]);
  rows.push(['Balance Due', fmtRs(invoice.balanceDue)]);

  rows.forEach(([lbl, val, isBold]) => {
    const h = isBold ? 7.5 : 6;
    if (isBold) {
      doc.setFillColor(12, 59, 78);
      doc.rect(boxX, y, boxW, h, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.6);
      doc.setTextColor(255, 255, 255);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(boxX, y + h, rightEdge, y + h);
    }
    doc.text(lbl, boxX + 2.5, y + (isBold ? 5 : 4.1));
    doc.text(val, rightEdge - 2.5, y + (isBold ? 5 : 4.1), { align: 'right' });
    y += h;
  });

  // Terms on left under the bank card
  const termsY = Math.max(totalsStartY + bankCardH + 6, y - 18);
  if (termsY > 258) {
    doc.addPage();
    y = 20;
  }
  const leftTermsW = boxX - margin - 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(12, 59, 78);
  doc.text('DECLARATION & TERMS (E. & O.E.)', margin, termsY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(
    `${nilIfBlank(settings.termsAndConditions)}  • Reverse Charge: ${
      invoice.reverseCharge ? 'Yes' : 'No (Forward Charge)'
    }. • BIS Hallmark purity applies where marked with HUID. • E. & O.E.`,
    leftTermsW
  ) as string[];
  const maxTermLines = Math.max(2, Math.floor((272 - (termsY + 4)) / 3));
  doc.text(termsLines.slice(0, maxTermLines), margin, termsY + 4);

  // Authorised Signatory (signature name in Bastliga One)
  const sigY = Math.min(263, Math.max(y, termsY + 28) + 11);
  const sigCenterX = rightEdge - 28;
  doc.setFont('BastligaOne', 'normal');
  doc.setFontSize(18);
  doc.setTextColor(12, 59, 78);
  doc.text(nilIfBlank(managingAdmin), sigCenterX, sigY, { align: 'center' });
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);
  doc.line(sigCenterX - 24, sigY + 2, sigCenterX + 24, sigY + 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${nilIfBlank(shopName)}`, sigCenterX, sigY + 6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text('Authorised Signatory', sigCenterX, sigY + 9.6, { align: 'center' });

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text('This is a computer-generated GST Tax Invoice PDF.', pageW / 2, 286, {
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
    if (tokRec.expiresAt) {
      const expMs = new Date(tokRec.expiresAt).getTime();
      if (Number.isNaN(expMs) || Date.now() > expMs) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.status(410).send('This invoice PDF link has expired.');
        return;
      }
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

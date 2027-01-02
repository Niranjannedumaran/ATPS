import { jsPDF } from 'jspdf';
import type { Invoice, ShopSettings } from '@/types/models';
import { amountToIndianWords } from './numberToWords';
import { NIL, nilIfBlank, qtyDisplay } from './display';
import { formatDateIN } from '@/lib/utils';
import { BASTLIGA_ONE_TTF_BASE64 } from './bastligaFont';

/** Register the Bastliga One signature face on a jsPDF document. */
export function registerSignatureFont(doc: jsPDF): void {
  doc.addFileToVFS('BastligaOne-Regular.ttf', BASTLIGA_ONE_TTF_BASE64);
  doc.addFont('BastligaOne-Regular.ttf', 'BastligaOne', 'normal');
}

function cleanAdminName(name?: string): string {
  if (!name) return '';
  return name.replace(/^Admin\s*0?\d+\s*[—\-:]\s*/i, '').trim();
}

function fmtRs(val: number): string {
  return `Rs. ${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function dateOrNil(iso?: string): string {
  if (!iso) return NIL;
  const formatted = formatDateIN(iso);
  return formatted && formatted !== '-' ? formatted : NIL;
}

/** Truncate text so it never spills out of its table column. */
function truncateToWidth(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = String(text ?? '');
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && doc.getTextWidth(`${out}...`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}...`;
}

/**
 * Generates a real binary A4 GST Tax Invoice PDF document using jsPDF.
 * Used by the customer QR scan view so scanning opens a genuine PDF file only.
 */
export function buildInvoicePdfDoc(invoice: Invoice, settings: ShopSettings): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  registerSignatureFont(doc);
  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  const rightEdge = pageW - margin;
  let y = 14;

  const drawMicroHeader = () => {
    doc.setFontSize(7.6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`GSTIN: ${nilIfBlank(invoice.shopSnapshot.gstin)}`, margin, y);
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

  // Brand accent bar
  doc.setFillColor(12, 59, 78);
  doc.rect(margin - 2, 8, contentW + 4, 1.8, 'F');
  doc.setFillColor(197, 160, 89);
  doc.rect(margin - 2, 9.8, contentW + 4, 0.4, 'F');
  y = 16;
  drawMicroHeader();

  // Showroom header
  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(12, 59, 78);
  doc.text(nilIfBlank(invoice.shopSnapshot.shopName), pageW / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFontSize(7.2);
  doc.setTextColor(178, 138, 61);
  doc.text('GOLD  •  SILVER  •  DIAMOND  •  PLATINUM', pageW / 2, y, { align: 'center' });

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(nilIfBlank(invoice.shopSnapshot.address), pageW / 2, y, { align: 'center' });

  y += 3.6;
  doc.text(
    `${settings.tagline ? `${settings.tagline}  |  ` : ''}Ph: ${nilIfBlank(invoice.shopSnapshot.phone)}`,
    pageW / 2,
    y,
    { align: 'center' }
  );

  y += 3.4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(margin, y, rightEdge, y);

  // Customer (left) | Invoice metadata (right)
  y += 5.2;
  const metaTop = y;
  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(12, 59, 78);
  doc.text('DETAILS OF RECEIVER  |  BILLED TO', margin, y);
  y += 4.2;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(
    `${nilIfBlank(invoice.customerSnapshot.fullName)} (${nilIfBlank(invoice.customerSnapshot.customerCode)})`,
    margin,
    y
  );
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const addr = [
    invoice.customerSnapshot.address,
    invoice.customerSnapshot.city,
    invoice.customerSnapshot.state,
    invoice.customerSnapshot.pincode,
  ]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
  const addrWrapped = doc.splitTextToSize(addr || NIL, 105) as string[];
  doc.setTextColor(71, 85, 105);
  doc.text(addrWrapped, margin, y);
  y += addrWrapped.length * 3.6;

  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Contact: ${nilIfBlank(invoice.customerSnapshot.phone)}   |   State: ${nilIfBlank(
      invoice.placeOfSupplyName
    )} (${nilIfBlank(invoice.placeOfSupplyCode)})`,
    margin,
    y
  );
  y += 3.6;
  doc.text(
    `GSTIN: ${nilIfBlank(invoice.customerSnapshot.gstin)}   |   PAN: ${nilIfBlank(
      invoice.customerSnapshot.pan
    )}`,
    margin,
    y
  );
  y += 4;
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const consignee =
    invoice.sameAsBilling === false && invoice.consigneeSnapshot?.recipientName
      ? `${nilIfBlank(invoice.consigneeSnapshot.recipientName)} · Ph: ${nilIfBlank(
          invoice.consigneeSnapshot.phone
        )} · ${[
          invoice.consigneeSnapshot.address,
          invoice.consigneeSnapshot.city,
          invoice.consigneeSnapshot.state,
          invoice.consigneeSnapshot.pincode,
        ]
          .map((p) => (p ?? '').trim())
          .filter(Boolean)
          .join(', ') || NIL}`
      : `${nilIfBlank(invoice.customerSnapshot.fullName)} — Same as billing address`;
  const consigneeWrapped = doc.splitTextToSize(`Consignee: ${consignee}`, 105) as string[];
  doc.text(consigneeWrapped, margin, y);
  y += consigneeWrapped.length * 3.4;

  // Right metadata column
  const rx = 124;
  let ry = metaTop;
  const managingAdmin = cleanAdminName(invoice.responsibleAdminName || invoice.createdBy);
  const metaRows: Array<[string, string]> = [
    ['Invoice No', nilIfBlank(invoice.invoiceNumber)],
    ['Date', dateOrNil(invoice.invoiceDate)],
    ['Supply', invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'],
    ['Place of Supply', `${nilIfBlank(invoice.placeOfSupplyName)} (${nilIfBlank(invoice.placeOfSupplyCode)})`],
    ['Reverse Charge', invoice.reverseCharge ? 'Yes' : 'No'],
    ['Order / Ref', nilIfBlank(invoice.orderRef)],
    ['Salesperson', nilIfBlank(invoice.salespersonName)],
    ['Managed By', nilIfBlank(managingAdmin)],
    ['Ref Estimate', nilIfBlank(invoice.sourceEstimateNumber)],
  ];

  doc.setFontSize(7.6);
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, rx, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${truncateToWidth(doc, val, 48)}`, rx + 23, ry);
    ry += 4;
  }

  y = Math.max(y, ry) + 3.5;

  // Table column boundaries (13 columns across 186mm)
  const bounds = [12, 17, 61, 72, 84, 95, 106, 118, 130, 143, 157, 166, 180, 198];
  const col = (i: number) => bounds[i];

  const drawTableHeader = () => {
    doc.setFillColor(12, 59, 78);
    doc.rect(margin, y, contentW, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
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
      ['MAKING', 'right'],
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
    y += 7.5;
  };

  drawTableHeader();

  // Table items
  invoice.items.forEach((it, idx) => {
    const rowH = 10.5;
    if (y + rowH > 236) {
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
    doc.setFontSize(5.9);
    doc.setTextColor(100, 116, 139);
    const subParts: string[] = [];
    if (it.customerItemRef) subParts.push(`Ref:${it.customerItemRef}`);
    if (it.huid && it.huid.trim()) subParts.push(`HUID:${it.huid.trim()}`);
    if (typeof it.quantity === 'number' && it.quantity > 0) {
      subParts.push(`Qty:${qtyDisplay(it.quantity)}`);
    }
    if (it.computed.wastageWeight > 0) {
      subParts.push(
        `Wastage Wt:${it.computed.wastageWeight.toFixed(3)}g`,
        `Billable Wt:${it.computed.billableWeight.toFixed(3)}g`
      );
    }
    subParts.push(`Labour(${it.labourMode}):${Math.round(it.computed.labour)}`);
    if (it.discount > 0) subParts.push(`Disc:${Math.round(it.discount)}`);
    if (it.useManualOverride) subParts.push('Override');
    if (subParts.length > 0) {
      doc.text(truncateToWidth(doc, subParts.join('  '), 41), col(1) + 1.4, y + 8.1);
    }

    doc.setFontSize(6.9);
    doc.setTextColor(15, 23, 42);
    doc.text(truncateToWidth(doc, nilIfBlank(it.hsnCode), 9.5), (col(2) + col(3)) / 2, y + 4.6, {
      align: 'center',
    });
    doc.text(truncateToWidth(doc, nilIfBlank(it.quality), 11), (col(3) + col(4)) / 2, y + 4.6, {
      align: 'center',
    });
    doc.text(Number(it.grossWeight || 0).toFixed(3), col(5) - 1.2, y + 4.6, { align: 'right' });
    doc.text(Number(it.stoneWeight || 0).toFixed(3), col(6) - 1.2, y + 4.6, { align: 'right' });
    doc.text(it.computed.netWeight.toFixed(3), col(7) - 1.2, y + 4.6, { align: 'right' });
    doc.text(
      it.ratePerGram > 0 ? it.ratePerGram.toFixed(0) : NIL,
      col(8) - 1.2,
      y + 4.6,
      { align: 'right' }
    );
    doc.text(
      (
        it.computed.wastage +
        it.computed.labour +
        it.computed.stoneCharges +
        it.computed.otherCharges
      ).toFixed(0),
      col(9) - 1.2,
      y + 4.6,
      { align: 'right' }
    );
    doc.text(it.computed.taxableValue.toFixed(2), col(10) - 1.2, y + 4.6, { align: 'right' });
    doc.text(`${it.gstRatePercent || 0}%`, (col(10) + col(11)) / 2, y + 4.6, { align: 'center' });
    doc.text(it.computed.totalTax.toFixed(2), col(12) - 1.2, y + 4.6, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(12, 59, 78);
    doc.text(it.computed.lineTotal.toFixed(2), col(13) - 1.2, y + 4.6, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += rowH;
  });

  // Totals row
  if (y + 7 > 240) {
    doc.addPage();
    y = 16;
    drawTableHeader();
  }
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 7, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, rightEdge, y);
  doc.line(margin, y + 7, rightEdge, y + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL', col(4) - 1.4, y + 4.5, { align: 'right' });
  doc.text(invoice.totalGrossWeight.toFixed(3), col(5) - 1.2, y + 4.5, { align: 'right' });
  doc.text(invoice.totalStoneWeight.toFixed(3), col(6) - 1.2, y + 4.5, { align: 'right' });
  doc.text(invoice.totalNetWeight.toFixed(3), col(7) - 1.2, y + 4.5, { align: 'right' });
  doc.text(invoice.taxableSubtotal.toFixed(2), col(10) - 1.2, y + 4.5, { align: 'right' });
  doc.text(invoice.totalTax.toFixed(2), col(12) - 1.2, y + 4.5, { align: 'right' });
  doc.setTextColor(12, 59, 78);
  doc.text(invoice.grandTotal.toFixed(2), col(13) - 1.2, y + 4.5, { align: 'right' });
  y += 10;

  // Weight summary band
  if (invoice.metalWeightSubtotals && invoice.metalWeightSubtotals.length > 0) {
    if (y > 238) {
      doc.addPage();
      y = 18;
    }
    const weightParts = invoice.metalWeightSubtotals.map(
      (m) =>
        `${m.metalType}: Grs ${m.grossWeight.toFixed(3)}${m.unit} | Net ${m.netWeight.toFixed(3)}${m.unit}`
    );
    if ((invoice.totalWastageWeight ?? 0) > 0) {
      weightParts.push(
        `Wastage Wt ${(invoice.totalWastageWeight ?? 0).toFixed(3)}g | Billable ${
          invoice.totalBillableWeight ?? invoice.totalNetWeight
        }g`
      );
    }
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentW, 5.5, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      truncateToWidth(doc, `Weight Summary:  ${weightParts.join('   |   ')}`, contentW - 3),
      margin + 1.5,
      y + 3.7
    );
    y += 8;
  }

  // Amount in words band
  if (y > 236) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(251, 247, 239);
  doc.rect(margin, y, contentW, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(140, 107, 47);
  doc.text('AMOUNT IN WORDS:', margin + 1.5, y + 4);
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    truncateToWidth(doc, amountToIndianWords(invoice.grandTotal), contentW - 36),
    margin + 31,
    y + 4
  );
  y += 9.5;

  // Bank details (left) + Totals box (right)
  if (y > 222) {
    doc.addPage();
    y = 18;
  }
  const boxX = 118;
  const boxW = rightEdge - boxX;
  const totalsStartY = y;

  // Bank details left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(12, 59, 78);
  doc.text('BANK DETAILS', margin, y + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  const bankRows: Array<[string, string]> = [
    ['Bank', nilIfBlank(invoice.shopSnapshot.bankName)],
    ['A/C No', nilIfBlank(invoice.shopSnapshot.accountNumber)],
    ['IFSC', nilIfBlank(invoice.shopSnapshot.ifscCode)],
    ['Branch', nilIfBlank(invoice.shopSnapshot.branch)],
    ['UPI ID', nilIfBlank(invoice.shopSnapshot.upiId)],
  ];
  bankRows.forEach(([label, val], i) => {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(`${label}:`, margin, y + 8 + i * 4);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(truncateToWidth(doc, val, 54), margin + 14, y + 8 + i * 4);
  });

  // Discounts are already netted into taxableSubtotal, so they must not appear as
  // another deduction row above it. Only post-GST (after_gst) exchange is a separate
  // deduction; before_gst exchange is already inside taxableSubtotal.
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
  if (invoice.roundOff !== 0) rows.push(['Round Off', fmtRs(invoice.roundOff)]);
  rows.push(['Grand Total', fmtRs(invoice.grandTotal), true]);
  rows.push(['Paid', fmtRs(invoice.paidAmount)]);
  rows.push(['Balance Due', fmtRs(invoice.balanceDue)]);

  rows.forEach(([lbl, val, isBold]) => {
    const h = isBold ? 7.5 : 6;
    if (isBold) {
      doc.setFillColor(12, 59, 78);
      doc.rect(boxX, y, boxW, h, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(255, 255, 255);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(boxX, y + h, rightEdge, y + h);
    }
    doc.text(lbl, boxX + 2.5, y + (isBold ? 5 : 4.1));
    doc.text(val, rightEdge - 2.5, y + (isBold ? 5 : 4.1), { align: 'right' });
    y += h;
  });

  // Terms on left
  const termsY = Math.max(totalsStartY + 34, y - 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(12, 59, 78);
  doc.text('DECLARATION & TERMS (E. & O.E.)', margin, termsY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.9);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(
    `${nilIfBlank(settings.termsAndConditions)} • Reverse Charge: ${
      invoice.reverseCharge ? 'Yes' : 'No (Forward Charge)'
    }. • BIS Hallmark purity applies where marked with HUID.`,
    98
  ) as string[];
  const maxTermLines = Math.max(2, Math.floor((268 - (termsY + 4)) / 3.1));
  doc.text(termsLines.slice(0, maxTermLines), margin, termsY + 4);

  // Authorised Signatory (signature name in Bastliga One)
  const sigY = Math.min(262, Math.max(y, termsY + 30) + 14);
  const sigCenterX = rightEdge - 28;
  doc.setFont('BastligaOne', 'normal');
  doc.setFontSize(18);
  doc.setTextColor(12, 59, 78);
  doc.text(nilIfBlank(managingAdmin), sigCenterX, sigY, { align: 'center' });
  doc.setDrawColor(100, 116, 139);
  doc.line(sigCenterX - 24, sigY + 2, sigCenterX + 24, sigY + 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${nilIfBlank(invoice.shopSnapshot.shopName)}`, sigCenterX, sigY + 6, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.text('Authorised Signatory', sigCenterX, sigY + 9.6, { align: 'center' });

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text('This is a computer-generated GST Tax Invoice PDF.', pageW / 2, 285, {
    align: 'center',
  });

  return doc;
}

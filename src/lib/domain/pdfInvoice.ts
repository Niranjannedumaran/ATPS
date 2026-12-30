import { jsPDF } from 'jspdf';
import type { Invoice, ShopSettings } from '@/types/models';
import { amountToIndianWords } from './numberToWords';
import { formatDateIN } from '@/lib/utils';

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

/**
 * Generates a real binary A4 GST Tax Invoice PDF document using jsPDF.
 * Used by the customer QR scan view so scanning opens a genuine PDF file only.
 */
export function buildInvoicePdfDoc(invoice: Invoice, settings: ShopSettings): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 14;

  // Outer frame
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.4);
  doc.rect(margin - 2, 10, contentW + 4, 277);

  // Micro header bar
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(51, 65, 85);
  doc.text(`GSTIN: ${invoice.shopSnapshot.gstin || '—'}`, margin, y);
  doc.text('GST TAX INVOICE', pageW / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text('Digital PDF Copy', pageW - margin, y, { align: 'right' });

  y += 3;
  doc.setLineWidth(0.25);
  doc.line(margin - 2, y, pageW - margin + 2, y);

  // Shop header
  y += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(12, 59, 78);
  doc.text(invoice.shopSnapshot.shopName, pageW / 2, y, { align: 'center' });

  y += 5;
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('GOLD  •  SILVER  •  DIAMOND', pageW / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(invoice.shopSnapshot.address, pageW / 2, y, { align: 'center' });

  y += 4;
  doc.text(`${settings.tagline}  |  Ph: ${invoice.shopSnapshot.phone}`, pageW / 2, y, {
    align: 'center',
  });

  y += 4;
  doc.setLineWidth(0.5);
  doc.line(margin - 2, y, pageW - margin + 2, y);

  // Customer (left) | Invoice Meta (right)
  y += 6;
  const metaTop = y;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(12, 59, 78);
  doc.text('Details of Receiver (Billed To):', margin, y);
  y += 4.5;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`${invoice.customerSnapshot.fullName} (${invoice.customerSnapshot.customerCode})`, margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const addr = [
    invoice.customerSnapshot.address,
    invoice.customerSnapshot.city,
    invoice.customerSnapshot.state,
    invoice.customerSnapshot.pincode,
  ]
    .filter(Boolean)
    .join(', ');
  if (addr) {
    const wrapped = doc.splitTextToSize(addr, 105);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4;
  }
  doc.text(
    `Contact: ${invoice.customerSnapshot.phone}   |   State: ${invoice.placeOfSupplyName} (${invoice.placeOfSupplyCode})`,
    margin,
    y
  );

  // Right metadata column
  const rx = 126;
  let ry = metaTop;
  const managingAdmin = cleanAdminName(invoice.responsibleAdminName || invoice.createdBy);
  const metaRows: Array<[string, string]> = [
    ['Invoice No', invoice.invoiceNumber],
    ['Date', formatDateIN(invoice.invoiceDate)],
    ['Supply', invoice.supplyType === 'intra_state' ? 'Intra-State' : 'Inter-State'],
  ];
  if (invoice.orderRef) metaRows.push(['Order / Ref', invoice.orderRef]);
  if (managingAdmin) metaRows.push(['Managed By', managingAdmin]);

  doc.setFontSize(8.5);
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}`, rx, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${val}`, rx + 24, ry);
    ry += 4.5;
  }

  y = Math.max(y, ry) + 6;

  // Table header
  const colX = [margin, margin + 7, margin + 62, margin + 78, margin + 96, margin + 114, margin + 132, margin + 150, margin + 168];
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

  // Table items
  doc.setFont('helvetica', 'normal');
  invoice.items.forEach((it, idx) => {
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
    doc.text(it.description.slice(0, 32), colX[1] + 1, y + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    const sub = `Wast:${Math.round(it.computed.wastage)} Lab:${Math.round(it.computed.labour)}${
      it.computed.wastageWeight > 0
        ? ` Wt:${it.computed.wastageWeight.toFixed(3)}g Bill:${it.computed.billableWeight.toFixed(3)}g`
        : ''
    }${it.discount > 0 ? ` Disc:${Math.round(it.discount)}` : ''}${
      it.huid ? ` HUID:${it.huid}` : ''
    }`;
    doc.text(sub.slice(0, 44), colX[1] + 1, y + 8);

    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(it.hsnCode, colX[2] + 1, y + 5.3);
    doc.text(it.quality, colX[3] + 1, y + 5.3);
    doc.text(it.grossWeight.toFixed(3), colX[4] + 1, y + 5.3);
    doc.text(it.computed.netWeight.toFixed(3), colX[5] + 1, y + 5.3);
    doc.text(it.ratePerGram.toFixed(0), colX[6] + 1, y + 5.3);
    doc.text(`${it.gstRatePercent}%`, colX[7] + 1, y + 5.3);
    doc.setFont('helvetica', 'bold');
    doc.text(it.computed.lineTotal.toFixed(2), pageW - margin - 2, y + 5.3, { align: 'right' });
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
  doc.text(amountToIndianWords(invoice.grandTotal), margin + 28, y);

  // Totals box (right)
  y += 6;
  const totalDiscount = (invoice.invoiceDiscount || 0) + (invoice.totalItemDiscounts || 0);
  const rows: Array<[string, string, boolean?]> = [];
  if (totalDiscount > 0) rows.push(['Total Discount', `-${fmtRs(totalDiscount)}`]);
  rows.push(['Taxable Amount', fmtRs(invoice.taxableSubtotal)]);
  if (invoice.supplyType === 'intra_state') {
    rows.push(['CGST', fmtRs(invoice.cgstTotal)]);
    rows.push(['SGST', fmtRs(invoice.sgstTotal)]);
  } else {
    rows.push(['IGST', fmtRs(invoice.igstTotal)]);
  }
  if (invoice.roundOff !== 0) rows.push(['Round Off', fmtRs(invoice.roundOff)]);
  rows.push(['Grand Total', fmtRs(invoice.grandTotal), true]);
  rows.push(['Paid', fmtRs(invoice.paidAmount)]);
  rows.push(['Balance Due', fmtRs(invoice.balanceDue)]);

  const boxX = 118;
  const boxW = pageW - margin - boxX;
  const termsStartY = y;
  rows.forEach(([lbl, val, isBold]) => {
    if (isBold) {
      doc.setFillColor(238, 245, 248);
      doc.rect(boxX, y, boxW, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(12, 59, 78);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
    }
    doc.setDrawColor(180, 190, 200);
    doc.rect(boxX, y, boxW, isBold ? 7.5 : 6.2);
    doc.text(lbl, boxX + 2.5, y + (isBold ? 5 : 4.2));
    doc.text(val, boxX + boxW - 2.5, y + (isBold ? 5 : 4.2), { align: 'right' });
    y += isBold ? 7.5 : 6.2;
  });

  // Terms on left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Declaration & Terms:', margin, termsStartY + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const termsLines = doc.splitTextToSize(settings.termsAndConditions, 98);
  doc.text(termsLines, margin, termsStartY + 7.5);

  // Authorised Signatory (name only)
  const sigY = Math.max(y, termsStartY + 38) + 18;
  const sigCenterX = pageW - margin - 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(12, 59, 78);
  if (managingAdmin) {
    doc.text(managingAdmin, sigCenterX, sigY, { align: 'center' });
  }
  doc.setDrawColor(100, 116, 139);
  doc.line(sigCenterX - 24, sigY + 2, sigCenterX + 24, sigY + 2);
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${invoice.shopSnapshot.shopName}`, sigCenterX, sigY + 6, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text('Authorised Signatory', sigCenterX, sigY + 10, { align: 'center' });

  // Footer
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('This is a computer-generated GST Tax Invoice PDF.', pageW / 2, 282, { align: 'center' });

  return doc;
}

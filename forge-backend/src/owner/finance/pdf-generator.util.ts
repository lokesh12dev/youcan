import * as fs from 'fs';
import PDFDocument = require('pdfkit');

export interface PdfLineRow {
  item: string;
  qty: string;
  unitPrice: string;
  tax: string;
  total: string;
}

export interface FinancialPdfPayload {
  documentKind: 'INVOICE' | 'PAYMENT RECEIPT' | 'QUOTATION';
  documentNumber: string;
  statusLabel: string;
  issueDate: string;
  dueDate?: string;
  legalBusinessName: string;
  businessAddress?: string | null;
  branchName: string;
  gstin?: string | null;
  customerName: string;
  customerCode: string;
  customerContact?: string | null;
  logoBuffer?: Buffer | null;
  lines: PdfLineRow[];
  summaryRows: Array<{ label: string; value: string; bold?: boolean }>;
  footerNote: string;
}

const FONT_PATHS = {
  kohinoor: '/System/Library/Fonts/Kohinoor.ttc',
  tamil: '/System/Library/Fonts/Supplemental/Tamil Sangam MN.ttc',
  arialUnicode: '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
};

interface FontSet {
  regular: string;
  bold: string;
  tamilRegular: string;
  tamilBold: string;
  fallback: string;
  hasUnicodeFonts: boolean;
}

function registerForgeFonts(doc: PDFKit.PDFDocument): FontSet {
  const hasKohinoor = fs.existsSync(FONT_PATHS.kohinoor);
  const hasTamil = fs.existsSync(FONT_PATHS.tamil);
  const hasArialUnicode = fs.existsSync(FONT_PATHS.arialUnicode);

  if (hasKohinoor) {
    doc.registerFont('ForgeRegular', FONT_PATHS.kohinoor, 'KohinoorDevanagari-Regular');
    doc.registerFont('ForgeBold', FONT_PATHS.kohinoor, 'KohinoorDevanagari-Bold');
  }
  if (hasTamil) {
    doc.registerFont('ForgeTamilRegular', FONT_PATHS.tamil, 'TamilSangamMN');
    doc.registerFont('ForgeTamilBold', FONT_PATHS.tamil, 'TamilSangamMN-Bold');
  }
  if (hasArialUnicode) {
    doc.registerFont('ForgeFallback', FONT_PATHS.arialUnicode);
  }

  return {
    regular: hasKohinoor
      ? 'ForgeRegular'
      : hasArialUnicode
        ? 'ForgeFallback'
        : 'Helvetica',
    bold: hasKohinoor
      ? 'ForgeBold'
      : hasArialUnicode
        ? 'ForgeFallback'
        : 'Helvetica-Bold',
    tamilRegular: hasTamil
      ? 'ForgeTamilRegular'
      : hasArialUnicode
        ? 'ForgeFallback'
        : hasKohinoor
          ? 'ForgeRegular'
          : 'Helvetica',
    tamilBold: hasTamil
      ? 'ForgeTamilBold'
      : hasArialUnicode
        ? 'ForgeFallback'
        : hasKohinoor
          ? 'ForgeBold'
          : 'Helvetica-Bold',
    fallback: hasArialUnicode
      ? 'ForgeFallback'
      : hasKohinoor
        ? 'ForgeRegular'
        : 'Helvetica',
    hasUnicodeFonts: hasKohinoor || hasArialUnicode,
  };
}

type ScriptRun = { text: string; script: 'base' | 'tamil' | 'other' };

function splitScriptRuns(raw: string, hasUnicodeFonts: boolean): ScriptRun[] {
  const normalized = (raw || '').replace(/[\r\n]+/g, ' ').trim();
  if (!normalized) return [{ text: ' ', script: 'base' }];

  if (!hasUnicodeFonts) {
    const asciiSafe = normalized.replace(/₹/g, 'INR ').replace(/[^\x20-\x7E]/g, '?');
    return [{ text: asciiSafe, script: 'base' }];
  }

  const runs: ScriptRun[] = [];
  let currentText = '';
  let currentScript: 'base' | 'tamil' | 'other' | null = null;

  for (const ch of normalized) {
    const cp = ch.codePointAt(0) ?? 0;
    let nextScript: 'base' | 'tamil' | 'other' = 'other';
    if (cp >= 0x0b80 && cp <= 0x0bff) {
      nextScript = 'tamil';
    } else if (
      (cp >= 0x0020 && cp <= 0x024f) ||
      (cp >= 0x0900 && cp <= 0x097f) ||
      cp === 0x20b9 ||
      cp === 0x2013 ||
      cp === 0x2014 ||
      cp === 0x2018 ||
      cp === 0x2019 ||
      cp === 0x201c ||
      cp === 0x201d ||
      cp === 0x2022 ||
      cp === 0x00a0
    ) {
      nextScript = 'base';
    }

    if (currentScript !== null && currentScript !== nextScript) {
      runs.push({ text: currentText, script: currentScript });
      currentText = '';
    }
    currentScript = nextScript;
    currentText += ch;
  }

  if (currentText && currentScript) {
    runs.push({ text: currentText, script: currentScript });
  }
  return runs.length > 0 ? runs : [{ text: ' ', script: 'base' }];
}

function pickFont(fonts: FontSet, script: 'base' | 'tamil' | 'other', bold: boolean): string {
  if (script === 'tamil') return bold ? fonts.tamilBold : fonts.tamilRegular;
  if (script === 'other') return fonts.fallback;
  return bold ? fonts.bold : fonts.regular;
}

function drawSmartText(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  raw: string,
  x: number,
  y: number,
  options: {
    width?: number;
    align?: 'left' | 'center' | 'right';
    fontSize?: number;
    bold?: boolean;
    color?: string;
    lineGap?: number;
  } = {},
): number {
  const fontSize = options.fontSize ?? 10;
  const bold = options.bold ?? false;
  const color = options.color ?? '#161616';
  const runs = splitScriptRuns(raw, fonts.hasUnicodeFonts);

  doc.fillColor(color).fontSize(fontSize);

  if (runs.length === 1) {
    doc.font(pickFont(fonts, runs[0].script, bold));
    doc.text(runs[0].text, x, y, {
      width: options.width,
      align: options.align ?? 'left',
      lineGap: options.lineGap ?? 2,
    });
    return doc.y;
  }

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const isFirst = i === 0;
    const isLast = i === runs.length - 1;
    doc.font(pickFont(fonts, run.script, bold));
    if (isFirst) {
      doc.text(run.text, x, y, {
        width: options.width,
        align: options.align ?? 'left',
        lineGap: options.lineGap ?? 2,
        continued: !isLast,
      });
    } else {
      doc.text(run.text, {
        width: options.width,
        align: options.align ?? 'left',
        lineGap: options.lineGap ?? 2,
        continued: !isLast,
      });
    }
  }
  return doc.y;
}

function measureSmartHeight(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  raw: string,
  width: number,
  fontSize: number,
  bold = false,
): number {
  const runs = splitScriptRuns(raw, fonts.hasUnicodeFonts);
  doc.fontSize(fontSize);
  if (runs.length === 1) {
    doc.font(pickFont(fonts, runs[0].script, bold));
    return doc.heightOfString(runs[0].text, { width, lineGap: 2 });
  }
  // Mixed script: estimate conservatively using Unicode font over joined string
  const joined = runs.map((r) => r.text).join('');
  doc.font(fonts.regular);
  const baseH = doc.heightOfString(joined, { width, lineGap: 2 });
  return Math.max(baseH, fontSize * 1.45);
}

export async function buildBrandedFinancialPdf(
  payload: FinancialPdfPayload,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 36, bottom: 36, left: 40, right: 40 },
      autoFirstPage: true,
      info: {
        Title: `${payload.documentKind} ${payload.documentNumber}`,
        Author: payload.legalBusinessName || 'FORGE FITNESS',
        Subject: `${payload.documentKind} for ${payload.customerName}`,
        Creator: 'FORGE FITNESS Finance Engine',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fonts = registerForgeFonts(doc);
    const pageWidth = doc.page.width; // 595.28
    const pageHeight = doc.page.height; // 841.89
    const marginL = 40;
    const marginR = 40;
    const contentWidth = pageWidth - marginL - marginR; // 515.28
    const footerReservedY = pageHeight - 58;

    let pageNo = 1;

    const drawFooter = () => {
      const yRule = pageHeight - 46;
      doc
        .save()
        .strokeColor('#E0E2DB')
        .lineWidth(0.75)
        .moveTo(marginL, yRule)
        .lineTo(pageWidth - marginR, yRule)
        .stroke()
        .restore();

      drawSmartText(doc, fonts, payload.footerNote, marginL, yRule + 6, {
        width: contentWidth - 70,
        fontSize: 8,
        color: '#5C5F58',
      });
      drawSmartText(doc, fonts, `Page ${pageNo}`, pageWidth - marginR - 65, yRule + 6, {
        width: 65,
        align: 'right',
        fontSize: 8,
        color: '#5C5F58',
      });
    };

    const drawLogoOrMonogram = (x: number, y: number): boolean => {
      if (payload.logoBuffer && payload.logoBuffer.length > 0) {
        try {
          doc.image(payload.logoBuffer, x, y, { fit: [36, 36] });
          return true;
        } catch {
          // Graceful fallback to monogram badge if logo bytes are invalid/unsupported
        }
      }
      doc.save().roundedRect(x, y, 36, 36, 6).fill('#161616').restore();
      doc.save().roundedRect(x + 2, y + 2, 32, 8, 3).fill('#D4F95A').restore();
      drawSmartText(doc, fonts, 'FG', x, y + 13, {
        width: 36,
        align: 'center',
        fontSize: 12,
        bold: true,
        color: '#FFFFFF',
      });
      return false;
    };

    const drawFirstPageHeader = (): number => {
      // Top dark hero strip
      doc.save().rect(0, 0, pageWidth, 88).fill('#161616').restore();
      doc.save().rect(0, 84, pageWidth, 4).fill('#D4F95A').restore();

      drawLogoOrMonogram(marginL, 22);

      drawSmartText(doc, fonts, 'FORGE FITNESS', marginL + 46, 20, {
        width: 240,
        fontSize: 13,
        bold: true,
        color: '#D4F95A',
      });
      const bizY = drawSmartText(
        doc,
        fonts,
        payload.legalBusinessName || 'FORGE FITNESS',
        marginL + 46,
        37,
        {
          width: 250,
          fontSize: 10,
          bold: true,
          color: '#FFFFFF',
        },
      );
      drawSmartText(
        doc,
        fonts,
        payload.gstin
          ? `${payload.branchName} • GSTIN: ${payload.gstin}`
          : payload.branchName,
        marginL + 46,
        Math.max(bizY, 52),
        {
          width: 260,
          fontSize: 8.5,
          color: '#D6D8D0',
        },
      );

      // Right badge: document kind + number
      doc.save().roundedRect(pageWidth - marginR - 170, 18, 170, 52, 6).fill('#242620').restore();
      drawSmartText(doc, fonts, payload.documentKind, pageWidth - marginR - 162, 24, {
        width: 154,
        align: 'right',
        fontSize: 8.5,
        bold: true,
        color: '#D4F95A',
      });
      drawSmartText(doc, fonts, payload.documentNumber, pageWidth - marginR - 162, 37, {
        width: 154,
        align: 'right',
        fontSize: 12,
        bold: true,
        color: '#FFFFFF',
      });
      drawSmartText(doc, fonts, payload.statusLabel, pageWidth - marginR - 162, 54, {
        width: 154,
        align: 'right',
        fontSize: 8,
        color: '#D6D8D0',
      });

      // Metadata band (Billed To + Business/Document Dates)
      let y = 102;
      const colLeftW = 268;
      const colRightX = marginL + colLeftW + 18;
      const colRightW = contentWidth - colLeftW - 18;

      const custHeight =
        measureSmartHeight(doc, fonts, payload.customerName, colLeftW - 20, 11, true) +
        measureSmartHeight(
          doc,
          fonts,
          `${payload.customerCode}${payload.customerContact ? ` • ${payload.customerContact}` : ''}`,
          colLeftW - 20,
          9,
        ) +
        34;
      const dueLabel = payload.documentKind === 'QUOTATION' ? 'Valid Until' : 'Due';
      const addrText = payload.businessAddress
        ? `${payload.businessAddress} • Issue: ${payload.issueDate}${payload.dueDate ? ` • ${dueLabel}: ${payload.dueDate}` : ''}`
        : `Issue: ${payload.issueDate}${payload.dueDate ? ` • ${dueLabel}: ${payload.dueDate}` : ''}`;
      const rightHeight =
        measureSmartHeight(doc, fonts, addrText, colRightW - 20, 9) + 34;

      const cardH = Math.max(custHeight, rightHeight, 62);
      doc.save().roundedRect(marginL, y, colLeftW, cardH, 6).fill('#F7F7F5').restore();
      doc.save().roundedRect(colRightX, y, colRightW, cardH, 6).fill('#F7F7F5').restore();

      drawSmartText(
        doc,
        fonts,
        payload.documentKind === 'QUOTATION' ? 'PREPARED FOR' : 'BILLED TO',
        marginL + 10,
        y + 8,
        {
          width: colLeftW - 20,
          fontSize: 7.5,
          bold: true,
          color: '#63665E',
        },
      );
      const nameEnd = drawSmartText(doc, fonts, payload.customerName, marginL + 10, y + 20, {
        width: colLeftW - 20,
        fontSize: 11,
        bold: true,
        color: '#161616',
      });
      drawSmartText(
        doc,
        fonts,
        `${payload.customerCode}${payload.customerContact ? ` • ${payload.customerContact}` : ''}`,
        marginL + 10,
        nameEnd + 2,
        {
          width: colLeftW - 20,
          fontSize: 8.5,
          color: '#4B4E46',
        },
      );

      drawSmartText(doc, fonts, 'ISSUED BY & DATES', colRightX + 10, y + 8, {
        width: colRightW - 20,
        fontSize: 7.5,
        bold: true,
        color: '#63665E',
      });
      drawSmartText(doc, fonts, addrText, colRightX + 10, y + 21, {
        width: colRightW - 20,
        fontSize: 8.5,
        color: '#161616',
      });

      y += cardH + 14;
      return y;
    };

    const drawContinuationHeader = (): number => {
      doc.save().rect(0, 0, pageWidth, 44).fill('#161616').restore();
      doc.save().rect(0, 41, pageWidth, 3).fill('#D4F95A').restore();
      drawSmartText(
        doc,
        fonts,
        `FORGE FITNESS • ${payload.documentKind} ${payload.documentNumber} (Continued)`,
        marginL,
        14,
        {
          width: contentWidth,
          fontSize: 10,
          bold: true,
          color: '#FFFFFF',
        },
      );
      return 60;
    };

    const col = {
      itemX: marginL + 8,
      itemW: 215,
      qtyX: marginL + 228,
      qtyW: 36,
      unitX: marginL + 268,
      unitW: 80,
      taxX: marginL + 352,
      taxW: 72,
      totX: marginL + 428,
      totW: 80,
    };

    const drawTableHeader = (y: number): number => {
      doc.save().roundedRect(marginL, y, contentWidth, 24, 4).fill('#161616').restore();
      drawSmartText(doc, fonts, 'ITEM DESCRIPTION', col.itemX, y + 7, {
        width: col.itemW,
        fontSize: 8,
        bold: true,
        color: '#D4F95A',
      });
      drawSmartText(doc, fonts, 'QTY', col.qtyX, y + 7, {
        width: col.qtyW,
        align: 'right',
        fontSize: 8,
        bold: true,
        color: '#D4F95A',
      });
      drawSmartText(doc, fonts, 'RATE', col.unitX, y + 7, {
        width: col.unitW,
        align: 'right',
        fontSize: 8,
        bold: true,
        color: '#D4F95A',
      });
      drawSmartText(doc, fonts, 'TAX', col.taxX, y + 7, {
        width: col.taxW,
        align: 'right',
        fontSize: 8,
        bold: true,
        color: '#D4F95A',
      });
      drawSmartText(doc, fonts, 'TOTAL', col.totX, y + 7, {
        width: col.totW,
        align: 'right',
        fontSize: 8,
        bold: true,
        color: '#D4F95A',
      });
      return y + 28;
    };

    const startNextPage = (withTableHeader: boolean): number => {
      drawFooter();
      doc.addPage();
      pageNo += 1;
      const nextY = drawContinuationHeader();
      return withTableHeader ? drawTableHeader(nextY) : nextY;
    };

    let y = drawFirstPageHeader();
    y = drawTableHeader(y);

    const linesToRender: PdfLineRow[] =
      payload.lines.length > 0
        ? payload.lines
        : [{ item: 'No line items recorded', qty: '1', unitPrice: 'INR 0.00', tax: 'INR 0.00', total: 'INR 0.00' }];

    for (let idx = 0; idx < linesToRender.length; idx++) {
      const row = linesToRender[idx];
      const itemH = measureSmartHeight(doc, fonts, row.item, col.itemW, 9);
      const qtyH = measureSmartHeight(doc, fonts, row.qty, col.qtyW, 9);
      const unitH = measureSmartHeight(doc, fonts, row.unitPrice, col.unitW, 9);
      const taxH = measureSmartHeight(doc, fonts, row.tax, col.taxW, 9);
      const totH = measureSmartHeight(doc, fonts, row.total, col.totW, 9, true);
      const rowHeight = Math.max(itemH, qtyH, unitH, taxH, totH, 14) + 10;

      if (y + rowHeight > footerReservedY) {
        y = startNextPage(true);
      }

      if (idx % 2 === 1) {
        doc.save().rect(marginL, y, contentWidth, rowHeight).fill('#F7F7F5').restore();
      }
      doc
        .save()
        .strokeColor('#E8EAE3')
        .lineWidth(0.5)
        .moveTo(marginL, y + rowHeight)
        .lineTo(pageWidth - marginR, y + rowHeight)
        .stroke()
        .restore();

      const textY = y + 5;
      drawSmartText(doc, fonts, row.item, col.itemX, textY, {
        width: col.itemW,
        fontSize: 9,
        color: '#161616',
      });
      drawSmartText(doc, fonts, row.qty, col.qtyX, textY, {
        width: col.qtyW,
        align: 'right',
        fontSize: 9,
        color: '#161616',
      });
      drawSmartText(doc, fonts, row.unitPrice, col.unitX, textY, {
        width: col.unitW,
        align: 'right',
        fontSize: 9,
        color: '#161616',
      });
      drawSmartText(doc, fonts, row.tax, col.taxX, textY, {
        width: col.taxW,
        align: 'right',
        fontSize: 9,
        color: '#4B4E46',
      });
      drawSmartText(doc, fonts, row.total, col.totX, textY, {
        width: col.totW,
        align: 'right',
        fontSize: 9,
        bold: true,
        color: '#161616',
      });

      y += rowHeight;
    }

    // Summary block
    y += 14;
    const summaryHeight = payload.summaryRows.length * 22 + 16;
    if (y + summaryHeight > footerReservedY) {
      y = startNextPage(false);
    }

    const sumX = pageWidth - marginR - 250;
    const sumW = 250;
    doc.save().roundedRect(sumX, y, sumW, summaryHeight, 6).fill('#F7F7F5').restore();

    let sy = y + 8;
    for (const sRow of payload.summaryRows) {
      if (sRow.bold) {
        doc.save().roundedRect(sumX + 4, sy - 2, sumW - 8, 20, 4).fill('#EBF7C0').restore();
      }
      drawSmartText(doc, fonts, sRow.label, sumX + 12, sy + 2, {
        width: 120,
        fontSize: sRow.bold ? 9.5 : 9,
        bold: Boolean(sRow.bold),
        color: '#161616',
      });
      drawSmartText(doc, fonts, sRow.value, sumX + 132, sy + 2, {
        width: 108,
        align: 'right',
        fontSize: sRow.bold ? 9.5 : 9,
        bold: Boolean(sRow.bold),
        color: '#161616',
      });
      sy += 22;
    }

    drawFooter();
    doc.end();
  });
}

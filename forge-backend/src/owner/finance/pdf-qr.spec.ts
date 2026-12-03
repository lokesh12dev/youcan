import { execFileSync } from 'child_process';
import { PNG } from 'pngjs';
import * as jsQRMod from 'jsqr';
import { buildBrandedFinancialPdf } from './pdf-generator.util';
import { buildUpiPayUri, generateQrCode } from './qr-svg.util';

const jsQR = jsQRMod.default ?? (jsQRMod as unknown as typeof jsQRMod.default);

function parsePdfIndependently(buffer: Buffer): { total: number; text: string } {
  const script = `
    const fs = require('fs');
    const { PDFParse } = require('pdf-parse');
    (async () => {
      const buf = fs.readFileSync(0);
      const parser = new PDFParse({ data: buf });
      const res = await parser.getText();
      await parser.destroy();
      process.stdout.write(JSON.stringify({ total: res.total, text: res.text }));
    })().catch((e) => {
      console.error(e);
      process.exit(1);
    });
  `;
  const raw = execFileSync(process.execPath, ['-e', script], {
    input: buffer,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  return JSON.parse(raw) as { total: number; text: string };
}

function rasterizeQrModulesToPngRgba(modules: number[][], scale = 6, margin = 4): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  pngBuffer: Buffer;
} {
  const n = modules.length;
  const dim = (n + margin * 2) * scale;
  const png = new PNG({ width: dim, height: dim });

  for (let y = 0; y < dim; y++) {
    for (let x = 0; x < dim; x++) {
      const mr = Math.floor(y / scale) - margin;
      const mc = Math.floor(x / scale) - margin;
      const dark = mr >= 0 && mr < n && mc >= 0 && mc < n && modules[mr][mc] === 1;
      const v = dark ? 0 : 255;
      const idx = (y * dim + x) * 4;
      png.data[idx] = v;
      png.data[idx + 1] = v;
      png.data[idx + 2] = v;
      png.data[idx + 3] = 255;
    }
  }

  return {
    width: dim,
    height: dim,
    data: new Uint8ClampedArray(png.data),
    pngBuffer: PNG.sync.write(png),
  };
}

function makeSolidLogoPng(): Buffer {
  const png = new PNG({ width: 16, height: 16 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 212;
    png.data[i + 1] = 249;
    png.data[i + 2] = 90;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe('Pre-Flight 4.5 — Real PDFKit & ISO QR Verification', () => {
  it('generates multi-page branded invoice PDF with 28 line items, Unicode names, and missing logo fallback', async () => {
    const lines = Array.from({ length: 28 }, (_, idx) => ({
      item: `Line #${idx + 1}: PT Session & Recovery Nutrition Pack (Month ${idx + 1})`,
      qty: '1',
      unitPrice: '₹ 1,250.00',
      tax: '₹ 225.00',
      total: '₹ 1,475.00',
    }));

    const buffer = await buildBrandedFinancialPdf({
      documentKind: 'INVOICE',
      documentNumber: 'INV-2026-0045',
      statusLabel: 'POSTED / UNPAID',
      issueDate: '2026-12-03',
      dueDate: '2026-12-10',
      legalBusinessName: 'FORGE FITNESS Chennai Flagship Pvt. Ltd.',
      businessAddress: '42 Cathedral Road, Chennai 600086',
      branchName: 'Chennai Flagship & Anna Nagar Studio',
      gstin: '33AAACF1234K1Z9',
      customerName:
        'Aaravindh "Very Long Family Corporate Member Name" வணக்கம் & नमस्ते रोहित शर्मा — Café',
      customerCode: 'CUST-4501',
      customerContact: '+91 98400 12345',
      logoBuffer: null,
      lines,
      summaryRows: [
        { label: 'Taxable Subtotal', value: '₹ 35,000.00' },
        { label: 'Tax (GST 18%)', value: '₹ 6,300.00' },
        { label: 'Grand Total', value: '₹ 41,300.00', bold: true },
        { label: 'Balance Due', value: '₹ 41,300.00', bold: true },
      ],
      footerNote: 'Official FORGE tax invoice — multi-page verified.',
    });

    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const parsed = parsePdfIndependently(buffer);

    expect(parsed.total).toBeGreaterThanOrEqual(2);
    expect(parsed.text).toContain('INV-2026-0045');
    expect(parsed.text).toContain('FORGE FITNESS');
    expect(parsed.text).toContain('₹ 41,300.00');
    expect(parsed.text).toContain('வணக்கம்');
    expect(parsed.text).toContain('नमस्ते');
    expect(parsed.text).toContain('Café');
    expect(parsed.text).toContain('Line #1:');
    expect(parsed.text).toContain('Line #18:');
    expect(parsed.text).toContain('Line #19:');
    expect(parsed.text).toContain('Line #28:');
  });

  it('supports optional PNG logoBuffer and degrades safely if logoBuffer is malformed', async () => {
    const validLogoPdf = await buildBrandedFinancialPdf({
      documentKind: 'PAYMENT RECEIPT',
      documentNumber: 'RCP-2026-0001',
      statusLabel: 'POSTED (UPI)',
      issueDate: '2026-12-03',
      legalBusinessName: 'FORGE FITNESS LLP',
      branchName: 'Main Branch',
      customerName: 'Priya Nair',
      customerCode: 'CUST-0009',
      logoBuffer: makeSolidLogoPng(),
      lines: [
        { item: 'Annual Transformation', qty: '1', unitPrice: '₹ 18,000.00', tax: '₹ 0.00', total: '₹ 18,000.00' },
      ],
      summaryRows: [{ label: 'Amount Received', value: '₹ 18,000.00', bold: true }],
      footerNote: 'Receipt with valid PNG logo.',
    });
    expect(validLogoPdf.length).toBeGreaterThan(1000);

    const corruptLogoPdf = await buildBrandedFinancialPdf({
      documentKind: 'PAYMENT RECEIPT',
      documentNumber: 'RCP-2026-0002',
      statusLabel: 'POSTED (CASH)',
      issueDate: '2026-12-03',
      legalBusinessName: 'FORGE FITNESS LLP',
      branchName: 'Main Branch',
      customerName: 'Vikram Menon',
      customerCode: 'CUST-0010',
      logoBuffer: Buffer.from('NOT_A_REAL_PNG'),
      lines: [],
      summaryRows: [{ label: 'Amount Received', value: 'INR 0.00', bold: true }],
      footerNote: 'Fallback monogram verification.',
    });
    const parsed = parsePdfIndependently(corruptLogoPdf);
    expect(parsed.text).toContain('RCP-2026-0002');
    expect(parsed.text).toContain('Vikram Menon');
  });

  it('decodes short, Version 7+ long (>160 chars), special-char, and Unicode QR codes independently via jsQR', () => {
    const payloads = [
      'FORGE:PASS:V1:SHORT',
      buildUpiPayUri({
        upiId: 'forgefitness.chennai@okicici',
        payeeName: 'FORGE FITNESS Chennai Flagship LLP & Wellness Studio',
        amountPaise: 1495000n,
        transactionRef: 'INV-2026-000999-CHK123',
        note: 'Annual Plan + PT 10-Pack?promo=FIT&tax=18%+gst#main',
      }),
      `FORGE-SIGNED-PASS|member=cust_99887766|branch=Chennai-OMR-Studio|tier=BLACK_ELITE|nonce=9f8e7d6c5b4a3210fedcba9876543210|sig=ab12cd34ef56gh78ij90kl12mn34op56qr78st90uv12wx34yz56`,
      'வணக்கம் — नमस्ते — ₹1,500?tag=gym&ok=true',
    ];

    for (const payload of payloads) {
      const qr = generateQrCode(payload);
      expect(qr.svg).toContain('<svg');
      expect(qr.svg).toContain('fill="#161616"');
      expect(qr.modules.length).toBe(qr.size);

      const raster = rasterizeQrModulesToPngRgba(qr.modules);
      const decoded = jsQR(raster.data, raster.width, raster.height);
      expect(decoded).not.toBeNull();
      expect(decoded!.data).toBe(payload);
    }

    // Explicitly assert Version 7+ (>= 45x45) succeeds cleanly (used to break with omitted BCH version info)
    const v7Plus = generateQrCode(payloads[2]);
    expect(v7Plus.size).toBeGreaterThanOrEqual(45);
  });
});

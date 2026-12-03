import * as QRCode from 'qrcode';

/**
 * Standards-compliant ISO/IEC 18004 QR Code matrix & SVG encoder (Versions 1-40,
 * full BCH Version Info for V7+, optimal mask selection, ECC Level M) backed by qrcode.
 */
export function generateQrCode(text: string): {
  size: number;
  modules: number[][];
  svg: string;
} {
  const safeText = text && text.length > 0 ? text : ' ';
  const qr = QRCode.create(safeText, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const grid: number[][] = [];
  const rects: string[] = [];

  for (let r = 0; r < size; r++) {
    const row: number[] = [];
    for (let c = 0; c < size; c++) {
      const bit = qr.modules.get(r, c) ? 1 : 0;
      row.push(bit);
      if (bit === 1) {
        rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#161616"/>`);
      }
    }
    grid.push(row);
  }

  const view = size + 4;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" width="220" height="220" shape-rendering="crispEdges"><rect width="${view}" height="${view}" fill="#ffffff"/>${rects.join('')}</svg>`;
  return { size, modules: grid, svg };
}

export function buildUpiPayUri(params: {
  upiId: string;
  payeeName: string;
  amountPaise: bigint;
  currencyExponent?: number;
  transactionRef: string;
  note: string;
}): string {
  const exp = params.currencyExponent ?? 2;
  const factor = 10n ** BigInt(exp);
  const whole = params.amountPaise / factor;
  const frac = (params.amountPaise % factor).toString().padStart(exp, '0');
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim().slice(0, 60),
    am: `${whole}.${frac}`,
    cu: 'INR',
    tr: params.transactionRef.trim().slice(0, 35),
    tn: params.note.trim().slice(0, 80),
  });
  return `upi://pay?${qs.toString()}`;
}

/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix & SVG encoder (Byte mode, ECC Level M)
 * for upi://pay payment request previews and receipts.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: number[], eccCount: number): number[] {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Array<number>(eccCount).fill(0);
  for (const byteVal of data) {
    const factor = byteVal ^ res[0];
    res.shift();
    res.push(0);
    for (let j = 0; j < eccCount; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

// Level M capacity & single-block/multi-block tables (Versions 1..8 fit all UPI URIs up to 152 bytes cleanly)
interface QrSpec {
  version: number;
  dataBytes: number;
  blocks: number;
  eccPerBlock: number;
  alignments: number[];
}

const QR_M_SPECS: QrSpec[] = [
  { version: 1, dataBytes: 16, blocks: 1, eccPerBlock: 10, alignments: [] },
  { version: 2, dataBytes: 28, blocks: 1, eccPerBlock: 16, alignments: [6, 18] },
  { version: 3, dataBytes: 44, blocks: 1, eccPerBlock: 26, alignments: [6, 22] },
  { version: 4, dataBytes: 64, blocks: 2, eccPerBlock: 18, alignments: [6, 26] },
  { version: 5, dataBytes: 86, blocks: 2, eccPerBlock: 24, alignments: [6, 30] },
  { version: 6, dataBytes: 108, blocks: 4, eccPerBlock: 16, alignments: [6, 34] },
  { version: 7, dataBytes: 124, blocks: 4, eccPerBlock: 18, alignments: [6, 22, 38] },
  { version: 8, dataBytes: 154, blocks: 4, eccPerBlock: 22, alignments: [6, 24, 42] },
  { version: 9, dataBytes: 182, blocks: 5, eccPerBlock: 22, alignments: [6, 26, 46] },
  { version: 10, dataBytes: 216, blocks: 5, eccPerBlock: 26, alignments: [6, 28, 50] },
];

function computeBchFormat(bits5: number): number {
  let d = bits5 << 10;
  const g = 0x537;
  for (let i = 4; i >= 0; i--) {
    if (d & (1 << (i + 10))) d ^= g << i;
  }
  return ((bits5 << 10) | d) ^ 0x5412;
}

function buildBitStream(bytes: Uint8Array, spec: QrSpec): number[] {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, spec.version >= 10 ? 16 : 8);
  for (const b of bytes) pushBits(b, 8);

  const capBits = spec.dataBytes * 8;
  const rem = capBits - bits.length;
  pushBits(0, Math.min(4, Math.max(0, rem)));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i + b];
    codewords.push(v);
  }
  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(padIdx % 2 === 0 ? 0xec : 0x11);
    padIdx++;
  }

  // Split into RS blocks & interleave cleanly
  const shortLen = Math.floor(spec.dataBytes / spec.blocks);
  const longCount = spec.dataBytes % spec.blocks;
  const shortCount = spec.blocks - longCount;
  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const len = shortLen + (b >= shortCount ? 1 : 0);
    const slice = codewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, spec.eccPerBlock));
  }

  const outBytes: number[] = [];
  const maxData = shortLen + (longCount > 0 ? 1 : 0);
  for (let i = 0; i < maxData; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) outBytes.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (const ecc of eccBlocks) outBytes.push(ecc[i]);
  }

  const finalBits: number[] = [];
  for (const b of outBytes) {
    for (let k = 7; k >= 0; k--) finalBits.push((b >> k) & 1);
  }
  while (finalBits.length < (spec.version * 4 + 17) ** 2) {
    finalBits.push(0);
  }
  return finalBits;
}

export function generateQrCode(text: string): {
  size: number;
  modules: number[][];
  svg: string;
} {
  const bytes = new TextEncoder().encode(text);
  const spec = QR_M_SPECS.find((s) => s.dataBytes >= bytes.length + 3);
  if (!spec) {
    throw new Error('QR payload exceeds supported UPI URI capacity.');
  }
  const size = spec.version * 4 + 17;
  const grid: number[][] = Array.from({ length: size }, () => Array<number>(size).fill(0));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setModule = (r: number, c: number, val: number, lock = true) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = val;
      if (lock) reserved[r][c] = true;
    }
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const isDark =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(r0 + r, c0 + c, isDark ? 1 : 0, true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0 ? 1 : 0, true);
    setModule(i, 6, i % 2 === 0 ? 1 : 0, true);
  }

  for (const ar of spec.alignments) {
    for (const ac of spec.alignments) {
      if (reserved[ar][ac]) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setModule(ar + r, ac + c, dark ? 1 : 0, true);
        }
      }
    }
  }

  // Format bits reserve slots & dark module
  setModule(size - 8, 8, 1, true);
  for (let i = 0; i <= 8; i++) {
    if (!reserved[8][i]) reserved[8][i] = true;
    if (!reserved[i][8]) reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = true;
    if (i < 7) reserved[size - 1 - i][8] = true;
  }

  const stream = buildBitStream(bytes, spec);
  let bitIdx = 0;
  let dirUp = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = dirUp ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (!reserved[r][c]) {
          const bit = bitIdx < stream.length ? stream[bitIdx++] : 0;
          // Apply standard Mask 0: (r + c) % 2 === 0
          const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
          grid[r][c] = masked;
        }
      }
    }
    dirUp = !dirUp;
  }

  // Write format string for ECC Level M (00) + Mask 0 (000) -> 0b00000
  const fmt = computeBchFormat(0b00000);
  for (let i = 0; i <= 5; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    grid[8][i] = bit;
    grid[size - 1 - i][8] = bit;
  }
  grid[8][7] = (fmt >> 8) & 1;
  grid[size - 7][8] = (fmt >> 8) & 1;
  grid[8][8] = (fmt >> 7) & 1;
  grid[7][8] = (fmt >> 6) & 1;
  for (let i = 0; i <= 5; i++) {
    const bit = (fmt >> i) & 1;
    grid[i][8] = bit;
    grid[8][size - 1 - i] = bit;
  }
  grid[8][size - 7] = (fmt >> 6) & 1;
  grid[8][size - 8] = (fmt >> 7) & 1;

  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1) {
        rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#161616"/>`);
      }
    }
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

/**
 * 純前端零相依 ISO/IEC 18004 QR Code 產生器（UTF-8 Byte Mode, EC Level L, Versions 1~14）
 * 支援離線 vCard（含繁體中文，最高約 450 UTF-8 bytes）與線上公開數位名片網址，
 * 100% 相容 iPhone / Android 原生相機掃描。
 */

interface VersionSpec {
  version: number;
  ecPerBlock: number;
  blocks: Array<[count: number, dataCodewords: number]>;
  align: number[];
}

const VERSION_SPECS: VersionSpec[] = [
  { version: 1, ecPerBlock: 7, blocks: [[1, 19]], align: [] },
  { version: 2, ecPerBlock: 10, blocks: [[1, 34]], align: [6, 18] },
  { version: 3, ecPerBlock: 15, blocks: [[1, 55]], align: [6, 22] },
  { version: 4, ecPerBlock: 20, blocks: [[1, 80]], align: [6, 26] },
  { version: 5, ecPerBlock: 26, blocks: [[1, 108]], align: [6, 30] },
  { version: 6, ecPerBlock: 18, blocks: [[2, 68]], align: [6, 34] },
  { version: 7, ecPerBlock: 20, blocks: [[2, 78]], align: [6, 22, 38] },
  { version: 8, ecPerBlock: 24, blocks: [[2, 97]], align: [6, 24, 42] },
  { version: 9, ecPerBlock: 30, blocks: [[2, 116]], align: [6, 26, 46] },
  { version: 10, ecPerBlock: 18, blocks: [[2, 68], [2, 69]], align: [6, 28, 50] },
  { version: 11, ecPerBlock: 20, blocks: [[4, 81]], align: [6, 30, 54] },
  { version: 12, ecPerBlock: 24, blocks: [[2, 92], [2, 93]], align: [6, 32, 58] },
  { version: 13, ecPerBlock: 26, blocks: [[4, 107]], align: [6, 34, 62] },
  { version: 14, ecPerBlock: 30, blocks: [[3, 115], [1, 116]], align: [6, 26, 46, 66] },
];

// GF(256) with primitive polynomial 0x11d
function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const b of data) {
    const factor = b ^ result[0];
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < divisor.length; i++) {
      result[i] ^= gfMul(divisor[i], factor);
    }
  }
  return result;
}

function appendBits(buf: number[], val: number, len: number): void {
  for (let i = len - 1; i >= 0; i--) {
    buf.push((val >>> i) & 1);
  }
}

export function encodeQrMatrix(text: string): boolean[][] {
  const utf8 = new TextEncoder().encode(text);

  // 選擇可容納該 UTF-8 資料的最小版本（EC Level L）
  let spec: VersionSpec | null = null;
  let totalDataCodewords = 0;
  for (const candidate of VERSION_SPECS) {
    const capacity = candidate.blocks.reduce((sum, [cnt, dc]) => sum + cnt * dc, 0);
    const charCountBits = candidate.version <= 9 ? 8 : 16;
    const neededBits = 4 + charCountBits + utf8.length * 8;
    if (neededBits <= capacity * 8) {
      spec = candidate;
      totalDataCodewords = capacity;
      break;
    }
  }

  if (!spec) {
    throw new Error('QR Code 資料過長，請精簡內容或改用「公開連結 QR」模式');
  }

  // 1. 編碼位元流：Byte mode (0100) + length + payload + terminator + padding
  const bits: number[] = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, utf8.length, spec.version <= 9 ? 8 : 16);
  for (const b of utf8) appendBits(bits, b, 8);

  const maxBits = totalDataCodewords * 8;
  appendBits(bits, 0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
    dataBytes[i] = byte;
  }
  let padToggle = 0;
  for (let i = bits.length / 8; i < totalDataCodewords; i++) {
    dataBytes[i] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // 2. 分塊計算 Reed-Solomon ECC 並交錯排列
  const poly = rsGeneratorPoly(spec.ecPerBlock);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let offset = 0;

  for (const [count, dc] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = dataBytes.subarray(offset, offset + dc);
      offset += dc;
      dataBlocks.push(slice);
      eccBlocks.push(rsRemainder(slice, poly));
    }
  }

  const codewords: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) codewords.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ecc of eccBlocks) {
      codewords.push(ecc[i]);
    }
  }

  // 3. 建立功能模組矩陣
  const size = spec.version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x >= 0 && y >= 0 && x < size && y < size) {
      modules[y][x] = dark;
      isFunc[y][x] = true;
    }
  };

  // Timing patterns
  for (let i = 0; i < size; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Finder patterns (3 corners) + separators
  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Alignment patterns
  const align = spec.align;
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === align.length - 1) ||
        (i === align.length - 1 && j === 0)
      ) {
        continue;
      }
      const cx = align[i];
      const cy = align[j];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve format info & dark module
  const drawFormatBits = (mask: number) => {
    // EC Level L format indicator = 01
    const data = (0b01 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const formatBits = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) setFunc(8, i, ((formatBits >>> i) & 1) !== 0);
    setFunc(8, 7, ((formatBits >>> 6) & 1) !== 0);
    setFunc(8, 8, ((formatBits >>> 7) & 1) !== 0);
    setFunc(7, 8, ((formatBits >>> 8) & 1) !== 0);
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((formatBits >>> i) & 1) !== 0);

    for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, ((formatBits >>> i) & 1) !== 0);
    for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, ((formatBits >>> i) & 1) !== 0);
    setFunc(8, size - 8, true);
  };
  drawFormatBits(0);

  // Version info (version >= 7)
  if (spec.version >= 7) {
    let rem = spec.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const verBits = (spec.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((verBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // 4. Zigzag 填入資料位元
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunc[y][x] && bitIdx < codewords.length * 8) {
          modules[y][x] = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
          bitIdx++;
        }
      }
    }
  }

  // 5. 套用 Mask 0 ((x + y) % 2 === 0) — 簡單可靠且對手機鏡頭辨識率極佳
  const maskPattern = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isFunc[y][x] && (x + y) % 2 === 0) {
        modules[y][x] = !modules[y][x];
      }
    }
  }
  drawFormatBits(maskPattern);

  return modules;
}

/**
 * 將字串渲染為高解析白色靜默邊框之 QR Code PNG Data URL
 */
export function renderQrToDataUrl(text: string, pixelSize = 360): string {
  const matrix = encodeQrMatrix(text);
  const quietZone = 4;
  const count = matrix.length + quietZone * 2;
  const scale = Math.max(2, Math.floor(pixelSize / count));
  const canvasSize = count * scale;

  const canvas = document.createElement('canvas');
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasSize, canvasSize);

  ctx.fillStyle = '#0f172a';
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix.length; x++) {
      if (matrix[y][x]) {
        ctx.fillRect((x + quietZone) * scale, (y + quietZone) * scale, scale, scale);
      }
    }
  }

  return canvas.toDataURL('image/png');
}

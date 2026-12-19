/**
 * NovaChat Web — Pure JS ISO/IEC 18004 Byte-mode QR Code generator (EC Level M, Versions 1..6).
 * Direct port of app/src/main/java/com/example/ui/common/QrCodeGenerator.kt.
 * Works 100% offline with zero external dependencies.
 */

const VERSION_SPECS = [
  { version: 1, maxDataBytes: 14, totalDataCodewords: 16, ecCodewordsPerBlock: 10, blockCount: 1, alignmentCoords: [] },
  { version: 2, maxDataBytes: 26, totalDataCodewords: 28, ecCodewordsPerBlock: 16, blockCount: 1, alignmentCoords: [6, 18] },
  { version: 3, maxDataBytes: 42, totalDataCodewords: 44, ecCodewordsPerBlock: 26, blockCount: 1, alignmentCoords: [6, 22] },
  { version: 4, maxDataBytes: 62, totalDataCodewords: 64, ecCodewordsPerBlock: 18, blockCount: 2, alignmentCoords: [6, 26] },
  { version: 5, maxDataBytes: 84, totalDataCodewords: 86, ecCodewordsPerBlock: 24, blockCount: 2, alignmentCoords: [6, 30] },
  { version: 6, maxDataBytes: 106, totalDataCodewords: 108, ecCodewordsPerBlock: 16, blockCount: 4, alignmentCoords: [6, 34] }
];

const GF_EXP = new Int32Array(512);
const GF_LOG = new Int32Array(256);

(() => {
  let v = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = v;
    GF_LOG[v] = i;
    v <<= 1;
    if (v & 0x100) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function reedSolomonGenerator(degree) {
  let result = [1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = new Array(result.length + 1).fill(0);
    for (let j = 0; j < result.length; j++) {
      next[j] ^= result[j];
      next[j + 1] ^= gfMul(result[j], root);
    }
    result = next;
    root = gfMul(root, 2);
  }
  return result;
}

function reedSolomonRemainder(data, generator) {
  const ecLen = generator.length - 1;
  const remainder = new Array(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < ecLen; i++) {
      remainder[i] ^= gfMul(generator[i + 1], factor);
    }
  }
  return remainder;
}

function buildInterleavedCodewords(data, spec) {
  const { blockCount, ecCodewordsPerBlock: ecPerBlock } = spec;
  const dataPerBlock = spec.totalDataCodewords / blockCount;
  const generator = reedSolomonGenerator(ecPerBlock);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < blockCount; b++) {
    const block = data.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonRemainder(block, generator));
  }
  const result = [];
  for (let i = 0; i < dataPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) result.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < blockCount; b++) result.push(ecBlocks[b][i]);
  }
  return result;
}

class BitBuffer {
  constructor() {
    this.bytes = [];
    this.bitLength = 0;
  }
  appendBits(value, count) {
    for (let i = count - 1; i >= 0; i--) {
      const bit = (value >>> i) & 1;
      if (this.bitLength % 8 === 0) this.bytes.push(0);
      if (bit !== 0) {
        const idx = this.bytes.length - 1;
        this.bytes[idx] |= 1 << (7 - (this.bitLength % 8));
      }
      this.bitLength++;
    }
  }
}

function setFunc(size, modules, isFunc, x, y, dark) {
  if (x < 0 || x >= size || y < 0 || y >= size) return;
  const idx = y * size + x;
  modules[idx] = dark ? 1 : 0;
  isFunc[idx] = 1;
}

function placeFinder(size, modules, isFunc, cx, cy) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const xx = cx + dx;
      const yy = cy + dy;
      if (xx >= 0 && xx < size && yy >= 0 && yy < size) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunc(size, modules, isFunc, xx, yy, dist !== 2 && dist !== 4);
      }
    }
  }
}

function placeAlignment(size, modules, isFunc, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      setFunc(size, modules, isFunc, cx + dx, cy + dy, dist !== 1);
    }
  }
}

function placeFunctionPatterns(size, spec, modules, isFunc) {
  for (let i = 0; i < size; i++) {
    setFunc(size, modules, isFunc, 6, i, i % 2 === 0);
    setFunc(size, modules, isFunc, i, 6, i % 2 === 0);
  }
  placeFinder(size, modules, isFunc, 3, 3);
  placeFinder(size, modules, isFunc, size - 4, 3);
  placeFinder(size, modules, isFunc, 3, size - 4);

  const coords = spec.alignmentCoords;
  for (const r of coords) {
    for (const c of coords) {
      const tl = r <= 8 && c <= 8;
      const tr = r <= 8 && c >= size - 8;
      const bl = r >= size - 8 && c <= 8;
      if (!tl && !tr && !bl) placeAlignment(size, modules, isFunc, c, r);
    }
  }

  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(size, modules, isFunc, 8, i, false);
      setFunc(size, modules, isFunc, i, 8, false);
    }
    if (i < 8) {
      setFunc(size, modules, isFunc, size - 1 - i, 8, false);
      setFunc(size, modules, isFunc, 8, size - 1 - i, false);
    }
  }
  setFunc(size, modules, isFunc, 8, size - 8, true);
}

function placeDataBits(size, codewords, modules, isFunc) {
  const totalBits = codewords.length * 8;
  let bitIdx = 0;
  let right = size - 1;
  while (right >= 1) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j <= 1; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        const idx = y * size + x;
        if (!isFunc[idx] && bitIdx < totalBits) {
          const codeword = codewords[bitIdx >>> 3];
          modules[idx] = (codeword >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
      }
    }
    right -= 2;
  }
}

function applyMask(size, modules, isFunc, mask) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (isFunc[idx]) continue;
      let invert = false;
      switch (mask) {
        case 0: invert = (x + y) % 2 === 0; break;
        case 1: invert = y % 2 === 0; break;
        case 2: invert = x % 3 === 0; break;
        case 3: invert = (x + y) % 3 === 0; break;
        case 4: invert = (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0; break;
        case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
        case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
      }
      if (invert) modules[idx] ^= 1;
    }
  }
}

function placeFormatBits(size, modules, mask) {
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) modules[i * size + 8] = (bits >>> i) & 1;
  modules[7 * size + 8] = (bits >>> 6) & 1;
  modules[8 * size + 8] = (bits >>> 7) & 1;
  modules[8 * size + 7] = (bits >>> 8) & 1;
  for (let i = 9; i <= 14; i++) modules[8 * size + (14 - i)] = (bits >>> i) & 1;

  for (let i = 0; i <= 7; i++) modules[8 * size + (size - 1 - i)] = (bits >>> i) & 1;
  for (let i = 8; i <= 14; i++) modules[(size - 15 + i) * size + 8] = (bits >>> i) & 1;
  modules[(size - 8) * size + 8] = 1;
}

function computePenalty(size, modules) {
  let penalty = 0;
  for (let y = 0; y < size; y++) {
    let runColor = modules[y * size];
    let runLen = 1;
    for (let x = 1; x < size; x++) {
      const c = modules[y * size + x];
      if (c === runColor) runLen++;
      else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = c;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let x = 0; x < size; x++) {
    let runColor = modules[x];
    let runLen = 1;
    for (let y = 1; y < size; y++) {
      const c = modules[y * size + x];
      if (c === runColor) runLen++;
      else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = c;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = modules[y * size + x];
      if (
        modules[y * size + x + 1] === c &&
        modules[(y + 1) * size + x] === c &&
        modules[(y + 1) * size + x + 1] === c
      ) {
        penalty += 3;
      }
    }
  }
  return penalty;
}

export function encodeQr(content) {
  const data = new TextEncoder().encode(String(content || ""));
  const spec = VERSION_SPECS.find((s) => data.length <= s.maxDataBytes);
  if (!spec) return null;

  const bb = new BitBuffer();
  bb.appendBits(0b0100, 4);
  bb.appendBits(data.length, 8);
  for (const b of data) bb.appendBits(b, 8);

  const totalBits = spec.totalDataCodewords * 8;
  bb.appendBits(0, Math.min(4, totalBits - bb.bitLength));
  bb.appendBits(0, (8 - (bb.bitLength % 8)) % 8);
  let padIdx = 0;
  while (bb.bitLength < totalBits) {
    bb.appendBits(padIdx % 2 === 0 ? 0xec : 0x11, 8);
    padIdx++;
  }

  const interleaved = buildInterleavedCodewords(bb.bytes, spec);
  const size = spec.version * 4 + 17;
  const isFunc = new Uint8Array(size * size);
  const baseModules = new Uint8Array(size * size);

  placeFunctionPatterns(size, spec, baseModules, isFunc);
  placeDataBits(size, interleaved, baseModules, isFunc);

  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestModules = baseModules;
  for (let mask = 0; mask <= 7; mask++) {
    const candidate = baseModules.slice();
    applyMask(size, candidate, isFunc, mask);
    placeFormatBits(size, candidate, mask);
    const p = computePenalty(size, candidate);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestMask = mask;
      bestModules = candidate;
    }
  }
  placeFormatBits(size, bestModules, bestMask);

  return {
    size,
    version: spec.version,
    get: (x, y) => bestModules[y * size + x] === 1
  };
}

export function renderQrCanvas(text, canvasEl, pixelSize = 220) {
  const qr = encodeQr(text);
  if (!qr || !canvasEl) return false;
  const quiet = 3;
  const totalModules = qr.size + quiet * 2;
  const scale = Math.max(4, Math.floor(pixelSize / totalModules));
  const dim = totalModules * scale;
  canvasEl.width = dim;
  canvasEl.height = dim;
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = "#0b141a";
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.get(x, y)) {
        ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
      }
    }
  }
  return true;
}

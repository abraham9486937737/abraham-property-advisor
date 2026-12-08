/**
 * Lightweight, zero-dependency ISO/IEC 18004 QR Code encoder (Versions 1-10, Byte mode, EC Level M).
 * Generates exact scannable SVG and Canvas QR codes offline for any URL.
 */
(function (global) {
  'use strict';

  // GF(256) tables for primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Array(data.length + ecCount).fill(0);
    for (let i = 0; i < data.length; i++) res[i] = data[i];
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version tables for EC Level M (versions 1..10):
  // [totalDataBytes, ecBytesPerBlock, g1Blocks, g1DataBytes, g2Blocks, g2DataBytes, alignmentCenters]
  const VERSION_M = [
    null,
    [16, 10, 1, 16, 0, 0, []],
    [28, 16, 1, 28, 0, 0, [6, 18]],
    [44, 26, 1, 44, 0, 0, [6, 22]],
    [64, 18, 2, 32, 0, 0, [6, 26]],
    [86, 24, 2, 43, 0, 0, [6, 30]],
    [108, 16, 4, 27, 0, 0, [6, 34]],
    [124, 18, 4, 31, 0, 0, [6, 22, 38]],
    [154, 22, 2, 38, 2, 39, [6, 24, 42]],
    [182, 22, 3, 36, 2, 37, [6, 26, 46]],
    [216, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  // Remainder bits per version (1..10)
  const REMAINDER_BITS = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c < 128) out.push(c);
      else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63));
      else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    return out;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VERSION_M.length; v++) {
      const dataCap = VERSION_M[v][0];
      const headerBytes = v <= 9 ? 1.5 : 2.5; // 4-bit mode + 8/16-bit len + 4-bit terminator worst case
      if (byteLen + Math.ceil(headerBytes) <= dataCap) return v;
    }
    throw new Error('URL too long for QR encoder (max ~210 bytes)');
  }

  function buildCodewords(bytes, version) {
    const [totalData, ecPerBlock, g1Count, g1Size, g2Count, g2Size] = VERSION_M[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    // Mode: Byte (0100)
    pushBits(0b0100, 4);
    // Character count
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    // Terminator up to 4 zero bits
    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      dataBytes.push(byte);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataBytes.length < totalData) {
      dataBytes.push(pads[padIdx++ % 2]);
    }

    // Split blocks and compute EC
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1Count; i++) {
      const blk = dataBytes.slice(offset, offset + g1Size);
      offset += g1Size;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecPerBlock));
    }
    for (let i = 0; i < g2Count; i++) {
      const blk = dataBytes.slice(offset, offset + g2Size);
      offset += g2Size;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecPerBlock));
    }

    // Interleave data then EC codewords
    const finalBytes = [];
    const maxDataLen = Math.max(g1Size, g2Size);
    for (let col = 0; col < maxDataLen; col++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (col < dataBlocks[b].length) finalBytes.push(dataBlocks[b][col]);
      }
    }
    for (let col = 0; col < ecPerBlock; col++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        finalBytes.push(ecBlocks[b][col]);
      }
    }

    const outBits = [];
    for (const byte of finalBytes) {
      for (let i = 7; i >= 0; i--) outBits.push((byte >> i) & 1);
    }
    for (let i = 0; i < REMAINDER_BITS[version]; i++) outBits.push(0);
    return outBits;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, val) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        modules[r][c] = val ? 1 : 0;
        isFunc[r][c] = 1;
      }
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const on =
            (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
            (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          setFunc(r, c, on);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Dark module
    setFunc(size - 8, 8, 1);

    // Alignment patterns
    const centers = VERSION_M[version][6];
    for (const r of centers) {
      for (const c of centers) {
        if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setFunc(r + dr, c + dc, on);
          }
        }
      }
    }

    // Reserve format info cells
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      isFunc[8][size - 1 - i] = 1;
      if (i < 7) isFunc[size - 1 - i][8] = 1;
    }

    // Version info for >= 7
    if (version >= 7) {
      let rem = version << 12;
      for (let i = 5; i >= 0; i--) {
        if ((rem >> (i + 12)) & 1) rem ^= 0x1f25 << i;
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = (bits >> i) & 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function drawFormatInfo(modules, size, maskId) {
    // EC Level M = 00
    const data = (0b00 << 3) | maskId;
    let rem = data << 10;
    for (let i = 4; i >= 0; i--) {
      if ((rem >> (i + 10)) & 1) rem ^= 0x537 << i;
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    // Top-left vertical (bit 0 at row 0 -> bit 7 at row 8) and top-left horizontal (bit 14 at col 0 -> bit 7 at col 8)
    for (let i = 0; i <= 5; i++) modules[i][8] = (bits >> i) & 1;
    modules[7][8] = (bits >> 6) & 1;
    modules[8][8] = (bits >> 7) & 1;
    modules[8][7] = (bits >> 8) & 1;
    for (let i = 9; i < 15; i++) modules[8][14 - i] = (bits >> i) & 1;

    // Bottom-left vertical (bit 14 at size-1 -> bit 8 at size-7) and top-right horizontal (bit 7 at size-8 -> bit 0 at size-1)
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (bits >> i) & 1;
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (bits >> i) & 1;
  }

  function maskBit(maskId, r, c) {
    switch (maskId) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function penaltyScore(modules, size) {
    let score = 0;
    // Rule 1: 5+ consecutive same color
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (modules[r][c] === modules[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (modules[r][c] === modules[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    // Rule 3: finder-like patterns
    const pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c <= size - 11; c++) {
        let m1 = true, m2 = true;
        for (let k = 0; k < 11; k++) {
          if (modules[r][c + k] !== pat1[k]) m1 = false;
          if (modules[r][c + k] !== pat2[k]) m2 = false;
        }
        if (m1) score += 40;
        if (m2) score += 40;
      }
    }
    for (let c = 0; c < size; c++) {
      for (let r = 0; r <= size - 11; r++) {
        let m1 = true, m2 = true;
        for (let k = 0; k < 11; k++) {
          if (modules[r + k][c] !== pat1[k]) m1 = false;
          if (modules[r + k][c] !== pat2[k]) m2 = false;
        }
        if (m1) score += 40;
        if (m2) score += 40;
      }
    }
    // Rule 4: dark ratio
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) dark += modules[r][c];
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encodeQR(text) {
    const bytes = utf8Bytes(text);
    const version = pickVersion(bytes.length);
    const bits = buildCodewords(bytes, version);
    const base = createMatrix(version);
    const size = base.size;

    // Place data bits in zig-zag
    let bitIdx = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let i = 0; i < size; i++) {
        const r = upward ? size - 1 - i : i;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (!base.isFunc[r][c]) {
            base.modules[r][c] = bitIdx < bits.length ? bits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    // Evaluate all 8 masks
    let bestMask = 0;
    let bestScore = Infinity;
    let bestModules = null;

    for (let m = 0; m < 8; m++) {
      const candidate = base.modules.map((row) => new Int8Array(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!base.isFunc[r][c] && maskBit(m, r, c)) {
            candidate[r][c] ^= 1;
          }
        }
      }
      drawFormatInfo(candidate, size, m);
      const s = penaltyScore(candidate, size);
      if (s < bestScore) {
        bestScore = s;
        bestMask = m;
        bestModules = candidate;
      }
    }

    return {
      version,
      size,
      mask: bestMask,
      modules: bestModules
    };
  }

  function toSVG(text, opts = {}) {
    const qr = encodeQR(text);
    const margin = opts.margin ?? 3;
    const fg = opts.fg ?? '#0B2B22';
    const bg = opts.bg ?? '#FFFFFF';
    const total = qr.size + margin * 2;
    let path = '';
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c] === 1) {
          path += `M${c + margin},${r + margin}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${text.replace(/"/g, '')}"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${path}" fill="${fg}"/></svg>`;
  }

  function toCanvas(canvas, text, opts = {}) {
    const qr = encodeQR(text);
    const scale = opts.scale ?? 14;
    const margin = opts.margin ?? 3;
    const fg = opts.fg ?? '#0B2B22';
    const bg = opts.bg ?? '#FFFFFF';
    const borderColor = opts.borderColor ?? '#C9A24D';
    const pad = opts.pad ?? 28;

    const qrPx = (qr.size + margin * 2) * scale;
    const totalW = qrPx + pad * 2;
    canvas.width = totalW;
    canvas.height = totalW;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, totalW, totalW);

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, totalW - 16, totalW - 16);

    ctx.fillStyle = fg;
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c] === 1) {
          ctx.fillRect(pad + (c + margin) * scale, pad + (r + margin) * scale, scale, scale);
        }
      }
    }
    return canvas;
  }

  global.AbrahamQR = { encodeQR, toSVG, toCanvas };
})(typeof window !== 'undefined' ? window : globalThis);

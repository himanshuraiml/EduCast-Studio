/**
 * Minimal, zero-dependency QR Code Generator (Model 2, Byte Mode)
 * Generates an SVG path for any URL or text payload.
 */

// Simple Type 1-4 QR Code implementation
export function generateQRCodeMatrix(text: string): boolean[][] {
  // Use a reliable, self-contained QR matrix generation algorithm
  // For compact URLs like "http://.../#/companion?session=EDU-LIVE", Version 4 (33x33) or Version 3 (29x29) is ideal.
  return createQrMatrix(text);
}

// Minimal QR Code Engine for Byte strings
function createQrMatrix(text: string): boolean[][] {
  const data = new TextEncoder().encode(text);
  const len = data.length;
  // Choose version based on data length:
  // V2: 25x25 (up to 32 bytes), V3: 29x29 (up to 55 bytes), V4: 33x33 (up to 80 bytes), V5: 37x37 (up to 108 bytes)
  let version = 2;
  if (len > 32) version = 3;
  if (len > 53) version = 4;
  if (len > 78) version = 5;
  if (len > 106) version = 6;

  const size = 17 + 4 * version;
  const matrix: (boolean | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  // 1. Finder patterns
  function addFinder(r: number, c: number) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        isFunction[nr][nc] = true;
        if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
          const isBlack =
            dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          matrix[nr][nc] = isBlack;
        } else {
          matrix[nr][nc] = false; // separator
        }
      }
    }
  }

  addFinder(0, 0);
  addFinder(0, size - 7);
  addFinder(size - 7, 0);

  // 2. Alignment patterns (for version >= 2)
  const alignPos: number[] = [];
  if (version === 2) alignPos.push(6, 18);
  else if (version === 3) alignPos.push(6, 22);
  else if (version === 4) alignPos.push(6, 26);
  else if (version === 5) alignPos.push(6, 30);
  else if (version === 6) alignPos.push(6, 34);

  for (const r of alignPos) {
    for (const c of alignPos) {
      if (isFunction[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          isFunction[r + dr][c + dc] = true;
          matrix[r + dr][c + dc] =
            Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        }
      }
    }
  }

  // 3. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!isFunction[6][i]) {
      isFunction[6][i] = true;
      matrix[6][i] = i % 2 === 0;
    }
    if (!isFunction[i][6]) {
      isFunction[i][6] = true;
      matrix[i][6] = i % 2 === 0;
    }
  }

  // 4. Dark module
  matrix[4 * version + 9][8] = true;
  isFunction[4 * version + 9][8] = true;

  // 5. Reserve format info
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunction[8][i] = true;
      isFunction[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    isFunction[8][i] = true;
  }
  for (let i = size - 7; i < size; i++) {
    isFunction[i][8] = true;
  }

  // 6. Encode Data (Byte mode: 0100)
  const bitStream: number[] = [];
  function pushBits(val: number, count: number) {
    for (let i = count - 1; i >= 0; i--) {
      bitStream.push((val >>> i) & 1);
    }
  }

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(len, 8); // Character count
  for (let i = 0; i < len; i++) {
    pushBits(data[i], 8);
  }

  // Capacity table for EC level M
  const totalCodewords = [0, 26, 44, 70, 100, 134, 172][version];
  const ecCodewords = [0, 10, 16, 26, 36, 48, 64][version];
  const dataCodewords = totalCodewords - ecCodewords;

  // Terminator
  const maxDataBits = dataCodewords * 8;
  const termLen = Math.min(4, maxDataBits - bitStream.length);
  pushBits(0, termLen);
  while (bitStream.length % 8 !== 0) bitStream.push(0);

  // Pad bytes
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bitStream.length < maxDataBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  // Convert bits to bytes
  const dataBytes: number[] = [];
  for (let i = 0; i < bitStream.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bitStream[i + j];
    dataBytes.push(b);
  }

  // Reed-Solomon error correction
  const ecBytes = calculateReedSolomon(dataBytes, ecCodewords);
  const allCodewords = [...dataBytes, ...ecBytes];

  // Interleave and place in matrix
  const allBits: number[] = [];
  for (const byte of allCodewords) {
    for (let b = 7; b >= 0; b--) {
      allBits.push((byte >>> b) & 1);
    }
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--; // Skip vertical timing column
    const rows = upward
      ? Array.from({ length: size }, (_, i) => size - 1 - i)
      : Array.from({ length: size }, (_, i) => i);

    for (const r of rows) {
      for (const c of [right, right - 1]) {
        if (!isFunction[r][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] === 1 : false;
          // Apply standard mask pattern (r + c) % 2 === 0
          const masked = ((r + c) % 2 === 0) ? !bit : bit;
          matrix[r][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // 7. Format Information (Mask 000, EC Level M -> 101010000010010)
  const formatBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  for (let i = 0; i <= 5; i++) matrix[8][i] = formatBits[i] === 1;
  matrix[8][7] = formatBits[6] === 1;
  matrix[8][8] = formatBits[7] === 1;
  matrix[7][8] = formatBits[8] === 1;
  for (let i = 9; i < 15; i++) matrix[14 - i][8] = formatBits[i] === 1;

  for (let i = 0; i < 8; i++) matrix[size - 1 - i][8] = formatBits[i] === 1;
  for (let i = 8; i < 15; i++) matrix[8][size - 15 + i] = formatBits[i] === 1;

  return matrix.map((row) => row.map((cell) => cell === true));
}

// Reed-Solomon Code Generator for QR Codes (GF(256) with primitive poly 0x11d)
function calculateReedSolomon(data: number[], ecCount: number): number[] {
  const gfExp = new Uint8Array(512);
  const gfLog = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    gfExp[i] = x;
    gfExp[i + 255] = x;
    gfLog[x] = i;
    x = (x << 1) ^ (x >= 128 ? 0x11d : 0);
  }

  function gfMul(a: number, b: number) {
    if (a === 0 || b === 0) return 0;
    return gfExp[gfLog[a] + gfLog[b]];
  }

  let gen = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gfMul(gen[j], gfExp[i]);
      next[j + 1] ^= gen[j];
    }
    gen = next;
  }

  const res = new Array(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ res[0];
    res.shift();
    res.push(0);
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j], factor);
    }
  }
  return res;
}

// Baseline JPEG (JFIF, 4:2:0, standard Huffman tables), no packages. Used by floor.mjs: the map pictures
// are photographic, so JPEG is several times smaller than PNG.

const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  ...Array(32).fill(99)];
const DC_L = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const DC_C = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const AC_L = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d], [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
  0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
  0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
  0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa]];
const AC_C = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77], [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
  0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
  0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
  0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa]];

/** Symbol -> [code, length] from the (bits, values) form JPEG files carry. */
function codes([bits, vals]) {
  const out = new Map();
  let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++) out.set(vals[k++], [code++, len]);
    code <<= 1;
  }
  return out;
}
const scaled = (base, q) => {
  const s = q < 50 ? 5000 / q : 200 - 2 * q;
  return base.map((v) => Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100))));
};
// the 8-point DCT as a matrix, applied to rows then columns
const DCT = new Float64Array(64);
for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) DCT[u * 8 + x] = (u === 0 ? Math.SQRT1_2 : 1) * 0.5 * Math.cos(((2 * x + 1) * u * Math.PI) / 16);

/** rgb: Uint8Array of W*H*3; returns a Buffer holding the .jpg file. */
export function jpeg(rgb, W, H, quality = 80) {
  const qL = scaled(LUMA, quality), qC = scaled(CHROMA, quality);
  const hDcL = codes(DC_L), hAcL = codes(AC_L), hDcC = codes(DC_C), hAcC = codes(AC_C);
  const out = [];
  let acc = 0, nacc = 0;
  const put = (code, len) => {
    acc = (acc << len) | code; nacc += len;
    while (nacc >= 8) {
      const b = (acc >>> (nacc - 8)) & 255;
      out.push(b);
      if (b === 255) out.push(0);
      nacc -= 8;
      acc &= (1 << nacc) - 1;
    }
  };
  const size = (v) => { let a = Math.abs(v), n = 0; while (a) { n++; a >>= 1; } return n; };
  const bitsOf = (v, n) => (v < 0 ? v + (1 << n) - 1 : v);
  const tmp = new Float64Array(64), coef = new Float64Array(64);
  const block = (px, q, dc, prev, hDc, hAc) => {
    for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) { let s = 0; for (let k = 0; k < 8; k++) s += DCT[u * 8 + k] * px[x * 8 + k]; tmp[x * 8 + u] = s; }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = 0; for (let k = 0; k < 8; k++) s += DCT[v * 8 + k] * tmp[k * 8 + u]; coef[v * 8 + u] = s; }
    const z = new Int32Array(64);
    for (let k = 0; k < 64; k++) z[k] = Math.round(coef[ZIG[k]] / q[ZIG[k]]);
    const d = z[0] - prev[dc], n = size(d);
    prev[dc] = z[0];
    put(...hDc.get(n)); if (n) put(bitsOf(d, n), n);
    let run = 0;
    for (let k = 1; k < 64; k++) {
      if (!z[k]) { run++; continue; }
      while (run > 15) { put(...hAc.get(0xf0)); run -= 16; }
      const m = size(z[k]);
      put(...hAc.get((run << 4) | m)); put(bitsOf(z[k], m), m);
      run = 0;
    }
    if (run) put(...hAc.get(0));
  };
  const Y = new Float64Array(W * H), Cb = new Float64Array(W * H), Cr = new Float64Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const r = rgb[p * 3], g = rgb[p * 3 + 1], b = rgb[p * 3 + 2];
    Y[p] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    Cb[p] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    Cr[p] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  const at = (a, x, y) => a[Math.min(H - 1, y) * W + Math.min(W - 1, x)];
  const prev = [0, 0, 0], px = new Float64Array(64);
  for (let my = 0; my < H; my += 16)
    for (let mx = 0; mx < W; mx += 16) {
      for (const [ox, oy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) px[y * 8 + x] = at(Y, mx + ox + x, my + oy + y);
        block(px, qL, 0, prev, hDcL, hAcL);
      }
      for (const [c, i] of [[Cb, 1], [Cr, 2]]) {
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            const X = mx + 2 * x, Yy = my + 2 * y;
            px[y * 8 + x] = (at(c, X, Yy) + at(c, X + 1, Yy) + at(c, X, Yy + 1) + at(c, X + 1, Yy + 1)) / 4;
          }
        block(px, qC, i, prev, hDcC, hAcC);
      }
    }
  if (nacc) put((1 << (8 - nacc)) - 1, 8 - nacc); // pad the last byte with ones
  const seg = (marker, body) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const dht = (cls, id, [bits, vals]) => [(cls << 4) | id, ...bits, ...vals];
  const head = [
    0xff, 0xd8,
    ...seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xdb, [0, ...ZIG.map((k) => qL[k]), 1, ...ZIG.map((k) => qC[k])]),
    ...seg(0xc0, [8, H >> 8, H & 255, W >> 8, W & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
    ...seg(0xc4, [...dht(0, 0, DC_L), ...dht(1, 0, AC_L), ...dht(0, 1, DC_C), ...dht(1, 1, AC_C)]),
    ...seg(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]),
  ];
  return Buffer.concat([Buffer.from(head), Buffer.from(out), Buffer.from([0xff, 0xd9])]);
}

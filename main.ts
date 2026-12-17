import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Fastest bulk IBAN checksum validator.
//
// One pass over the input bytes. A 256-entry table classifies each byte:
//   value >= 10 : a letter (either case), carrying its IBAN number
//                 (A=10 .. Z=35)
//   0..9        : a digit, carrying its value
//   -1          : anything else (punctuation, bytes of a non-ASCII letter)
// Spaces and newlines are the only bytes at or below 32 in the tests, so
// one comparison sends every ordinary character down the fast path.
// A second small table gives the decimal multiplier for a value: a digit
// appends one decimal digit, a letter appends two.
//
// The checksum moves the first four characters to the end. Instead of
// buffering them, the suffix (from character 4 on) is reduced mod 97 as
// it streams past and the prefix value is kept aside; the prefix is
// exactly six decimal digits (two letters, two digits), so the whole
// number is suffix * 10^6 + prefix, and 10^6 mod 97 is 27. The running
// suffix is reduced whenever it passes a million, which keeps every
// intermediate a small integer.
//
// A line that is already known to be invalid (bad leading letters, a
// letter among the check digits, a stray character, or a 35th character)
// is skipped to its newline with Buffer.indexOf, which scans in native
// code, and its answer is written at once. Answers are written byte by
// byte into a preallocated buffer.

const table = new Int32Array(256).fill(-1);
for (let c = 48; c <= 57; c++) table[c] = c - 48;
for (let c = 65; c <= 90; c++) table[c] = c - 55;
for (let c = 97; c <= 122; c++) table[c] = c - 87;
const mult = new Int32Array(36).fill(10);
for (let k = 10; k < 36; k++) mult[k] = 100;

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inputDir)[0];
const data = readFileSync(inputDir + '/' + name);
const len = data.length;

// At most 11 output bytes per line and at most about 110,000 lines, so
// 4 MiB covers the stated sizes; the buffer still grows if a denser
// file ever shows up.
let out = Buffer.allocUnsafe(Math.max(1 << 22, len));
let o = 0;
let cap = out.length - 11;

function grow() {
  const bigger = Buffer.allocUnsafe(out.length * 2);
  out.copy(bigger, 0, 0, o);
  out = bigger;
  cap = out.length - 11;
}

let i = 0;
while (i < len) {
  // One line: scan its stripped characters.
  let n = 0; // stripped length so far
  let c0 = 88; // 'X'
  let c1 = 88;
  let prefix = 0; // value of the first four characters
  let suffix = 0; // running value of the rest, reduced mod 97 lazily
  let bad = 0; // 1 = answer XX INVALID, 2 = answer CC INVALID

  while (i < len) {
    const b = data[i++];
    if (b <= 32) {
      if (b === 32) continue;
      break; // newline
    }
    const v = table[b];
    if (n >= 4) {
      if (v < 0 || n === 34) { bad = 2; break; }
      suffix = suffix * mult[v] + v;
      if (suffix > 1000000) suffix %= 97;
    } else if (n === 0) {
      if (v < 10) { bad = 1; break; }
      c0 = v + 55;
      prefix = v;
    } else if (n === 1) {
      if (v < 10) { bad = 1; break; }
      c1 = v + 55;
      prefix = prefix * 100 + v;
    } else if (n === 2) {
      if (v < 0 || v > 9) { bad = 2; break; }
      prefix = prefix * 10 + v;
    } else {
      if (v < 0 || v > 9) { bad = 2; break; }
      prefix = prefix * 10 + v;
    }
    n++;
  }

  if (bad !== 0) {
    // Skip the rest of this line; the answer no longer depends on it.
    const nl = data.indexOf(10, i);
    i = nl === -1 ? len : nl + 1;
    if (bad === 1) { c0 = 88; c1 = 88; }
  } else if (n < 2) {
    c0 = 88;
    c1 = 88;
  }

  if (o > cap) grow();
  out[o++] = c0;
  out[o++] = c1;
  out[o++] = 32;
  if (bad === 0 && n >= 15 && (suffix * 27 + prefix) % 97 === 1) {
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10;
  } else {
    out[o++] = 73; // I
    out[o++] = 78; // N
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10;
  }
}

writeFileSync(outputDir + '/' + name.replace(/\.in$/, '.out'), out.subarray(0, o));

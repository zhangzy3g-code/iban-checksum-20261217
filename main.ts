// Fastest bulk IBAN checksum validator.
//
// One pass over the input bytes, one line at a time. A 256-entry table
// classifies each byte and carries its IBAN value (digits 0-9, letters
// 10-35 in either case, anything else -1; spaces and the newline are
// handled before the table is consulted). The first four characters
// (two letters, two check digits) are folded into a six-digit decimal
// prefix; the remaining characters stream into a suffix that is
// reduced mod 97 whenever it grows past ten million, which keeps every
// intermediate inside 32 bits. At the end of a line the rearranged
// number is suffix * 10^6 + prefix, and 10^6 mod 97 is 27, so the line
// is valid exactly when it is 15..34 characters and
// (suffix * 27 + prefix) % 97 === 1. A line already known to be
// invalid is skipped natively to its newline with indexOf, and each
// answer is written byte by byte into a preallocated buffer.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const data = readFileSync(inDir + '/' + name);
const len = data.length;

// Byte value table: digit -> 0..9, letter -> 10..35, everything else
// (punctuation, the bytes of a multi-byte UTF-8 letter) -> -1.
const val = new Int32Array(256).fill(-1);
for (let c = 48; c <= 57; c++) val[c] = c - 48;
for (let c = 65; c <= 90; c++) val[c] = c - 55;
for (let c = 97; c <= 122; c++) val[c] = c - 87;
// Decimal multiplier for appending a value: one digit or two.
const mult = new Int32Array(36);
for (let v = 0; v < 10; v++) mult[v] = 10;
for (let v = 10; v < 36; v++) mult[v] = 100;

let out = Buffer.allocUnsafe(len > 4194304 ? len : 4194304);
let cap = out.length - 11;
let o = 0;
let i = 0;

while (i < len) {
  let n = 0; // non-space characters seen on this line
  let cc0 = 88; // 'X', until the first letter replaces it
  let cc1 = 88; // 'X', until the second letter replaces it
  let prefix = 0; // first four characters as six decimal digits
  let suffix = 0; // the rest, kept congruent mod 97
  let bad = 0; // 1: CC INVALID for sure, 2: XX INVALID for sure

  while (i < len) {
    const b = data[i++];
    if (b > 32) {
      const v = val[b];
      if (n >= 4) {
        if (v < 0 || n === 34) {
          bad = 1; // bad character, or a 35th character
          break;
        }
        suffix = suffix * mult[v] + v;
        if (suffix > 10000000) suffix %= 97;
        n++;
      } else if (n === 0) {
        if (v < 10) {
          bad = 2; // first character is not a letter
          break;
        }
        cc0 = b & 223; // upper-case
        prefix = v;
        n = 1;
      } else if (n === 1) {
        if (v < 10) {
          bad = 2; // second character is not a letter
          break;
        }
        cc1 = b & 223;
        prefix = prefix * 100 + v;
        n = 2;
      } else if (n === 2) {
        if (v < 0 || v > 9) {
          bad = 1; // first check character is not a digit
          break;
        }
        prefix = prefix * 10 + v;
        n = 3;
      } else {
        if (v < 0 || v > 9) {
          bad = 1; // second check character is not a digit
          break;
        }
        prefix = prefix * 10 + v;
        n = 4;
      }
    } else if (b !== 32) {
      break; // newline ends the line; a space is simply stripped
    }
  }

  if (bad !== 0) {
    // Skip the rest of the line natively.
    const j = data.indexOf(10, i);
    i = j < 0 ? len : j + 1;
  }

  if (o > cap) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, o);
    out = bigger;
    cap = out.length - 11;
  }
  if (bad === 0 && n >= 15 && (suffix * 27 + prefix) % 97 === 1) {
    out[o++] = cc0;
    out[o++] = cc1;
    out[o++] = 32; // space
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10; // LF
  } else {
    if (bad === 2 || n < 2) {
      cc0 = 88; // X
      cc1 = 88; // X
    }
    out[o++] = cc0;
    out[o++] = cc1;
    out[o++] = 32; // space
    out[o++] = 73; // I
    out[o++] = 78; // N
    out[o++] = 86; // V
    out[o++] = 65; // A
    out[o++] = 76; // L
    out[o++] = 73; // I
    out[o++] = 68; // D
    out[o++] = 10; // LF
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));

// Fastest Top-10 Word Frequency Sprint in Node (make.fun bounty entry).
//
// Reads the single /input/<id>.in file (lowercase ASCII words a-z separated
// by whitespace) and writes the ten most frequent words to
// /output/<id>.out, one "<word> <count>" per line, count descending and
// ties in ascending byte order. Fewer than ten distinct words: all of them.
//
// Speed notes (least CPU wins, so this avoids the usual costs):
// - One pass over the raw Buffer; no decoded string, no split/match array,
//   and no per-word string allocation. Words stay as (start, length)
//   offsets into the input buffer until the final ten are printed.
// - While scanning a word we accumulate a base-27 code
//   h = h*27 + (letter + 1). For words of up to 6 letters that code is
//   exact and unique per word (27^6 < 2^31), so a table hit with the same
//   code and length is the same word, no byte comparison needed. Longer
//   words overflow into a polynomial hash and hits are verified byte by
//   byte, so hash collisions (including the crafted ones) can never merge
//   two different words.
// - Words of 1-3 letters skip the hash table entirely: their code indexes
//   a flat Int32Array counter directly.
// - Longer words go into an open-addressing table of interleaved
//   Int32Arrays [start+1, length, count, code], sized from the input and
//   doubled (rehashing from the stored codes) past half load. Occupied
//   slots are remembered in a list, so selection never scans empty slots.
// - Selection keeps only the best ten, comparing counts first; a word is
//   turned into a string only when it makes the final answer. Ties are
//   compared byte by byte, a word that prefixes another coming first.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputName = readdirSync('/input').find((name) => name.endsWith('.in'));
const buf = readFileSync('/input/' + inputName);
const n = buf.length;

// Hash table for words of 4+ letters.
let cap = 16384;
while (cap < n / 12 && cap < 131072) cap <<= 1;
let shift = 32 - Math.log2(cap);
let tab = new Int32Array(cap * 4); // per slot: start+1, length, count, code
let used = []; // occupied slot indexes, in insertion order
let distinct = 0;

// Flat counters for 1-3 letter words, indexed by their base-27 code:
//   1 letter:  code 1..26        -> index code - 1          (0..25)
//   2 letters: code 28..728      -> index 26 + code - 28    (26..726)
//   3 letters: code 757..19682   -> index 727 + code - 757  (727..19652)
const short = new Int32Array(19653);
const usedShort = [];

let i = 0;
while (i < n) {
  let c = buf[i] - 97; // 'a'
  if ((c >>> 0) >= 26) {
    i++; // whitespace between words
    continue;
  }
  const start = i;
  let h = 0;
  do {
    h = Math.imul(h, 27) + c + 1;
    i++;
    if (i >= n) break;
    c = buf[i] - 97;
  } while ((c >>> 0) < 26);
  const len = i - start;

  if (len <= 3) {
    const idx = len === 1 ? h - 1 : len === 2 ? h - 2 : h - 30;
    if (short[idx] === 0) usedShort.push(idx);
    short[idx]++;
    continue;
  }

  let idx = Math.imul(h, 2654435761) >>> shift;
  for (;;) {
    const o = idx * 4;
    const st = tab[o];
    if (st === 0) {
      tab[o] = start + 1;
      tab[o + 1] = len;
      tab[o + 2] = 1;
      tab[o + 3] = h;
      used.push(idx);
      distinct++;
      if (distinct * 2 > cap) {
        // Grow: rehash occupied slots from their stored codes.
        const ncap = cap * 2;
        const nshift = shift - 1;
        const ntab = new Int32Array(ncap * 4);
        const nused = new Array(used.length);
        for (let u = 0; u < used.length; u++) {
          const oo = used[u] * 4;
          let ni = Math.imul(tab[oo + 3], 2654435761) >>> nshift;
          while (ntab[ni * 4] !== 0) ni = (ni + 1) & (ncap - 1);
          ntab[ni * 4] = tab[oo];
          ntab[ni * 4 + 1] = tab[oo + 1];
          ntab[ni * 4 + 2] = tab[oo + 2];
          ntab[ni * 4 + 3] = tab[oo + 3];
          nused[u] = ni;
        }
        cap = ncap;
        shift = nshift;
        tab = ntab;
        used = nused;
      }
      break;
    }
    if (tab[o + 3] === h && tab[o + 1] === len) {
      if (len <= 6) {
        tab[o + 2]++; // base-27 code is exact at this length
        break;
      }
      let eq = true;
      const st0 = st - 1;
      for (let j = 0; j < len; j++) {
        if (buf[st0 + j] !== buf[start + j]) {
          eq = false;
          break;
        }
      }
      if (eq) {
        tab[o + 2]++;
        break;
      }
    }
    idx = (idx + 1) & (cap - 1);
  }
}

// Keep the best ten. An entry is [count, length, start, packedBytes];
// start is -1 for 1-3 letter words, whose bytes are packed into the
// integer (first letter in the top byte) for tie comparisons.
const top = [];
const byteAt = (e, k) =>
  e[2] >= 0 ? buf[e[2] + k] : (e[3] >>> (16 - 8 * k)) & 255;
const cmpEntry = (a, b) => {
  const m = a[1] < b[1] ? a[1] : b[1];
  for (let j = 0; j < m; j++) {
    const d = byteAt(a, j) - byteAt(b, j);
    if (d !== 0) return d;
  }
  return a[1] - b[1]; // a word that prefixes another comes first
};
// Takes the fields separately so a word that cannot make the ten (the
// common case when most distinct words occur once or twice) is rejected
// by its count alone, without allocating an entry array for it.
const consider = (count, len, start, pack) => {
  if (top.length === 10 && count < top[9][0]) return;
  const e = [count, len, start, pack];
  if (top.length === 10) {
    const worst = top[9];
    if (e[0] === worst[0] && cmpEntry(e, worst) > 0) return;
  }
  let p = top.length;
  while (
    p > 0 &&
    (top[p - 1][0] < e[0] ||
      (top[p - 1][0] === e[0] && cmpEntry(top[p - 1], e) > 0))
  ) {
    p--;
  }
  top.splice(p, 0, e);
  if (top.length > 10) top.pop();
};

for (let u = 0; u < used.length; u++) {
  const o = used[u] * 4;
  consider(tab[o + 2], tab[o + 1], tab[o] - 1, 0);
}
for (const idx of usedShort) {
  if (top.length === 10 && short[idx] < top[9][0]) continue;
  let len, code;
  if (idx < 26) {
    len = 1;
    code = idx + 1;
  } else if (idx < 727) {
    len = 2;
    code = idx + 2;
  } else {
    len = 3;
    code = idx + 30;
  }
  // Decode the base-27 code back into packed bytes.
  let pack = 0;
  let x = code;
  const digs = [];
  for (let k = 0; k < len; k++) {
    digs.push(x % 27);
    x = (x / 27) | 0;
  }
  for (let k = len - 1; k >= 0; k--) pack = (pack << 8) | (96 + digs[k]);
  pack <<= (3 - len) * 8;
  consider(short[idx], len, -1, pack);
}

let out = '';
for (const e of top) {
  if (e[2] >= 0) {
    out += buf.toString('latin1', e[2], e[2] + e[1]);
  } else {
    for (let k = 0; k < e[1]; k++) out += String.fromCharCode(byteAt(e, k));
  }
  out += ' ' + e[0] + '\n';
}
writeFileSync('/output/' + inputName.slice(0, -3) + '.out', out);

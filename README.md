# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rorkyendo/top10-word-frequency-sprint/rank.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rorkyendo/top10-word-frequency-sprint/reward.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read the lowercase ASCII words in `/input/<id>.in` and write the ten most
frequent to `/output/<id>.out` as `<word> <count>`, count descending, ties
in ascending byte order. Least CPU time wins.

## How it is fast

- One pass over the raw `Buffer`: no decoded string, no `split`/`match`
  array, and no per-word string allocation. Words stay as
  `(start, length)` offsets into the input until the final ten print.
- Scanning accumulates a base-27 code `h = h*27 + letter + 1`. Up to 6
  letters that code is exact and unique, so a table hit needs no byte
  comparison; longer words overflow into a polynomial hash and hits are
  verified byte by byte, so crafted hash collisions can never merge two
  different words (and `constructor` is just another word).
- Words of 1–3 letters skip the hash table: their code indexes a flat
  `Int32Array` counter directly.
- Longer words use an open-addressing table of interleaved `Int32Array`s
  `[start+1, length, count, code]`, sized from the input and doubled past
  half load. Occupied slots are listed, so selection never scans empties.
- Selection keeps only the best ten, comparing counts first and breaking
  ties byte by byte (a word that prefixes another comes first). Only the
  final ten words become strings.

Verified against all four public examples in the bounty kit (including the
1.37 MB practice test) and fuzzed against a naive counter on randomized
inputs covering ties at 10th place, fewer than ten distinct words, mixed
whitespace (tabs, CRLF, lone CR, runs), no trailing whitespace, and words
up to 3,000 letters sharing long prefixes.

## Run

```sh
mkdir -p /input /output
cp sample.in /input/        # the only file in /input
node main.ts                # writes /output/sample.out
cat /output/sample.out
```

Node.js 22, standard library only, no network, no dependencies.

## Layout

```text
main.ts                 entrypoint: /input/<id>.in -> /output/<id>.out
.makefun/owner.json     make.fun wallet claim for this repository
LICENSE                 MIT
```

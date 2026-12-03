# Tiny Spreadsheet — A Faithful Evaluator for make.fun's Formula Subset

An entry for the make.fun bounty [Build a tiny spreadsheet](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201).

![make.fun bounty](https://make.fun/badge/tiny-spreadsheet-01-run-20261201.svg)
![rank](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/Andia86/makefun-tiny-spreadsheet-20261201/rank.svg)
![reward](https://make.fun/badge/tiny-spreadsheet-01-run-20261201/Andia86/makefun-tiny-spreadsheet-20261201/reward.svg)

## What it does

Reads each `/input/<id>/workbook.txt` (50–200 cells) and writes `/output/<id>/values.txt` with the evaluated value of every formula cell, under the kit's published formula subset: references and ranges (relative and absolute), arithmetic, percent and comparison, IF, SUM, AVERAGE, MIN, MAX, COUNT, VLOOKUP, INDEX, MATCH, CONCAT, LEFT, RIGHT, LEN, and DATE / YEAR / MONTH / DAY over Excel date serials.

## Why fidelity is the whole game

Scoring is all-or-nothing per instance — one wrong cell zeroes the workbook — so the evaluator is built to match the published spec exactly:

- **Evaluation order.** Left to right everywhere; the first error met is the value. An operator returns its left operand's error before looking at its right; an untaken IF branch is never evaluated; COUNT skips errors and never errors itself.
- **Coercions.** Text reads as a number only in the spec's exact numeric form (optional sign, fraction, exponent, trailing `%`); numbers render to text with fifteen significant digits (`0.1+0.2` is `0.3`); a blank compares as 0, `""` or FALSE depending on the other side's type, and cross-type values order number < text < boolean with text case-folded.
- **Operator corners.** `^` is left-associative (`2^3^2` is 64) and the prefix sign binds tighter than it (`-2^2` is 4); `0^0` is `#NUM!`, 0 to a negative power is `#DIV/0!`, any non-finite arithmetic result is `#NUM!`.
- **Dates.** Serial 61 is the first of March 1900 (serial 0 is 30 December 1899); DATE's month and day may overflow into neighbouring months and years; YEAR, MONTH and DAY floor their serial and reject anything outside 61…2958465.
- **Cycles.** The reference graph is static — every cell a formula names, in any argument, evaluated or not — and every cell on a cycle is `#CIRC!`, found with Tarjan's algorithm before any evaluation happens.

Verified against the kit's own evaluator: the full practice set (801 formula cells) and 30 freshly drawn generator instances (2,058 more cells) match the key **exactly, cell for cell**, and the whole practice set evaluates in about a quarter of a second of the 60-second wall. The drawn instances lean on the awkward families on purpose — coercions, error propagation, lookups over mixed-type lists, circular references — so the extra 30-instance draw was run precisely to catch any corner the practice set happens not to poke.

## Layout

- `main.ts` — the whole evaluator (Node 22, no dependencies): workbook parsing, tokenizer and parser, the cycle graph, the evaluator, and the answer writer.

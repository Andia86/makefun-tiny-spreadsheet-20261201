// Tiny spreadsheet evaluator: make.fun's formula subset, implemented
// from the kit's published SPEC (SPEC.md) — references and ranges,
// arithmetic, percent and comparison, IF, SUM, AVERAGE, MIN, MAX,
// COUNT, VLOOKUP, INDEX, MATCH, CONCAT, LEFT, RIGHT, LEN, and DATE,
// YEAR, MONTH, DAY over Excel date serials, with the spec's coercions
// and error codes, and #CIRC! for every cell on a reference cycle.
//
// Scoring is all-or-nothing per instance — every formula cell must
// match the key exactly — so this evaluator's whole job is fidelity:
// the spec's evaluation order (left to right, the first error met is
// the value), its coercion corners (text that reads as a number, the
// fifteen-digit text form of a number, blanks taking the other side's
// type in a comparison), and its date arithmetic (serial 61 is the
// first of March 1900) are all followed to the letter.
//
// Layout: workbook parsing, the formula tokenizer and parser (the
// spec's precedence table, with ^ left-associative and the sign
// binding tighter than ^), the static reference graph whose cycles
// are #CIRC!, then the evaluator itself. Pure and deterministic: no
// clock, no randomness, one pass per workbook.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ------------------------------------------------------------------
// Values. A cell's value is a number, a string, a boolean, null (the
// blank) or an error: one of these frozen { e: code } singletons.

const ERR = {};
for (const code of ['#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#N/A', '#NUM!', '#CIRC!']) {
  ERR[code] = Object.freeze({ e: code });
}
const isErr = (v) => v !== null && typeof v === 'object' && typeof v.e === 'string';
const err = (code) => ERR[code];

const SERIAL_MIN = 61; // the first of March 1900
const SERIAL_MAX = 2958465; // the last day of 9999

// ------------------------------------------------------------------
// The workbook: one cell a line, <ref>, a tab, what was typed.

function constantOf(content) {
  if (content.startsWith("'")) return content.slice(1);
  if (content === 'TRUE') return true;
  if (content === 'FALSE') return false;
  if (/^-?\d+(\.\d+)?$/.test(content)) return Number(content);
  return content;
}

function parseWorkbook(text) {
  const cells = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const m = /^([A-Z])([1-9]\d{0,2})$/.exec(line.slice(0, tab));
    cells.push({
      ref: m[0],
      c: m[1].charCodeAt(0) - 64,
      r: Number(m[2]),
      content: line.slice(tab + 1),
    });
  }
  return cells;
}

// ------------------------------------------------------------------
// The formula grammar. Tokens: a number, a "string" ("" inside is one
// quote), a reference or range ($ marks dropped), a word (uppercased:
// function names and TRUE/FALSE are case-insensitive), an operator.

const TOKEN_RE = /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"]|"")*")|(\$?[A-Z]\$?[1-9]\d{0,2}(?::\$?[A-Z]\$?[1-9]\d{0,2})?)(?![A-Za-z0-9_.(])|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),]))/y;

function tokenize(src) {
  const out = [];
  let at = 0;
  while (at < src.length) {
    if (/^\s*$/.test(src.slice(at))) break;
    TOKEN_RE.lastIndex = at;
    const m = TOKEN_RE.exec(src);
    if (m === null) throw new SyntaxError('no token at ' + at);
    at = TOKEN_RE.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].slice(1, -1).replaceAll('""', '"') });
    else if (m[3] !== undefined) out.push({ t: 'ref', v: m[3].replaceAll('$', '') });
    else if (m[4] !== undefined) out.push({ t: 'word', v: m[4].toUpperCase() });
    else out.push({ t: 'op', v: m[5] });
  }
  return out;
}

const cellOfRef = (s) => ({ c: s.charCodeAt(0) - 64, r: Number(s.slice(1)) });

// The parser, loosest level first: comparison, concatenation,
// additive, multiplicative, power (left to right), percent (postfix),
// sign (prefix, tighter than power), primary.
function parseFormula(src) {
  const ts = tokenize(src);
  let i = 0;
  const atOp = (v) => ts[i] !== undefined && ts[i].t === 'op' && ts[i].v === v;
  const expectOp = (v) => {
    if (!atOp(v)) throw new SyntaxError('expected ' + v);
    i++;
  };
  const chain = (next, ops) => () => {
    let a = next();
    while (ts[i] !== undefined && ts[i].t === 'op' && ops.includes(ts[i].v)) {
      const op = ts[i++].v;
      a = { k: 'bin', op, a, b: next() };
    }
    return a;
  };
  function primary() {
    const tok = ts[i++];
    if (tok === undefined) throw new SyntaxError('unexpected end');
    if (tok.t === 'num' || tok.t === 'str') return { k: 'lit', v: tok.v };
    if (tok.t === 'ref') {
      const [p, q] = tok.v.split(':');
      if (q === undefined) return { k: 'ref', ...cellOfRef(p) };
      const a = cellOfRef(p);
      const b = cellOfRef(q);
      return {
        k: 'range',
        c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r),
        c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r),
      };
    }
    if (tok.t === 'word') {
      if (atOp('(')) {
        i++;
        const args = [];
        if (!atOp(')')) {
          args.push(comparison());
          while (atOp(',')) {
            i++;
            args.push(comparison());
          }
        }
        expectOp(')');
        return { k: 'call', name: tok.v, args };
      }
      if (tok.v === 'TRUE') return { k: 'lit', v: true };
      if (tok.v === 'FALSE') return { k: 'lit', v: false };
      return { k: 'name', v: tok.v };
    }
    if (tok.v === '(') {
      const e = comparison();
      expectOp(')');
      return e;
    }
    throw new SyntaxError('unexpected token ' + tok.v);
  }
  function unary() {
    if (atOp('-') || atOp('+')) {
      const op = ts[i++].v;
      return { k: 'un', op, a: unary() };
    }
    return primary();
  }
  function percent() {
    let a = unary();
    while (atOp('%')) {
      i++;
      a = { k: 'pct', a };
    }
    return a;
  }
  const power = chain(percent, ['^']);
  const product = chain(power, ['*', '/']);
  const sum = chain(product, ['+', '-']);
  const concat = chain(sum, ['&']);
  const comparison = chain(concat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = comparison();
  if (ts[i] !== undefined) throw new SyntaxError('trailing tokens');
  return tree;
}

// Every reference and range a tree names, for the reference graph.
function collectRefs(node, singles, rects) {
  if (node.k === 'ref') singles.push(node);
  else if (node.k === 'range') rects.push(node);
  else if (node.k === 'bin') {
    collectRefs(node.a, singles, rects);
    collectRefs(node.b, singles, rects);
  } else if (node.k === 'un' || node.k === 'pct') collectRefs(node.a, singles, rects);
  else if (node.k === 'call') for (const a of node.args) collectRefs(a, singles, rects);
}

// ------------------------------------------------------------------
// Dates: proleptic Gregorian day numbers (Howard Hinnant's civil
// calendar algorithms), with the serial epoch the thirtieth of
// December 1899 so serial 61 lands on the first of March 1900.

function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const EPOCH = daysFromCivil(1899, 12, 30);

// ------------------------------------------------------------------
// The evaluator over one workbook.

function makeEvaluator(cells) {
  const keyOf = (c, r) => r * 32 + c;
  const at = new Map();
  for (const cell of cells) {
    const formula = cell.content.startsWith('=');
    at.set(keyOf(cell.c, cell.r), {
      ...cell,
      formula,
      ast: formula ? parseFormula(cell.content.slice(1)) : null,
      value: formula ? undefined : constantOf(cell.content),
    });
  }
  const formulas = [...at.values()].filter((x) => x.formula);

  // The static reference graph: an edge from each formula cell to
  // every formula cell its formula names, through any reference or
  // range, in any argument, evaluated or not. Cells on a cycle of it
  // (Tarjan's strongly connected components) are #CIRC!.
  const deps = new Map();
  for (const f of formulas) {
    const singles = [];
    const rects = [];
    collectRefs(f.ast, singles, rects);
    const out = new Set();
    for (const s of singles) {
      const g = at.get(keyOf(s.c, s.r));
      if (g !== undefined && g.formula) out.add(g);
    }
    for (const q of rects) {
      for (const g of formulas) {
        if (g.c >= q.c1 && g.c <= q.c2 && g.r >= q.r1 && g.r <= q.r2) out.add(g);
      }
    }
    deps.set(f, [...out]);
  }
  const circular = new Set();
  {
    let counter = 0;
    const index = new Map();
    const low = new Map();
    const stack = [];
    const onStack = new Set();
    const visit = (v) => {
      index.set(v, counter);
      low.set(v, counter);
      counter++;
      stack.push(v);
      onStack.add(v);
      for (const w of deps.get(v)) {
        if (!index.has(w)) {
          visit(w);
          low.set(v, Math.min(low.get(v), low.get(w)));
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v), index.get(w)));
        }
      }
      if (low.get(v) === index.get(v)) {
        const comp = [];
        let w;
        do {
          w = stack.pop();
          onStack.delete(w);
          comp.push(w);
        } while (w !== v);
        if (comp.length > 1 || deps.get(v).includes(v)) {
          for (const x of comp) circular.add(x);
        }
      }
    };
    for (const f of formulas) if (!index.has(f)) visit(f);
  }

  const fin = (x) => (Number.isFinite(x) ? x : err('#NUM!'));

  function cellValue(c, r) {
    const x = at.get(keyOf(c, r));
    if (x === undefined) return null;
    if (!x.formula) return x.value;
    if (circular.has(x)) return err('#CIRC!');
    if (x.value === undefined) {
      const v = ev(x.ast);
      x.value = v === null ? 0 : v;
    }
    return x.value;
  }

  // Coercions, exactly the spec's three.
  const NUM_TEXT_RE = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;
  function toNum(v) {
    if (typeof v === 'number') return v;
    if (v === null) return 0;
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const m = NUM_TEXT_RE.exec(v);
    if (m === null) return err('#VALUE!');
    return m[2] === '%' ? Number(m[1]) / 100 : Number(m[1]);
  }
  function numText(n) {
    if (n === 0) return '0';
    return String(Number(n.toPrecision(15)));
  }
  function toText(v) {
    if (typeof v === 'string') return v;
    if (v === null) return '';
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    return numText(v);
  }
  function toBool(v) {
    if (typeof v === 'boolean') return v;
    if (isErr(v)) return v;
    if (v === null) return false;
    if (typeof v === 'number') return v !== 0;
    const u = v.toUpperCase();
    if (u === 'TRUE') return true;
    if (u === 'FALSE') return false;
    return err('#VALUE!');
  }

  // Comparison order: a blank takes the other side's type; then
  // number < text < boolean, text case-folded.
  const rankOf = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  function compareOrder(a, b) {
    if (a === null || b === null) {
      if (a === null && b === null) return 0;
      if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
      else b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
    }
    const ra = rankOf(a);
    const rb = rankOf(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 1) {
      const la = a.toLowerCase();
      const lb = b.toLowerCase();
      return la < lb ? -1 : la > lb ? 1 : 0;
    }
    const x = Number(a);
    const y = Number(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  const sameType = (a, b) =>
    a !== null && b !== null && !isErr(a) && !isErr(b) && rankOf(a) === rankOf(b);

  const rectOf = (node) =>
    node.k === 'range'
      ? node
      : node.k === 'ref'
        ? { c1: node.c, r1: node.r, c2: node.c, r2: node.r }
        : null;
  function cellsOf(q) {
    const out = [];
    for (let r = q.r1; r <= q.r2; r++) {
      for (let c = q.c1; c <= q.c2; c++) out.push(cellValue(c, r));
    }
    return out;
  }

  // The numbers SUM, AVERAGE, MIN and MAX read: from a reference, the
  // numbers among its cells (its first error is the value); a value
  // argument coerced to number.
  function numbersOf(args) {
    const out = [];
    for (const a of args) {
      const q = rectOf(a);
      if (q !== null) {
        for (const v of cellsOf(q)) {
          if (isErr(v)) return v;
          if (typeof v === 'number') out.push(v);
        }
      } else {
        const v = toNum(ev(a));
        if (isErr(v)) return v;
        out.push(v);
      }
    }
    return out;
  }

  // The lookup MATCH and VLOOKUP share: cells blank, errors or of
  // another type are skipped; the rest compare as comparisons do.
  function lookupIn(v, list, t) {
    let found = -1;
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (!sameType(x, v)) continue;
      const o = compareOrder(x, v);
      if (t === 0) {
        if (o === 0) return k;
      } else if (t === 1 ? o <= 0 : o >= 0) found = k;
      else break;
    }
    return found;
  }

  const whole = (v) => (isErr(v) ? v : Math.trunc(v));
  const argc = (args, lo, hi) => args.length >= lo && args.length <= hi;

  function sumAll(args) {
    const xs = numbersOf(args);
    if (isErr(xs)) return xs;
    let s = 0;
    for (const x of xs) s += x;
    return s;
  }

  const FUNCTIONS = {
    SUM: (args) => {
      const s = sumAll(args);
      return isErr(s) ? s : fin(s);
    },
    AVERAGE: (args) => {
      const xs = numbersOf(args);
      if (isErr(xs)) return xs;
      if (xs.length === 0) return err('#DIV/0!');
      let s = 0;
      for (const x of xs) s += x;
      return fin(s / xs.length);
    },
    MIN: (args) => {
      const xs = numbersOf(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x < m) m = x;
      return m;
    },
    MAX: (args) => {
      const xs = numbersOf(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x > m) m = x;
      return m;
    },
    COUNT: (args) => {
      let n = 0;
      for (const a of args) {
        const q = rectOf(a);
        if (q !== null) {
          for (const v of cellsOf(q)) if (typeof v === 'number') n++;
          continue;
        }
        const v = ev(a);
        if (typeof v === 'number') n++;
        else if (typeof v === 'boolean') n++;
        else if (typeof v === 'string' && !isErr(toNum(v))) n++;
      }
      return n;
    },
    IF: (args) => {
      if (!argc(args, 2, 3)) return err('#VALUE!');
      const c = toBool(ev(args[0]));
      if (isErr(c)) return c;
      if (c) return ev(args[1]);
      return args.length === 3 ? ev(args[2]) : false;
    },
    VLOOKUP: (args) => {
      if (!argc(args, 3, 4)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = rectOf(args[1]);
      if (q === null) return err('#VALUE!');
      const col = whole(toNum(ev(args[2])));
      if (isErr(col)) return col;
      const approx = args.length === 4 ? toBool(ev(args[3])) : true;
      if (isErr(approx)) return approx;
      if (col < 1) return err('#VALUE!');
      if (col > q.c2 - q.c1 + 1) return err('#REF!');
      const keys = cellsOf({ c1: q.c1, r1: q.r1, c2: q.c1, r2: q.r2 });
      const k = lookupIn(v, keys, approx ? 1 : 0);
      if (k < 0) return err('#N/A');
      return cellValue(q.c1 + col - 1, q.r1 + k);
    },
    INDEX: (args) => {
      if (!argc(args, 2, 3)) return err('#VALUE!');
      const q = rectOf(args[0]);
      if (q === null) return err('#VALUE!');
      let row = whole(toNum(ev(args[1])));
      if (isErr(row)) return row;
      let col = 1;
      if (args.length === 3) {
        col = whole(toNum(ev(args[2])));
        if (isErr(col)) return col;
      } else if (q.r1 === q.r2 && q.c2 > q.c1) {
        col = row;
        row = 1;
      }
      if (row < 1 || col < 1) return err('#VALUE!');
      if (row > q.r2 - q.r1 + 1 || col > q.c2 - q.c1 + 1) return err('#REF!');
      return cellValue(q.c1 + col - 1, q.r1 + row - 1);
    },
    MATCH: (args) => {
      if (!argc(args, 2, 3)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = rectOf(args[1]);
      if (q === null) return err('#VALUE!');
      let t = 1;
      if (args.length === 3) {
        t = whole(toNum(ev(args[2])));
        if (isErr(t)) return t;
        t = Math.sign(t);
      }
      if (q.r1 !== q.r2 && q.c1 !== q.c2) return err('#N/A');
      const k = lookupIn(v, cellsOf(q), t);
      return k < 0 ? err('#N/A') : k + 1;
    },
    CONCAT: (args) => {
      let s = '';
      for (const a of args) {
        const q = rectOf(a);
        for (const v of q !== null ? cellsOf(q) : [ev(a)]) {
          const t = toText(v);
          if (isErr(t)) return t;
          s += t;
        }
      }
      return s;
    },
    LEFT: (args) => sideOf(args, true),
    RIGHT: (args) => sideOf(args, false),
    LEN: (args) => {
      if (!argc(args, 1, 1)) return err('#VALUE!');
      const t = toText(ev(args[0]));
      return isErr(t) ? t : t.length;
    },
    DATE: (args) => {
      if (!argc(args, 3, 3)) return err('#VALUE!');
      const p = [];
      for (const a of args) {
        const x = whole(toNum(ev(a)));
        if (isErr(x)) return x;
        p.push(x);
      }
      const [y, m, d] = p;
      if (y < 1900 || y > 9999) return err('#NUM!');
      const months = y * 12 + (m - 1);
      const yy = Math.floor(months / 12);
      const serial = daysFromCivil(yy, months - yy * 12 + 1, 1) + (d - 1) - EPOCH;
      if (serial < SERIAL_MIN || serial > SERIAL_MAX) return err('#NUM!');
      return serial;
    },
    YEAR: (args) => datePart(args, 0),
    MONTH: (args) => datePart(args, 1),
    DAY: (args) => datePart(args, 2),
  };

  function sideOf(args, left) {
    if (!argc(args, 1, 2)) return err('#VALUE!');
    const t = toText(ev(args[0]));
    if (isErr(t)) return t;
    const n = args.length === 2 ? whole(toNum(ev(args[1]))) : 1;
    if (isErr(n)) return n;
    if (n < 0) return err('#VALUE!');
    return left ? t.slice(0, n) : n === 0 ? '' : t.slice(-n);
  }

  function datePart(args, k) {
    if (!argc(args, 1, 1)) return err('#VALUE!');
    let n = toNum(ev(args[0]));
    if (isErr(n)) return n;
    n = Math.floor(n);
    if (n < SERIAL_MIN || n > SERIAL_MAX) return err('#NUM!');
    return civilFromDays(n + EPOCH)[k];
  }

  // A tree's value in a value context (a range there is #VALUE!).
  function ev(node) {
    switch (node.k) {
      case 'lit':
        return node.v;
      case 'ref':
        return cellValue(node.c, node.r);
      case 'range':
        return err('#VALUE!');
      case 'name':
        return err('#NAME?');
      case 'un': {
        const v = ev(node.a);
        if (node.op === '+') return v;
        const x = toNum(v);
        return isErr(x) ? x : x === 0 ? 0 : -x;
      }
      case 'pct': {
        const x = toNum(ev(node.a));
        return isErr(x) ? x : x / 100;
      }
      case 'call': {
        const f = Object.hasOwn(FUNCTIONS, node.name) ? FUNCTIONS[node.name] : undefined;
        return f === undefined ? err('#NAME?') : f(node.args);
      }
      case 'bin':
        return binaryOf(node.op, ev(node.a), ev(node.b));
    }
    throw new Error('unknown node kind ' + node.k);
  }

  function binaryOf(op, a, b) {
    if (op === '&') {
      const s = toText(a);
      if (isErr(s)) return s;
      const t = toText(b);
      return isErr(t) ? t : s + t;
    }
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      const o = compareOrder(a, b);
      return op === '=' ? o === 0
        : op === '<>' ? o !== 0
        : op === '<' ? o < 0
        : op === '>' ? o > 0
        : op === '<=' ? o <= 0
        : o >= 0;
    }
    const x = toNum(a);
    if (isErr(x)) return x;
    const y = toNum(b);
    if (isErr(y)) return y;
    if (op === '+') return fin(x + y);
    if (op === '-') return fin(x - y);
    if (op === '*') return fin(x * y);
    if (op === '/') return y === 0 ? err('#DIV/0!') : fin(x / y);
    // op === '^'
    if (x === 0 && y === 0) return err('#NUM!');
    if (x === 0 && y < 0) return err('#DIV/0!');
    const p = Math.pow(x, y);
    return Number.isNaN(p) ? err('#NUM!') : fin(p);
  }

  return { cellValue };
}

// ------------------------------------------------------------------
// Answers: a number in JavaScript's shortest form, text as a JSON
// string, TRUE, FALSE or an error code; a blank answers 0.

function formatValue(v) {
  if (isErr(v)) return v.e;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null) return '0';
  return String(v === 0 ? 0 : v);
}

function evaluateWorkbook(text) {
  const cells = parseWorkbook(text);
  const sheet = makeEvaluator(cells);
  const out = [];
  for (const cell of cells) {
    if (!cell.content.startsWith('=')) continue;
    out.push(cell.ref + '\t' + formatValue(sheet.cellValue(cell.c, cell.r)));
  }
  return out.join('\n') + '\n';
}

function main() {
  for (const id of readdirSync(INPUT).sort()) {
    const text = readFileSync(join(INPUT, id, 'workbook.txt'), 'utf8');
    mkdirSync(join(OUTPUT, id), { recursive: true });
    writeFileSync(join(OUTPUT, id, 'values.txt'), evaluateWorkbook(text));
  }
}

main();

// ============================================================================
// CONV-SYMBOLIC.JS — Dedução simbólica da convolução contínua, região a região
// ----------------------------------------------------------------------------
// O caderno da convolução precisa escrever a conta inteira, como no quadro:
// limites da sobreposição, produto no integrando, primitiva, avaliação nos
// limites e simplificação. Para isso cada sinal é descrito por trechos
//
//     f(τ) = P(τ) · e^{λτ}   em  a < τ < b      (P polinômio de grau ≤ 3)
//
// obtidos da própria função do sinal (pontos de quebra na grade de 0,05 já
// usada por detectSupportAndRegions, coeficientes ajustados e conferidos em
// dezenas de pontos). Com os trechos, a integral de cada região sai fechada:
// produtos de t^i τ^j e^{at} e^{bτ}, integrados em τ e avaliados nos limites.
// Cada região é conferida contra a integral numérica (conv); se não bater,
// ou se o sinal não cabe nesse formato (seno, delta...), o caderno volta para
// a dedução numérica. Sem DOM: testável com node --test.
// ============================================================================

import { compileSignalExpr, latexToExpr } from './math-engine.js';

// ---- Números ----------------------------------------------------------------

/** p/q com q ≤ maxQ quando v é (numericamente) racional; senão null. */
export function toRational(v, maxQ = 48) {
  if (!Number.isFinite(v)) return null;
  for (let q = 1; q <= maxQ; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v - p / q) <= 1e-9 * Math.max(1, Math.abs(v))) return { p, q };
  }
  return null;
}

/** Arredonda para o racional exato mais próximo (elimina 0.33333333333331). */
function snap(v) {
  if (Math.abs(v) < 1e-11) return 0;
  const r = toRational(v);
  return r ? r.p / r.q : v;
}

/** Número curto para o caderno: até `d` casas, sem zeros à direita, ±∞. */
export function fmtNum(v, d = 2) {
  if (v === Infinity) return '+\\infty';
  if (v === -Infinity) return '-\\infty';
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return r === 0 ? '0' : String(r);
}

/** Valor absoluto como fração LaTeX (\frac{1}{3}) ou decimal curto. */
function fmtAbs(v) {
  const abs = Math.abs(v);
  const r = toRational(abs);
  if (r) return r.q === 1 ? String(r.p) : `\\frac{${r.p}}{${r.q}}`;
  return fmtNum(abs, 4);
}

/** Tira um par de parênteses que envolve a expressão inteira: "(t-τ)" → "t-τ". */
function stripOuter(s) {
  if (!s.startsWith('(') || !s.endsWith(')')) return s;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    if (depth === 0 && i < s.length - 1) return s;
  }
  return s.slice(1, -1);
}

/**
 * Monômio sem sinal: coeficiente |c|, parte polinomial `pv` (t², tτ...) e
 * cauda exponencial. Frações ficam no estilo do livro: \frac{2t}{3}, \frac{t^2}{2}.
 * `dot` separa coeficiente e valor numérico substituído (2·1.3).
 */
function monomial(abs, pv = '', tail = '', dot = false) {
  const r = toRational(abs);
  const sep = dot && pv ? '\\cdot ' : '';
  const tailSep = pv && tail ? (dot ? '\\,' : ' ') : '';
  if (r && r.q !== 1) {
    const top = pv ? (r.p === 1 ? stripOuter(pv) : `${r.p}${sep}${pv}`) : String(r.p);
    return `\\frac{${top}}{${r.q}}${tailSep}${tail}`;
  }
  const cs = r ? String(r.p) : fmtNum(abs, 4);
  if (cs === '1' && (pv || tail)) return `${pv}${tailSep}${tail}`;
  return `${cs}${pv ? sep + pv : ''}${tailSep}${tail}`;
}

/** Junta monômios com sinal: [{ neg, body }] → "a - b + c". */
function joinSigned(items) {
  if (!items.length) return '0';
  return items.map((it, i) => (i === 0 ? (it.neg ? '-' : '') + it.body : (it.neg ? ' - ' : ' + ') + it.body)).join('');
}

/** Expoente de e para coef·arg (arg em LaTeX: '\\tau', 't', '(t-\\tau)'). '' quando coef = 0. */
function expArg(coef, arg) {
  if (coef === 0) return '';
  if (coef === 1) return stripOuter(arg);
  if (coef === -1) return `-${arg}`;
  const r = toRational(Math.abs(coef));
  const sign = coef < 0 ? '-' : '';
  if (r && r.q === 1) return `${sign}${r.p}${arg}`;
  if (r) return `${sign}\\frac{${r.p === 1 ? stripOuter(arg) : r.p + arg}}{${r.q}}`;
  return `${sign}${fmtNum(Math.abs(coef), 4)}${arg}`;
}

/** Expoente de a·t + e0 (forma do livro: -(t-3) quando a = -1). */
function expT(a, e0) {
  if (a === 0 && e0 === 0) return '';
  if (a === 0) return (e0 < 0 ? '-' : '') + fmtAbs(e0);
  if (e0 === 0) return expArg(a, 't');
  if (a === 1 || a === -1) {
    const s = -e0 / a; // a(t - s)
    return expArg(a, `(t${s > 0 ? '-' : '+'}${fmtAbs(s)})`);
  }
  return `${expArg(a, 't')}${e0 > 0 ? '+' : '-'}${fmtAbs(e0)}`;
}

// ---- Termos -----------------------------------------------------------------
// Bivariado (t, τ): { c, i, j, a, b, k }  =  c · t^i · τ^j · e^{a t} · e^{b τ + k}
// Só em t:          { c, i, a, e0 }    =  c · t^i · e^{a t + e0}

const binom = (n, k) => {
  let r = 1;
  for (let m = 1; m <= k; m++) r = (r * (n - k + m)) / m;
  return r;
};

function combine(terms, keyOf) {
  const map = new Map();
  terms.forEach((tm) => {
    const k = keyOf(tm);
    const prev = map.get(k);
    if (prev) prev.c += tm.c;
    else map.set(k, { ...tm });
  });
  return [...map.values()].map((tm) => ({ ...tm, c: snap(tm.c) })).filter((tm) => Math.abs(tm.c) > 1e-12);
}
const keyBiv = (tm) => `${tm.i}|${tm.j}|${tm.a.toFixed(9)}|${tm.b.toFixed(9)}|${tm.k.toFixed(9)}`;
const keyT = (tm) => `${tm.i}|${tm.a.toFixed(9)}|${tm.e0.toFixed(9)}`;

/** Trecho fixo f(τ) como termos bivariados. */
function fixedTerms(piece) {
  const k = snap(-piece.lam * (piece.shift || 0));
  return piece.poly.map((c, j) => ({ c, i: 0, j, a: 0, b: piece.lam, k })).filter((tm) => tm.c !== 0);
}

/** Trecho móvel g(t-τ) = Σ q_k (t-τ)^k e^{μ(t-τ-s)} expandido em t e τ. */
function movingTerms(piece) {
  const out = [];
  const kc = snap(-piece.lam * (piece.shift || 0));
  piece.poly.forEach((q, k) => {
    if (q === 0) return;
    for (let m = 0; m <= k; m++) {
      out.push({ c: q * binom(k, m) * (m % 2 ? -1 : 1), i: k - m, j: m, a: piece.lam, b: -piece.lam, k: kc });
    }
  });
  return combine(out, keyBiv);
}

function multiply(A, B) {
  const out = [];
  A.forEach((p) => B.forEach((q) => out.push({ c: p.c * q.c, i: p.i + q.i, j: p.j + q.j, a: snap(p.a + q.a), b: snap(p.b + q.b), k: snap(p.k + q.k) })));
  return combine(out, keyBiv);
}

/** Primitiva em τ: ∫τ^j dτ = τ^{j+1}/(j+1); ∫τ^j e^{bτ} dτ por partes. */
function antiderivative(terms) {
  const out = [];
  terms.forEach((tm) => {
    if (tm.b === 0) {
      out.push({ ...tm, c: tm.c / (tm.j + 1), j: tm.j + 1 });
      return;
    }
    // ∫ τ^j e^{bτ} dτ = e^{bτ} Σ_{m=0}^{j} (-1)^m j!/(j-m)! τ^{j-m} / b^{m+1}
    let fall = 1;
    for (let m = 0; m <= tm.j; m++) {
      if (m > 0) fall *= tm.j - m + 1;
      out.push({ ...tm, c: (tm.c * (m % 2 ? -1 : 1) * fall) / tm.b ** (m + 1), j: tm.j - m });
    }
  });
  return combine(out, keyBiv);
}

/**
 * Substitui τ = α + β t (limite finito) e devolve termos só em t.
 * Limite infinito: o termo precisa sumir (e^{bτ} decaindo); senão diverge → null.
 */
function substitute(terms, lim) {
  if (lim.inf) {
    for (const tm of terms) {
      const vanishes = lim.inf > 0 ? tm.b < 0 : tm.b > 0;
      if (!vanishes) return null;
    }
    return [];
  }
  const out = [];
  terms.forEach((tm) => {
    for (let r = 0; r <= tm.j; r++) {
      if (lim.beta === 0 && r > 0) break;
      const coef = tm.c * binom(tm.j, r) * lim.alpha ** (tm.j - r) * lim.beta ** r;
      out.push({ c: coef, i: tm.i + r, a: snap(tm.a + tm.b * lim.beta), e0: snap(tm.b * lim.alpha + tm.k) });
    }
  });
  return combine(out, keyT);
}

const addT = (A, B, sign = 1) => combine([...A, ...B.map((tm) => ({ ...tm, c: sign * tm.c }))], keyT);

/** Valor numérico de termos em t. */
export function evalT(terms, t) {
  return terms.reduce((acc, tm) => acc + tm.c * t ** tm.i * Math.exp(tm.a * t + tm.e0), 0);
}

// ---- Formatação -------------------------------------------------------------

/** Potência de uma "variável" já em LaTeX: x, x^{2}; parênteses quando composta. */
function powOf(base, n) {
  if (n === 0) return '';
  if (n === 1) return base;
  const simple = /^[a-z]$|^\\tau$|^[\d.]+$/.test(base);
  return `${simple ? base : (base.startsWith('(') ? base : `(${base})`)}^{${n}}`;
}

/** Envolve um número/expressão negativa ou composta para entrar num produto ou potência. */
function wrapArg(s) {
  if (/^[a-z]$|^\\tau$/.test(s)) return s;
  if (s.startsWith('(') && stripOuter(s) !== s) return s;
  return /^[\d.]+$/.test(s) ? s : `(${s})`;
}

/**
 * Termos em t como LaTeX. Com `tVal` numérico, escreve a substituição t → valor
 * (ex.: 1 - e^{-1.3}). Ordem do livro: parte polinomial, depois exponenciais.
 */
export function latexT(terms, tVal = null) {
  if (!terms.length) return '0';
  const numeric = tVal !== null;
  const tStr = numeric ? wrapArg(fmtNum(tVal)) : 't';
  const groups = new Map();
  terms.forEach((tm) => {
    const k = `${tm.a.toFixed(9)}|${tm.e0.toFixed(9)}`;
    if (!groups.has(k)) groups.set(k, { a: tm.a, e0: tm.e0, terms: [] });
    groups.get(k).terms.push(tm);
  });
  const ordered = [...groups.values()].sort((g1, g2) => {
    const pure1 = g1.a === 0 && g1.e0 === 0 ? 1 : 0;
    const pure2 = g2.a === 0 && g2.e0 === 0 ? 1 : 0;
    if (pure1 !== pure2) return pure2 - pure1;
    if (g1.a !== g2.a) return g2.a - g1.a;
    return g2.e0 - g1.e0;
  });
  const items = [];
  ordered.forEach((g) => {
    const poly = g.terms.sort((p, q) => q.i - p.i);
    let E = '';
    if (numeric) {
      const v = g.a * tVal + g.e0;
      E = Math.abs(v) < 1e-12 ? '' : `e^{${fmtNum(v, 3)}}`;
    } else {
      const ex = expT(g.a, g.e0);
      E = ex ? `e^{${ex}}` : '';
    }
    const mono = (tm, tail) => ({ neg: tm.c < 0, body: monomial(Math.abs(tm.c), powOf(tStr, tm.i), tail, numeric) });
    if (!E) poly.forEach((tm) => items.push(mono(tm, '')));
    else if (poly.length === 1) items.push(mono(poly[0], E));
    else {
      const neg = poly[0].c < 0;
      const inner = joinSigned(poly.map((tm) => mono(neg ? { ...tm, c: -tm.c } : tm, '')));
      items.push({ neg, body: `\\left(${inner}\\right)${E}` });
    }
  });
  return joinSigned(items);
}

/**
 * Termos bivariados como LaTeX, com τ trocado por `tauStr` (para escrever F(t-3)).
 * Ordem: exponenciais de τ, depois potências de τ decrescentes.
 */
export function latexBiv(terms, tauStr = '\\tau') {
  if (!terms.length) return '0';
  const sorted = [...terms].sort((p, q) => (p.b !== q.b ? q.b - p.b : (p.a !== q.a ? q.a - p.a : (p.j - q.j) || (q.i - p.i))));
  const tauBase = wrapArg(tauStr);
  return joinSigned(sorted.map((tm) => {
    const tPart = powOf('t', tm.i);
    const tauPart = powOf(tauBase, tm.j);
    const glue = tPart && tauPart && tauBase !== '\\tau' && !tauPart.startsWith('(') ? '\\cdot ' : '';
    const pv = `${tPart}${glue}${tauPart}`;
    const ea = tm.a !== 0 ? `e^{${expArg(tm.a, 't')}}` : '';
    let eb = '';
    if (tm.b !== 0 && tm.k !== 0) {
      const sh = -tm.k / tm.b; // b(τ - sh)
      eb = `e^{${expArg(tm.b, `(${stripOuter(tauBase)}${sh > 0 ? '-' : '+'}${fmtAbs(sh)})`)}}`;
    } else if (tm.b !== 0) eb = `e^{${expArg(tm.b, tauBase)}}`;
    else if (tm.k !== 0) eb = `e^{${tm.k < 0 ? '-' : ''}${fmtAbs(tm.k)}}`;
    return { neg: tm.c < 0, body: monomial(Math.abs(tm.c), pv, `${ea}${eb}`) };
  }));
}

/** Trecho P(arg)·e^{λ·arg} escrito com o argumento dado ('\\tau', '(t-\\tau)', '(-\\tau)'). */
export function latexPiece(piece, arg = '\\tau') {
  const items = [];
  const sh = piece.shift || 0;
  const eArg = sh ? `(${stripOuter(arg)}${sh > 0 ? '-' : '+'}${fmtAbs(sh)})` : arg;
  const E = piece.lam !== 0 ? `e^{${expArg(piece.lam, eArg)}}` : '';
  const polyTerms = piece.poly.map((c, k) => ({ c, k })).filter((p) => p.c !== 0).reverse();
  if (polyTerms.length === 1) {
    const p = polyTerms[0];
    return joinSigned([{ neg: p.c < 0, body: monomial(Math.abs(p.c), powOf(arg, p.k), E) }]);
  }
  polyTerms.forEach((p) => items.push({ neg: p.c < 0, body: monomial(Math.abs(p.c), powOf(arg, p.k), '') }));
  const inner = joinSigned(items);
  return E ? `\\left(${inner}\\right)${E}` : inner;
}

/** Trecho refletido: g(-τ) como trecho em τ (coeficientes (-1)^k, λ → -λ, intervalo espelhado). */
export function reflectPiece(piece) {
  return {
    a: -piece.b || 0, // "|| 0" evita -0
    b: -piece.a || 0,
    poly: piece.poly.map((c, k) => snap(k % 2 ? -c : c)),
    lam: snap(-piece.lam),
    shift: snap(-(piece.shift || 0))
  };
}

/** Limite α + βt (ou ±∞) em LaTeX; `paren` envolve "t-3" e números negativos. */
export function latexLimit(lim, paren = false) {
  if (lim.inf) return lim.inf > 0 ? '+\\infty' : '-\\infty';
  if (lim.beta === 0) {
    const s = fmtNum(lim.alpha);
    return paren && lim.alpha < 0 ? `(${s})` : s;
  }
  if (lim.alpha === 0) return 't';
  const s = `t${lim.alpha > 0 ? '+' : '-'}${fmtNum(Math.abs(lim.alpha))}`;
  return paren ? `(${s})` : s;
}

export const limitValue = (lim, t) => (lim.inf ? lim.inf * Infinity : lim.alpha + lim.beta * t);

/** Intervalo de τ do trecho ("0 < τ < 3", "τ > 0"). */
export function latexInterval(a, b, v = '\\tau') {
  if (!Number.isFinite(a) && !Number.isFinite(b)) return `${v} \\in \\mathbb{R}`;
  if (!Number.isFinite(a)) return `${v} < ${fmtNum(b)}`;
  if (!Number.isFinite(b)) return `${v} > ${fmtNum(a)}`;
  return `${fmtNum(a)} < ${v} < ${fmtNum(b)}`;
}

/** Faixa de t de uma região. */
export function latexRange(lo, hi) {
  if (!Number.isFinite(lo) && !Number.isFinite(hi)) return 't \\in \\mathbb{R}';
  if (!Number.isFinite(lo)) return `t < ${fmtNum(hi)}`;
  if (!Number.isFinite(hi)) return `t \\ge ${fmtNum(lo)}`;
  return `${fmtNum(lo)} \\le t < ${fmtNum(hi)}`;
}

// ---- Trechos de um sinal ----------------------------------------------------

const SCAN = 15;     // pontos de quebra procurados em [-15, 15]
const GRID = 0.05;   // mesma grade de detectSupportAndRegions
const REACH = 20;    // trechos infinitos são conferidos até 20 unidades além da última quebra

/** Conteúdo dos parênteses que abrem em `open` (índice logo após o "("). */
function balancedInner(s, open) {
  let depth = 1;
  let k = open;
  while (k < s.length && depth > 0) {
    if (s[k] === '(') depth++;
    else if (s[k] === ')') depth--;
    k++;
  }
  return depth === 0 ? { inner: s.slice(open, k - 1), end: k } : null;
}

/** Argumento linear α + βτ de uma chamada: { slope, at0 } ou null. */
function linearArg(E) {
  const f = compileSignalExpr(E);
  const s1 = f(1) - f(0);
  const s2 = f(2) - f(1);
  return Number.isFinite(s1) && Math.abs(s1 - s2) < 1e-9 ? { slope: s1, at0: f(0) } : null;
}

/**
 * Pistas tiradas da expressão: coeficientes λ de e^(...) / exp(...) e os pontos
 * onde u, r, rect, tri, sgn e abs mudam de fórmula (ex.: u(t-3) → τ = 3).
 */
function exprHints(expr) {
  let s = String(expr || '');
  if (s.includes('\\') || s.includes('{')) s = latexToExpr(s);
  const lambdas = [];
  const breaks = [];
  ['e^(', 'exp('].forEach((prefix) => {
    let idx = 0;
    while ((idx = s.indexOf(prefix, idx)) !== -1) {
      const g = balancedInner(s, idx + prefix.length);
      if (!g) break;
      const lin = linearArg(g.inner);
      if (lin) lambdas.push(snap(lin.slope));
      idx = g.end;
    }
  });
  const re = /e\^([a-zA-Z0-9_.+-]+)/g;
  let m;
  while ((m = re.exec(s))) {
    const lin = linearArg(m[1]);
    if (lin) lambdas.push(snap(lin.slope));
  }
  const levels = { u: [0], r: [0], sign: [0], sgn: [0], abs: [0], rect: [-0.5, 0.5], tri: [-1, 0, 1] };
  const call = /(?<![A-Za-z_])(u|r|rect|tri|sign|sgn|abs)\(/g;
  while ((m = call.exec(s))) {
    const g = balancedInner(s, m.index + m[0].length);
    if (!g) continue;
    const lin = linearArg(g.inner);
    if (lin && lin.slope !== 0) levels[m[1]].forEach((v) => breaks.push(snap((v - lin.at0) / lin.slope)));
  }
  return { lambdas, breaks };
}

/** Pontos da grade onde o sinal salta ou dobra (derivada descontínua). */
function findBreakpoints(fn) {
  const pts = [];
  const h = 1e-5;
  for (let k = -SCAN / GRID; k <= SCAN / GRID; k++) {
    const g = Math.round(k) * GRID;
    const fl = fn(g - 1e-7);
    const fr = fn(g + 1e-7);
    const scale = 1 + Math.abs(fl) + Math.abs(fr);
    if (Math.abs(fr - fl) > 1e-5 * scale) {
      pts.push(snap(g));
      continue;
    }
    const dr = (fn(g + 2 * h) - fn(g + h)) / h;
    const dl = (fn(g - h) - fn(g - 2 * h)) / h;
    if (Math.abs(dr - dl) > 1e-3 * (scale + Math.abs(dr) + Math.abs(dl))) pts.push(snap(g));
  }
  return pts;
}

/** Resolve o sistema linear pequeno A x = y (eliminação de Gauss com pivô). */
function solve(A, y) {
  const n = y.length;
  const M = A.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) return null;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Ajusta P(τ) de grau `deg` a g em [lo, hi] e devolve os coeficientes globais de P. */
function fitPoly(g, lo, hi, deg) {
  const m = (lo + hi) / 2;
  const w = (hi - lo) / 2;
  const us = Array.from({ length: deg + 1 }, (_, k) => 0.9 * Math.cos((Math.PI * (k + 0.5)) / (deg + 1)));
  const d = solve(us.map((u) => Array.from({ length: deg + 1 }, (_, k) => u ** k)), us.map((u) => g(m + w * u)));
  if (!d) return null;
  // P(τ) = Σ d_k ((τ - m)/w)^k
  const coef = new Array(deg + 1).fill(0);
  d.forEach((dk, k) => {
    for (let r = 0; r <= k; r++) coef[r] += (dk * binom(k, r) * (-m) ** (k - r)) / w ** k;
  });
  return coef;
}

const evalPiece = (piece, tau) => piece.poly.reduce((acc, c, k) => acc + c * tau ** k, 0) * Math.exp(piece.lam * (tau - (piece.shift || 0)));

function verifies(fn, piece, lo, hi) {
  for (let k = 0; k < 24; k++) {
    const tau = lo + ((k + 0.37) / 24) * (hi - lo);
    const f = fn(tau);
    if (Math.abs(evalPiece(piece, tau) - f) > 1e-9 * (1 + Math.abs(f))) return false;
  }
  return true;
}

/** Ajusta um trecho a fn em (a, b); null se nenhum P(τ)e^{λ(τ-s)} de grau ≤ 3 serve. */
function fitSegment(fn, a, b, lambdas) {
  const lo = Number.isFinite(a) ? a : (Number.isFinite(b) ? b - 6 : -3);
  const hi = Number.isFinite(b) ? b : lo + 6;
  const vLo = Number.isFinite(a) ? a : (Number.isFinite(b) ? b - REACH : -REACH);
  const vHi = Number.isFinite(b) ? b : (Number.isFinite(a) ? a + REACH : REACH);

  let isZero = true;
  for (let k = 0; k < 24 && isZero; k++) {
    if (Math.abs(fn(vLo + ((k + 0.37) / 24) * (vHi - vLo))) > 1e-12) isZero = false;
  }
  if (isZero) return { zero: true };

  // λ estimado pela razão f(m+δ)/f(m) (exato para exponenciais puras)
  const cands = [0, ...lambdas];
  const mid = (lo + hi) / 2;
  const f0 = fn(mid);
  const f1 = fn(mid + 0.01);
  if (f0 !== 0 && f1 / f0 > 0) {
    const est = Math.round((Math.log(f1 / f0) / 0.01) * 12) / 12;
    cands.push(est);
  }
  const uniq = cands.filter((v, i, arr) => arr.findIndex((u) => Math.abs(u - v) < 1e-9) === i);

  for (let deg = 0; deg <= 3; deg++) {
    for (const lam of uniq) {
      const raw = fitPoly((tau) => fn(tau) * Math.exp(-lam * tau), lo, hi, deg);
      if (!raw) continue;
      const snapped = { a, b, poly: raw.map(snap), lam, shift: 0 };
      while (snapped.poly.length > 1 && snapped.poly[snapped.poly.length - 1] === 0) snapped.poly.pop();
      // e^{-(τ-3)}: coeficiente e^{3} vira deslocamento no expoente, como no livro
      if (lam !== 0 && snapped.poly.some((c) => !toRational(c))) {
        for (const sh of [a, b].filter(Number.isFinite)) {
          const moved = { a, b, poly: snapped.poly.map((c) => snap(c * Math.exp(lam * sh))), lam, shift: sh };
          if (moved.poly.every((c) => toRational(c)) && verifies(fn, moved, vLo, vHi)) return moved;
        }
      }
      if (verifies(fn, snapped, vLo, vHi)) return snapped;
      const plain = { a, b, poly: raw, lam, shift: 0 };
      if (verifies(fn, plain, vLo, vHi)) return plain;
    }
  }
  return null;
}

const samePiece = (p, q) => Math.abs(p.lam - q.lam) < 1e-12 && (p.shift || 0) === (q.shift || 0) && p.poly.length === q.poly.length
  && p.poly.every((c, k) => Math.abs(c - q.poly[k]) <= 1e-12 * (1 + Math.abs(c)));

const pieceCache = new WeakMap();

/**
 * Trechos não nulos de um sinal: [{ a, b, poly: [c0, c1, ...], lam, shift }] em
 * ordem, com f(τ) = (c0 + c1 τ + ...) e^{lam (τ - shift)} em a < τ < b.
 * null quando o sinal não é polinômio×exponencial por partes (ou tem delta).
 */
export function fitSignalPieces(fn, expr = '') {
  if (typeof fn !== 'function') return null;
  if (pieceCache.has(fn)) return pieceCache.get(fn);
  let result = null;
  if (!/delta|sin|cos|sinc/.test(String(expr))) {
    const { lambdas, breaks } = exprHints(expr);
    const bps = [...findBreakpoints(fn), ...breaks.filter(Number.isFinite)].sort((p, q) => p - q)
      .filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-9);
    const edges = [-Infinity, ...bps, Infinity];
    const pieces = [];
    let ok = true;
    for (let s = 0; s < edges.length - 1 && ok; s++) {
      const fit = fitSegment(fn, edges[s], edges[s + 1], lambdas);
      if (!fit) ok = false;
      else if (!fit.zero) {
        const prev = pieces[pieces.length - 1];
        if (prev && prev.b === fit.a && samePiece(prev, fit)) prev.b = fit.b;
        else pieces.push(fit);
      }
    }
    result = ok ? pieces : null;
  }
  pieceCache.set(fn, result);
  return result;
}

// ---- Convolução por regiões --------------------------------------------------

/**
 * Pedaços da integral numa região: para cada par (trecho fixo i, trecho móvel j)
 * com sobreposição, τ ∈ [max(a_i, t - d_j), min(b_i, t - c_j)], escolhendo o
 * lado que vence no ponto de amostra da região (dentro dela a escolha não muda).
 */
function regionParts(fixed, moving, tStar) {
  const parts = [];
  fixed.forEach((fp, fi) => {
    moving.forEach((mp, mi) => {
      const lowV = Math.max(fp.a, tStar - mp.b);
      const highV = Math.min(fp.b, tStar - mp.a);
      if (!(highV - lowV > 1e-9)) return;
      const lower = !Number.isFinite(lowV)
        ? { inf: -1 }
        : (fp.a >= tStar - mp.b ? { alpha: fp.a, beta: 0 } : { alpha: snap(-mp.b), beta: 1 });
      const upper = !Number.isFinite(highV)
        ? { inf: 1 }
        : (fp.b <= tStar - mp.a ? { alpha: fp.b, beta: 0 } : { alpha: snap(-mp.a), beta: 1 });
      const integrand = multiply(fixedTerms(fp), movingTerms(mp));
      const F = antiderivative(integrand);
      const Fhi = substitute(F, upper);
      const Flo = substitute(F, lower);
      parts.push({
        fixedIndex: fi, movingIndex: mi, fixedPiece: fp, movingPiece: mp,
        lower, upper, integrand, F, Fhi, Flo,
        result: Fhi && Flo ? addT(Fhi, Flo, -1) : null
      });
    });
  });
  return parts;
}

const analysisCache = new WeakMap();

/**
 * Dedução completa: trechos dos dois sinais, regiões de t e, em cada região,
 * os pedaços da integral e o resultado fechado (conferido contra `conv`).
 * null quando algum sinal não cabe no formato polinômio × exponencial.
 */
export function analyzeConvolution(fnFixed, fnMoving, exprFixed = '', exprMoving = '', conv = null) {
  let inner = analysisCache.get(fnFixed);
  if (!inner) {
    inner = new Map();
    analysisCache.set(fnFixed, inner);
  }
  if (inner.has(fnMoving)) return inner.get(fnMoving);

  const fixed = fitSignalPieces(fnFixed, exprFixed);
  const moving = fitSignalPieces(fnMoving, exprMoving);
  let out = null;
  if (fixed && moving && fixed.length && moving.length) {
    const crit = [];
    fixed.forEach((fp) => moving.forEach((mp) => {
      [fp.a + mp.a, fp.a + mp.b, fp.b + mp.a, fp.b + mp.b].forEach((v) => { if (Number.isFinite(v)) crit.push(snap(v)); });
    }));
    crit.sort((p, q) => p - q);
    const pts = crit.filter((v, i, arr) => i === 0 || v - arr[i - 1] > 1e-9);
    const bounds = [-Infinity, ...pts, Infinity];
    const regions = [];
    for (let r = 0; r < bounds.length - 1; r++) {
      const lo = bounds[r];
      const hi = bounds[r + 1];
      const sampleT = Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : (Number.isFinite(lo) ? lo + 1 : (Number.isFinite(hi) ? hi - 1 : 0));
      const parts = regionParts(fixed, moving, sampleT);
      const divergent = parts.some((p) => !p.result);
      const result = divergent ? null : parts.reduce((acc, p) => addT(acc, p.result), []);
      let verified = !divergent;
      if (verified && typeof conv === 'function') {
        const probes = Number.isFinite(lo) && Number.isFinite(hi)
          ? [0.23, 0.5, 0.81].map((f) => lo + f * (hi - lo))
          : [sampleT, sampleT + (Number.isFinite(lo) ? 1.3 : -1.3), sampleT + (Number.isFinite(lo) ? 0.4 : -0.4)];
        verified = probes.every((t) => {
          const yn = conv(t);
          const ys = evalT(result, t);
          return Math.abs(yn - ys) <= 2e-3 * (1 + Math.abs(yn));
        });
      }
      regions.push({ lo, hi, sampleT, parts, result, divergent, verified, range: latexRange(lo, hi) });
    }
    out = { fixed, moving, regions, allVerified: regions.every((r) => r.verified) };
  }
  inner.set(fnMoving, out);
  return out;
}

/** Região da análise que contém t. */
export function regionAt(analysis, t) {
  if (!analysis) return null;
  return analysis.regions.find((r) => t >= r.lo && t < r.hi) || analysis.regions[analysis.regions.length - 1];
}

/** Regra de integração usada por uma primitiva (para a nota do caderno). */
export function integrationRule(integrand) {
  const hasExp = integrand.some((tm) => tm.b !== 0);
  const hasPoly = integrand.some((tm) => tm.j > 0);
  if (hasExp && integrand.some((tm) => tm.b !== 0 && tm.j > 0)) return 'parts';
  if (hasExp && hasPoly) return 'mixed';
  if (hasExp) return 'exp';
  return 'poly';
}

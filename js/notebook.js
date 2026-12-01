// ============================================================================
// NOTEBOOK.JS — Caderno Analítico Didático Passo a Passo (Escrita Progressiva)
// ============================================================================

import { state } from './state.js';
import { I18N } from './i18n.js';
import { renderMath, latexToHtml, exprToLatex, formatSymbolic, isZeroRegion } from './math-engine.js';
import { BUILTIN_CTFT_PRESETS } from './presets.js';
import { ctftModeNotebookLines, renderCTFTPropertyTable } from './modules/ctft.js';
import { getEffectiveSignals, updateScene3D } from './stage-3d.js';
import { updateAudioSynth } from './audio.js';
import { getModule } from './modules/registry.js';
import { loc, tx } from './lang.js';
import { buildNotebookLinesFourier } from './notebook-fourier.js';
import { buildNotebookLinesCTFT } from './notebook-ctft.js';
import {
  analyzeConvolution, regionAt, latexPiece, reflectPiece, latexInterval, latexLimit,
  latexBiv, latexT, evalT, fmtNum, integrationRule
} from './conv-symbolic.js';


// ---- Caderno da convolução contínua ------------------------------------------
// Cada passo escreve a conta inteira, uma manipulação por linha. No passo 4 a
// região atual é resolvida de forma fechada por conv-symbolic.js (limites,
// produto, primitiva, avaliação, simplificação) e conferida contra a integral
// numérica; sinais fora do formato polinômio × exponencial usam a numérica.

/** "(a + b)" quando a expressão tem soma/subtração no nível de fora. */
function wrapSum(latex) {
  let depth = 0;
  for (let i = 1; i < latex.length; i++) {
    const ch = latex[i];
    if (ch === '{' || ch === '(') depth++;
    else if (ch === '}' || ch === ')') depth--;
    else if (depth === 0 && (ch === '+' || ch === '-') && latex[i - 1] === ' ') return `\\left(${latex}\\right)`;
  }
  return latex;
}

/**
 * "lhs = rhs" numa linha só ou, quando rhs é longo (folha estreita do celular),
 * quebrado nos + / − de fora: uma parcela por linha, alinhadas no "=".
 */
function eqLines(lhs, rhs, maxLen = 46) {
  if (rhs.length <= maxLen) return `${lhs} = ${rhs}`;
  const cuts = [];
  let depth = 0;
  for (let i = 1; i < rhs.length; i++) {
    const ch = rhs[i];
    if (ch === '{' || ch === '(') depth++;
    else if (ch === '}' || ch === ')') depth--;
    else if (depth === 0 && (ch === '+' || ch === '-') && !/[\^_{(=]/.test(rhs[i - 1])) cuts.push(i);
  }
  if (!cuts.length) return `${lhs} = ${rhs}`;
  const rows = [];
  let start = 0;
  let row = '';
  [...cuts, rhs.length].forEach((c) => {
    const chunk = rhs.slice(start, c);
    if (row && (row + chunk).length > maxLen) {
      rows.push(row.trim());
      row = chunk;
    } else row += chunk;
    start = c;
  });
  if (row.trim()) rows.push(row.trim());
  if (rows.length < 2) return `${lhs} = ${rhs}`;
  return `\\begin{aligned} ${lhs} &= ${rows[0]} \\\\ ${rows.slice(1).map((r) => `&\\quad ${r}`).join(' \\\\ ')} \\end{aligned}`;
}

/** Subtraendo: entre parênteses quando é negativo ou tem mais de um termo. */
const wrapSub = (latex) => (latex.startsWith('-') ? `\\left(${latex}\\right)` : wrapSum(latex));

/** Trechos como \begin{cases}; `arg` escreve o trecho, `cond` o intervalo. */
function piecesCases(pieces, write, cond, isEn) {
  const rows = pieces.map((p) => `${write(p)}, & ${cond(p)}`);
  const coversAll = pieces.length === 1 && !Number.isFinite(pieces[0].a) && !Number.isFinite(pieces[0].b);
  if (!coversAll) rows.push(`0, & \\text{${isEn ? 'otherwise' : tx('caso contrário', 'en otro caso')}}`);
  return `\\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
}

/** t - c em LaTeX ("t", "t-3", "t+1"); ±∞ quando c é infinito. */
function tMinus(c) {
  if (!Number.isFinite(c)) return c > 0 ? '-\\infty' : '+\\infty';
  if (c === 0) return 't';
  return `t${c > 0 ? '-' : '+'}${fmtNum(Math.abs(c))}`;
}

/** Intervalo de τ de um trecho móvel depois do deslocamento: c < t-τ < d ⟺ t-d < τ < t-c. */
function shiftedInterval(p) {
  const left = Number.isFinite(p.b) ? `${tMinus(p.b)} < ` : '';
  const right = Number.isFinite(p.a) ? ` < ${tMinus(p.a)}` : '';
  if (!left && !right) return '\\tau \\in \\mathbb{R}';
  return `${left}\\tau${right}`;
}

/** Fórmula com o argumento trocado, sem parênteses duplos: u((t-τ)-3) → u(t-τ-3). */
const subst = (expr, arg) => exprToLatex(expr, arg).replace(/\(\((t-\\tau|-\\tau)\)([+-])/g, '($1$2');

/** Sinal com o próprio texto da expressão (como foi digitado / do exemplo). */
const exprOf = (sig, which) => (which === 'fixed'
  ? (sig.exprFixed || (sig.fixedSym === 'x' ? sig.preset.exprX : sig.preset.exprH))
  : (sig.exprMoving || (sig.movingSym === 'x' ? sig.preset.exprX : sig.preset.exprH)));

function buildNotebookLinesConvolution(sig) {
  const isEn = state.lang === 'en';
  const L = (en, pt, es) => (isEn ? en : tx(pt, es));
  const fSym = sig.fixedSym;
  const mSym = sig.movingSym;
  const tNow = state.t;
  const tStr = fmtNum(tNow);
  const tPar = tNow < 0 ? `(${tStr})` : tStr;
  const tauNow = state.tauSweep;
  const degNow = Math.round((state.flipAngle / Math.PI) * 180);
  const yNow = sig.conv(tNow);
  const exprF = exprOf(sig, 'fixed');
  const exprM = exprOf(sig, 'moving');
  const an = analyzeConvolution(sig.fnFixed, sig.fnMoving, exprF, exprM, sig.conv);

  // Suportes: das bordas exatas dos trechos quando a análise existe (a varredura
  // numérica de detectSupportAndRegions arredonda para a grade de 0,05)
  const [fA, fB] = an ? [an.fixed[0].a, an.fixed[an.fixed.length - 1].b] : sig.supportFixed;
  const [mA, mB] = an ? [an.moving[0].a, an.moving[an.moving.length - 1].b] : sig.supportMoving;
  const fAStr = fmtNum(fA);
  const fBStr = fmtNum(fB);
  const mAStr = fmtNum(mA);
  const mBStr = fmtNum(mB);
  const fLBr = Number.isFinite(fA) ? '[' : '(';
  const fRBr = Number.isFinite(fB) ? ']' : ')';
  const mLBr = Number.isFinite(mA) ? '[' : '(';
  const mRBr = Number.isFinite(mB) ? ']' : ')';
  const opMA = Number.isFinite(mA) ? '\\le' : '<';
  const opMB = Number.isFinite(mB) ? '\\le' : '<';

  const lines = [];
  const push = (title, latex, note) => {
    // A folha escreve em modo inline: frações de uma linha só ficam em tamanho de exibição
    const big = latex && !latex.startsWith('\\begin') && /\\frac/.test(latex) ? `\\displaystyle ${latex}` : latex;
    lines.push({ label: `${state.step}.${lines.length + 1} ${title}:`, latex: big, ...(note ? { note } : {}) });
  };

  if (state.step === 1) {
    const valF = sig.fnFixed(tauNow);
    const valM = sig.fnMoving(tauNow);
    push(L('Convolution Integral', 'Integral de Convolução', 'Integral de Convolución'),
      `y(t) = \\int_{-\\infty}^{+\\infty} ${fSym}(\\tau)\\,${mSym}(t-\\tau)\\,d\\tau`,
      L('y(t) at each instant t is the area under the product of the two signals.',
        'y(t) em cada instante t é a área sob o produto dos dois sinais.',
        'y(t) en cada instante t es el área bajo el producto de las dos señales.'));
    push(L('Change of Variable (t → τ)', 'Troca de Variável (t → τ)', 'Cambio de Variable (t → τ)'),
      `${fSym}(t) \\to ${fSym}(\\tau), \\qquad ${mSym}(t) \\to ${mSym}(\\tau)`,
      L('τ is the integration variable; t becomes a fixed parameter inside each integral.',
        'τ é a variável de integração; t passa a ser um parâmetro fixo dentro de cada integral.',
        'τ es la variable de integración; t pasa a ser un parámetro fijo dentro de cada integral.'));
    push(L('First Signal in τ', 'Primeiro Sinal em τ', 'Primera Señal en τ'),
      eqLines(`${fSym}(\\tau)`, exprToLatex(exprF, '\\tau')),
      L(`Same formula with t renamed to τ; it is nonzero for τ in ${fLBr}${fAStr}, ${fBStr}${fRBr}.`.replace(/\\infty/g, '∞'),
        `Mesma fórmula com t trocado por τ; é não nulo para τ em ${fLBr}${fAStr}, ${fBStr}${fRBr}.`.replace(/\\infty/g, '∞'),
        `Misma fórmula con t cambiado por τ; es no nula para τ en ${fLBr}${fAStr}, ${fBStr}${fRBr}.`.replace(/\\infty/g, '∞')));
    if (an) {
      push(L(`${fSym}(τ) Piece by Piece`, `${fSym}(τ) Trecho a Trecho`, `${fSym}(τ) Tramo a Tramo`),
        `${fSym}(\\tau) = ${piecesCases(an.fixed, (p) => latexPiece(p), (p) => latexInterval(p.a, p.b), isEn)}`,
        L('This piecewise form is what goes into the integrals (the values exactly at the edges do not change any area).',
          'É esta forma por trechos que entra nas integrais (os valores exatamente nas bordas não mudam nenhuma área).',
          'Es esta forma por tramos la que entra en las integrales (los valores justo en los bordes no cambian ningún área).'));
    }
    push(L('Second Signal in τ', 'Segundo Sinal em τ', 'Segunda Señal en τ'),
      eqLines(`${mSym}(\\tau)`, exprToLatex(exprM, '\\tau')),
      L(`Nonzero for τ in ${mLBr}${mAStr}, ${mBStr}${mRBr}; this is the one that will be reflected and shifted.`.replace(/\\infty/g, '∞'),
        `Não nulo para τ em ${mLBr}${mAStr}, ${mBStr}${mRBr}; é este que será refletido e deslocado.`.replace(/\\infty/g, '∞'),
        `No nula para τ en ${mLBr}${mAStr}, ${mBStr}${mRBr}; es esta la que se reflejará y desplazará.`.replace(/\\infty/g, '∞')));
    if (an) {
      push(L(`${mSym}(τ) Piece by Piece`, `${mSym}(τ) Trecho a Trecho`, `${mSym}(τ) Tramo a Tramo`),
        `${mSym}(\\tau) = ${piecesCases(an.moving, (p) => latexPiece(p), (p) => latexInterval(p.a, p.b), isEn)}`);
    }
    push(L(`Values at τ = ${fmtNum(tauNow)}`, `Valores em τ = ${fmtNum(tauNow)}`, `Valores en τ = ${fmtNum(tauNow)}`),
      `${fSym}(${fmtNum(tauNow)}) = ${fmtNum(valF, 3)}, \\quad ${mSym}(${fmtNum(tauNow)}) = ${fmtNum(valM, 3)}`,
      L('The slider sweeps τ: both signals are read on the same τ axis.',
        'O slider percorre τ: os dois sinais são lidos no mesmo eixo τ.',
        'El deslizador recorre τ: las dos señales se leen en el mismo eje τ.'));
    return lines;
  }

  if (state.step === 2) {
    const negA = Number.isFinite(mB) ? fmtNum(-mB) : '-\\infty';
    const negB = Number.isFinite(mA) ? fmtNum(-mA) : '+\\infty';
    push(L('Time Reflection', 'Reflexão Temporal', 'Reflexión Temporal'),
      `${mSym}(\\tau) \\;\\longrightarrow\\; ${mSym}(-\\tau)`,
      L(`${fSym}(τ) stays fixed; only ${mSym} is mirrored about the vertical axis τ = 0.`,
        `${fSym}(τ) fica parado; só ${mSym} é espelhado em torno do eixo vertical τ = 0.`,
        `${fSym}(τ) queda fijo; solo ${mSym} se refleja respecto al eje vertical τ = 0.`));
    push(L('Argument Inversion (τ → −τ)', 'Inversão do Argumento (τ → −τ)', 'Inversión del Argumento (τ → −τ)'),
      eqLines(`${mSym}(-\\tau)`, subst(exprM, '(-\\tau)')),
      L('Every τ in the formula is replaced by −τ.', 'Cada τ da fórmula é trocado por −τ.', 'Cada τ de la fórmula se sustituye por −τ.'));
    if (an) {
      const refl = an.moving.map(reflectPiece).reverse();
      const rawRows = an.moving.map((p) => {
        const raw = latexPiece(p, '(-\\tau)');
        const simp = latexPiece(reflectPiece(p));
        return raw === simp ? null : `${raw} &= ${simp}`;
      }).filter(Boolean);
      if (rawRows.length) {
        push(L('Simplify Each Piece', 'Simplificando Cada Trecho', 'Simplificando Cada Tramo'),
          `\\begin{aligned} ${rawRows.join(' \\\\ ')} \\end{aligned}`,
          L('Odd powers of τ change sign and e^(λτ) becomes e^(−λτ).',
            'Potências ímpares de τ trocam de sinal e e^(λτ) vira e^(−λτ).',
            'Las potencias impares de τ cambian de signo y e^(λτ) se vuelve e^(−λτ).'));
      }
      push(L(`${mSym}(−τ) Piece by Piece`, `${mSym}(−τ) Trecho a Trecho`, `${mSym}(−τ) Tramo a Tramo`),
        `${mSym}(-\\tau) = ${piecesCases(refl, (p) => latexPiece(p), (p) => latexInterval(p.a, p.b), isEn)}`,
        L('Each interval a < τ < b of the original becomes −b < τ < −a.',
          'Cada intervalo a < τ < b do original vira −b < τ < −a.',
          'Cada intervalo a < τ < b del original pasa a −b < τ < −a.'));
    }
    push(L('Support of the Reflection', 'Suporte da Reflexão', 'Soporte de la Reflexión'),
      `\\begin{aligned} ${mAStr} ${opMA} -\\tau ${opMB} ${mBStr} &\\;\\xrightarrow{\\times(-1)}\\; ${negB} ${opMA.replace('le', 'ge').replace('<', '>')} \\tau ${opMB.replace('le', 'ge').replace('<', '>')} ${negA} \\\\ &\\iff ${negA} ${opMB} \\tau ${opMA} ${negB} \\end{aligned}`,
      L('Multiplying an inequality by −1 reverses it, so the support is mirrored.',
        'Multiplicar uma desigualdade por −1 inverte o sentido, por isso o suporte é espelhado.',
        'Multiplicar una desigualdad por −1 invierte su sentido; por eso el soporte se refleja.'));
    push(L('Rotation Angle', 'Ângulo de Rotação', 'Ángulo de Rotación'),
      `\\theta = ${degNow}^\\circ \\; (${(state.flipAngle / Math.PI).toFixed(2)}\\pi\\text{ rad})`,
      L('The 3D stage turns the curve by 180° about the vertical axis: that is the reflection.',
        'O palco 3D gira a curva 180° em torno do eixo vertical: essa é a reflexão.',
        'El escenario 3D gira la curva 180° alrededor del eje vertical: esa es la reflexión.'));
    return lines;
  }

  if (state.step === 3) {
    const loEdge = Number.isFinite(mB) ? tNow - mB : -Infinity;
    const hiEdge = Number.isFinite(mA) ? tNow - mA : Infinity;
    push(L('Time Shift by t', 'Translação por t', 'Traslación por t'),
      `${mSym}(-\\tau) \\;\\xrightarrow{\\;\\tau \\,\\to\\, \\tau - t\\;}\\; ${mSym}(-(\\tau - t)) = ${mSym}(t-\\tau)`,
      L('Replacing τ by τ − t slides the mirrored copy t units to the right (to the left when t < 0).',
        'Trocar τ por τ − t desliza a cópia espelhada t unidades para a direita (para a esquerda quando t < 0).',
        'Cambiar τ por τ − t desliza la copia reflejada t unidades a la derecha (a la izquierda si t < 0).'));
    push(L('Shifted Kernel', 'Sinal Deslocado', 'Señal Desplazada'),
      eqLines(`${mSym}(t-\\tau)`, subst(exprM, '(t-\\tau)')));
    if (an) {
      push(L(`${mSym}(t−τ) Piece by Piece`, `${mSym}(t−τ) Trecho a Trecho`, `${mSym}(t−τ) Tramo a Tramo`),
        `${mSym}(t-\\tau) = ${piecesCases(an.moving, (p) => latexPiece(p, '(t-\\tau)'), shiftedInterval, isEn)}`,
        L('Each interval c < t − τ < d becomes t − d < τ < t − c: the edges now move with t.',
          'Cada intervalo c < t − τ < d vira t − d < τ < t − c: as bordas agora andam com t.',
          'Cada intervalo c < t − τ < d pasa a t − d < τ < t − c: los bordes ahora se mueven con t.'));
    }
    push(L('Moving Edges in τ', 'Bordas Móveis em τ', 'Bordes Móviles en τ'),
      `${mAStr} ${opMA} t - \\tau ${opMB} ${mBStr} \\iff ${tMinus(mB)} ${opMB} \\tau ${opMA} ${tMinus(mA)}`,
      L('Subtract t and multiply by −1 (which reverses the inequalities).',
        'Subtraia t e multiplique por −1 (o que inverte as desigualdades).',
        'Reste t y multiplique por −1 (lo que invierte las desigualdades).'));
    const edgeRows = [];
    if (Number.isFinite(mB)) edgeRows.push(`\\tau_{\\text{inf}} &= t - ${fmtNum(mB)} = ${tStr} - ${mB < 0 ? `(${fmtNum(mB)})` : fmtNum(mB)} = ${fmtNum(loEdge)}`);
    else edgeRows.push('\\tau_{\\text{inf}} &= -\\infty');
    if (Number.isFinite(mA)) edgeRows.push(`\\tau_{\\text{sup}} &= t - ${fmtNum(mA)} = ${tStr} - ${mA < 0 ? `(${fmtNum(mA)})` : fmtNum(mA)} = ${fmtNum(hiEdge)}`);
    else edgeRows.push('\\tau_{\\text{sup}} &= +\\infty');
    push(L(`Edges at t = ${tStr}`, `Bordas em t = ${tStr}`, `Bordes en t = ${tStr}`),
      `\\begin{aligned} ${edgeRows.join(' \\\\ ')} \\end{aligned}`);
    const lo = Math.max(fA, loEdge);
    const hi = Math.min(fB, hiEdge);
    const interval = (a, b) => `${Number.isFinite(a) ? '[' : '('}${fmtNum(a)},\\ ${fmtNum(b)}${Number.isFinite(b) ? ']' : ')'}`;
    push(L('Overlap with the Fixed Signal', 'Sobreposição com o Sinal Fixo', 'Solapamiento con la Señal Fija'),
      `${interval(fA, fB)} \\cap ${interval(loEdge, hiEdge)} = ${hi > lo ? interval(lo, hi) : '\\emptyset'}`,
      hi > lo
        ? L('Only there are both signals nonzero; step 4 integrates the product over this interval.',
          'Só ali os dois sinais são não nulos; o passo 4 integra o produto nesse intervalo.',
          'Solo allí ambas señales son no nulas; el paso 4 integra el producto en ese intervalo.')
        : L('The two supports do not touch: the product is zero for every τ.',
          'Os dois suportes não se tocam: o produto é zero para todo τ.',
          'Los dos soportes no se tocan: el producto es cero para todo τ.'));
    return lines;
  }

  // ---- Passo 4: integral da região atual ----
  const region = an ? regionAt(an, tNow) : null;
  const symbolic = Boolean(region && region.verified);

  const loEdge = Number.isFinite(mB) ? tNow - mB : -Infinity;
  const hiEdge = Number.isFinite(mA) ? tNow - mA : Infinity;
  const lowNum = Math.max(fA, loEdge);
  const highNum = Math.min(fB, hiEdge);
  const hasOverlap = highNum > lowNum;

  const activeRegion = (sig.regions || []).find((r) => r.test(tNow))
    || (sig.regions && sig.regions[0]) || { range: 't \\in \\mathbb{R}', latex: 'y(t) = (x\\ast h)(t)' };
  const crit = an ? [...new Set(an.regions.slice(1).map((r) => fmtNum(r.lo)))] : [];

  push(L(`Active Region at t = ${tStr}`, `Região Ativa para t = ${tStr}`, `Región Activa para t = ${tStr}`),
    `t = ${tStr} \\implies ${symbolic ? region.range : activeRegion.range}`,
    crit.length
      ? L(`The formula of y(t) only changes when an edge of ${mSym}(t−τ) crosses an edge of ${fSym}(τ): t = ${crit.join(', ')}.`,
        `A fórmula de y(t) só muda quando uma borda de ${mSym}(t−τ) cruza uma borda de ${fSym}(τ): t = ${crit.join(', ')}.`,
        `La fórmula de y(t) solo cambia cuando un borde de ${mSym}(t−τ) cruza un borde de ${fSym}(τ): t = ${crit.join(', ')}.`)
      : null);

  // Limites da sobreposição com números
  const maxArgs = [Number.isFinite(fA) ? fAStr : null, Number.isFinite(mB) ? tMinus(mB) : null].filter(Boolean);
  const minArgs = [Number.isFinite(fB) ? fBStr : null, Number.isFinite(mA) ? tMinus(mA) : null].filter(Boolean);
  const maxNums = [Number.isFinite(fA) ? fAStr : null, Number.isFinite(mB) ? fmtNum(loEdge) : null].filter(Boolean);
  const minNums = [Number.isFinite(fB) ? fBStr : null, Number.isFinite(mA) ? fmtNum(hiEdge) : null].filter(Boolean);
  const limRow = (name, fn, args, nums, val) => {
    if (!args.length) return `${name} &= ${fmtNum(val)}`;
    if (args.length === 1) return args[0] === fmtNum(val) ? `${name} &= ${args[0]}` : `${name} &= ${args[0]} = ${fmtNum(val)}`;
    return `${name} &= \\${fn}(${args.join(',\\ ')}) \\\\ &= \\${fn}(${nums.join(',\\ ')}) = ${fmtNum(val)}`;
  };
  const limRows = [limRow('\\tau_{\\text{inf}}', 'max', maxArgs, maxNums, lowNum), limRow('\\tau_{\\text{sup}}', 'min', minArgs, minNums, highNum)];
  if (highNum < lowNum - 1e-9) limRows.push(`\\tau_{\\text{inf}} &> \\tau_{\\text{sup}} \\implies \\emptyset`);
  push(L('Overlap Limits (with numbers)', 'Limites da Sobreposição (com números)', 'Límites del Solapamiento (con números)'),
    `\\begin{aligned} ${limRows.join(' \\\\ ')} \\end{aligned}`,
    L('Lower limit: the larger of the two left edges. Upper limit: the smaller of the two right edges.',
      'Limite inferior: a maior das duas bordas esquerdas. Limite superior: a menor das duas bordas direitas.',
      'Límite inferior: el mayor de los dos bordes izquierdos. Límite superior: el menor de los dos bordes derechos.'));

  if (symbolic && region.parts.length === 0) {
    push(L('No Overlap', 'Sem Sobreposição', 'Sin Solapamiento'),
      `${fSym}(\\tau)\\,${mSym}(t-\\tau) = 0 \\;\\; \\forall\\,\\tau \\implies y(t) = 0`,
      L('In this whole region the shifted copy does not touch the fixed signal, so the integrand is identically zero.',
        'Em toda esta região a cópia deslocada não encosta no sinal fixo, então o integrando é identicamente nulo.',
        'En toda esta región la copia desplazada no toca la señal fija, así que el integrando es idénticamente nulo.'));
    push(L(`Value at t = ${tStr}`, `Valor em t = ${tStr}`, `Valor en t = ${tStr}`), `y(${tStr}) = 0`);
  } else if (symbolic) {
    const parts = region.parts;
    const multi = parts.length > 1;
    const name = (s) => (multi ? `I_{${s + 1}}` : 'y(t)');
    const integralOf = (p) => `\\int_{${latexLimit(p.lower)}}^{${latexLimit(p.upper)}}`;
    const rawProduct = (p) => `${wrapSum(latexPiece(p.fixedPiece))}\\cdot ${wrapSum(latexPiece(p.movingPiece, '(t-\\tau)'))}`;

    push(L(`Integral in This Region`, 'Integral Nesta Região', 'Integral en Esta Región'),
      multi
        ? `\\begin{aligned} y(t) &= ${parts.map((p, s) => name(s)).join(' + ')} \\\\ ${parts.map((p, s) => `${name(s)} &= ${integralOf(p)} ${fSym}(\\tau)\\,${mSym}(t-\\tau)\\,d\\tau`).join(' \\\\ ')} \\end{aligned}`
        : `y(t) = ${integralOf(parts[0])} ${fSym}(\\tau)\\,${mSym}(t-\\tau)\\,d\\tau`,
      multi
        ? L(`For ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')} the limits are these; the integral splits where a signal changes formula.`,
          `Para ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')} os limites são estes; a integral se divide onde um sinal muda de fórmula.`,
          `Para ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')} los límites son estos; la integral se divide donde una señal cambia de fórmula.`)
        : L(`The same limits hold for every t with ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')}.`,
          `Os mesmos limites valem para todo t com ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')}.`,
          `Los mismos límites valen para todo t con ${region.range.replace(/\\le/g, '≤').replace(/\\ge/g, '≥')}.`));

    parts.forEach((p, s) => {
      const tag = multi ? ` (${name(s).replace(/[{}_]/g, '')})` : '';
      const raw = rawProduct(p);
      const expanded = latexBiv(p.integrand);
      push(L(`Product in the Integrand${tag}`, `Produto no Integrando${tag}`, `Producto en el Integrando${tag}`),
        raw === expanded
          ? `${fSym}(\\tau)\\,${mSym}(t-\\tau) = ${raw}`
          : `\\begin{aligned} ${fSym}(\\tau)\\,${mSym}(t-\\tau) &= ${raw} \\\\ &= ${expanded} \\end{aligned}`,
        L('Write both pieces that are active on this interval and multiply them out.',
          'Escreva os dois trechos ativos neste intervalo e faça a multiplicação.',
          'Escriba los dos tramos activos en este intervalo y multiplíquelos.'));

      const rule = integrationRule(p.integrand);
      const ruleNote = {
        poly: L('Power rule ∫τⁿ dτ = τⁿ⁺¹/(n+1); t is a constant here.',
          'Regra da potência ∫τⁿ dτ = τⁿ⁺¹/(n+1); aqui t é constante.',
          'Regla de la potencia ∫τⁿ dτ = τⁿ⁺¹/(n+1); aquí t es constante.'),
        exp: L('∫e^(bτ) dτ = e^(bτ)/b; factors that depend only on t leave the integral as constants.',
          '∫e^(bτ) dτ = e^(bτ)/b; fatores que só dependem de t saem da integral como constantes.',
          '∫e^(bτ) dτ = e^(bτ)/b; los factores que solo dependen de t salen de la integral como constantes.'),
        mixed: L('Term by term: ∫τⁿ dτ = τⁿ⁺¹/(n+1) and ∫e^(bτ) dτ = e^(bτ)/b, with t constant.',
          'Termo a termo: ∫τⁿ dτ = τⁿ⁺¹/(n+1) e ∫e^(bτ) dτ = e^(bτ)/b, com t constante.',
          'Término a término: ∫τⁿ dτ = τⁿ⁺¹/(n+1) y ∫e^(bτ) dτ = e^(bτ)/b, con t constante.'),
        parts: L('Integration by parts: ∫τ e^(bτ) dτ = e^(bτ)(τ/b − 1/b²); t is a constant here.',
          'Integração por partes: ∫τ e^(bτ) dτ = e^(bτ)(τ/b − 1/b²); aqui t é constante.',
          'Integración por partes: ∫τ e^(bτ) dτ = e^(bτ)(τ/b − 1/b²); aquí t es constante.')
      }[rule];
      push(L(`Antiderivative in τ${tag}`, `Primitiva em τ${tag}`, `Primitiva en τ${tag}`),
        `F(\\tau) = \\int ${wrapSum(expanded)}\\,d\\tau = ${latexBiv(p.F)}`.length > 70
          ? `\\begin{aligned} F(\\tau) &= \\int ${wrapSum(expanded)}\\,d\\tau \\\\ &= ${latexBiv(p.F)} \\end{aligned}`
          : `F(\\tau) = \\int ${wrapSum(expanded)}\\,d\\tau = ${latexBiv(p.F)}`,
        ruleNote);

      const evalRow = (lim, val) => {
        const at = latexLimit(lim);
        if (lim.inf) return `F(${at}) &= 0`;
        const rawSub = latexBiv(p.F, latexLimit(lim, true));
        const simp = latexT(val);
        return rawSub === simp ? `F(${at}) &= ${simp}` : `F(${at}) &= ${rawSub} \\\\ &= ${simp}`;
      };
      push(L(`Evaluate at the Limits${tag}`, `Avaliação nos Limites${tag}`, `Evaluación en los Límites${tag}`),
        `\\begin{aligned} ${evalRow(p.upper, p.Fhi)} \\\\ ${evalRow(p.lower, p.Flo)} \\end{aligned}`,
        (p.upper.inf || p.lower.inf)
          ? L('At an infinite limit the decaying exponential goes to 0.',
            'No limite infinito a exponencial decrescente vai a 0.',
            'En el límite infinito la exponencial decreciente tiende a 0.')
          : L('Substitute τ by each limit in F(τ) (Fundamental Theorem of Calculus).',
            'Substitua τ por cada limite em F(τ) (Teorema Fundamental do Cálculo).',
            'Sustituya τ por cada límite en F(τ) (Teorema Fundamental del Cálculo).'));

      const hiS = latexT(p.Fhi);
      const loS = latexT(p.Flo);
      const resS = latexT(p.result);
      const at = (lim) => latexLimit(lim);
      const rows = [`${name(s)} &= F(${at(p.upper)}) - F(${at(p.lower)})`];
      const diff = `${hiS} - ${wrapSub(loS)}`;
      if (diff !== resS) rows.push(`&= ${diff}`);
      rows.push(`&= ${resS}`);
      push(L(`Subtract and Simplify${tag}`, `Subtração e Simplificação${tag}`, `Resta y Simplificación${tag}`),
        `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('Group like terms: powers of t together and exponentials with the same exponent together.',
          'Agrupe termos semelhantes: potências de t juntas e exponenciais de mesmo expoente juntas.',
          'Agrupe términos semejantes: potencias de t juntas y exponenciales con el mismo exponente juntas.'));
    });

    const resultLatex = latexT(region.result);
    if (multi) {
      push(L('Add the Pieces', 'Soma das Parcelas', 'Suma de las Partes'),
        `\\begin{aligned} y(t) &= ${parts.map((p, s) => (s ? wrapSub : wrapSum)(latexT(p.result))).join(' + ')} \\\\ &= ${resultLatex} \\end{aligned}`);
    }
    // Forma do livro (exemplos prontos), quando escrita de outro jeito
    const book = (sig.regions || []).find((r) => r.test(region.sampleT));
    const bookBody = book && !isZeroRegion(book) && !/\\int/.test(book.latex)
      ? (isEn && book.latexEn ? book.latexEn : book.latex).replace(/^y\(t\)\s*=\s*/, '')
      : null;
    const norm = (x) => x.replace(/\s|\\,/g, '').replace(/\^\{(\w)\}/g, '^$1');
    const sameAsBook = bookBody && norm(bookBody) === norm(resultLatex);
    push(L('Result in This Region', 'Resultado Nesta Região', 'Resultado en Esta Región'),
      bookBody && !sameAsBook
        ? `\\begin{aligned} y(t) &= ${resultLatex} \\\\ &= ${bookBody}, \\quad ${region.range} \\end{aligned}`
        : `y(t) = ${resultLatex}, \\quad ${region.range}`,
      bookBody && !sameAsBook
        ? L('The second line is the same function, written as in the textbook.',
          'A segunda linha é a mesma função, escrita como no livro.',
          'La segunda línea es la misma función, escrita como en el libro.')
        : null);
    const ySym = evalT(region.result, tNow);
    push(L(`Value at t = ${tStr}`, `Valor em t = ${tStr}`, `Valor en t = ${tStr}`),
      `\\begin{aligned} y(${tStr}) &= ${latexT(region.result, tNow)} \\\\ &\\approx ${fmtNum(ySym, 4)} \\end{aligned}`,
      L(`Check: numerical integration (Simpson) at the same t gives ${fmtNum(yNow, 4)}.`,
        `Conferência: a integração numérica (Simpson) no mesmo t dá ${fmtNum(yNow, 4)}.`,
        `Comprobación: la integración numérica (Simpson) en el mismo t da ${fmtNum(yNow, 4)}.`));
  } else {
    // Sem forma fechada automática: integrando escrito e valor numérico
    push(L('Product in the Integrand', 'Produto no Integrando', 'Producto en el Integrando'),
      `\\begin{aligned} &${fSym}(\\tau)\\,${mSym}(t-\\tau) \\\\ &= ${wrapSum(exprToLatex(exprF, '\\tau'))}\\cdot ${wrapSum(subst(exprM, '(t-\\tau)'))} \\end{aligned}`,
      L('Both formulas multiplied, with τ in the first and t − τ in the second.',
        'As duas fórmulas multiplicadas, com τ na primeira e t − τ na segunda.',
        'Las dos fórmulas multiplicadas, con τ en la primera y t − τ en la segunda.'));
    push(L('Product Integral in τ', 'Integral do Produto em τ', 'Integral del Producto en τ'),
      hasOverlap
        ? `\\begin{aligned} y(${tStr}) &= \\int_{${fmtNum(lowNum)}}^{${fmtNum(highNum)}} ${fSym}(\\tau)\\,${mSym}(${tPar}-\\tau)\\,d\\tau \\\\ &\\approx ${fmtNum(yNow, 4)} \\end{aligned}`
        : `y(${tStr}) = 0`,
      hasOverlap
        ? L('No closed form is derived automatically for this signal (e.g. sines or impulses); the value comes from numerical integration (Simpson).',
          'Para este sinal não há forma fechada automática (ex.: senos ou impulsos); o valor vem da integração numérica (Simpson).',
          'Para esta señal no hay forma cerrada automática (p. ej., senos o impulsos); el valor viene de la integración numérica (Simpson).')
        : L('Empty intersection: the integrand is zero for every τ.', 'Interseção vazia: o integrando é zero para todo τ.', 'Intersección vacía: el integrando es cero para todo τ.'));
  }

  // Teste de fronteira (conferência numérica de continuidade)
  const critRaw = [fA + mA, fA + mB, fB + mA, fB + mB].filter(Number.isFinite).sort((a, b) => a - b);
  const critPts = critRaw.filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 0.05);
  let maxJump = 0;
  let sampleTk = critPts.length > 0 ? critPts[0] : 0;
  let yLeftSample = 0;
  let yRightSample = 0;
  for (let i = 0; i < critPts.length; i++) {
    const tk = critPts[i];
    const yl = sig.conv(tk - 1e-3);
    const yr = sig.conv(tk + 1e-3);
    const diff = Math.abs(yr - yl);
    if (i === 0 || diff > maxJump) {
      sampleTk = tk;
      yLeftSample = yl;
      yRightSample = yr;
      if (diff > maxJump) maxJump = diff;
    }
  }
  const tkStr = fmtNum(sampleTk);
  let boundaryProof;
  if (critPts.length === 0) {
    boundaryProof = L('\\text{No finite transition boundaries}', '\\text{Sem fronteiras finitas}', '\\text{Sin fronteras finitas}');
  } else if (maxJump < 0.06) {
    boundaryProof = `y(${tkStr}^-) = ${yLeftSample.toFixed(3)} = y(${tkStr}^+) \\implies \\Delta y \\approx 0`;
  } else {
    boundaryProof = `y(${tkStr}^-) = ${yLeftSample.toFixed(2)}, \\; y(${tkStr}^+) = ${yRightSample.toFixed(2)} \\implies \\Delta y = ${maxJump.toFixed(2)}`;
  }
  push(L('Boundary Continuity Check (UFPA Zero-Error Test)', 'Teste de Fronteira (Conferência de Erro Zero da UFPA)', 'Prueba de Frontera (Comprobación de Error Cero de la UFPA)'),
    boundaryProof,
    critPts.length === 0
      ? null
      : maxJump < 0.06
        ? L('Neighboring regions give the same value at the boundary: no jump.',
          'As regiões vizinhas dão o mesmo valor na fronteira: não há salto.',
          'Las regiones vecinas dan el mismo valor en la frontera: no hay salto.')
        : L('A jump in y(t) only happens when the signals contain impulses.',
          'Um salto em y(t) só acontece quando os sinais têm impulsos.',
          'Un salto en y(t) solo ocurre cuando las señales tienen impulsos.'));

  // Expressão final por ramos: a do exemplo, ou a deduzida quando o exemplo só tem a integral
  const useDerived = an && an.allVerified && (sig.regions || []).some((r) => /\\int/.test(r.latex));
  const rows = useDerived
    ? an.regions.map((r) => `${latexT(r.result)}, & ${r.range}`)
    : (sig.regions && sig.regions.length
      ? sig.regions.map((r) => `${(isEn && r.latexEn ? r.latexEn : r.latex).replace(/^y\(t\)\s*=\s*/, '')}, & ${r.range}`)
      : ['(x \\ast h)(t), & t \\in \\mathbb{R}']);
  push(L('Piecewise Solution y(t)', 'Expressão Final por Ramos', 'Expresión Final por Tramos'),
    `y(t) = \\begin{cases} ${rows.join(' \\\\[4pt] ')} \\end{cases}`);
  return lines;
}

// Com um modo de exploração ativo, as linhas do modo vêm primeiro e as do passo
// continuam descrevendo o x(t) original (calc.base).
/** Linhas do caderno do módulo e passo atuais: [{ label, latex }]. */
function computeNotebookLines(isEn) {
  return getModule(state.activeModule).notebook.lines(isEn);
}

/** Conteúdo atual do caderno, para outras apresentações (ex.: o caderno em foco). */
export function getNotebookSnapshot() {
  return { lines: computeNotebookLines(state.lang === 'en') || [] };
}

export function updateNotebookUI(animateHandwriting = false) {
  const dict = I18N[state.lang] || I18N.pt;
  const isEn = state.lang === 'en';
  // Todo módulo traz o próprio caderno: { lines(isEn), table(container, isEn) } e
  // metric(isEn) → { label, latex } ou renderMetric(elemento, isEn).
  const custom = getModule(state.activeModule).notebook;

  // 1. Barra de Métricas Instantâneas
  const metricsEl = document.getElementById('live-step-metrics');
  if (metricsEl) {
    if (custom.renderMetric) {
      // Módulos com métrica de formato próprio escrevem direto no elemento
      custom.renderMetric(metricsEl, isEn);
    } else {
      const m = custom.metric(isEn);
      metricsEl.innerHTML = '<span class="font-semibold text-sec"></span><span></span>';
      metricsEl.firstChild.textContent = m.label;
      metricsEl.lastChild.innerHTML = latexToHtml(m.latex);
    }
  }

  // 2. A dedução em si é escrita na folha do caderno em foco, que ouve este aviso
  window.dispatchEvent(new CustomEvent('notebook-updated'));

  // 3. Tabela de Regiões / Espectro
  const regContainer = document.getElementById('regions-table');
  if (regContainer) {
    regContainer.innerHTML = '';
    custom.table(regContainer, isEn);
  }
}

// ============================================================================
// Cadernos dos módulos de convolução, série de Fourier e CTFT
// (ligados aos módulos em js/modules/*.js pelo gancho `notebook`)
// ============================================================================

export function convolutionNotebookLines() {
  return buildNotebookLinesConvolution(getEffectiveSignals());
}

export function fourierNotebookLines() {
  return buildNotebookLinesFourier(state.fourierCalculated);
}

export function ctftNotebookLines() {
  return buildNotebookLinesCTFT(state.ctftCalculated);
}

export function convolutionNotebookMetric(metricsEl, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  const sig = getEffectiveSignals();
  if (state.step === 1) {
    metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.sampleTau}</span><span>${latexToHtml(`\\tau = ${state.tauSweep.toFixed(2)}`)}</span>`;
  } else if (state.step === 2) {
    metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.reflection}</span><span>${latexToHtml(`\\theta = ${Math.round((state.flipAngle / Math.PI) * 180)}^\\circ`)}</span>`;
  } else {
    metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.currentParam}</span><span>${latexToHtml(`t = ${state.t.toFixed(2)} \\implies y(t) = ${sig.conv(state.t).toFixed(4)}`)}</span>`;
  }
}

export function fourierNotebookMetric(metricsEl, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  const calc = state.fourierCalculated;
  if (calc) {
    if (state.step === 1) {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.fundFreq}</span><span>${latexToHtml(`\\omega_0 = ${calc.w0.toFixed(2)}\\text{ rad/s}, \\; f_0 = ${calc.f0.toFixed(2)}\\text{ Hz}`)}</span>`;
    } else if (state.step === 2) {
      const symBadge =
        calc.symmetryType === 'quarter_even'
          ? isEn ? '\\text{Quarter-Wave Even } (b_n=0)' : tx('\\text{Quarto de Onda Par } (b_n=0)', '\\text{Cuarto de Onda Par } (b_n=0)')
          : calc.symmetryType === 'quarter_odd'
          ? isEn ? '\\text{Quarter-Wave Odd } (a_n=0)' : tx('\\text{Quarto de Onda Ímpar } (a_n=0)', '\\text{Cuarto de Onda Impar } (a_n=0)')
          : calc.symmetryType === 'even'
          ? isEn ? '\\text{Even } (b_n=0)' : '\\text{Par } (b_n=0)'
          : calc.symmetryType === 'odd'
          ? isEn ? '\\text{Odd } (a_0=a_n=0)' : tx('\\text{Ímpar } (a_0=a_n=0)', '\\text{Impar } (a_0=a_n=0)')
          : calc.symmetryType.includes('half')
          ? isEn ? '\\text{Half-Wave}' : tx('\\text{Meia-Onda}', '\\text{Media Onda}')
          : isEn ? '\\text{General}' : tx('\\text{Geral}', '\\text{General}');
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.symmClass}</span><span>${latexToHtml(symBadge)}</span>`;
    } else if (state.step === 3) {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.activeHarm}</span><span>${latexToHtml(`N = ${calc.harmonics.length}, \\; \\eta = ${calc.efficiency.toFixed(1)}\\%`)}</span>`;
    } else {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.approxAtT}</span><span>${latexToHtml(`S_N(${state.t.toFixed(2)}) = ${calc.reconstruct(state.t).toFixed(4)}`)}</span>`;
    }
  }
}

export function ctftNotebookMetric(metricsEl, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  const calc = state.ctftCalculated?.base || state.ctftCalculated;
  if (calc) {
    const x0Val = calc.valX0 !== undefined ? calc.valX0 : calc.fnMag(0);
    if (state.step === 1) {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.metricEnergy}</span><span>${latexToHtml(`E_x = ${calc.energyTime.toFixed(3)}\\text{ J}`)}</span>`;
    } else if (state.step === 2) {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">DC X(0)</span><span>${latexToHtml(`X(0) = ${x0Val.toFixed(3)}`)}</span>`;
    } else if (state.step === 3) {
      const ph0 = x0Val >= 0 ? '0' : '\\pi';
      metricsEl.innerHTML = `<span class="font-semibold text-sec">|X(0)|</span><span>${latexToHtml(`|X(0)| = ${calc.fnMag(0).toFixed(2)}, \\; \\angle X(0) = ${ph0}`)}</span>`;
    } else {
      metricsEl.innerHTML = `<span class="font-semibold text-sec">${dict.metricBridge}</span><span>${latexToHtml(`T_0 = ${calc.T0.toFixed(1)}\\text{s} \\implies \\Delta\\omega = ${calc.w0.toFixed(2)}`)}</span>`;
    }
  }
}

export function convolutionNotebookTable(regContainer, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  // Header UFPA da Tabela de Convolução com 3 colunas claras
  const tableHeader = document.createElement('div');
  tableHeader.className = 'table-header-ufpa grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
  tableHeader.innerHTML = `
    <span>${isEn ? 'Regime / Overlap' : tx('Regime / Sobreposição', 'Régimen / Solapamiento')}</span>
    <span>${isEn ? 'Interval of t' : 'Intervalo de t'}</span>
    <span class="text-right">${isEn ? 'Result y(t)' : tx('Expressão y(t)', 'Expresión y(t)')}</span>
  `;
  regContainer.appendChild(tableHeader);

  const sig = getEffectiveSignals();
  const regionsList = sig.regions || [];
  const [fA, fB] = sig.supportFixed;
  const [mA, mB] = sig.supportMoving;
  const bothFinite = Number.isFinite(fA) && Number.isFinite(fB) && Number.isFinite(mA) && Number.isFinite(mB);
  const activeIndices = regionsList
    .map((r, i) => (!isZeroRegion(r) ? i : -1))
    .filter((i) => i !== -1);

  regionsList.forEach((reg, idx) => {
    const isCurrent = state.step >= 3 && reg.test(state.t);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-3 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;

    let regimeLabel = isEn ? 'Full Overlap' : tx('Sobreposição Total', 'Solapamiento Total');
    if (isZeroRegion(reg)) {
      regimeLabel = idx === 0
        ? (isEn ? 'No Overlap (t < tin)' : tx('Sem Sobreposição (t < tin)', 'Sin Solapamiento (t < tin)'))
        : (isEn ? 'No Overlap (t > tout)' : tx('Sem Sobreposição (t > tout)', 'Sin Solapamiento (t > tout)'));
    } else {
      const activePos = activeIndices.indexOf(idx);
      if (bothFinite) {
        if (activeIndices.length <= 1) {
          regimeLabel = isEn ? 'Active Overlap' : tx('Sobreposição Ativa', 'Solapamiento Activo');
        } else if (activePos === 0) {
          regimeLabel = isEn ? 'Partial Entry' : 'Entrada Parcial';
        } else if (activePos === activeIndices.length - 1) {
          regimeLabel = isEn ? 'Partial Exit' : tx('Saída Parcial', 'Salida Parcial');
        } else {
          regimeLabel = isEn ? 'Full Overlap' : tx('Sobreposição Total', 'Solapamiento Total');
        }
      } else if (activeIndices.length <= 1) {
        regimeLabel = isEn ? 'Continuous Overlap' : tx('Sobreposição Contínua', 'Solapamiento Continuo');
      } else if (activePos === 0 && Number.isFinite(fA) && Number.isFinite(mA)) {
        regimeLabel = isEn ? 'Partial Entry' : 'Entrada Parcial';
      } else {
        regimeLabel = isEn ? 'Full Overlap' : tx('Sobreposição Total', 'Solapamiento Total');
      }
    }

    btn.innerHTML = `
      <span class="text-[10px] font-medium text-mut truncate">${regimeLabel}</span>
      <span class="reg-range text-[11px] font-mono-code font-bold"></span>
      <span class="reg-expr text-[11px] text-right font-medium truncate"></span>
    `;
    renderMath(btn.querySelector('.reg-range'), reg.range, false);
    renderMath(btn.querySelector('.reg-expr'), isEn && reg.latexEn ? reg.latexEn : reg.latex, false);
    btn.addEventListener('click', () => {
      state.isPlaying = false;
      state.t = reg.sampleT;
      if (state.step < 3) state.step = 4;
      document.querySelectorAll('.step-card, .zen-step-btn').forEach((b) => {
        b.classList.toggle('active', Number(b.getAttribute('data-step')) === state.step);
      });
      const slider = document.getElementById('t-slider');
      if (slider) {
        slider.min = '-2.5';
        slider.max = '6.0';
        slider.step = '0.02';
        slider.value = state.t;
      }
      const titleEl = document.getElementById('slider-param-title');
      if (titleEl) titleEl.textContent = state.step === 3 ? dict.sliderShift3 : dict.sliderShift4;
      const badge = document.getElementById('t-readout-badge');
      if (badge) badge.textContent = `t = ${state.t.toFixed(2)}`;
      const zenBadge = document.getElementById('zen-t-readout');
      if (zenBadge) zenBadge.textContent = `t = ${state.t.toFixed(2)}`;
      document.querySelectorAll('.play-toggle-btn').forEach((pb) => {
        const pIcon = pb.querySelector('.icon-play');
        const paIcon = pb.querySelector('.icon-pause');
        if (pIcon) pIcon.classList.remove('hidden');
        if (paIcon) paIcon.classList.add('hidden');
      });
      const lblPlay = document.getElementById('lbl-play');
      if (lblPlay) lblPlay.textContent = dict.btnPlayPlay;
      updateNotebookUI(false);
      updateScene3D();
    });
    regContainer.appendChild(btn);
  });
}

export function fourierNotebookTable(regContainer, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  const calc = state.fourierCalculated;
  if (calc) {
    // Barra de Eficiência de Parseval
    const pBar = document.createElement('div');
    pBar.className = 'mb-2 p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-col gap-1';
    pBar.innerHTML = `
      <div class="flex items-center justify-between text-[10px]">
        <span class="font-medium text-sec">${dict.parsevalEfficiency}: <b>${calc.efficiency.toFixed(1)}%</b></span>
        <span class="font-mono-code text-mut">P_N = ${calc.harmonicPower.toFixed(2)}W / ${calc.totalPower.toFixed(2)}W</span>
      </div>
      <div class="w-full bg-[var(--slider-track)] h-1.5 rounded-full overflow-hidden">
        <div class="bg-[var(--c-conv)] h-full transition-all" style="width: ${calc.efficiency}%"></div>
      </div>
    `;
    regContainer.appendChild(pBar);

    // Tabela de Harmônicas
    calc.harmonics.slice(0, 10).forEach((h) => {
      const isHighlighted = state.highlightedHarmonic === h.n;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-row w-full text-left px-2 py-1 rounded flex items-center justify-between gap-2 ui-control ${isHighlighted ? 'active font-bold' : ''}`;
      const thetaPi = (h.theta / Math.PI).toFixed(2);
      const valStr = state.fourierForm === 'exp'
        ? `|D_{${h.n}}| = ${h.dnMagnitude.toFixed(3)}, \\; \\angle D = ${thetaPi}\\pi`
        : state.fourierForm === 'trig'
        ? `a_{${h.n}} = ${h.an.toFixed(3)}, \\; b_{${h.n}} = ${h.bn.toFixed(3)}`
        : `C_{${h.n}} = ${h.cn.toFixed(3)}, \\; \\theta_{${h.n}} = ${thetaPi}\\pi`;

      btn.innerHTML = `
        <span class="reg-range text-[10px] font-mono-code">n = ${h.n}</span>
        <span class="reg-expr text-[10px]"></span>
      `;
      renderMath(btn.querySelector('.reg-expr'), valStr, false);

      btn.addEventListener('click', () => {
        state.highlightedHarmonic = state.highlightedHarmonic === h.n ? null : h.n;
        updateAudioSynth(); // toca só a harmônica isolada (ou volta ao sinal completo)
        updateNotebookUI(false);
        updateScene3D();
      });
      regContainer.appendChild(btn);
    });
  }
}

export function ctftNotebookTable(regContainer, isEn) {
  const dict = I18N[state.lang] || I18N.pt;
  // Header UFPA da Tabela de Transformadas Notáveis
  const tableHeader = document.createElement('div');
  tableHeader.className = 'grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
  tableHeader.innerHTML = `
    <span>${dict.ctftColSignal}</span>
    <span>${dict.ctftColTransform}</span>
    <span class="text-right">${dict.ctftColPair}</span>
  `;
  regContainer.appendChild(tableHeader);

  Object.entries(BUILTIN_CTFT_PRESETS).forEach(([key, p]) => {
    const isCurrent = state.ctftPresetKey === key;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-3 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;
    btn.innerHTML = `
      <span class="text-[10px] font-mono-code">${loc(p, 'title')}</span>
      <span class="ctft-formula text-[10px] truncate"></span>
      <span class="text-[9px] text-mut text-right truncate">${key === 'bridge' ? 'Eugene Khutoryansky' : dict.ctftNotablePair}</span>
    `;
    renderMath(btn.querySelector('.ctft-formula'), p.latexX, false);
    btn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('select-ctft-preset', { detail: { key } }));
    });
    regContainer.appendChild(btn);
  });
  renderCTFTPropertyTable(regContainer, isEn);
}

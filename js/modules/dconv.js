// ============================================================================
// MODULES/DCONV.JS — Convolução discreta (soma de convolução)
// ----------------------------------------------------------------------------
// Palco: quatro "trilhos" de hastes que compartilham o mesmo eixo horizontal k.
//   fundo  → x[k]
//   2º     → h[k], depois h[-k] (reflexão) e h[n-k] (deslocamento)
//   3º     → os produtos x[k]·h[n-k]
//   frente → y[n], que nasce na posição k = n
// Passos: 1 troca n → k, 2 reflexão, 3 deslocamento e produtos, 4 somatório.
// Módulo totalmente plugável: cena, caderno e galeria vivem aqui.
// ============================================================================

import { layerOn } from '../layers.js';
import { state } from '../state.js';
import { renderMath } from '../math-engine.js';
import { DCONV_PRESETS, calculateDConvData, seqAt, seqEnd, seqLatex } from '../dconv-engine.js';
import { registerModule } from './registry.js';
import { renderSequenceEditor } from './seq-editor.js';
import { loc, tx } from '../lang.js';

// ---- Geometria do palco -----------------------------------------------------
const X_HALF = 4.5;     // o eixo k ocupa x ∈ [-4.5, 4.5]
const Z_X = 0.6;        // trilho de x[k] (fundo; a câmera fica em +z)
const Z_H = 2.4;        // trilho de h
const Z_P = 4.2;        // trilho dos produtos
const Z_Y = 6.0;        // trilho de y[n] (frente)
const AMP = 1.4;        // altura de uma amostra unitária
const Y_MAX_HEIGHT = 2.1;

let tickAcc = 0;

export function recomputeDConv() {
  state.dconvCalculated = calculateDConvData(state.dconvPresetKey, state.dconvCustom);
  const d = state.dconvCalculated;
  state.dconvPresetKey = d.presetKey;
  state.dconvN = Math.max(d.nMin, Math.min(d.nMax, Math.round(state.dconvN)));
  state.dconvK = Math.max(d.kMin, Math.min(d.kMax, Math.round(state.dconvK)));
  return d;
}

function calc() {
  return state.dconvCalculated || recomputeDConv();
}

export function selectDConvPreset(key) {
  if (!DCONV_PRESETS[key] && key !== 'custom') return;
  state.dconvPresetKey = key;
  state.dconvCalculated = calculateDConvData(key, state.dconvCustom);
  state.dconvN = state.dconvCalculated.yStart + 1;
  state.dconvK = state.dconvCalculated.x.start;
}

// ---- Formatação -------------------------------------------------------------
const num = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};
/** Número entre parênteses quando negativo, para entrar em produtos e somas. */
const paren = (v) => (v < 0 ? `(${num(v)})` : num(v));

// ---- Cena -------------------------------------------------------------------
function renderScene(scene, dt) {
  const frame = scene.begin(dt);
  if (!frame) return;
  const { pal, strokeScale } = frame;
  const d = calc();
  const n = state.dconvN;
  const step = state.step;
  const showProduct = step >= 3;

  const span = Math.max(1, d.kMax - d.kMin);
  const xOfK = (k) => -X_HALF + ((k - d.kMin) / span) * 2 * X_HALF;
  const half = (X_HALF / span) * 0.9; // meia largura de uma "casa" do eixo k
  const yScale = AMP * Math.min(1, Y_MAX_HEIGHT / (AMP * Math.max(d.maxAbsY, 1e-9)));
  // Camadas próprias (declaradas no registro, no fim do arquivo)
  const showProductsLane = showProduct && layerOn('dconvProducts');
  const showOverlap = layerOn('dconvOverlap');
  const showIndex = layerOn('dconvIndexLabels');
  const showHistory = layerOn('dconvOutputHistory');
  const lanes = showProduct ? [Z_X, Z_H, ...(showProductsLane ? [Z_P] : []), Z_Y] : [Z_X, Z_H];
  const zFront = lanes[lanes.length - 1];

  // 1. Piso: uma linha por inteiro k, atravessando os trilhos
  if (layerOn('grid')) {
    for (let k = d.kMin; k <= d.kMax; k++) {
      scene.line({ x: xOfK(k), y: 0, z: Z_X }, { x: xOfK(k), y: 0, z: zFront }, k === 0 ? pal.gridMain : pal.gridSub, k === 0 ? 1.2 : 0.8);
    }
  }

  // 2. Faixa de sobreposição: os k em que x[k] e h[n-k] são ambos não nulos
  const range = showProduct ? d.overlapRange(n) : null;
  if (range && showOverlap) {
    const zBand = showProductsLane ? Z_P : Z_H;
    scene.polygon([
      { x: xOfK(range.lo) - half, y: 0, z: Z_X }, { x: xOfK(range.hi) + half, y: 0, z: Z_X },
      { x: xOfK(range.hi) + half, y: 0, z: zBand }, { x: xOfK(range.lo) - half, y: 0, z: zBand }
    ], pal.prodSliceFill, pal.prodSliceStroke, 1);
  }
  // Guia de n: da origem de h[n-k] (k = n) até a haste de y[n]
  if (showIndex && showProduct && n >= d.kMin && n <= d.kMax) {
    scene.line({ x: xOfK(n), y: 0, z: Z_H }, { x: xOfK(n), y: 0, z: Z_Y }, pal.conv, 1.6 * strokeScale, [5, 4]);
  }

  // Eixos dos trilhos
  lanes.forEach((z) => {
    scene.line({ x: -X_HALF - 0.3, y: 0, z }, { x: X_HALF + 0.3, y: 0, z }, pal.axis, 1.4 * strokeScale);
  });

  /** Hastes de fn(k) num trilho; `inSupport(k)` decide onde desenhar o ponto de valor zero. */
  const drawLane = (z, fn, inSupport, color, scale, opts = {}) => {
    for (let k = d.kMin; k <= d.kMax; k++) {
      if (!inSupport(k)) continue;
      const v = fn(k);
      const base = { x: xOfK(k), y: 0, z };
      const strong = opts.highlight === k;
      const width = (strong ? 3.4 : 2.4) * strokeScale;
      const radius = (strong ? 5.2 : 3.6) * strokeScale;
      if (Math.abs(v) < 1e-9) scene.dot(base, radius * 0.7, color);
      else scene.stem(base, { ...base, y: v * scale }, color, width, radius);
    }
  };

  // Passos 1 e 2: o slider escolhe uma amostra k, destacada nos dois trilhos
  const probeK = showProduct ? null : state.dconvK;
  if (probeK !== null && showOverlap) {
    scene.polygon([
      { x: xOfK(probeK) - half, y: 0, z: Z_X - 0.3 }, { x: xOfK(probeK) + half, y: 0, z: Z_X - 0.3 },
      { x: xOfK(probeK) + half, y: 0, z: Z_H + 0.3 }, { x: xOfK(probeK) - half, y: 0, z: Z_H + 0.3 }
    ], pal.prodSliceFill, pal.prodSliceStroke, 1);
  }

  // 3. Trilhos, do fundo para a frente
  drawLane(Z_X, (k) => seqAt(d.x, k), (k) => k >= d.x.start && k <= d.xEnd, pal.x1, AMP, { highlight: probeK });

  // h[k] → h[-k] → h[n-k]: o argumento de h em função de k
  const hArg = step === 1 ? (k) => k : step === 2 ? (k) => -k : (k) => n - k;
  drawLane(Z_H, (k) => seqAt(d.h, hArg(k)), (k) => hArg(k) >= d.h.start && hArg(k) <= d.hEnd, pal.x2, AMP, { highlight: probeK });

  if (showProduct) {
    if (showProductsLane) {
      drawLane(Z_P, (k) => seqAt(d.x, k) * seqAt(d.h, n - k), (k) => Boolean(range) && k >= range.lo && k <= range.hi, pal.prod, AMP);
    }
    // No passo 3 y[n] vai sendo construído; no passo 4 aparece inteiro.
    // Sem a camada do histórico, só a amostra do n atual fica no trilho.
    const lastShown = step === 3 ? n : d.yEnd;
    const inHistory = (m) => m >= d.yStart && m <= Math.min(lastShown, d.yEnd);
    scene.alpha = 0.9;
    drawLane(Z_Y, (m) => d.yAt(m), showHistory ? inHistory : (m) => m === n && inHistory(m), pal.conv, yScale, { highlight: n });
    scene.alpha = 1.0;
    if (showIndex && n >= d.kMin && n <= d.kMax && (n < d.yStart || n > d.yEnd)) {
      scene.ring({ x: xOfK(n), y: 0, z: Z_Y }, 5.2 * strokeScale, pal.conv, 2.2 * strokeScale);
    }
  }

  scene.end();

  // 4. Rótulos e leitura
  const left = -X_HALF - 0.55;
  const hLatex = step === 1 ? 'h[k]' : step === 2 ? 'h[-k]' : `h[${n}-k]`.replace('[0-k]', '[-k]');
  const yNow = d.yAt(n);
  const nVisible = showProduct && n >= d.kMin && n <= d.kMax;
  scene.labels([
    { slot: 'lbl-x1', latex: 'x[k]', x: left, y: 0.75, z: Z_X },
    { slot: 'lbl-x2', latex: hLatex, x: left, y: 0.75, z: Z_H },
    { slot: 'lbl-b1', latex: `x[k]\\,${hLatex}`, x: left, y: 0.7, z: Z_P, visible: showProductsLane },
    { slot: 'lbl-conv', latex: 'y[n]', x: left, y: 0.6, z: Z_Y, visible: showProduct },
    { slot: 'lbl-tau', latex: 'k', x: X_HALF + 0.5, y: -0.1, z: Z_X },
    { slot: 'lbl-t', latex: 'n', x: X_HALF + 0.5, y: -0.1, z: Z_Y, visible: showProduct },
    {
      slot: 'lbl-z',
      latex: probeK === null ? '' : `x[${probeK}] = ${num(seqAt(d.x, probeK))},\\; ${step === 1 ? `h[${probeK}]` : `h[${-probeK}]`} = ${num(seqAt(d.h, hArg(probeK)))}`,
      x: probeK === null ? 0 : xOfK(probeK), y: AMP + 0.75, z: Z_X, visible: probeK !== null && showIndex
    },
    {
      slot: 'lbl-b2',
      latex: `y[${n}] = ${num(yNow)}`,
      x: nVisible ? xOfK(n) : 0, y: Math.max(yNow * yScale, 0) + 0.45, z: Z_Y,
      visible: nVisible && showIndex
    }
  ]);
  scene.livePill(showProduct
    ? `y[${n}] = \\sum_{k} x[k]\\,h[${n}-k] = ${num(yNow)}`
    : 'y[n] = \\sum_{k=-\\infty}^{+\\infty} x[k]\\,h[n-k]');
}

// ---- Caderno ----------------------------------------------------------------
// Cada passo escreve a conta inteira: troca de variável, reflexão com as
// amostras, aritmética dos índices do deslocamento, faixa de sobreposição com
// números, cada produto x[k]h[n-k], a soma, a regra do comprimento e, quando h
// é exponencial, a forma fechada pela série geométrica.

const MAX_ROWS = 7; // produtos listados um por linha; acima disso, os do meio viram ⋮

/** Suporte em texto: "0 ≤ n ≤ 4", ou "n ≥ 0" para sequência infinita. */
const supportText = (seq, end) => (seq.infinite ? `n ≥ ${seq.start}` : `${seq.start} ≤ n ≤ ${end}`);

/** "a - b" com o subtraendo entre parênteses quando negativo. */
const minus = (a, b) => `${a} - ${b < 0 ? `(${b})` : b}`;

/** Amostras em ordem invertida (h[-k]) com ↑ em k = 0; "…" à esquerda se a sequência é infinita. */
function reversedLatex(seq, maxItems = 7) {
  const shownCount = Math.min(seq.values.length, maxItems);
  const items = [];
  for (let i = shownCount - 1; i >= 0; i--) {
    const k = -(seq.start + i); // h[-k] = h[start + i] fica em k = -(start + i)
    const txt = num(seq.values[i]);
    items.push(k === 0 ? `\\underset{\\uparrow}{${txt}}` : txt);
  }
  const more = seq.values.length > maxItems ? '\\ldots,\\,' : '';
  const first = -(seq.start + shownCount - 1);
  const origin = first > 0 || -seq.start < 0 ? `_{\\;k \\ge ${first}}` : '';
  return `\\{${more}${items.join(',\\,')}\\}${origin}`;
}

/** y[n] completo com ↑ em n = 0, cinco amostras por linha (infinito: as primeiras dez e "…"). */
function resultLatex(d) {
  const count = Math.min(d.yEnd - d.yStart + 1, d.infinite ? 10 : 30);
  const items = d.y.values.slice(0, count).map((v, i) => (d.yStart + i === 0 ? `\\underset{\\uparrow}{${num(v)}}` : num(v)));
  if (d.infinite) items.push('\\ldots');
  const origin = d.yStart > 0 ? `_{\\;n \\ge ${d.yStart}}` : '';
  if (items.length <= 6) return `y[n] = \\{${items.join(',\\,')}\\}${origin}`;
  const rows = [];
  for (let i = 0; i < items.length; i += 5) rows.push(items.slice(i, i + 5).join(',\\,'));
  return `\\begin{aligned} y[n] &= \\{${rows[0]},\\, \\\\ ${rows.slice(1).map((r, i) => `&\\quad ${r}${i < rows.length - 2 ? ',\\,' : ''}`).join(' \\\\ ')}\\}${origin} \\end{aligned}`;
}

/** Soma de números quebrada em linhas curtas (folha estreita do celular). */
function sumRows(lhs, values, total) {
  const terms = values.map((v, i) => (i === 0 ? num(v) : (v < 0 ? `- ${num(-v)}` : `+ ${num(v)}`)));
  const rows = [];
  let row = '';
  terms.forEach((tm) => {
    if (row && (row + tm).length > 28) {
      rows.push(row.trim());
      row = '';
    }
    row += `${tm} `;
  });
  if (row.trim()) rows.push(row.trim());
  if (rows.length === 1) return `${lhs} = ${rows[0]} = ${num(total, 4)}`;
  return `\\begin{aligned} ${lhs} &= ${rows[0]} \\\\ ${rows.slice(1).map((r) => `&\\quad ${r}`).join(' \\\\ ')} \\\\ &= ${num(total, 4)} \\end{aligned}`;
}

/** h[n] = a^n u[n] (geométrica a partir de 0) e x[n] constante num intervalo: dados da forma fechada. */
function geometricCase(d) {
  const { x, h } = d;
  if (!h.infinite || h.start !== 0 || h.values.length < 3 || x.infinite) return null;
  const a = h.values[1] / h.values[0];
  if (!(Math.abs(a) < 1) || h.values.some((v, i) => Math.abs(v - h.values[0] * a ** i) > 1e-12)) return null;
  const c = x.values[0];
  if (h.values[0] !== 1 || x.values.some((v) => Math.abs(v - c) > 1e-12)) return null;
  return { a, c, x0: x.start, x1: seqEnd(x) };
}

function geometricLines(d, n, push, L) {
  const g = geometricCase(d);
  if (!g) return;
  const { a, c, x0, x1 } = g;
  const aS = num(a);
  const oneMinus = num(1 - a, 4);
  const cS = c === 1 ? '' : `${num(c)}\\,`;
  const idx = (off) => (off === 0 ? 'n' : `n${off > 0 ? '+' : '-'}${Math.abs(off)}`);
  if (n < x0) {
    push(L('Closed Form (geometric series)', 'Forma Fechada (série geométrica)', 'Forma Cerrada (serie geométrica)'),
      `n < ${x0} \\implies y[n] = 0`,
      L('Before x starts there is nothing to add.', 'Antes de x começar não há nada a somar.', 'Antes de que x empiece no hay nada que sumar.'));
    return;
  }
  const entering = n <= x1;
  const kHi = entering ? 'n' : String(x1);
  const mLo = entering ? '0' : idx(-x1);
  const mHi = idx(-x0);
  const M = entering ? n - x0 : x1 - x0;
  push(L('Closed Form: Sum in This Range', 'Forma Fechada: Soma Nesta Faixa', 'Forma Cerrada: Suma en Este Rango'),
    `\\begin{aligned} y[n] &= \\sum_{k=${x0}}^{${kHi}} ${cS}${aS}^{\\,n-k} \\\\ &\\overset{m = n-k}{=} ${cS}\\sum_{m=${mLo}}^{${mHi}} ${aS}^{\\,m} \\end{aligned}`,
    entering
      ? L(`For ${x0} ≤ n ≤ ${x1} the overlap is ${x0} ≤ k ≤ n; with m = n − k the exponent counts up from 0.`,
        `Para ${x0} ≤ n ≤ ${x1} a sobreposição é ${x0} ≤ k ≤ n; com m = n − k o expoente sobe a partir de 0.`,
        `Para ${x0} ≤ n ≤ ${x1} el solapamiento es ${x0} ≤ k ≤ n; con m = n − k el exponente sube desde 0.`)
      : L(`For n > ${x1} the whole of x is inside: ${x0} ≤ k ≤ ${x1}.`,
        `Para n > ${x1} o x inteiro está dentro: ${x0} ≤ k ≤ ${x1}.`,
        `Para n > ${x1} toda x está dentro: ${x0} ≤ k ≤ ${x1}.`));
  push(L('Geometric Series', 'Série Geométrica', 'Serie Geométrica'),
    `\\sum_{m=0}^{M} r^{m} = \\dfrac{1 - r^{M+1}}{1 - r}, \\quad r = ${aS}`,
    L('Finite geometric sum: valid for any r ≠ 1.', 'Soma geométrica finita: vale para qualquer r ≠ 1.', 'Suma geométrica finita: vale para cualquier r ≠ 1.'));
  const mDef = x0 === 0 ? 'M = n' : `M = n ${x0 > 0 ? '−' : '+'} ${Math.abs(x0)}`;
  const mPlus = idx(1 - x0).replace('-', ' − ').replace('+', ' + ');
  const closed = entering
    ? `${cS}\\dfrac{1 - ${aS}^{\\,${idx(1 - x0)}}}{${oneMinus}}`
    : `${cS}${aS}^{\\,${idx(-x1)}}\\,\\dfrac{1 - ${aS}^{${x1 - x0 + 1}}}{${oneMinus}}`;
  const rangeTxt = entering ? `${x0} \\le n \\le ${x1}` : `n > ${x1}`;
  push(L('Closed Form in This Range', 'Forma Fechada Nesta Faixa', 'Forma Cerrada en Este Rango'),
    entering
      ? `y[n] = ${closed}, \\quad ${rangeTxt}`
      : `\\begin{aligned} y[n] &= ${cS}${aS}^{\\,${idx(-x1)}} \\sum_{m=0}^{${x1 - x0}} ${aS}^{\\,m} \\\\ &= ${closed} \\end{aligned}`,
    entering
      ? L(`Here ${mDef}, so M + 1 = ${mPlus}.`, `Aqui ${mDef}, então M + 1 = ${mPlus}.`, `Aquí ${mDef}, así que M + 1 = ${mPlus}.`)
      : L(`Factor out ${aS}^(n−${x1}); the rest is a sum with ${x1 - x0 + 1} terms.`,
        `Coloque ${aS}^(n−${x1}) em evidência; o resto é uma soma de ${x1 - x0 + 1} termos.`,
        `Saque ${aS}^(n−${x1}) como factor común; el resto es una suma de ${x1 - x0 + 1} términos.`));
  const value = entering ? c * (1 - a ** (n - x0 + 1)) / (1 - a) : c * a ** (n - x1) * (1 - a ** (x1 - x0 + 1)) / (1 - a);
  const numeric = entering
    ? `${cS}\\dfrac{1 - ${aS}^{${n - x0 + 1}}}{${oneMinus}}`
    : `${cS}${aS}^{${n - x1}}\\,\\dfrac{1 - ${aS}^{${x1 - x0 + 1}}}{${oneMinus}}`;
  push(L(`Closed Form at n = ${n}`, `Forma Fechada em n = ${n}`, `Forma Cerrada en n = ${n}`),
    `y[${n}] = ${numeric} = ${num(value, 4)}`,
    L(`Same value as the term-by-term sum (${num(d.yAt(n), 4)}).`, `Mesmo valor da soma termo a termo (${num(d.yAt(n), 4)}).`, `Mismo valor que la suma término a término (${num(d.yAt(n), 4)}).`));
}

const notebook = {
  metric(isEn) {
    const d = calc();
    const n = state.dconvN;
    if (state.step === 1) return { label: isEn ? 'Convolution sum' : tx('Soma de convolução', 'Suma de convolución'), latex: 'y[n] = x[n] * h[n]' };
    if (state.step === 2) {
      return { label: isEn ? 'Length of y[n]' : tx('Comprimento de y[n]', 'Longitud de y[n]'), latex: d.infinite ? '\\infty' : `${d.lengthX} + ${d.lengthH} - 1 = ${d.lengthY}` };
    }
    return { label: isEn ? 'Current sample' : tx('Amostra atual', 'Muestra actual'), latex: `y[${n}] = ${num(d.yAt(n))}` };
  },

  lines(isEn) {
    const d = calc();
    const n = state.dconvN;
    const kS = state.dconvK;
    const L = (en, pt, es) => (isEn ? en : tx(pt, es));
    const lines = [];
    const push = (title, latex, note) => {
      lines.push({ label: `${state.step}.${lines.length + 1} ${title}:`, latex, ...(note ? { note } : {}) });
    };
    const xEnd = seqEnd(d.x);
    const hEnd = seqEnd(d.h);

    if (state.step === 1) {
      push(L('Convolution Sum Definition', 'Definição da Soma de Convolução', 'Definición de la Suma de Convolución'),
        'y[n] = \\sum_{k=-\\infty}^{+\\infty} x[k]\\,h[n-k]',
        L('Each output sample is a sum of products: no integral, just multiply and add.',
          'Cada amostra da saída é uma soma de produtos: sem integral, só multiplicar e somar.',
          'Cada muestra de la salida es una suma de productos: sin integral, solo multiplicar y sumar.'));
      push(L('Input Sequence', 'Sequência de Entrada', 'Secuencia de Entrada'),
        `\\begin{aligned} x[n] &= ${d.latexX} \\\\ &= ${seqLatex(d.x)} \\end{aligned}`,
        L(`The arrow ↑ marks n = 0. Nonzero for ${supportText(d.x, xEnd)}.`,
          `A seta ↑ marca n = 0. Não nula para ${supportText(d.x, xEnd)}.`,
          `La flecha ↑ marca n = 0. No nula para ${supportText(d.x, xEnd)}.`));
      push(L('Impulse Response', 'Resposta ao Impulso', 'Respuesta al Impulso'),
        `\\begin{aligned} h[n] &= ${d.latexH} \\\\ &= ${seqLatex(d.h, 6)} \\end{aligned}`,
        L(`Nonzero for ${supportText(d.h, hEnd)}.`, `Não nula para ${supportText(d.h, hEnd)}.`, `No nula para ${supportText(d.h, hEnd)}.`));
      push(L('Change of Variable n → k', 'Troca de Variável n → k', 'Cambio de Variable n → k'),
        'x[n] \\to x[k], \\qquad h[n] \\to h[k]',
        L('k runs over the samples being added; n becomes a fixed parameter of each sum.',
          'k percorre as amostras somadas; n vira um parâmetro fixo de cada soma.',
          'k recorre las muestras sumadas; n pasa a ser un parámetro fijo de cada suma.'));
      push(L(`Sample Under the Slider (k = ${kS})`, `Amostra Sob o Slider (k = ${kS})`, `Muestra Bajo el Deslizador (k = ${kS})`),
        `x[${kS}] = ${num(seqAt(d.x, kS))}, \\qquad h[${kS}] = ${num(seqAt(d.h, kS))}`);
      return lines;
    }

    if (state.step === 2) {
      push(L('Time Reversal of h', 'Reflexão de h no Tempo', 'Reflexión de h en el Tiempo'),
        'h[k] \\;\\longrightarrow\\; h[-k]',
        L('Sample h[j] moves to position k = −j: the list is read backwards.',
          'A amostra h[j] vai para a posição k = −j: a lista é lida de trás para frente.',
          'La muestra h[j] pasa a la posición k = −j: la lista se lee al revés.'));
      push(L('Reflected Samples', 'Amostras Refletidas', 'Muestras Reflejadas'),
        `h[-k] = ${reversedLatex(d.h, 6)}`,
        L('↑ still marks k = 0, which keeps the sample h[0].', '↑ continua marcando k = 0, que guarda a amostra h[0].', '↑ sigue marcando k = 0, que guarda la muestra h[0].'));
      push(L('Support of h[−k]', 'Suporte de h[−k]', 'Soporte de h[−k]'),
        d.h.infinite
          ? `\\begin{aligned} ${d.h.start} \\le -k &\\;\\xrightarrow{\\times(-1)}\\; ${-d.h.start} \\ge k \\\\ &\\iff k \\le ${-d.h.start} \\end{aligned}`
          : `\\begin{aligned} ${d.h.start} \\le -k \\le ${hEnd} &\\;\\xrightarrow{\\times(-1)}\\; ${-d.h.start} \\ge k \\ge ${-hEnd} \\\\ &\\iff ${-hEnd} \\le k \\le ${-d.h.start} \\end{aligned}`,
        L('Multiplying by −1 reverses the inequalities.', 'Multiplicar por −1 inverte as desigualdades.', 'Multiplicar por −1 invierte las desigualdades.'));
      push(L('Where y[n] Can Be Nonzero', 'Onde y[n] Pode Ser Não Nulo', 'Dónde y[n] Puede Ser No Nulo'),
        d.infinite
          ? `n \\ge ${d.x.start} + ${paren(d.h.start)} = ${d.yStart}`
          : `\\begin{aligned} n_{\\min} &= ${d.x.start} + ${paren(d.h.start)} = ${d.yStart} \\\\ n_{\\max} &= ${xEnd} + ${paren(hEnd)} = ${d.yEnd} \\end{aligned}`,
        L('First sample: both starts added; last sample: both ends added.',
          'Primeira amostra: soma dos inícios; última amostra: soma dos finais.',
          'Primera muestra: suma de los inicios; última muestra: suma de los finales.'));
      push(L('Length Rule', 'Regra do Comprimento', 'Regla de la Longitud'),
        d.infinite
          ? `L_x = ${d.x.infinite ? '\\infty' : d.lengthX},\\; L_h = ${d.h.infinite ? '\\infty' : d.lengthH} \\implies L_y = \\infty`
          : `L_y = L_x + L_h - 1 = ${d.lengthX} + ${d.lengthH} - 1 = ${d.lengthY}`,
        d.infinite
          ? L('An infinite sequence makes y infinite too.', 'Uma sequência infinita deixa y infinita também.', 'Una secuencia infinita hace que y también sea infinita.')
          : L(`Check: from n = ${d.yStart} to n = ${d.yEnd} there are ${d.yEnd} − (${d.yStart}) + 1 = ${d.lengthY} samples.`,
            `Conferência: de n = ${d.yStart} a n = ${d.yEnd} há ${d.yEnd} − (${d.yStart}) + 1 = ${d.lengthY} amostras.`,
            `Comprobación: de n = ${d.yStart} a n = ${d.yEnd} hay ${d.yEnd} − (${d.yStart}) + 1 = ${d.lengthY} muestras.`));
      push(L(`Sample Under the Slider (k = ${kS})`, `Amostra Sob o Slider (k = ${kS})`, `Muestra Bajo el Deslizador (k = ${kS})`),
        `h[-k]\\big|_{k = ${kS}} = h[${-kS}] = ${num(seqAt(d.h, -kS))}`);
      return lines;
    }

    // Passos 3 e 4: deslocamento para o n atual
    const range = d.overlapRange(n);
    const { terms, sum } = d.productAt(n);

    if (state.step === 3) {
      push(L(`Shift by n = ${n}`, `Deslocamento de n = ${n}`, `Desplazamiento de n = ${n}`),
        `h[-k] \\;\\longrightarrow\\; h[-(k-${paren(n)})] = h[${n}-k]`.replace('[0-k]', '[-k]').replace('-(k-0)', '-k'),
        L(`The origin of the reflected h moves to k = ${n} (right if n > 0, left if n < 0).`,
          `A origem do h refletido vai para k = ${n} (direita se n > 0, esquerda se n < 0).`,
          `El origen de h reflejada pasa a k = ${n} (derecha si n > 0, izquierda si n < 0).`));
      push(L('Index Arithmetic of h[n−k]', 'Aritmética dos Índices de h[n−k]', 'Aritmética de Índices de h[n−k]'),
        d.h.infinite
          ? `\\begin{aligned} ${d.h.start} \\le n-k &\\iff k \\le n - ${paren(d.h.start)} \\\\ &\\iff k \\le ${minus(n, d.h.start)} = ${n - d.h.start} \\end{aligned}`
          : `\\begin{aligned} ${d.h.start} \\le n-k \\le ${hEnd} &\\iff n-${paren(hEnd)} \\le k \\le n-${paren(d.h.start)} \\\\ &\\iff ${n - hEnd} \\le k \\le ${n - d.h.start} \\end{aligned}`,
        L(`Subtract n and multiply by −1; then put n = ${n}.`, `Subtraia n e multiplique por −1; depois ponha n = ${n}.`, `Reste n y multiplique por −1; luego ponga n = ${n}.`));
      const loArgs = d.h.infinite ? [`${d.x.start}`] : [`${d.x.start}`, `${n - hEnd}`];
      const hiArgs = d.x.infinite ? [`${n - d.h.start}`] : [`${xEnd}`, `${n - d.h.start}`];
      const loVal = Math.max(d.x.start, d.h.infinite ? -Infinity : n - hEnd);
      const hiVal = Math.min(d.x.infinite ? Infinity : xEnd, n - d.h.start);
      const rowFor = (name, fn, args, val) => (args.length === 1 ? `${name} &= ${args[0]}` : `${name} &= \\${fn}(${args.join(',\\ ')}) = ${val}`);
      push(L('Overlap Range of k', 'Faixa de Sobreposição em k', 'Rango de Solapamiento en k'),
        `\\begin{aligned} ${rowFor('k_{\\min}', 'max', loArgs, loVal)} \\\\ ${rowFor('k_{\\max}', 'min', hiArgs, hiVal)}${range ? '' : ` \\\\ k_{\\min} &> k_{\\max} \\implies \\emptyset`} \\end{aligned}`,
        range
          ? L(`x[k] lives in ${d.x.start} ≤ k ≤ ${d.x.infinite ? '∞' : xEnd}; keep the k common to both: ${range.hi - range.lo + 1} product(s).`,
            `x[k] vive em ${d.x.start} ≤ k ≤ ${d.x.infinite ? '∞' : xEnd}; ficam os k comuns aos dois: ${range.hi - range.lo + 1} produto(s).`,
            `x[k] vive en ${d.x.start} ≤ k ≤ ${d.x.infinite ? '∞' : xEnd}; quedan los k comunes a ambos: ${range.hi - range.lo + 1} producto(s).`)
          : L('No k is common to both supports: every product is zero.', 'Nenhum k é comum aos dois suportes: todo produto é zero.', 'Ningún k es común a los dos soportes: todo producto es cero.'));
      if (range) {
        const rowOf = (t) => `k = ${t.k}: &\\; x[${t.k}]\\,h[${n - t.k}] = ${paren(t.xk)} \\cdot ${paren(t.hk)} = ${num(t.prod, 4)}`;
        const rows = terms.length <= MAX_ROWS
          ? terms.map(rowOf)
          : [...terms.slice(0, MAX_ROWS - 2).map(rowOf), '&\\;\\vdots', rowOf(terms[terms.length - 1])];
        push(L('Each Product x[k]·h[n−k]', 'Cada Produto x[k]·h[n−k]', 'Cada Producto x[k]·h[n−k]'),
          `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
          L('Note the index of h: it is n − k, so it runs backwards while k runs forwards.',
            'Repare no índice de h: é n − k, então ele anda para trás enquanto k anda para frente.',
            'Observe el índice de h: es n − k, así que retrocede mientras k avanza.'));
        push(L('Add the Products', 'Soma dos Produtos', 'Suma de los Productos'),
          sumRows(`y[${n}]`, terms.map((t) => t.prod), sum),
          L(`This is the height of the y[n] stem at n = ${n}.`, `Esta é a altura da haste de y[n] em n = ${n}.`, `Esta es la altura del tallo de y[n] en n = ${n}.`));
      } else {
        push(L('Add the Products', 'Soma dos Produtos', 'Suma de los Productos'), `y[${n}] = 0`);
      }
      return lines;
    }

    // Passo 4
    push(L('Result (↑ marks n = 0)', 'Resultado (↑ marca n = 0)', 'Resultado (↑ marca n = 0)'),
      resultLatex(d),
      L('Each value is one sum of products, done for every n.', 'Cada valor é uma soma de produtos, feita para cada n.', 'Cada valor es una suma de productos, hecha para cada n.'));
    push(L('Length and Position', 'Comprimento e Posição', 'Longitud y Posición'),
      d.infinite
        ? `n \\ge ${d.x.start} + ${paren(d.h.start)} = ${d.yStart}, \\quad L_y = \\infty`
        : `\\begin{aligned} L_y &= ${d.lengthX} + ${d.lengthH} - 1 = ${d.lengthY} \\\\ n &= ${d.yStart}, \\ldots, ${d.yEnd} \\end{aligned}`);
    push(L(`Current Sample n = ${n}`, `Amostra Atual n = ${n}`, `Muestra Actual n = ${n}`),
      range
        ? `y[${n}] = \\sum_{k=${range.lo}}^{${range.hi}} x[k]\\,h[${n}-k] = ${num(sum, 4)}`.replace('[0-k]', '[-k]')
        : `y[${n}] = 0`,
      range
        ? null
        : L('Outside the range where the supports overlap.', 'Fora da faixa em que os suportes se sobrepõem.', 'Fuera del rango donde los soportes se solapan.'));
    geometricLines(d, n, push, L);
    push(L('Check: Sum of y = (Sum of x)·(Sum of h)', 'Conferência: Soma de y = (Soma de x)·(Soma de h)', 'Comprobación: Suma de y = (Suma de x)·(Suma de h)'),
      `\\sum_n y[n] = ${paren(d.sumX)} \\cdot ${paren(d.sumH)} = ${num(d.sumY)}`,
      L('Adding every product once, in any order, gives the product of the two sums.',
        'Somar todos os produtos uma vez, em qualquer ordem, dá o produto das duas somas.',
        'Sumar todos los productos una vez, en cualquier orden, da el producto de las dos sumas.'));
    push(L('Properties', 'Propriedades', 'Propiedades'),
      '\\begin{aligned} x * h &= h * x \\\\ x[n] * \\delta[n - n_0] &= x[n - n_0] \\end{aligned}');
    push(L('Bridge to the Z-Transform', 'Ponte com a Transformada Z', 'Puente con la Transformada Z'),
      'y[n] = x[n] * h[n] \\;\\longleftrightarrow\\; Y(z) = X(z)\\,H(z)',
      L('Convolving sequences is multiplying polynomials in z⁻¹.', 'Convoluir sequências é multiplicar polinômios em z⁻¹.', 'Convolucionar secuencias es multiplicar polinomios en z⁻¹.'));
    return lines;
  },

  table(container, isEn) {
    const d = calc();
    const header = document.createElement('div');
    header.className = 'grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
    ['n', isEn ? 'Overlap in k' : tx('Sobreposição em k', 'Solapamiento en k'), 'y[n]'].forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (i === 2) span.className = 'text-right';
      header.appendChild(span);
    });
    container.appendChild(header);

    for (let n = d.yStart; n <= d.yEnd; n++) {
      const isCurrent = state.dconvN === n;
      const range = d.overlapRange(n);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-3 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;
      const cells = [
        `n = ${n}`,
        range ? (range.lo === range.hi ? `k = ${range.lo}` : `${range.lo} \\le k \\le ${range.hi}`) : '-',
        num(d.yAt(n), 3)
      ].map((latex, i) => {
        const span = document.createElement('span');
        span.className = `text-[10px] truncate ${i === 2 ? 'text-right' : ''}`;
        renderMath(span, latex, false);
        return span;
      });
      btn.append(...cells);
      btn.addEventListener('click', () => {
        state.dconvN = n;
        window.dispatchEvent(new CustomEvent('module-preset-changed'));
      });
      container.appendChild(btn);
    }
  }
};

// ---- Galeria ----------------------------------------------------------------
function renderGallery(gallery, isEn, refresh) {
  renderSequenceEditor(gallery, {
    isEn,
    title: isEn ? 'Type your own x[n] and h[n]' : tx('Digite o seu x[n] e o seu h[n]', 'Escribe tu x[n] y tu h[n]'),
    active: state.dconvPresetKey === 'custom',
    fields: [
      { id: 'x', label: 'x[n]:', values: state.dconvCustom.x.values, start: state.dconvCustom.x.start, hasStart: true, maxLen: 12, startMin: -6, startMax: 6 },
      { id: 'h', label: 'h[n]:', values: state.dconvCustom.h.values, start: state.dconvCustom.h.start, hasStart: true, maxLen: 12, startMin: -6, startMax: 6 }
    ],
    onApply: (result) => {
      state.dconvCustom = { x: result.x, h: result.h };
      selectDConvPreset('custom');
      refresh();
    }
  });

  Object.entries(DCONV_PRESETS).forEach(([key, preset]) => {
    const isActive = state.dconvPresetKey === key;
    const data = isActive ? calc() : calculateDConvData(key);

    const card = document.createElement('div');
    card.className = `preset-pill rounded-lg p-2 cursor-pointer flex flex-col justify-between gap-1 relative ${isActive ? 'active' : ''}`;
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.setAttribute('aria-pressed', String(isActive));

    const title = document.createElement('span');
    title.className = 'text-[11px] font-bold truncate text-primary';
    title.textContent = loc(preset, 'title');
    const idea = document.createElement('span');
    idea.className = 'text-[9px] font-semibold truncate';
    idea.style.color = 'var(--c-conv)';
    idea.textContent = loc(preset, 'idea');

    const math = document.createElement('div');
    math.className = 'preset-math text-[10px] pt-0.5 truncate';
    renderMath(math, `h[n] = ${data.latexH}`, false);

    card.append(title, idea, math);
    const choose = () => {
      selectDConvPreset(key);
      refresh();
    };
    card.addEventListener('click', choose);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        choose();
      }
    });
    gallery.appendChild(card);
  });
}

// ---- Registro ---------------------------------------------------------------
export const dconvModule = registerModule({
  id: 'dconv',
  hash: 'dconv',
  i18n: { title: 'modDConvTitle', sub: 'modDConvSub', stepPrefix: 'stepDConv', regionsTitle: 'regionsDConvTitle' },
  zenLabel: 'y[n]',
  controls: [],
  hudTargets: [],          // as sequências vêm dos exemplos; não há editor livre
  defaultHudTarget: null,
  defaultSliderValue: 0,
  notebookEveryFrames: 6,
  cameraTarget: { x: 0, y: 0.5, z: 3.3 },
  mobileZoomOut: 1.25,   // recuo extra da câmera em telas estreitas

  // Camadas da cena (ver js/layers.js)
  layers: [
    {
      id: 'dconvProducts',
      default: true,
      label: { pt: 'Trilho dos produtos x[k]·h[n−k]', en: 'Products lane x[k]·h[n−k]', es: 'Carril de productos x[k]·h[n−k]' },
      hint: { pt: 'As hastes que são somadas para dar y[n] (passos 3 e 4)', en: 'The stems that are added to give y[n] (steps 3 and 4)', es: 'Los tallos que se suman para dar y[n] (pasos 3 y 4)' }
    },
    {
      id: 'dconvOverlap',
      default: true,
      label: { pt: 'Faixa de sobreposição em k', en: 'Overlap band in k', es: 'Franja de solapamiento en k' },
      hint: { pt: 'Os k em que x[k] e h[n−k] são não nulos (ou a amostra sob o slider)', en: 'The k where x[k] and h[n−k] are nonzero (or the sample under the slider)', es: 'Los k donde x[k] y h[n−k] son no nulos (o la muestra bajo el deslizador)' }
    },
    {
      id: 'dconvOutputHistory',
      default: true,
      label: { pt: 'Histórico de y[n]', en: 'y[n] history', es: 'Historial de y[n]' },
      hint: { pt: 'Amostras de y já calculadas; desligado, fica só a do n atual', en: 'Samples of y already computed; off, only the current n stays', es: 'Muestras de y ya calculadas; desactivado, queda solo la del n actual' }
    },
    {
      id: 'dconvIndexLabels',
      default: true,
      label: { pt: 'Guia e rótulos de índice', en: 'Index guide and labels', es: 'Guía y etiquetas de índice' },
      hint: { pt: 'Tracejado k = n e os valores x[k], h[−k], y[n] sobre o palco', en: 'Dashed k = n guide and the values x[k], h[−k], y[n] on the stage', es: 'Guía discontinua k = n y los valores x[k], h[−k], y[n] en el escenario' }
    }
  ],

  slider() {
    const d = calc();
    if (state.step < 3) {
      // Antes do deslocamento, n ainda não entrou: o slider percorre as amostras k
      return {
        titleKey: 'sliderDConvK', min: d.kMin, max: d.kMax, step: 1, keyStep: 1,
        get: () => state.dconvK,
        set: (v) => { state.dconvK = Math.max(d.kMin, Math.min(d.kMax, Math.round(v))); },
        badge: () => `k = ${state.dconvK}`
      };
    }
    return {
      titleKey: 'sliderDConvN', min: d.nMin, max: d.nMax, step: 1, keyStep: 1,
      get: () => state.dconvN,
      set: (v) => { state.dconvN = Math.max(d.nMin, Math.min(d.nMax, Math.round(v))); },
      badge: () => `n = ${state.dconvN}`
    };
  },

  onEnter() {
    recomputeDConv();
  },

  onStepEnter() {},

  tick(spd) {
    // Uma amostra por vez: k nos passos 1 e 2, n a partir do deslocamento
    const d = calc();
    tickAcc += 0.03 * spd;
    if (tickAcc < 1) return;
    tickAcc = 0;
    if (state.step < 3) {
      state.dconvK = state.dconvK >= d.kMax ? d.kMin : state.dconvK + 1;
      return;
    }
    state.dconvN = state.dconvN >= d.nMax ? d.nMin : state.dconvN + 1;
  },

  renderScene,
  notebook,
  renderGallery
});

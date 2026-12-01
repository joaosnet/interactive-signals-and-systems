// ============================================================================
// MODULES/DTFT.JS — Transformada de Fourier de Tempo Discreto
// ----------------------------------------------------------------------------
// Palco: três trilhos paralelos.
//   fundo  → hastes de x[n]
//   meio   → |X(e^{jΩ})| (contínuo em Ω)
//   frente → fase ∠X(e^{jΩ}) (só no passo 4)
// Passos: 1 definição, 2 soma parcial X_N(Ω) (convergência e Gibbs),
//         3 periodicidade 2π, 4 magnitude, fase e leitura como filtro.
// Módulo totalmente plugável: cena, caderno e galeria vivem aqui.
// ============================================================================

import { layerOn } from '../layers.js';
import { state } from '../state.js';
import { renderMath } from '../math-engine.js';
import { DTFT_PRESETS, calculateDTFTData, spectralEnergy, wrapOmega } from '../dtft-engine.js';
import { registerModule } from './registry.js';
import { renderSequenceEditor } from './seq-editor.js';
import { langKey, loc, tx } from '../lang.js';

// ---- Geometria do palco -----------------------------------------------------
const X_HALF = 4.5;
const Z_T = 0.4;        // trilho do tempo (fundo; a câmera fica em +z)
const Z_M = 3.4;        // trilho da magnitude
const Z_P = 6.2;        // trilho da fase
const N_VIEW = 10;      // hastes de n = -10 a 10
const AMP_T = 1.5;      // altura da maior amostra
const AMP_M = 2.0;      // altura do pico de |X|
const AMP_P = 1.0;      // altura de uma fase igual a π
const IMPULSE_H = 1.7;  // altura das setas de impulso
const N_MAX_TERMS = 40;

const OMEGA = { min: -3.14, max: 3.14 };
let sweepDir = 1;
let tickAcc = 0;

function paramOf(key) {
  const spec = DTFT_PRESETS[key]?.param;
  if (!spec) return null;
  const v = state.dtftParams[key];
  return Number.isFinite(v) ? v : spec.def;
}

export function recomputeDTFT() {
  const key = DTFT_PRESETS[state.dtftPresetKey] || state.dtftPresetKey === 'custom' ? state.dtftPresetKey : 'rect';
  state.dtftPresetKey = key;
  state.dtftCalculated = calculateDTFTData(key, paramOf(key), state.dtftCustom);
  if (state.dtftCalculated.paramSpec) state.dtftParams[key] = state.dtftCalculated.param;
  return state.dtftCalculated;
}

function calc() {
  return state.dtftCalculated || recomputeDTFT();
}

export function selectDTFTPreset(key) {
  if (!DTFT_PRESETS[key] && key !== 'custom') return;
  state.dtftPresetKey = key;
  recomputeDTFT();
}

// ---- Formatação -------------------------------------------------------------
const num = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};

function complexLatex(v, d = 2) {
  const eps = 0.5 * 10 ** -d;
  if (Math.abs(v.im) < eps) return num(v.re, d);
  if (Math.abs(v.re) < eps) return `${v.im < 0 ? '-' : ''}j${num(Math.abs(v.im), d)}`;
  return `${num(v.re, d)} ${v.im < 0 ? '-' : '+'} j${num(Math.abs(v.im), d)}`;
}

const FILTER_TEXT = {
  lowpass: { pt: 'passa-baixas', en: 'low-pass', es: 'pasa-bajos' },
  highpass: { pt: 'passa-altas', en: 'high-pass', es: 'pasa-altos' },
  allpass: { pt: 'passa-tudo', en: 'all-pass', es: 'pasa-todo' },
  impulses: { pt: 'impulsos', en: 'impulses', es: 'impulsos' }
};
const filterLabel = (d, isEn) => FILTER_TEXT[d.filterType || 'impulses'][langKey()];

/** A sequência cabe inteira na soma parcial de N termos de cada lado? */
function isExactAt(d, N) {
  if (d.isImpulsive || d.slowDecay) return false;
  for (let n = N + 1; n <= 60; n++) {
    if (d.fnSeq(n) !== 0 || d.fnSeq(-n) !== 0) return false;
  }
  return true;
}

// ---- Curvas (com cache: só recalcula quando par, parâmetro, N ou faixa mudam) --
const curveCache = new Map();
function cached(key, build) {
  if (!curveCache.has(key)) {
    if (curveCache.size > 24) curveCache.clear();
    curveCache.set(key, build());
  }
  return curveCache.get(key);
}

function exactCurve(d, W) {
  return cached(`x|${d.presetKey}|${d.signature}|${d.param}|${W}`, () => {
    const M = W > 4 ? 540 : 240;
    const pts = [];
    for (let i = 0; i <= M; i++) {
      const w = -W + (i / M) * 2 * W;
      pts.push({ w, mag: d.mag(w), phase: d.phase(w) });
    }
    return pts;
  });
}

function partialCurve(d, N, W) {
  return cached(`p|${d.presetKey}|${d.signature}|${d.param}|${N}|${W}`, () => {
    const M = 240;
    const pts = [];
    for (let i = 0; i <= M; i++) {
      const w = -W + (i / M) * 2 * W;
      const v = d.partialSum(w, N);
      pts.push({ w, mag: Math.hypot(v.re, v.im) });
    }
    return pts;
  });
}

// ---- Slider -----------------------------------------------------------------
function paramSlider(d) {
  const spec = d.paramSpec;
  if (!spec) return null;
  const name = spec.symbolText || spec.symbol;
  return {
    titleKey: 'sliderDtftParam', min: spec.min, max: spec.max, step: spec.step, keyStep: spec.step,
    get: () => paramOf(d.presetKey),
    set: (v) => { state.dtftParams[d.presetKey] = v; recomputeDTFT(); },
    badge: () => `${name} = ${spec.step === 1 ? paramOf(d.presetKey) : paramOf(d.presetKey).toFixed(2)}`
  };
}

function omegaSlider() {
  return {
    titleKey: 'sliderDtftOmega', ...OMEGA, step: 0.02, keyStep: 0.1,
    get: () => state.dtftOmega,
    set: (v) => { state.dtftOmega = v; },
    badge: () => `Ω = ${state.dtftOmega.toFixed(2)} rad`
  };
}

function termsSlider() {
  return {
    titleKey: 'sliderDtftN', min: 0, max: N_MAX_TERMS, step: 1, keyStep: 1,
    get: () => state.dtftN,
    set: (v) => { state.dtftN = Math.max(0, Math.min(N_MAX_TERMS, Math.round(v))); },
    badge: () => `N = ${state.dtftN}`
  };
}

// ---- Cena -------------------------------------------------------------------
function renderScene(scene, dt) {
  const frame = scene.begin(dt);
  if (!frame) return;
  const { pal, strokeScale } = frame;
  const d = calc();
  const step = state.step;
  const W = step === 3 ? 3 * Math.PI : Math.PI;      // faixa de Ω mostrada
  const xOfW = (w) => (w / W) * X_HALF;
  const xOfN = (n) => (n / N_VIEW) * X_HALF;
  const showPhase = step === 4 && !d.isImpulsive && layerOn('dtftPhase');
  const showProbe = step === 4 && layerOn('dtftProbe');
  const showTime = layerOn('dtftTimeStems');
  // Passo 3 sem as cópias: só o período fundamental (-π, π] fica desenhado
  const copies = step !== 3 || layerOn('dtftPeriodicCopies');
  const probe = state.dtftOmega;
  const N = state.dtftN;

  let maxAbs = 0;
  for (let n = -N_VIEW; n <= N_VIEW; n++) maxAbs = Math.max(maxAbs, Math.abs(d.fnSeq(n)));
  const tScale = AMP_T / Math.max(1, maxAbs) * (maxAbs < 1 ? 1 / Math.max(maxAbs, 1e-9) : 1);
  // Nos pares de impulsos a soma parcial cresce com N: normaliza pelo pico (N + 1/2)
  const mScale = d.isImpulsive ? IMPULSE_H / (N + 0.5) : AMP_M / Math.max(d.peakMag, 1e-9);

  // 1. Piso
  if (layerOn('grid')) {
    for (let n = -N_VIEW; n <= N_VIEW && showTime; n += 2) {
      scene.line({ x: xOfN(n), y: 0, z: Z_T - 0.35 }, { x: xOfN(n), y: 0, z: Z_T + 0.35 }, pal.gridSub, 0.8);
    }
    const zEnd = showPhase ? Z_P + 0.4 : Z_M + 0.4;
    for (let k = -3; k <= 3; k++) {
      const w = k * Math.PI;
      if (Math.abs(w) > W + 1e-9) continue;
      scene.line({ x: xOfW(w), y: 0, z: Z_M - 0.4 }, { x: xOfW(w), y: 0, z: zEnd }, Math.abs(k) === 1 ? pal.gridMain : pal.gridSub, Math.abs(k) === 1 ? 1.2 : 0.8, k === 0 ? [] : [4, 3]);
    }
  }
  // Passo 3: o período fundamental (-π, π] fica destacado
  if (step === 3) {
    scene.polygon([
      { x: xOfW(-Math.PI), y: 0, z: Z_M - 0.5 }, { x: xOfW(Math.PI), y: 0, z: Z_M - 0.5 },
      { x: xOfW(Math.PI), y: 0, z: Z_M + 0.5 }, { x: xOfW(-Math.PI), y: 0, z: Z_M + 0.5 }
    ], pal.convFill, pal.conv, 1);
  }

  // 2. Trilho do tempo: hastes de x[n] (camada que o professor pode esconder)
  if (showTime) scene.line({ x: -X_HALF - 0.3, y: 0, z: Z_T }, { x: X_HALF + 0.3, y: 0, z: Z_T }, pal.axis, 1.4 * strokeScale);
  for (let n = -N_VIEW; n <= N_VIEW && showTime; n++) {
    const v = d.fnSeq(n);
    const base = { x: xOfN(n), y: 0, z: Z_T };
    // No passo 2 as amostras que ainda não entraram na soma ficam apagadas
    const used = step !== 2 || Math.abs(n) <= N;
    scene.alpha = used ? 1.0 : 0.25;
    if (Math.abs(v) < 1e-9) scene.dot(base, 2.4 * strokeScale, pal.x1);
    else scene.stem(base, { ...base, y: v * tScale }, pal.x1, 2.2 * strokeScale, 3.4 * strokeScale);
  }
  scene.alpha = 1.0;

  // 3. Trilho da magnitude
  scene.line({ x: -X_HALF - 0.3, y: 0, z: Z_M }, { x: X_HALF + 0.3, y: 0, z: Z_M }, pal.axis, 1.4 * strokeScale);
  const toPts = (curve, scale) => curve.map((p) => ({ x: xOfW(p.w), y: p.mag * scale, z: Z_M }));

  const showReference = step !== 2 || layerOn('dtftReference');
  if (d.isImpulsive) {
    // Setas de impulso em ±Ω₀ e nas réplicas a cada 2π
    scene.alpha = step === 2 ? 0.35 : 1.0;
    if (showReference) d.impulses.forEach((imp) => {
      for (let k = -2; k <= 2; k++) {
        const w = imp.omega + k * 2 * Math.PI;
        if (Math.abs(w) > W || (!copies && k !== 0)) continue;
        const x = xOfW(w);
        scene.line({ x, y: 0, z: Z_M }, { x, y: IMPULSE_H, z: Z_M }, pal.conv, 3.0 * strokeScale);
        scene.polygon([
          { x: x - 0.11, y: IMPULSE_H - 0.02, z: Z_M }, { x: x + 0.11, y: IMPULSE_H - 0.02, z: Z_M },
          { x, y: IMPULSE_H + 0.26, z: Z_M }
        ], pal.conv, null, 0);
      }
    });
    scene.alpha = 1.0;
  } else if (showReference) {
    const curve = copies ? exactCurve(d, W) : exactCurve(d, W).filter((p) => Math.abs(p.w) <= Math.PI + 1e-9);
    const pts = toPts(curve, mScale);
    scene.alpha = step === 2 ? 0.35 : 1.0;
    scene.polygon([{ ...pts[0], y: 0 }, ...pts, { ...pts[pts.length - 1], y: 0 }], pal.convFill, null, 0);
    scene.polyline(pts, pal.conv, (step === 2 ? 1.8 : 2.8) * strokeScale);
    scene.alpha = 1.0;
  }
  if (step === 2) {
    scene.polyline(toPts(partialCurve(d, N, W), mScale), pal.prod, 2.8 * strokeScale);
  }

  // 4. Trilho da fase e sonda em Ω (passo 4)
  if (showPhase) {
    scene.line({ x: -X_HALF - 0.3, y: 0, z: Z_P }, { x: X_HALF + 0.3, y: 0, z: Z_P }, pal.axis, 1.4 * strokeScale);
    [-1, 1].forEach((s) => {
      scene.line({ x: -X_HALF, y: s * AMP_P, z: Z_P }, { x: X_HALF, y: s * AMP_P, z: Z_P }, pal.gridMain, 0.9, [3, 4]);
    });
    // Interrompe o traço onde a fase é indefinida ou salta (dobra em ±π ou troca de sinal de X)
    let seg = [];
    let prev = NaN;
    const flush = () => {
      if (seg.length > 1) scene.polyline(seg, pal.prod, 2.4 * strokeScale);
      seg = [];
    };
    exactCurve(d, W).forEach((p) => {
      if (Number.isNaN(p.phase) || Math.abs(p.phase - prev) > 2.0) flush();
      if (!Number.isNaN(p.phase)) seg.push({ x: xOfW(p.w), y: (p.phase / Math.PI) * AMP_P, z: Z_P });
      prev = p.phase;
    });
    flush();
  }
  if (showProbe) {
    const x = xOfW(probe);
    const m = d.mag(probe) * mScale;
    scene.line({ x, y: 0, z: Z_M }, { x, y: 0, z: showPhase ? Z_P : Z_M }, pal.x2, 1.4 * strokeScale, [4, 3]);
    if (!d.isImpulsive) scene.stem({ x, y: 0, z: Z_M }, { x, y: m, z: Z_M }, pal.x2, 2.4 * strokeScale, 4.6 * strokeScale);
    else scene.ring({ x, y: 0, z: Z_M }, 5 * strokeScale, pal.x2, 2.2 * strokeScale);
    if (showPhase) {
      const ph = d.phase(probe);
      if (!Number.isNaN(ph)) scene.stem({ x, y: 0, z: Z_P }, { x, y: (ph / Math.PI) * AMP_P, z: Z_P }, pal.x2, 2.4 * strokeScale, 4.6 * strokeScale);
    }
  }

  scene.end();

  // 5. Rótulos e leitura
  const tick = step === 3 ? ['3\\pi', '-3\\pi'] : ['\\pi', '-\\pi'];
  const probeMag = d.mag(probe);
  scene.labels([
    { slot: 'lbl-x1', latex: `x[n] = ${d.latexTime}`, x: -X_HALF * 0.6, y: AMP_T + 0.5, z: Z_T, visible: showTime },
    { slot: 'lbl-tau', latex: 'n', x: X_HALF + 0.55, y: -0.1, z: Z_T, visible: showTime },
    {
      slot: 'lbl-conv',
      latex: step === 2 ? `|X_{${N}}(\\Omega)|` : '|X(e^{j\\Omega})|',
      x: -X_HALF - 0.6, y: 1.0, z: Z_M
    },
    { slot: 'lbl-t', latex: '\\Omega', x: X_HALF + 0.95, y: -0.1, z: Z_M },
    { slot: 'lbl-z', latex: tick[0], x: X_HALF, y: -0.35, z: Z_M + 0.3 },
    { slot: 'lbl-x2', latex: tick[1], x: -X_HALF, y: -0.35, z: Z_M + 0.3 },
    { slot: 'lbl-b1', latex: '\\angle X(e^{j\\Omega})', x: -X_HALF - 0.6, y: 0.7, z: Z_P, visible: showPhase },
    {
      slot: 'lbl-b2',
      latex: `|X| = ${num(probeMag)}`,
      x: xOfW(probe), y: probeMag * mScale + 0.45, z: Z_M,
      visible: showProbe && !d.isImpulsive
    }
  ]);
  scene.livePill(`${d.latexTime} \\;\\longleftrightarrow\\; ${d.latexX}`);
}

// ---- Caderno ----------------------------------------------------------------
// Cada passo devolve linhas { label, latex, note? }: uma manipulação por linha,
// já com os números do par, do parâmetro e da sonda atuais. A numeração "p.i"
// é posta no fim por numbered(), então inserir uma linha não exige renumerar.

const sgn = (v, d = 2) => (v < 0 ? `- ${num(-v, d)}` : `+ ${num(v, d)}`);
const par = (v, d = 2) => (v < -0.5 * 10 ** -d ? `(${num(v, d)})` : num(v, d));
/** c·Ω sem o "1" quando c = 1. */
const cOm = (c, d = 2) => (Math.abs(c - 1) < 1e-12 ? '\\Omega' : `${num(c, d)}\\Omega`);
/** e^{jθ} com θ numérico (θ = 0 vira e^{j0}). */
const ejt = (theta) => `e^{${theta < -5e-3 ? '-' : ''}j${num(Math.abs(theta))}}`;
/** Argumento X(e^{jΩ}) escrito com o valor da sonda. */
const atW = (w) => `X(${ejt(w)})`;
const aligned = (rows) => `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`;
const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};
// As notas são texto puro (escritas à mão sob a fórmula): ^{…} e _{…} viram
// sobrescrito/subscrito Unicode quando todos os caracteres têm versão, e
// parênteses quando não têm (ex.: e^{−jΩn} → e^(−jΩn), W_N^{kn} → W_N^(kn)).
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ', k: 'ᵏ', m: 'ᵐ', j: 'ʲ', N: 'ᴺ', M: 'ᴹ', L: 'ᴸ', '+': '⁺', '−': '⁻', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾' };
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', n: 'ₙ', k: 'ₖ', m: 'ₘ', '+': '₊', '−': '₋', '-': '₋', '=': '₌', '(': '₍', ')': '₎' };
function plainNote(text) {
  if (!text) return text;
  const conv = (body, map, mark) => {
    const chars = [...body];
    if (chars.every((ch) => map[ch])) return chars.map((ch) => map[ch]).join('');
    return chars.length === 1 ? `${mark}${body}` : `${mark}(${body})`;
  };
  return text
    .replace(/\^\{([^{}]*)\}/g, (_, b) => conv(b, SUP, '^'))
    .replace(/_\{([^{}]*)\}/g, (_, b) => conv(b, SUB, '_'))
    .replace(/\^([0-9nNMLkm])(?![0-9a-zA-Z])/g, (_, b) => SUP[b]);
}
const numbered = (step, lines) => lines.map((l, i) => {
  const out = { ...l, label: plainNote(`${step}.${i + 1} ${l.label}`) };
  if (l.note) out.note = plainNote(l.note);
  else delete out.note;
  return out;
});

/** Suporte [lo, hi] das sequências de duração finita; null nas infinitas. */
function finiteSupport(d) {
  const finite = ['rect', 'movavg', 'diff', 'delta', 'custom'].includes(d.presetKey)
    || (d.presetKey === 'exp' && Math.abs(d.param) < 1e-9);
  if (!finite) return null;
  let lo = null;
  let hi = 0;
  for (let n = -30; n <= 30; n++) {
    if (Math.abs(d.fnSeq(n)) > 1e-12) {
      if (lo === null) lo = n;
      hi = n;
    }
  }
  return lo === null ? [0, 0] : [lo, hi];
}

/** Índices n com x[n] ≠ 0 e |n| ≤ N, na ordem em que a soma parcial cresce: 0, 1, −1, 2, −2, … */
function termOrder(d, N) {
  const out = [];
  for (let m = 0; m <= N; m++) {
    const cand = m === 0 ? [0] : [m, -m];
    cand.forEach((n) => { if (Math.abs(d.fnSeq(n)) > 1e-12) out.push(n); });
  }
  return out;
}

// Lado espectral de Parseval (integral numérica): guardado por par e parâmetro
let energyCache = { key: null, value: 0 };
function spectralSide(d) {
  const key = `${d.presetKey}|${d.signature}|${d.param}`;
  if (energyCache.key !== key) energyCache = { key, value: spectralEnergy(d, 4000) };
  return energyCache.value;
}

// ---- Passo 1: a forma fechada deduzida linha a linha -------------------------
function deltaDerivation(t) {
  return [
    {
      label: t('Sifting property:', 'Propriedade de amostragem do impulso:', 'Propiedad de muestreo del impulso:'),
      latex: 'X(e^{j\\Omega}) = \\sum_{n} \\delta[n]\\,e^{-j\\Omega n} = e^{-j\\Omega \\cdot 0} = 1',
      note: t('δ[n] is zero except at n = 0, so only the term n = 0 survives.', 'δ[n] é nulo fora de n = 0, então só sobra o termo n = 0.', 'δ[n] es nulo fuera de n = 0, así que solo queda el término n = 0.')
    },
    {
      label: t('Check with the inverse DTFT:', 'Conferência pela DTFT inversa:', 'Comprobación con la DTFT inversa:'),
      latex: '\\frac{1}{2\\pi}\\int_{-\\pi}^{\\pi} e^{j\\Omega n}\\,d\\Omega = \\frac{\\sin(\\pi n)}{\\pi n} = \\delta[n]',
      note: t('For n ≠ 0 the integral covers whole turns of e^{jΩn} and gives 0; for n = 0 it gives 2π/2π = 1.', 'Para n ≠ 0 a integral percorre voltas inteiras de e^{jΩn} e dá 0; para n = 0 dá 2π/2π = 1.', 'Para n ≠ 0 la integral recorre vueltas enteras de e^{jΩn} y da 0; para n = 0 da 2π/2π = 1.')
    },
    {
      label: t('Reading:', 'Leitura:', 'Lectura:'),
      latex: '|X(e^{j\\Omega})| = 1 \\;\\; \\forall\\,\\Omega',
      note: t('A flat spectrum: the impulse contains every frequency with the same weight.', 'Espectro plano: o impulso contém todas as frequências com o mesmo peso.', 'Espectro plano: el impulso contiene todas las frecuencias con el mismo peso.')
    }
  ];
}

function derivationLines(d, t) {
  const p = d.param;
  switch (d.presetKey) {
    case 'rect': {
      const M = p;
      const L = 2 * M + 1;
      const h = num(M + 0.5, 1);
      return [
        {
          label: t('Only the samples equal to 1 remain:', 'Só sobram as amostras iguais a 1:', 'Solo quedan las muestras iguales a 1:'),
          latex: `X(e^{j\\Omega}) = \\sum_{n=-${M}}^{${M}} e^{-j\\Omega n}`,
          note: t(`x[n] = 1 for |n| ≤ ${M} and 0 elsewhere: the infinite sum keeps L = 2M + 1 = ${L} terms.`, `x[n] = 1 para |n| ≤ ${M} e 0 fora: a soma infinita fica com L = 2M + 1 = ${L} termos.`, `x[n] = 1 para |n| ≤ ${M} y 0 fuera: la suma infinita conserva L = 2M + 1 = ${L} términos.`)
        },
        {
          label: t(`Change of index m = n + ${M}:`, `Troca de índice m = n + ${M}:`, `Cambio de índice m = n + ${M}:`),
          latex: `= e^{j${cOm(M)}}\\sum_{m=0}^{${2 * M}} e^{-j\\Omega m}`,
          note: t(`With n = m − ${M}, e^{−jΩn} = e^{j${M}Ω}·e^{−jΩm} and the limits become 0 … ${2 * M}.`, `Com n = m − ${M}, e^{−jΩn} = e^{j${M}Ω}·e^{−jΩm} e os limites viram 0 … ${2 * M}.`, `Con n = m − ${M}, e^{−jΩn} = e^{j${M}Ω}·e^{−jΩm} y los límites pasan a 0 … ${2 * M}.`)
        },
        {
          label: t('Finite geometric series:', 'Série geométrica finita:', 'Serie geométrica finita:'),
          latex: '\\sum_{m=0}^{L-1} r^{m} = \\frac{1 - r^{L}}{1 - r}, \\quad r = e^{-j\\Omega} \\ne 1',
          note: t('Each term is the previous one times r = e^{−jΩ}. At Ω = 2πk, r = 1 and the sum is simply L.', 'Cada termo é o anterior vezes r = e^{−jΩ}. Em Ω = 2πk, r = 1 e a soma vale simplesmente L.', 'Cada término es el anterior por r = e^{−jΩ}. En Ω = 2πk, r = 1 y la suma vale simplemente L.')
        },
        {
          label: t(`Apply it with L = ${L}:`, `Aplicando com L = ${L}:`, `Aplicando con L = ${L}:`),
          latex: `X(e^{j\\Omega}) = e^{j${cOm(M)}}\\,\\frac{1 - e^{-j${L}\\Omega}}{1 - e^{-j\\Omega}}`
        },
        {
          label: t('Half-angle factoring (numerator):', 'Fatoração do meio ângulo (numerador):', 'Factorización del medio ángulo (numerador):'),
          latex: `1 - e^{-j${L}\\Omega} = e^{-j${h}\\Omega}\\,\\big(2j\\sin(${h}\\Omega)\\big)`,
          note: t(`Pull out e^{−j${h}Ω}: what remains is e^{jθ} − e^{−jθ} = 2j sin θ, with θ = ${h}Ω.`, `Põe e^{−j${h}Ω} em evidência: sobra e^{jθ} − e^{−jθ} = 2j sen θ, com θ = ${h}Ω.`, `Se saca e^{−j${h}Ω} como factor: queda e^{jθ} − e^{−jθ} = 2j sen θ, con θ = ${h}Ω.`)
        },
        {
          label: t('Same trick (denominator):', 'Mesmo truque (denominador):', 'Mismo truco (denominador):'),
          latex: '1 - e^{-j\\Omega} = e^{-j\\Omega/2}\\,\\big(2j\\sin(\\Omega/2)\\big)'
        },
        {
          label: t('The exponentials cancel:', 'As exponenciais se cancelam:', 'Las exponenciales se cancelan:'),
          latex: `e^{j${cOm(M)}}\\,\\frac{e^{-j${h}\\Omega}}{e^{-j0.5\\Omega}} = e^{j(${M} - ${h} + 0.5)\\Omega} = 1`,
          note: t('The 2j cancel as well. No phase is left because the pulse is centred at n = 0 (real and even ⇒ real spectrum).', 'Os 2j também se cancelam. Não sobra fase porque o pulso está centrado em n = 0 (real e par ⇒ espectro real).', 'Los 2j también se cancelan. No queda fase porque el pulso está centrado en n = 0 (real y par ⇒ espectro real).')
        },
        {
          label: t('Dirichlet kernel:', 'Núcleo de Dirichlet:', 'Núcleo de Dirichlet:'),
          latex: `X(e^{j\\Omega}) = \\frac{\\sin(${h}\\,\\Omega)}{\\sin(\\Omega/2)}`
        },
        {
          label: t('Value at Ω = 0 (L’Hôpital):', 'Valor em Ω = 0 (L’Hôpital):', 'Valor en Ω = 0 (L’Hôpital):'),
          latex: `\\lim_{\\Omega \\to 0} \\frac{\\sin(${h}\\Omega)}{\\sin(\\Omega/2)} = \\frac{${h}}{0.5} = ${L} = \\sum_n x[n]`,
          note: t('sin u ≈ u for small u: the ratio tends to L.', 'sen u ≈ u para u pequeno: a razão tende a L.', 'sen u ≈ u para u pequeño: el cociente tiende a L.')
        },
        {
          label: t('Zeros of the spectrum:', 'Zeros do espectro:', 'Ceros del espectro:'),
          latex: `\\sin(${h}\\Omega) = 0 \\iff \\Omega = \\tfrac{2\\pi m}{${L}}, \\; m \\not\\equiv 0 \\pmod{${L}}`,
          note: t(`The first zero is at 2π/${L} = ${num(2 * Math.PI / L, 3)} rad: the longer the pulse, the narrower the main lobe.`, `O primeiro zero fica em 2π/${L} = ${num(2 * Math.PI / L, 3)} rad: quanto mais longo o pulso, mais estreito o lóbulo principal.`, `El primer cero está en 2π/${L} = ${num(2 * Math.PI / L, 3)} rad: cuanto más largo el pulso, más estrecho el lóbulo principal.`)
        }
      ];
    }

    case 'exp': {
      if (Math.abs(p) < 1e-9) return deltaDerivation(t);
      const a = p;
      const ap = par(a);
      const mA = num(Math.abs(a));
      return [
        {
          label: t('u[n] starts the sum at n = 0:', 'u[n] começa a soma em n = 0:', 'u[n] empieza la suma en n = 0:'),
          latex: `X(e^{j\\Omega}) = \\sum_{n=0}^{\\infty} ${ap}^{n}\\,e^{-j\\Omega n}`
        },
        {
          label: t('Join the two powers of n:', 'Junte as duas potências de n:', 'Junta las dos potencias de n:'),
          latex: `= \\sum_{n=0}^{\\infty} \\big(${ap}\\,e^{-j\\Omega}\\big)^{n}`,
          note: t('a^n·e^{−jΩn} = (a·e^{−jΩ})^n: a geometric series with ratio r = a·e^{−jΩ}.', 'a^n·e^{−jΩn} = (a·e^{−jΩ})^n: uma série geométrica de razão r = a·e^{−jΩ}.', 'a^n·e^{−jΩn} = (a·e^{−jΩ})^n: una serie geométrica de razón r = a·e^{−jΩ}.')
        },
        {
          label: t('Convergence condition:', 'Condição de convergência:', 'Condición de convergencia:'),
          latex: `|r| = |${num(a)}| \\cdot |e^{-j\\Omega}| = ${mA} < 1`,
          note: t('|e^{−jΩ}| = 1 for every Ω, so the series converges on the whole Ω axis because |a| < 1.', '|e^{−jΩ}| = 1 para todo Ω, então a série converge no eixo Ω inteiro porque |a| < 1.', '|e^{−jΩ}| = 1 para todo Ω, así que la serie converge en todo el eje Ω porque |a| < 1.')
        },
        {
          label: t('Infinite geometric series:', 'Série geométrica infinita:', 'Serie geométrica infinita:'),
          latex: '\\sum_{n=0}^{\\infty} r^{n} = \\frac{1}{1 - r}, \\quad |r| < 1',
          note: t('The partial sums (1 − r^{N+1})/(1 − r) lose the r^{N+1} term because |r|^{N+1} → 0.', 'As somas parciais (1 − r^{N+1})/(1 − r) perdem o termo r^{N+1} porque |r|^{N+1} → 0.', 'Las sumas parciales (1 − r^{N+1})/(1 − r) pierden el término r^{N+1} porque |r|^{N+1} → 0.')
        },
        { label: t('Closed form:', 'Forma fechada:', 'Forma cerrada:'), latex: `X(e^{j\\Omega}) = ${d.latexX}` },
        {
          label: t('Euler in the denominator:', 'Euler no denominador:', 'Euler en el denominador:'),
          latex: `1 ${sgn(-a)}\\,e^{-j\\Omega} = (1 ${sgn(-a)}\\cos\\Omega) ${a < 0 ? '-' : '+'} j\\,${mA}\\sin\\Omega`,
          note: t('e^{−jΩ} = cos Ω − j sin Ω, multiplied by −a.', 'e^{−jΩ} = cos Ω − j sen Ω, multiplicado por −a.', 'e^{−jΩ} = cos Ω − j sen Ω, multiplicado por −a.')
        },
        {
          label: t('Squared modulus of the denominator:', 'Módulo ao quadrado do denominador:', 'Módulo al cuadrado del denominador:'),
          latex: aligned([
            '|1 - a e^{-j\\Omega}|^2 &= (1 - a\\cos\\Omega)^2 + a^2\\sin^2\\Omega',
            '&= 1 - 2a\\cos\\Omega + a^2',
            `&= ${num(1 + a * a, 4)} ${sgn(-2 * a)}\\cos\\Omega`
          ]),
          note: t('Expand the square and use cos²Ω + sin²Ω = 1.', 'Expanda o quadrado e use cos²Ω + sen²Ω = 1.', 'Desarrolla el cuadrado y usa cos²Ω + sen²Ω = 1.')
        },
        {
          label: t('Magnitude response:', 'Resposta em magnitude:', 'Respuesta en magnitud:'),
          latex: `|X(e^{j\\Omega})| = \\frac{1}{\\sqrt{${num(1 + a * a, 4)} ${sgn(-2 * a)}\\cos\\Omega}}`,
          note: a > 0
            ? t(`Largest at Ω = 0 (1/(1 − ${mA}) = ${num(1 / (1 - a), 3)}), smallest at Ω = π: low-pass.`, `Máxima em Ω = 0 (1/(1 − ${mA}) = ${num(1 / (1 - a), 3)}), mínima em Ω = π: passa-baixas.`, `Máxima en Ω = 0 (1/(1 − ${mA}) = ${num(1 / (1 - a), 3)}), mínima en Ω = π: pasa-bajos.`)
            : t(`With a < 0 the samples alternate in sign: largest at Ω = π (1/(1 − ${mA}) = ${num(1 / (1 + a), 3)}), high-pass.`, `Com a < 0 as amostras alternam de sinal: máxima em Ω = π (1/(1 − ${mA}) = ${num(1 / (1 + a), 3)}), passa-altas.`, `Con a < 0 las muestras alternan de signo: máxima en Ω = π (1/(1 − ${mA}) = ${num(1 / (1 + a), 3)}), pasa-altos.`)
        }
      ];
    }

    case 'bilateral': {
      const a = p;
      const A = num(a);
      return [
        {
          label: t('Split at n = 0 (|n| = n or −n):', 'Separe em n = 0 (|n| = n ou −n):', 'Separa en n = 0 (|n| = n o −n):'),
          latex: aligned([
            `X(e^{j\\Omega}) &= \\sum_{n=0}^{\\infty} ${A}^{n} e^{-j\\Omega n}`,
            `&+ \\sum_{n=-\\infty}^{-1} ${A}^{-n} e^{-j\\Omega n}`
          ])
        },
        {
          label: t('First sum (ratio a·e^{−jΩ}):', 'Primeira soma (razão a·e^{−jΩ}):', 'Primera suma (razón a·e^{−jΩ}):'),
          latex: `\\sum_{n=0}^{\\infty} \\big(${A}\\,e^{-j\\Omega}\\big)^{n} = \\frac{1}{1 - ${A}\\,e^{-j\\Omega}}`,
          note: t(`Geometric series with |r| = ${A} < 1.`, `Série geométrica com |r| = ${A} < 1.`, `Serie geométrica con |r| = ${A} < 1.`)
        },
        {
          label: t('Second sum with m = −n:', 'Segunda soma com m = −n:', 'Segunda suma con m = −n:'),
          latex: `\\sum_{m=1}^{\\infty} \\big(${A}\\,e^{j\\Omega}\\big)^{m} = \\frac{${A}\\,e^{j\\Omega}}{1 - ${A}\\,e^{j\\Omega}}`,
          note: t('It starts at m = 1: first term r, ratio r, so the sum is r/(1 − r).', 'Começa em m = 1: primeiro termo r, razão r, então a soma é r/(1 − r).', 'Empieza en m = 1: primer término r, razón r, así que la suma es r/(1 − r).')
        },
        {
          label: t('Common denominator:', 'Denominador comum:', 'Denominador común:'),
          latex: aligned([
            '(1 - a e^{-j\\Omega})(1 - a e^{j\\Omega}) &= 1 - 2a\\cos\\Omega + a^2',
            `&= ${num(1 + a * a, 4)} - ${num(2 * a)}\\cos\\Omega`
          ]),
          note: t('The cross terms a·e^{jΩ} + a·e^{−jΩ} add up to 2a cos Ω.', 'Os termos cruzados a·e^{jΩ} + a·e^{−jΩ} somam 2a cos Ω.', 'Los términos cruzados a·e^{jΩ} + a·e^{−jΩ} suman 2a cos Ω.')
        },
        {
          label: t('Numerator:', 'Numerador:', 'Numerador:'),
          latex: aligned([
            '(1 - a e^{j\\Omega}) + a e^{j\\Omega}(1 - a e^{-j\\Omega})',
            `= 1 - a^2 = ${num(1 - a * a, 4)}`
          ]),
          note: t('The terms ±a·e^{jΩ} cancel and a·e^{jΩ}·a·e^{−jΩ} = a².', 'Os termos ±a·e^{jΩ} se cancelam e a·e^{jΩ}·a·e^{−jΩ} = a².', 'Los términos ±a·e^{jΩ} se cancelan y a·e^{jΩ}·a·e^{−jΩ} = a².')
        },
        {
          label: t('Closed form:', 'Forma fechada:', 'Forma cerrada:'),
          latex: `X(e^{j\\Omega}) = \\frac{${num(1 - a * a, 4)}}{${num(1 + a * a, 4)} - ${num(2 * a)}\\cos\\Omega}`,
          note: t('Real and even in Ω, as expected for a real and even x[n].', 'Real e par em Ω, como se espera de um x[n] real e par.', 'Real y par en Ω, como se espera de un x[n] real y par.')
        },
        {
          label: t('Check at Ω = 0:', 'Conferência em Ω = 0:', 'Comprobación en Ω = 0:'),
          latex: `\\frac{1 - a^2}{(1 - a)^2} = \\frac{1 + a}{1 - a} = \\frac{${num(1 + a)}}{${num(1 - a)}} = ${num((1 + a) / (1 - a), 3)}`,
          note: t('Equals Σ x[n] = 1 + 2a/(1 − a): the DC value is the sum of the samples.', 'Igual a Σ x[n] = 1 + 2a/(1 − a): o valor em Ω = 0 é a soma das amostras.', 'Igual a Σ x[n] = 1 + 2a/(1 − a): el valor en Ω = 0 es la suma de las muestras.')
        }
      ];
    }

    case 'sinc': {
      const W = num(p);
      return [
        {
          label: t('Start from the spectrum (one period):', 'Parta do espectro (um período):', 'Parte del espectro (un período):'),
          latex: `X(e^{j\\Omega}) = \\begin{cases} 1, & |\\Omega| < ${W} \\\\ 0, & ${W} < |\\Omega| \\le \\pi \\end{cases}`,
          note: t('Here we go the other way round: the ideal filter is defined in frequency and h[n] comes from the inverse DTFT.', 'Aqui o caminho é o inverso: o filtro ideal é definido na frequência e h[n] sai da DTFT inversa.', 'Aquí el camino es el inverso: el filtro ideal se define en frecuencia y h[n] sale de la DTFT inversa.')
        },
        {
          label: t('Inverse DTFT over the passband:', 'DTFT inversa na faixa de passagem:', 'DTFT inversa en la banda de paso:'),
          latex: `x[n] = \\frac{1}{2\\pi}\\int_{-${W}}^{${W}} e^{j\\Omega n}\\,d\\Omega`,
          note: t('X = 0 outside |Ω| < Ωc, so the integral over 2π shrinks to the passband.', 'X = 0 fora de |Ω| < Ωc, então a integral em 2π se reduz à faixa de passagem.', 'X = 0 fuera de |Ω| < Ωc, así que la integral en 2π se reduce a la banda de paso.')
        },
        {
          label: t('Antiderivative (n ≠ 0):', 'Primitiva (n ≠ 0):', 'Primitiva (n ≠ 0):'),
          latex: `= \\frac{1}{2\\pi}\\left[\\frac{e^{j\\Omega n}}{jn}\\right]_{-${W}}^{${W}}`
        },
        {
          label: t('Evaluate the limits:', 'Aplique os limites:', 'Evalúa los límites:'),
          latex: `= \\frac{1}{2\\pi}\\cdot\\frac{e^{j${W}n} - e^{-j${W}n}}{jn}`
        },
        {
          label: t('Euler (the j cancels):', 'Euler (o j se cancela):', 'Euler (la j se cancela):'),
          latex: `= \\frac{2j\\sin(${W}\\,n)}{2\\pi\\,jn} = \\frac{\\sin(${W}\\,n)}{\\pi n}`,
          note: t('e^{jθ} − e^{−jθ} = 2j sin θ.', 'e^{jθ} − e^{−jθ} = 2j sen θ.', 'e^{jθ} − e^{−jθ} = 2j sen θ.')
        },
        {
          label: t('The sample n = 0:', 'A amostra n = 0:', 'La muestra n = 0:'),
          latex: `x[0] = \\frac{1}{2\\pi}\\int_{-${W}}^{${W}} d\\Omega = \\frac{${W}}{\\pi} = ${num(p / Math.PI, 3)}`,
          note: t('At n = 0 the integrand is 1; it is also the limit of sin(Ωc n)/(πn).', 'Em n = 0 o integrando vale 1; é também o limite de sen(Ωc n)/(πn).', 'En n = 0 el integrando vale 1; también es el límite de sen(Ωc n)/(πn).')
        },
        {
          label: t('Some samples:', 'Algumas amostras:', 'Algunas muestras:'),
          latex: `x[1] = \\frac{\\sin(${W})}{\\pi} = ${num(d.fnSeq(1), 3)}, \\quad x[2] = \\frac{\\sin(${num(2 * p)})}{2\\pi} = ${num(d.fnSeq(2), 3)}`
        },
        {
          label: t('Slow decay:', 'Decaimento lento:', 'Decaimiento lento:'),
          latex: aligned(['&|x[n]| \\le \\tfrac{1}{\\pi |n|}', '&\\textstyle\\sum_n |x[n]| = \\infty, \\quad \\sum_n |x[n]|^2 < \\infty']),
          note: t('Not absolutely summable (like the harmonic series) but of finite energy: the DTFT converges only in mean square — see the Gibbs ripple in step 2.', 'Não é absolutamente somável (como a série harmônica), mas tem energia finita: a DTFT converge só em média quadrática — veja a ondulação de Gibbs no passo 2.', 'No es absolutamente sumable (como la serie armónica), pero tiene energía finita: la DTFT converge solo en media cuadrática — mira el rizado de Gibbs en el paso 2.')
        }
      ];
    }

    case 'cos': {
      const W = num(p);
      return [
        {
          label: t('Euler:', 'Euler:', 'Euler:'),
          latex: `\\cos(${W}\\,n) = \\tfrac{1}{2}e^{j${W}n} + \\tfrac{1}{2}e^{-j${W}n}`
        },
        {
          label: t('The analysis sum does not converge:', 'A soma de análise não converge:', 'La suma de análisis no converge:'),
          latex: `\\sum_n |\\cos(${W}\\,n)| = \\infty`,
          note: t('A power signal: we find its DTFT backwards, guessing X and checking with the synthesis integral.', 'Sinal de potência: a DTFT é achada de trás para frente, propondo X e conferindo pela integral de síntese.', 'Señal de potencia: la DTFT se halla al revés, proponiendo X y comprobando con la integral de síntesis.')
        },
        {
          label: t('Guess an impulse at Ω₀:', 'Proponha um impulso em Ω₀:', 'Propón un impulso en Ω₀:'),
          latex: '\\frac{1}{2\\pi}\\int_{-\\pi}^{\\pi} 2\\pi\\,\\delta(\\Omega - \\Omega_0)\\,e^{j\\Omega n}\\,d\\Omega = e^{j\\Omega_0 n}',
          note: t('Sifting: the impulse picks the integrand at Ω = Ω₀.', 'Amostragem: o impulso pega o integrando em Ω = Ω₀.', 'Muestreo: el impulso toma el integrando en Ω = Ω₀.')
        },
        {
          label: t('So, with the 2π copies:', 'Logo, com as cópias a cada 2π:', 'Luego, con las copias cada 2π:'),
          latex: 'e^{j\\Omega_0 n} \\;\\longleftrightarrow\\; 2\\pi\\sum_{k} \\delta(\\Omega - \\Omega_0 - 2\\pi k)'
        },
        {
          label: t('Linearity (each half weighs 1/2):', 'Linearidade (cada metade pesa 1/2):', 'Linealidad (cada mitad pesa 1/2):'),
          latex: `X(e^{j\\Omega}) = \\pi\\,\\delta(\\Omega - ${W}) + \\pi\\,\\delta(\\Omega + ${W})`,
          note: t('Shown in −π < Ω ≤ π; the same pair repeats every 2π.', 'Mostrado em −π < Ω ≤ π; o mesmo par se repete a cada 2π.', 'Mostrado en −π < Ω ≤ π; el mismo par se repite cada 2π.')
        }
      ];
    }

    case 'movavg': {
      const M = p;
      const h = num(M / 2, 1);
      const g = (M - 1) / 2;
      return [
        {
          label: t(`${M} samples of height 1/${M}:`, `${M} amostras de altura 1/${M}:`, `${M} muestras de altura 1/${M}:`),
          latex: `X(e^{j\\Omega}) = \\tfrac{1}{${M}}\\sum_{n=0}^{${M - 1}} e^{-j\\Omega n}`
        },
        {
          label: t('Finite geometric series (r = e^{−jΩ}):', 'Série geométrica finita (r = e^{−jΩ}):', 'Serie geométrica finita (r = e^{−jΩ}):'),
          latex: `= \\tfrac{1}{${M}}\\cdot\\frac{1 - e^{-j${M}\\Omega}}{1 - e^{-j\\Omega}}`,
          note: t(`Σ_{n=0}^{M−1} r^n = (1 − r^M)/(1 − r) with M = ${M}.`, `Σ_{n=0}^{M−1} r^n = (1 − r^M)/(1 − r) com M = ${M}.`, `Σ_{n=0}^{M−1} r^n = (1 − r^M)/(1 − r) con M = ${M}.`)
        },
        {
          label: t('Half-angle factoring:', 'Fatoração do meio ângulo:', 'Factorización del medio ángulo:'),
          latex: aligned([
            `1 - e^{-j${M}\\Omega} &= e^{-j${h}\\Omega}\\,2j\\sin(${h}\\Omega)`,
            '1 - e^{-j\\Omega} &= e^{-j0.5\\Omega}\\,2j\\sin(\\Omega/2)'
          ]),
          note: t('e^{jθ} − e^{−jθ} = 2j sin θ in the numerator and in the denominator.', 'e^{jθ} − e^{−jθ} = 2j sen θ no numerador e no denominador.', 'e^{jθ} − e^{−jθ} = 2j sen θ en el numerador y en el denominador.')
        },
        {
          label: t('Divide the exponentials:', 'Divida as exponenciais:', 'Divide las exponenciales:'),
          latex: `\\frac{e^{-j${h}\\Omega}}{e^{-j0.5\\Omega}} = e^{-j${cOm(g, 1)}}`,
          note: t(`The pulse is not centred: it is centred at n = (M − 1)/2 = ${num(g, 1)}, which leaves this linear phase.`, `O pulso não está centrado em 0: está centrado em n = (M − 1)/2 = ${num(g, 1)}, o que deixa esta fase linear.`, `El pulso no está centrado en 0: está centrado en n = (M − 1)/2 = ${num(g, 1)}, lo que deja esta fase lineal.`)
        },
        {
          label: t('Closed form:', 'Forma fechada:', 'Forma cerrada:'),
          latex: `X(e^{j\\Omega}) = \\tfrac{1}{${M}}\\,e^{-j${cOm(g, 1)}}\\,\\frac{\\sin(${h}\\Omega)}{\\sin(\\Omega/2)}`,
          note: t(`Real amplitude × linear phase: every frequency is delayed by ${num(g, 1)} sample${g === 1 ? '' : 's'} (constant group delay).`, `Amplitude real × fase linear: toda frequência atrasa ${num(g, 1)} amostra${g === 1 ? '' : 's'} (atraso de grupo constante).`, `Amplitud real × fase lineal: toda frecuencia se retrasa ${num(g, 1)} muestra${g === 1 ? '' : 's'} (retardo de grupo constante).`)
        },
        {
          label: t('DC gain:', 'Ganho em Ω = 0:', 'Ganancia en Ω = 0:'),
          latex: `X(e^{j0}) = \\tfrac{1}{${M}}\\cdot ${M} = 1`,
          note: t('The average of a constant is the constant itself.', 'A média de uma constante é a própria constante.', 'El promedio de una constante es la propia constante.')
        }
      ];
    }

    case 'diff':
      return [
        {
          label: t('Linearity and sifting:', 'Linearidade e amostragem:', 'Linealidad y muestreo:'),
          latex: 'X(e^{j\\Omega}) = \\sum_n \\big(\\delta[n] - \\delta[n-1]\\big)e^{-j\\Omega n}',
          note: t('Each impulse picks the exponential at its own position: n = 0 and n = 1.', 'Cada impulso pega a exponencial na sua posição: n = 0 e n = 1.', 'Cada impulso toma la exponencial en su posición: n = 0 y n = 1.')
        },
        { label: t('Two terms:', 'Dois termos:', 'Dos términos:'), latex: '= e^{-j\\Omega\\cdot 0} - e^{-j\\Omega\\cdot 1} = 1 - e^{-j\\Omega}' },
        {
          label: t('Half-angle factoring:', 'Fatoração do meio ângulo:', 'Factorización del medio ángulo:'),
          latex: '= e^{-j\\Omega/2}\\big(e^{j\\Omega/2} - e^{-j\\Omega/2}\\big)'
        },
        {
          label: t('Euler:', 'Euler:', 'Euler:'),
          latex: '= 2j\\sin(\\Omega/2)\\,e^{-j\\Omega/2}',
          note: t('e^{jθ} − e^{−jθ} = 2j sin θ with θ = Ω/2.', 'e^{jθ} − e^{−jθ} = 2j sen θ com θ = Ω/2.', 'e^{jθ} − e^{−jθ} = 2j sen θ con θ = Ω/2.')
        },
        {
          label: t('Magnitude:', 'Magnitude:', 'Magnitud:'),
          latex: aligned(['|X(e^{j\\Omega})| &= 2|\\sin(\\Omega/2)|', '|X(e^{j0})| &= 0, \\quad |X(e^{j\\pi})| = 2']),
          note: t('A constant input gives zero difference; the fastest oscillation (−1)^n is doubled: high-pass.', 'Entrada constante dá diferença nula; a oscilação mais rápida (−1)^n dobra: passa-altas.', 'Una entrada constante da diferencia nula; la oscilación más rápida (−1)^n se duplica: pasa-altos.')
        }
      ];

    case 'delta':
      return deltaDerivation(t);

    default: {
      // Sequência do aluno: soma finita escrita termo a termo
      const [lo, hi] = finiteSupport(d);
      const terms = [];
      for (let n = lo; n <= hi; n++) {
        const v = d.fnSeq(n);
        if (Math.abs(v) < 1e-12) continue;
        const e = n === 0 ? '' : `\\,e^{${n > 0 ? '-' : ''}j${Math.abs(n) === 1 ? '' : Math.abs(n)}\\Omega}`;
        terms.push({ v, text: `${num(Math.abs(v))}${e}` });
      }
      const shown = terms.slice(0, 9);
      const rows = chunk(shown, 3).map((grp, gi) => {
        const body = grp.map((tm, i) => {
          const first = gi === 0 && i === 0;
          return `${first ? (tm.v < 0 ? '-' : '') : (tm.v < 0 ? ' - ' : ' + ')}${tm.text}`;
        }).join('');
        return `${gi === 0 ? 'X(e^{j\\Omega}) &= ' : '&\\quad'}${body}`;
      });
      if (terms.length > shown.length) rows[rows.length - 1] += ' + \\cdots';
      if (!rows.length) rows.push('X(e^{j\\Omega}) &= 0');
      const even = (() => {
        for (let n = 1; n <= 30; n++) if (Math.abs(d.fnSeq(n) - d.fnSeq(-n)) > 1e-12) return false;
        return true;
      })();
      const sum0 = d.evalX(0).re;
      const sumPi = d.evalX(Math.PI).re;
      const lines = [
        {
          label: t('Finite sum over the typed samples:', 'Soma finita sobre as amostras digitadas:', 'Suma finita sobre las muestras escritas:'),
          latex: `X(e^{j\\Omega}) = \\sum_{n=${lo}}^{${hi}} x[n]\\,e^{-j\\Omega n}`,
          note: t(`Only ${hi - lo + 1} terms: a finite sum of bounded terms always exists, for every Ω.`, `Só ${hi - lo + 1} termos: uma soma finita de termos limitados sempre existe, para todo Ω.`, `Solo ${hi - lo + 1} términos: una suma finita de términos acotados siempre existe, para todo Ω.`)
        },
        {
          label: t('Term by term (x[n]·e^{−jΩn}):', 'Termo a termo (x[n]·e^{−jΩn}):', 'Término a término (x[n]·e^{−jΩn}):'),
          latex: aligned(rows),
          note: t('A sample at n contributes e^{−jΩn}: a delay of n samples is a linear phase −Ωn.', 'Uma amostra em n contribui com e^{−jΩn}: atraso de n amostras é a fase linear −Ωn.', 'Una muestra en n contribuye con e^{−jΩn}: un retardo de n muestras es la fase lineal −Ωn.')
        }
      ];
      if (even && lo < 0) {
        const pairs = [num(d.fnSeq(0))];
        for (let n = 1; n <= Math.min(hi, 4); n++) {
          const v = d.fnSeq(n);
          if (Math.abs(v) > 1e-12) pairs.push(`${v < 0 ? '-' : '+'} ${num(Math.abs(2 * v))}\\cos(${n === 1 ? '' : n}\\Omega)`);
        }
        lines.push({
          label: t('Even sequence: pair n with −n:', 'Sequência par: junte n com −n:', 'Secuencia par: junta n con −n:'),
          latex: `X(e^{j\\Omega}) = ${pairs.join(' ')}${hi > 4 ? ' + \\cdots' : ''}`,
          note: t('x[n](e^{jΩn} + e^{−jΩn}) = 2x[n]cos(Ωn): the spectrum is real.', 'x[n](e^{jΩn} + e^{−jΩn}) = 2x[n]cos(Ωn): o espectro é real.', 'x[n](e^{jΩn} + e^{−jΩn}) = 2x[n]cos(Ωn): el espectro es real.')
        });
      }
      lines.push(
        {
          label: t('At Ω = 0 every exponential is 1:', 'Em Ω = 0 toda exponencial vale 1:', 'En Ω = 0 toda exponencial vale 1:'),
          latex: `X(e^{j0}) = \\sum_n x[n] = ${num(sum0, 3)}`
        },
        {
          label: t('At Ω = π, e^{−jπn} = (−1)^n:', 'Em Ω = π, e^{−jπn} = (−1)^n:', 'En Ω = π, e^{−jπn} = (−1)^n:'),
          latex: `X(e^{j\\pi}) = \\sum_n (-1)^n x[n] = ${num(sumPi, 3)}`
        }
      );
      return lines;
    }
  }
}

// ---- Passo 2: a soma parcial termo a termo ------------------------------------
function partialLines(d, t, N, w) {
  const at = d.isImpulsive ? d.impulses[0].omega : w;
  const order = termOrder(d, N);
  const shown = order.length <= 7 ? order : order.slice(0, 5);
  const rows = shown.map((n) => {
    const x = d.fnSeq(n);
    const th = -at * n;
    const term = { re: x * Math.cos(th), im: x * Math.sin(th) };
    return `n = ${n}&:\\; ${par(x, 3)}\\,${ejt(th)} = ${complexLatex(term, 3)}`;
  });
  if (shown.length < order.length) rows.push(`&\\;\\;\\vdots \\quad (${order.length}\\ ${t('\\text{terms}', '\\text{termos}', '\\text{términos}')})`);
  const part = d.partialSum(at, N);
  const lines = [
    {
      label: t(`Partial sum with N = ${N}:`, `Soma parcial com N = ${N}:`, `Suma parcial con N = ${N}:`),
      latex: `X_{${N}}(\\Omega) = \\sum_{n=-${N}}^{${N}} x[n]\\,e^{-j\\Omega n}`,
      note: t('Only the 2N + 1 samples with |n| ≤ N enter; the DTFT is the limit N → ∞.', 'Só entram as 2N + 1 amostras com |n| ≤ N; a DTFT é o limite N → ∞.', 'Solo entran las 2N + 1 muestras con |n| ≤ N; la DTFT es el límite N → ∞.')
    },
    {
      label: d.isImpulsive
        ? t(`Terms at Ω = Ω₀ = ${num(at)}:`, `Termos em Ω = Ω₀ = ${num(at)}:`, `Términos en Ω = Ω₀ = ${num(at)}:`)
        : t(`Terms at the probe Ω = ${num(at)} (set in step 4):`, `Termos na sonda Ω = ${num(at)} (ajustada no passo 4):`, `Términos en la sonda Ω = ${num(at)} (ajustada en el paso 4):`),
      latex: rows.length ? aligned(rows) : `x[n] = 0 \\text{ for } |n| \\le ${N}`,
      note: t('Each term is x[n]·e^{−jΩn} = x[n]cos(Ωn) − j·x[n]sin(Ωn); terms enter in the order n = 0, 1, −1, 2, −2, …', 'Cada termo é x[n]·e^{−jΩn} = x[n]cos(Ωn) − j·x[n]sen(Ωn); os termos entram na ordem n = 0, 1, −1, 2, −2, …', 'Cada término es x[n]·e^{−jΩn} = x[n]cos(Ωn) − j·x[n]sen(Ωn); los términos entran en el orden n = 0, 1, −1, 2, −2, …')
    },
    {
      label: t('Add them up:', 'Somando:', 'Sumando:'),
      latex: `X_{${N}}(${ejt(at)}) = ${complexLatex(part, 3)}`
    }
  ];

  const p = d.param;
  const supp = finiteSupport(d);
  if (d.isImpulsive) {
    const big = Math.sin((2 * N + 1) * p) / Math.sin(p);
    lines.push(
      {
        label: t('Closed form at Ω₀ (the odd part cancels):', 'Forma fechada em Ω₀ (a parte ímpar se cancela):', 'Forma cerrada en Ω₀ (la parte impar se cancela):'),
        latex: aligned([
          `X_{${N}}(\\Omega_0) &= \\sum_{n=-${N}}^{${N}} \\cos^2(\\Omega_0 n)`,
          `&= \\sum_{n=-${N}}^{${N}} \\tfrac{1 + \\cos(2\\Omega_0 n)}{2}`
        ]),
        note: t('cos(Ω₀n)·e^{−jΩ₀n} = cos² − j cos·sin; the cos·sin terms are odd in n and add to zero.', 'cos(Ω₀n)·e^{−jΩ₀n} = cos² − j cos·sen; os termos cos·sen são ímpares em n e somam zero.', 'cos(Ω₀n)·e^{−jΩ₀n} = cos² − j cos·sen; los términos cos·sen son impares en n y suman cero.')
      },
      {
        label: t('Dirichlet sum of the cosines:', 'Soma de Dirichlet dos cossenos:', 'Suma de Dirichlet de los cosenos:'),
        latex: `= ${N} + \\tfrac12 + \\tfrac12\\,\\frac{\\sin(${2 * N + 1}\\cdot ${num(p)})}{\\sin(${num(p)})} = ${num(N + 0.5 + 0.5 * big, 3)}`,
        note: t('The first piece grows like N while the second stays bounded: the peak height diverges and becomes an impulse of area π.', 'A primeira parte cresce como N e a segunda fica limitada: a altura do pico diverge e vira um impulso de área π.', 'La primera parte crece como N y la segunda queda acotada: la altura del pico diverge y se vuelve un impulso de área π.')
      }
    );
  } else if (supp) {
    const reach = Math.max(Math.abs(supp[0]), Math.abs(supp[1]));
    lines.push({
      label: t('Finite support:', 'Suporte finito:', 'Soporte finito:'),
      latex: N >= reach
        ? aligned([`&x[n] = 0 \\text{ ${t('for', 'para', 'para')} } |n| > ${reach}`, `&N = ${N} \\ge ${reach} \\implies X_{${N}} = X`])
        : `N = ${N} < ${reach}: \\; X_{${N}} \\ne X`,
      note: N >= reach
        ? t('All nonzero samples are already inside the sum: the partial sum is the exact DTFT.', 'Todas as amostras não nulas já estão na soma: a soma parcial é a DTFT exata.', 'Todas las muestras no nulas ya están en la suma: la suma parcial es la DTFT exacta.')
        : t(`Samples up to |n| = ${reach} are still missing; increase N.`, `Ainda faltam amostras até |n| = ${reach}; aumente N.`, `Todavía faltan muestras hasta |n| = ${reach}; aumenta N.`)
    });
    if (d.presetKey === 'rect' && N < p) {
      lines.push({
        label: t('Truncated pulse = smaller Dirichlet:', 'Pulso truncado = Dirichlet menor:', 'Pulso truncado = Dirichlet menor:'),
        latex: `X_{${N}}(\\Omega) = \\frac{\\sin(${num(N + 0.5, 1)}\\,\\Omega)}{\\sin(\\Omega/2)}`,
        note: t('Keeping |n| ≤ N of the pulse is a pulse with M = N.', 'Manter |n| ≤ N do pulso é um pulso com M = N.', 'Mantener |n| ≤ N del pulso es un pulso con M = N.')
      });
    }
  } else if (d.presetKey === 'exp') {
    const r = Math.abs(p);
    const magX = d.mag(at);
    lines.push(
      {
        label: t('Partial geometric series:', 'Série geométrica parcial:', 'Serie geométrica parcial:'),
        latex: `X_{${N}} = \\sum_{n=0}^{${N}} r^{n} = \\frac{1 - r^{${N + 1}}}{1 - r}, \\quad r = ${par(p)}\\,e^{-j\\Omega}`,
        note: t('x[n] = 0 for n < 0, so only n = 0 … N enter.', 'x[n] = 0 para n < 0, então só entram n = 0 … N.', 'x[n] = 0 para n < 0, así que solo entran n = 0 … N.')
      },
      {
        label: t('What is missing (the tail):', 'O que falta (a cauda):', 'Lo que falta (la cola):'),
        latex: `X - X_{${N}} = \\frac{r^{${N + 1}}}{1 - r} = r^{${N + 1}}\\,X`
      },
      {
        label: t('Size of the error:', 'Tamanho do erro:', 'Tamaño del error:'),
        latex: `|X - X_{${N}}| = ${num(r)}^{${N + 1}}\\cdot ${num(magX, 3)} = ${num(r ** (N + 1) * magX, 4)}`,
        note: t('|r| = |a| < 1, so the error shrinks geometrically: uniform convergence.', '|r| = |a| < 1, então o erro cai geometricamente: convergência uniforme.', '|r| = |a| < 1, así que el error cae geométricamente: convergencia uniforme.')
      }
    );
  } else if (d.presetKey === 'bilateral') {
    lines.push({
      label: t('Bound on the tail:', 'Limite para a cauda:', 'Cota para la cola:'),
      latex: `|X - X_{${N}}| \\le 2\\sum_{n=${N + 1}}^{\\infty} ${num(p)}^{n} = \\frac{2\\cdot ${num(p)}^{${N + 1}}}{1 - ${num(p)}} = ${num((2 * p ** (N + 1)) / (1 - p), 4)}`,
      note: t('|e^{−jΩn}| = 1 and both tails n > N and n < −N are geometric: the bound does not depend on Ω.', '|e^{−jΩn}| = 1 e as duas caudas n > N e n < −N são geométricas: o limite não depende de Ω.', '|e^{−jΩn}| = 1 y las dos colas n > N y n < −N son geométricas: la cota no depende de Ω.')
    });
  } else if (d.slowDecay) {
    let peak = -Infinity;
    for (let i = 0; i <= 300; i++) peak = Math.max(peak, d.partialSum((i / 300) * Math.PI, N).re);
    lines.push({
      label: t('Largest value of the partial sum:', 'Maior valor da soma parcial:', 'Mayor valor de la suma parcial:'),
      latex: `\\max_{\\Omega} X_{${N}}(\\Omega) = ${num(peak, 3)} \\quad (\\text{${t('target', 'alvo', 'objetivo')}: } 1)`,
      note: t('Near the edge Ωc the overshoot tends to ≈ 9% of the jump and only gets narrower as N grows: Gibbs.', 'Perto da borda Ωc o sobressinal tende a ≈ 9% do salto e só fica mais estreito quando N cresce: Gibbs.', 'Cerca del borde Ωc el sobreimpulso tiende a ≈ 9% del salto y solo se estrecha cuando N crece: Gibbs.')
    });
  }

  if (!d.isImpulsive) {
    const exact = d.evalX(at);
    lines.push({
      label: t('Compare with the exact value:', 'Compare com o valor exato:', 'Compara con el valor exacto:'),
      latex: aligned([`${atW(at)} &= ${complexLatex(exact, 3)}`, `|X - X_{${N}}| &= ${num(Math.hypot(exact.re - part.re, exact.im - part.im), 4)}`])
    });
  }
  return lines;
}

// ---- Passo 3: Parseval com os números do par ---------------------------------
function parsevalLines(d, t) {
  const p = d.param;
  const time = {
    rect: () => `\\sum_{n=-${p}}^{${p}} 1^2 = ${2 * p + 1}`,
    exp: () => (Math.abs(p) < 1e-9 ? '1^2 = 1' : `\\sum_{n=0}^{\\infty} ${par(p)}^{2n} = \\frac{1}{1 - ${num(p * p, 4)}} = ${num(1 / (1 - p * p), 3)}`),
    bilateral: () => `1 + 2\\sum_{n=1}^{\\infty} ${num(p)}^{2n} = \\frac{1 + a^2}{1 - a^2} = ${num((1 + p * p) / (1 - p * p), 3)}`,
    movavg: () => `${p}\\cdot\\left(\\tfrac{1}{${p}}\\right)^2 = \\tfrac{1}{${p}} = ${num(1 / p, 3)}`,
    diff: () => '1^2 + (-1)^2 = 2',
    delta: () => '1^2 = 1'
  };
  if (d.isImpulsive) {
    return [{
      label: t('Parseval does not apply (infinite energy):', 'Parseval não se aplica (energia infinita):', 'Parseval no se aplica (energía infinita):'),
      latex: '\\lim_{N\\to\\infty}\\frac{1}{2N+1}\\sum_{n=-N}^{N}\\cos^2(\\Omega_0 n) = \\tfrac{1}{2}',
      note: t('A cosine has finite average power 1/2 instead: that is why its spectrum is made of impulses.', 'O cosseno tem, em vez disso, potência média finita 1/2: por isso seu espectro é feito de impulsos.', 'El coseno tiene, en cambio, potencia media finita 1/2: por eso su espectro está hecho de impulsos.')
    }];
  }
  if (d.presetKey === 'sinc') {
    return [
      {
        label: t('Parseval, spectral side (exact):', 'Parseval, lado espectral (exato):', 'Parseval, lado espectral (exacto):'),
        latex: `\\frac{1}{2\\pi}\\int_{-${num(p)}}^{${num(p)}} 1^2\\,d\\Omega = \\frac{${num(p)}}{\\pi} = ${num(p / Math.PI, 3)}`
      },
      {
        label: t('… which sums a hard series:', '… que soma uma série difícil:', '… que suma una serie difícil:'),
        latex: `\\sum_n \\frac{\\sin^2(${num(p)}\\,n)}{\\pi^2 n^2} = ${num(p / Math.PI, 3)}`,
        note: t('The time side is awkward to sum directly; Parseval gives it from a trivial integral.', 'O lado do tempo é difícil de somar diretamente; Parseval o dá a partir de uma integral trivial.', 'El lado del tiempo es difícil de sumar directamente; Parseval lo da a partir de una integral trivial.')
      }
    ];
  }
  const timeLatex = time[d.presetKey] ? time[d.presetKey]() : '';
  if (!time[d.presetKey]) {
    const [lo, hi] = finiteSupport(d);
    const sq = [];
    for (let n = lo; n <= hi; n++) {
      const v = d.fnSeq(n);
      if (Math.abs(v) > 1e-12) sq.push(`${par(v)}^2`);
    }
    const rows = chunk(sq.slice(0, 8), 4).map((g, i) => `${i === 0 ? '\\textstyle\\sum_n |x[n]|^2 &= ' : '&\\quad + '}${g.join(' + ')}`);
    if (sq.length > 8) rows[rows.length - 1] += ' + \\cdots';
    rows.push(`&= ${num(d.energy, 3)}`);
    return [
      { label: t('Parseval, time side:', 'Parseval, lado do tempo:', 'Parseval, lado del tiempo:'), latex: aligned(rows) },
      spectralLine(d, t)
    ];
  }
  return [
    {
      label: t('Parseval, time side:', 'Parseval, lado do tempo:', 'Parseval, lado del tiempo:'),
      latex: aligned([`\\textstyle\\sum_n |x[n]|^2 &= ${timeLatex.split(' = ').slice(0, -1).join(' = ')}`, `&= ${timeLatex.split(' = ').pop()}`])
    },
    spectralLine(d, t)
  ];
}

function spectralLine(d, t) {
  return {
    label: t('Parseval, frequency side (numerical integral):', 'Parseval, lado da frequência (integral numérica):', 'Parseval, lado de la frecuencia (integral numérica):'),
    latex: `\\frac{1}{2\\pi}\\int_{-\\pi}^{\\pi} |X(e^{j\\Omega})|^2\\,d\\Omega \\approx ${num(spectralSide(d), 3)}`,
    note: t('Same energy on both sides: the DTFT preserves energy up to the factor 1/2π.', 'Mesma energia dos dois lados: a DTFT preserva a energia a menos do fator 1/2π.', 'Misma energía en ambos lados: la DTFT conserva la energía salvo el factor 1/2π.')
  };
}

// ---- Passo 4: a sonda substituída na forma fechada ---------------------------
function probeLines(d, t, w) {
  const p = d.param;
  const W = par(w);
  const zero = Math.abs(w) < 1e-6;
  switch (d.presetKey) {
    case 'rect': {
      const h = p + 0.5;
      if (zero) return [{ label: t('At Ω = 0 use the limit:', 'Em Ω = 0 use o limite:', 'En Ω = 0 usa el límite:'), latex: `X(e^{j0}) = ${2 * p + 1}` }];
      const s1 = Math.sin(h * w);
      const s2 = Math.sin(w / 2);
      return [
        {
          label: t('Numerator at the probe:', 'Numerador na sonda:', 'Numerador en la sonda:'),
          latex: `\\sin(${num(h, 1)}\\cdot ${W}) = \\sin(${num(h * w, 3)}) = ${num(s1, 3)}`
        },
        {
          label: t('Denominator:', 'Denominador:', 'Denominador:'),
          latex: `\\sin(${W}/2) = \\sin(${num(w / 2, 3)}) = ${num(s2, 3)}`
        },
        {
          label: t('Divide:', 'Divida:', 'Divide:'),
          latex: `${atW(w)} = \\frac{${num(s1, 3)}}{${num(s2, 3)}} = ${num(s1 / s2, 3)}`,
          note: t('A real number: Im X = 0. When it is negative the phase is π (the sign flips from one lobe to the next).', 'Um número real: Im X = 0. Quando é negativo a fase vale π (o sinal troca de um lóbulo para o outro).', 'Un número real: Im X = 0. Cuando es negativo la fase vale π (el signo cambia de un lóbulo al siguiente).')
        }
      ];
    }
    case 'exp': {
      if (Math.abs(p) < 1e-9) return [{ label: t('Flat spectrum:', 'Espectro plano:', 'Espectro plano:'), latex: `${atW(w)} = 1` }];
      const c = p * Math.cos(w);
      const s = p * Math.sin(w);
      const den = { re: 1 - c, im: s };
      const d2 = den.re ** 2 + den.im ** 2;
      return [
        {
          label: t('Substitute Ω in a·e^{−jΩ}:', 'Substitua Ω em a·e^{−jΩ}:', 'Sustituye Ω en a·e^{−jΩ}:'),
          latex: aligned([
            `${par(p)}\\cos(${num(w)}) &= ${num(c, 3)}`,
            `${par(p)}\\sin(${num(w)}) &= ${num(s, 3)}`
          ])
        },
        {
          label: t('Denominator:', 'Denominador:', 'Denominador:'),
          latex: `1 - a e^{-j\\Omega} = (1 ${sgn(-c, 3)}) ${s < 0 ? '-' : '+'} j${num(Math.abs(s), 3)}`,
          note: t('1 − a e^{−jΩ} = (1 − a cos Ω) + j a sin Ω.', '1 − a e^{−jΩ} = (1 − a cos Ω) + j a sen Ω.', '1 − a e^{−jΩ} = (1 − a cos Ω) + j a sen Ω.')
        },
        {
          label: t('Multiply by the conjugate:', 'Multiplique pelo conjugado:', 'Multiplica por el conjugado:'),
          latex: `X = \\frac{1}{${complexLatex(den, 3)}} = \\frac{${complexLatex({ re: den.re, im: -den.im }, 3)}}{${par(den.re, 3)}^2 + ${par(den.im, 3)}^2}`,
          note: t('(u + jv)(u − jv) = u² + v² makes the denominator real.', '(u + jv)(u − jv) = u² + v² torna o denominador real.', '(u + jv)(u − jv) = u² + v² vuelve real el denominador.')
        },
        {
          label: t('Divide by the real number:', 'Divida pelo número real:', 'Divide por el número real:'),
          latex: `= \\frac{${complexLatex({ re: den.re, im: -den.im }, 3)}}{${num(d2, 3)}} = ${complexLatex(d.evalX(w), 3)}`
        },
        {
          label: t('Check with the magnitude formula:', 'Confira com a fórmula da magnitude:', 'Comprueba con la fórmula de la magnitud:'),
          latex: `|X| = \\frac{1}{\\sqrt{${num(d2, 3)}}} = ${num(1 / Math.sqrt(d2), 3)}`
        }
      ];
    }
    case 'bilateral': {
      const c = Math.cos(w);
      const den = 1 + p * p - 2 * p * c;
      return [
        { label: t('Cosine at the probe:', 'Cosseno na sonda:', 'Coseno en la sonda:'), latex: `\\cos(${num(w)}) = ${num(c, 3)}` },
        {
          label: t('Denominator:', 'Denominador:', 'Denominador:'),
          latex: `${num(1 + p * p, 4)} - ${num(2 * p)}\\cdot ${par(c, 3)} = ${num(den, 3)}`
        },
        {
          label: t('Divide:', 'Divida:', 'Divide:'),
          latex: `${atW(w)} = \\frac{${num(1 - p * p, 4)}}{${num(den, 3)}} = ${num((1 - p * p) / den, 3)}`,
          note: t('The denominator is at least (1 − a)² > 0: X is positive and real for every Ω, so the phase is 0.', 'O denominador é no mínimo (1 − a)² > 0: X é real e positivo para todo Ω, então a fase é 0.', 'El denominador es al menos (1 − a)² > 0: X es real y positivo para todo Ω, así que la fase es 0.')
        }
      ];
    }
    case 'sinc': {
      const aw = Math.abs(wrapOmega(w));
      const v = d.evalX(w).re;
      const rel = Math.abs(aw - p) < 1e-9 ? '=' : (aw < p ? '<' : '>');
      return [
        {
          label: t('Where is the probe?', 'Onde está a sonda?', '¿Dónde está la sonda?'),
          latex: `|\\Omega| = ${num(aw)} ${rel} \\Omega_c = ${num(p)}`
        },
        {
          label: rel === '<' ? t('Passband:', 'Faixa de passagem:', 'Banda de paso:') : (rel === '>' ? t('Stopband:', 'Faixa de rejeição:', 'Banda de rechazo:') : t('Exactly on the edge:', 'Exatamente na borda:', 'Exactamente en el borde:')),
          latex: `${atW(w)} = ${rel === '=' ? '\\tfrac{1}{2}' : num(v)}`,
          note: rel === '=' ? t('At the jump the Fourier series converges to the midpoint.', 'No salto a série de Fourier converge para o ponto médio.', 'En el salto la serie de Fourier converge al punto medio.') : undefined
        }
      ];
    }
    case 'movavg': {
      const M = p;
      const g = (M - 1) / 2;
      const s1 = Math.sin((M * w) / 2);
      const s2 = Math.sin(w / 2);
      const A = zero ? 1 : s1 / (M * s2);
      const th = -g * w;
      return [
        {
          label: t('Real amplitude:', 'Amplitude real:', 'Amplitud real:'),
          latex: zero
            ? `A(0) = \\tfrac{1}{${M}}\\cdot ${M} = 1`
            : `A = \\tfrac{1}{${M}}\\cdot\\frac{\\sin(${num(M / 2, 1)}\\cdot ${W})}{\\sin(${W}/2)} = \\tfrac{1}{${M}}\\cdot\\frac{${num(s1, 3)}}{${num(s2, 3)}} = ${num(A, 3)}`
        },
        {
          label: t('Linear-phase angle:', 'Ângulo da fase linear:', 'Ángulo de la fase lineal:'),
          latex: `\\theta = -${num(g, 1)}\\cdot ${W} = ${num(th, 3)}\\ \\text{rad}`
        },
        {
          label: t('Recombine A·e^{jθ}:', 'Recombine A·e^{jθ}:', 'Recombina A·e^{jθ}:'),
          latex: aligned([`X &= ${num(A, 3)}\\cos(${num(th, 3)})`, `&\\quad + j\\,${par(A, 3)}\\sin(${num(th, 3)})`]),
          note: A < 0
            ? t('A < 0 adds π to the phase (then it is wrapped back to (−π, π]).', 'A < 0 soma π à fase (que depois volta para (−π, π]).', 'A < 0 suma π a la fase (que después vuelve a (−π, π]).')
            : t('A > 0: the phase is θ itself (wrapped to (−π, π]).', 'A > 0: a fase é o próprio θ (dobrado em (−π, π]).', 'A > 0: la fase es el propio θ (plegado en (−π, π]).')
        }
      ];
    }
    case 'diff': {
      const c = Math.cos(w);
      const s = Math.sin(w);
      return [
        {
          label: t('Substitute in 1 − cos Ω + j sin Ω:', 'Substitua em 1 − cos Ω + j sen Ω:', 'Sustituye en 1 − cos Ω + j sen Ω:'),
          latex: aligned([
            `1 - \\cos(${num(w)}) &= ${num(1 - c, 3)}`,
            `\\sin(${num(w)}) &= ${num(s, 3)}`
          ]),
          note: t('1 − e^{−jΩ} = 1 − cos Ω + j sin Ω.', '1 − e^{−jΩ} = 1 − cos Ω + j sen Ω.', '1 − e^{−jΩ} = 1 − cos Ω + j sen Ω.')
        },
        {
          label: t('Check with the factored form:', 'Confira com a forma fatorada:', 'Comprueba con la forma factorizada:'),
          latex: zero
            ? '|X(e^{j0})| = 0'
            : aligned([
              `|X| &= 2|\\sin(${W}/2)| = ${num(2 * Math.abs(Math.sin(w / 2)), 3)}`,
              `\\angle X &= ${w > 0 ? '' : '-'}\\tfrac{\\pi}{2} - \\tfrac{${num(w)}}{2} = ${num((w > 0 ? Math.PI / 2 : -Math.PI / 2) - w / 2, 3)}`
            ]),
          note: zero ? undefined : t('From 2j sin(Ω/2) e^{−jΩ/2}: j contributes +π/2 (−π/2 when sin(Ω/2) < 0) and e^{−jΩ/2} contributes −Ω/2.', 'De 2j sen(Ω/2) e^{−jΩ/2}: o j contribui com +π/2 (−π/2 quando sen(Ω/2) < 0) e e^{−jΩ/2} com −Ω/2.', 'De 2j sen(Ω/2) e^{−jΩ/2}: la j aporta +π/2 (−π/2 cuando sen(Ω/2) < 0) y e^{−jΩ/2} aporta −Ω/2.')
        }
      ];
    }
    case 'delta':
      return [{ label: t('Flat spectrum:', 'Espectro plano:', 'Espectro plano:'), latex: `${atW(w)} = 1` }];
    default: {
      const [lo, hi] = finiteSupport(d);
      const ns = [];
      for (let n = lo; n <= hi; n++) if (Math.abs(d.fnSeq(n)) > 1e-12) ns.push(n);
      const show = ns.slice(0, 4);
      const more = ns.length > show.length ? ' + \\cdots' : '';
      // Uma linha por amostra: x[n]·cos(Ωn) = valor (e o mesmo com o seno)
      const partRows = (fn, name, sign) => {
        const open = sign ? `${sign}\\big(` : '';
        const close = sign ? '\\big)' : '';
        const terms = show.map((n) => `${par(d.fnSeq(n))}\\${fn}(${num(w * n)})`);
        const vals = show.map((n) => par(d.fnSeq(n) * Math[fn](w * n), 3));
        // Dois termos por linha para caber na folha do celular
        const rows = (list, first) => chunk(list, 2).map((g, i) => `${i === 0 ? first : '&\\quad + '}${g.join(' + ')}`);
        const a = rows(terms, `${name} &= ${open}`);
        const b = rows(vals, `&= ${open}`);
        a[a.length - 1] += `${more}${close}`;
        b[b.length - 1] += `${more}${close}`;
        return [...a, ...b];
      };
      const v = d.evalX(w);
      return [
        {
          label: t('Euler term by term:', 'Euler termo a termo:', 'Euler término a término:'),
          latex: aligned([
            '\\operatorname{Re}X &= \\textstyle\\sum_n x[n]\\cos(\\Omega n)',
            '\\operatorname{Im}X &= -\\textstyle\\sum_n x[n]\\sin(\\Omega n)'
          ]),
          note: t('e^{−jΩn} = cos(Ωn) − j sin(Ωn), applied to every sample.', 'e^{−jΩn} = cos(Ωn) − j sen(Ωn), aplicado a cada amostra.', 'e^{−jΩn} = cos(Ωn) − j sen(Ωn), aplicado a cada muestra.')
        },
        {
          label: t('Real part:', 'Parte real:', 'Parte real:'),
          latex: aligned([...partRows('cos', '\\operatorname{Re}X', ''), `&= ${num(v.re, 3)}`])
        },
        {
          label: t('Imaginary part:', 'Parte imaginária:', 'Parte imaginaria:'),
          latex: aligned([...partRows('sin', '\\operatorname{Im}X', '-'), `&= ${num(v.im, 3)}`])
        }
      ];
    }
  }
}

const notebook = {
  metric(isEn) {
    const d = calc();
    if (state.step === 1) return { label: isEn ? 'Spectrum' : 'Espectro', latex: isEn ? '\\text{continuous in } \\Omega' : tx('\\text{contínuo em } \\Omega', '\\text{continuo en } \\Omega') };
    if (state.step === 2) return { label: isEn ? 'Terms in the sum' : tx('Termos na soma', 'Términos en la suma'), latex: `2N + 1 = ${2 * state.dtftN + 1}` };
    if (state.step === 3) return { label: isEn ? 'Period' : 'Período', latex: '2\\pi' };
    if (d.isImpulsive) return { label: isEn ? 'Spectrum' : 'Espectro', latex: isEn ? '\\text{impulses}' : '\\text{impulsos}' };
    return { label: isEn ? 'Probe' : 'Sonda', latex: `|${atW(state.dtftOmega)}| = ${num(d.mag(state.dtftOmega), 3)}` };
  },

  lines(isEn) {
    const d = calc();
    const N = state.dtftN;
    const w = state.dtftOmega;
    const t = (en, pt, es) => (isEn ? en : tx(pt, es));

    if (state.step === 1) {
      return numbered(1, [
        {
          label: t('Analysis (DTFT):', 'Análise (DTFT):', 'Análisis (DTFT):'),
          latex: 'X(e^{j\\Omega}) = \\sum_{n=-\\infty}^{+\\infty} x[n]\\,e^{-j\\Omega n}',
          note: t('Each sample x[n] is weighted by a unit-modulus phasor e^{−jΩn} and everything is added up.', 'Cada amostra x[n] é pesada por um fasor de módulo 1, e^{−jΩn}, e tudo é somado.', 'Cada muestra x[n] se pondera con un fasor de módulo 1, e^{−jΩn}, y todo se suma.')
        },
        {
          label: t('Synthesis (inverse DTFT):', 'Síntese (DTFT inversa):', 'Síntesis (DTFT inversa):'),
          latex: 'x[n] = \\frac{1}{2\\pi}\\int_{2\\pi} X(e^{j\\Omega})\\,e^{j\\Omega n}\\,d\\Omega'
        },
        {
          label: t('Existence (sufficient condition):', 'Existência (condição suficiente):', 'Existencia (condición suficiente):'),
          latex: '\\sum_n |x[n]| < \\infty \\implies |X(e^{j\\Omega})| \\le \\sum_n |x[n]|',
          note: t('Triangle inequality with |e^{−jΩn}| = 1.', 'Desigualdade triangular com |e^{−jΩn}| = 1.', 'Desigualdad triangular con |e^{−jΩn}| = 1.')
        },
        { label: t('Sequence:', 'Sequência:', 'Secuencia:'), latex: `x[n] = ${d.latexTime}` },
        ...derivationLines(d, t),
        { label: t('Transform pair:', 'Par de transformada:', 'Par de transformada:'), latex: `X(e^{j\\Omega}) = ${d.latexX}` }
      ]);
    }

    if (state.step === 2) {
      let verdict;
      if (isExactAt(d, N)) {
        verdict = isEn
          ? aligned(['&\\text{the whole sequence is inside}', '&\\implies X_N = X \\text{ exactly}'])
          : tx(aligned(['&\\text{a sequência inteira já entrou}', '&\\implies X_N = X \\text{ exata}']), aligned(['&\\text{la secuencia entera ya entró}', '&\\implies X_N = X \\text{ exacta}']));
      } else if (d.isImpulsive) {
        verdict = isEn
          ? aligned(['&\\text{not summable: the peaks grow}', '&\\text{with } N \\to \\text{impulses}'])
          : tx(aligned(['&\\text{não é somável: os picos crescem}', '&\\text{com } N \\to \\text{impulsos}']), aligned(['&\\text{no es sumable: los picos crecen}', '&\\text{con } N \\to \\text{impulsos}']));
      } else if (d.slowDecay) {
        verdict = isEn
          ? aligned(['&\\text{Gibbs: the} \\approx 9\\% \\text{ overshoot}', '&\\text{never goes away}'])
          : tx(aligned(['&\\text{Gibbs: o sobressinal de} \\approx 9\\%', '&\\text{nunca desaparece}']), aligned(['&\\text{Gibbs: el sobreimpulso de} \\approx 9\\%', '&\\text{nunca desaparece}']));
      } else {
        verdict = isEn
          ? '\\sum |x[n]| < \\infty \\implies X_N \\to X \\text{ uniformly}'
          : '\\sum |x[n]| < \\infty \\implies X_N \\to X \\text{ uniformemente}';
      }
      return numbered(2, [
        ...partialLines(d, t, N, w),
        { label: t('Does it converge?', 'Converge?', '¿Converge?'), latex: verdict }
      ]);
    }

    if (state.step === 3) {
      const wt = d.isImpulsive ? d.param : w;
      const lines = [
        {
          label: t('Split the exponent:', 'Separe o expoente:', 'Separa el exponente:'),
          latex: 'e^{-j(\\Omega + 2\\pi)n} = e^{-j\\Omega n}\\,e^{-j2\\pi n}'
        },
        {
          label: t('n is an integer:', 'n é inteiro:', 'n es entero:'),
          latex: 'e^{-j2\\pi n} = \\cos(2\\pi n) - j\\sin(2\\pi n) = 1',
          note: t('2πn is a whole number of turns around the unit circle, for every integer n.', '2πn é um número inteiro de voltas no círculo unitário, para todo n inteiro.', '2πn es un número entero de vueltas en el círculo unitario, para todo n entero.')
        },
        {
          label: t('So the spectrum repeats every 2π:', 'Logo o espectro se repete a cada 2π:', 'Luego el espectro se repite cada 2π:'),
          latex: 'X(e^{j(\\Omega + 2\\pi)}) = \\sum_n x[n]\\,e^{-j\\Omega n}\\cdot 1 = X(e^{j\\Omega})'
        }
      ];
      if (d.isImpulsive) {
        const w0 = d.param;
        lines.push({
          label: t('Impulse positions on the stage:', 'Posições dos impulsos no palco:', 'Posiciones de los impulsos en el escenario:'),
          latex: `\\pm ${num(w0)} + 2\\pi k: \\;\\; ${num(w0 - 2 * Math.PI)},\\; \\pm ${num(w0)},\\; ${num(-w0 + 2 * Math.PI)}, \\ldots`
        });
      } else {
        lines.push({
          label: t('With numbers (probe of step 4):', 'Com números (sonda do passo 4):', 'Con números (sonda del paso 4):'),
          latex: aligned([
            `${atW(w)} &= ${atW(w + 2 * Math.PI)}`,
            `&= ${atW(w - 2 * Math.PI)} = ${complexLatex(d.evalX(w), 3)}`
          ]),
          note: t('The three periods drawn on the stage are identical copies.', 'Os três períodos desenhados no palco são cópias idênticas.', 'Los tres períodos dibujados en el escenario son copias idénticas.')
        });
      }
      lines.push(
        {
          label: t('Same thing seen in time (n = 1):', 'O mesmo visto no tempo (n = 1):', 'Lo mismo visto en el tiempo (n = 1):'),
          latex: aligned([`\\cos(${num(wt)} + 2\\pi) &= \\cos(${num(wt + 2 * Math.PI)})`, `&= ${num(Math.cos(wt + 2 * Math.PI), 3)} = \\cos(${num(wt)})`]),
          note: t('cos(Ωn) and cos((Ω + 2π)n) agree at every integer n: in discrete time they are the same sequence.', 'cos(Ωn) e cos((Ω + 2π)n) coincidem em todo n inteiro: em tempo discreto são a mesma sequência.', 'cos(Ωn) y cos((Ω + 2π)n) coinciden en todo n entero: en tiempo discreto son la misma secuencia.')
        },
        {
          label: t('One period is enough (Ω = π is the fastest oscillation):', 'Basta um período (Ω = π é a oscilação mais rápida):', 'Basta un período (Ω = π es la oscilación más rápida):'),
          latex: '-\\pi < \\Omega \\le \\pi, \\qquad e^{j\\pi n} = (-1)^n'
        },
        {
          label: t('Real x[n] ⇒ conjugate symmetry:', 'x[n] real ⇒ simetria conjugada:', 'x[n] real ⇒ simetría conjugada:'),
          latex: d.isImpulsive
            ? 'X(e^{-j\\Omega}) = X^*(e^{j\\Omega})'
            : aligned(['X(e^{-j\\Omega}) &= X^*(e^{j\\Omega})', `X(${ejt(-w)}) &= ${complexLatex({ re: d.evalX(w).re, im: -d.evalX(w).im }, 3)}`]),
          note: t('Conjugating e^{−jΩn} flips the sign of Ω. So |X| is even and ∠X is odd: 0 ≤ Ω ≤ π already tells everything.', 'Conjugar e^{−jΩn} troca o sinal de Ω. Assim |X| é par e ∠X é ímpar: 0 ≤ Ω ≤ π já diz tudo.', 'Conjugar e^{−jΩn} cambia el signo de Ω. Así |X| es par y ∠X es impar: 0 ≤ Ω ≤ π ya lo dice todo.')
        },
        ...parsevalLines(d, t),
        {
          label: t('Bridge to the Z-transform (unit circle):', 'Ponte com a Transformada Z (círculo unitário):', 'Puente con la Transformada Z (círculo unitario):'),
          latex: 'X(e^{j\\Omega}) = X(z)\\big|_{z = e^{j\\Omega}}',
          note: d.presetKey === 'exp' && Math.abs(d.param) > 1e-9
            ? t(`Here X(z) = 1/(1 − ${num(d.param)}z⁻¹) with ROC |z| > ${num(Math.abs(d.param))}: the unit circle is inside the ROC, so the DTFT exists. The 2π period is one turn around the circle.`, `Aqui X(z) = 1/(1 − ${num(d.param)}z⁻¹) com RDC |z| > ${num(Math.abs(d.param))}: o círculo unitário está na RDC, então a DTFT existe. O período 2π é uma volta no círculo.`, `Aquí X(z) = 1/(1 − ${num(d.param)}z⁻¹) con ROC |z| > ${num(Math.abs(d.param))}: el círculo unitario está en la ROC, así que la DTFT existe. El período 2π es una vuelta al círculo.`)
            : t('The 2π period is just one full turn of z = e^{jΩ} around the unit circle.', 'O período 2π é só uma volta completa de z = e^{jΩ} no círculo unitário.', 'El período 2π es solo una vuelta completa de z = e^{jΩ} al círculo unitario.')
        }
      );
      return numbered(3, lines);
    }

    // Passo 4
    if (d.isImpulsive) {
      const w0 = d.param;
      const off = Math.abs(Math.abs(wrapOmega(w)) - w0) > 0.02;
      return numbered(4, [
        { label: t('Spectrum:', 'Espectro:', 'Espectro:'), latex: `X(e^{j\\Omega}) = ${d.latexX}` },
        {
          label: t('Reading:', 'Leitura:', 'Lectura:'),
          latex: isEn
            ? '\\text{all the content sits at } \\Omega = \\pm\\Omega_0 \\;(+ 2\\pi k)'
            : tx('\\text{todo o conteúdo está em } \\Omega = \\pm\\Omega_0 \\;(+ 2\\pi k)', '\\text{todo el contenido está en } \\Omega = \\pm\\Omega_0 \\;(+ 2\\pi k)')
        },
        {
          label: t('At the probe:', 'Na sonda:', 'En la sonda:'),
          latex: off ? `\\Omega = ${num(w)} \\ne \\pm ${num(w0)} \\implies ${atW(w)} = 0` : `\\Omega \\approx \\pm ${num(w0)}: \\;\\text{${t('impulse of area', 'impulso de área', 'impulso de área')} } \\pi`,
          note: t('Between the impulses there is no spectral density at all.', 'Entre os impulsos não há densidade espectral nenhuma.', 'Entre los impulsos no hay densidad espectral alguna.')
        },
        {
          label: t('Through an LTI filter H:', 'Passando por um filtro LTI H:', 'Pasando por un filtro LTI H:'),
          latex: `y[n] = |H(e^{j${num(w0)}})|\\cos\\big(${num(w0)}n + \\angle H(e^{j${num(w0)}})\\big)`,
          note: t('Y = H·X keeps only the values of H at ±Ω₀ (real h[n] ⇒ H(e^{−jΩ₀}) = H*(e^{jΩ₀})).', 'Y = H·X só guarda os valores de H em ±Ω₀ (h[n] real ⇒ H(e^{−jΩ₀}) = H*(e^{jΩ₀})).', 'Y = H·X solo guarda los valores de H en ±Ω₀ (h[n] real ⇒ H(e^{−jΩ₀}) = H*(e^{jΩ₀})).')
        },
        {
          label: t('Properties:', 'Propriedades:', 'Propiedades:'),
          latex: 'x[n - n_0] \\leftrightarrow e^{-j\\Omega n_0}X(e^{j\\Omega}), \\qquad x * h \\leftrightarrow X \\cdot H'
        }
      ]);
    }
    const v = d.evalX(w);
    const ph = d.phase(w);
    const gain = d.mag(w);
    const re = Math.abs(v.re) < 5e-4 ? 0 : v.re;
    const im = Math.abs(v.im) < 5e-4 ? 0 : v.im;
    return numbered(4, [
      {
        label: t(`Probe Ω = ${num(w)} rad:`, `Sonda Ω = ${num(w)} rad:`, `Sonda Ω = ${num(w)} rad:`),
        latex: `X(e^{j\\Omega}) = ${d.latexX}`
      },
      ...probeLines(d, t, w),
      {
        label: t('Real and imaginary parts:', 'Partes real e imaginária:', 'Partes real e imaginaria:'),
        latex: `\\operatorname{Re}X = ${num(re, 3)}, \\quad \\operatorname{Im}X = ${num(im, 3)}`
      },
      {
        label: t('Magnitude:', 'Magnitude:', 'Magnitud:'),
        latex: `|X| = \\sqrt{${par(re, 3)}^2 + ${par(im, 3)}^2} = ${num(gain, 3)}`
      },
      {
        label: t('Phase:', 'Fase:', 'Fase:'),
        latex: Number.isNaN(ph)
          ? `|X| = 0 \\implies \\angle X \\ ${t('\\text{undefined}', '\\text{indefinida}', '\\text{indefinida}')}`
          : aligned([
            `\\angle X &= \\operatorname{atan2}(${num(im, 3)},\\, ${num(re, 3)})`,
            `&= ${num(ph, 3)}\\ \\text{rad} = ${num((ph * 180) / Math.PI, 1)}^\\circ`
          ]),
        note: Number.isNaN(ph) ? undefined : t('atan2 chooses the quadrant from the signs of Re X and Im X.', 'atan2 escolhe o quadrante pelos sinais de Re X e Im X.', 'atan2 elige el cuadrante por los signos de Re X e Im X.')
      },
      {
        label: t('As a filter h[n] = x[n]:', 'Como filtro h[n] = x[n]:', 'Como filtro h[n] = x[n]:'),
        latex: `\\cos(${num(w)}n) \\;\\longrightarrow\\; ${num(gain, 3)}\\cos(${num(w)}n ${Number.isNaN(ph) || Math.abs(ph) < 5e-3 ? '' : `${ph < 0 ? '-' : '+'} ${num(Math.abs(ph))}`})`,
        note: t('An LTI system multiplies the input phasor e^{jΩn} by X(e^{jΩ}): gain |X|, shift ∠X.', 'Um sistema LTI multiplica o fasor de entrada e^{jΩn} por X(e^{jΩ}): ganho |X|, defasagem ∠X.', 'Un sistema LTI multiplica el fasor de entrada e^{jΩn} por X(e^{jΩ}): ganancia |X|, desfase ∠X.')
      },
      {
        label: t('Filter type (gain at Ω = 0 vs. Ω = π):', 'Tipo de filtro (ganho em Ω = 0 vs. Ω = π):', 'Tipo de filtro (ganancia en Ω = 0 vs. Ω = π):'),
        latex: aligned([
          `&|X(e^{j0})| = ${num(d.mag(0), 3)}, \\quad |X(e^{j\\pi})| = ${num(d.mag(Math.PI), 3)}`,
          `&\\implies \\textbf{${filterLabel(d, isEn)}}`
        ])
      },
      {
        label: t('Properties:', 'Propriedades:', 'Propiedades:'),
        latex: 'x[n - n_0] \\leftrightarrow e^{-j\\Omega n_0}X(e^{j\\Omega}), \\qquad x * h \\leftrightarrow X \\cdot H'
      }
    ]);
  },

  table(container, isEn) {
    const header = document.createElement('div');
    header.className = 'grid grid-cols-2 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
    [isEn ? 'Sequence x[n]' : tx('Sequência x[n]', 'Secuencia x[n]'), 'X(e^jΩ)'].forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (i === 1) span.className = 'text-right';
      header.appendChild(span);
    });
    container.appendChild(header);

    Object.keys(DTFT_PRESETS).forEach((key) => {
      const isCurrent = state.dtftPresetKey === key;
      const data = isCurrent ? calc() : calculateDTFTData(key, paramOf(key));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-2 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;
      const cells = [data.latexTime, data.latexX].map((latex, i) => {
        const span = document.createElement('span');
        span.className = `text-[10px] truncate ${i === 1 ? 'text-right' : ''}`;
        renderMath(span, latex, false);
        return span;
      });
      btn.append(...cells);
      btn.addEventListener('click', () => {
        selectDTFTPreset(key);
        window.dispatchEvent(new CustomEvent('module-preset-changed'));
      });
      container.appendChild(btn);
    });
  }
};

// ---- Galeria ----------------------------------------------------------------
function renderGallery(gallery, isEn, refresh) {
  renderSequenceEditor(gallery, {
    isEn,
    title: isEn ? 'Type your own x[n]' : tx('Digite o seu x[n]', 'Escribe tu x[n]'),
    active: state.dtftPresetKey === 'custom',
    fields: [
      { id: 'x', label: 'x[n]:', values: state.dtftCustom.values, start: state.dtftCustom.start, hasStart: true, maxLen: 21, startMin: -10, startMax: 10 }
    ],
    onApply: (result) => {
      // A parede do tempo mostra n de -10 a 10: a sequência é encaixada nessa janela
      const start = Math.min(result.x.start, 10 - (result.x.values.length - 1));
      state.dtftCustom = { start: Math.max(-10, start), values: result.x.values };
      selectDTFTPreset('custom');
      refresh();
    }
  });

  Object.entries(DTFT_PRESETS).forEach(([key, preset]) => {
    const isActive = state.dtftPresetKey === key;
    const data = isActive ? calc() : calculateDTFTData(key, paramOf(key));

    const card = document.createElement('div');
    card.className = `preset-pill rounded-lg p-2 cursor-pointer flex flex-col justify-between gap-1 relative ${isActive ? 'active' : ''}`;
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.setAttribute('aria-pressed', String(isActive));

    const head = document.createElement('div');
    head.className = 'flex items-center justify-between gap-1';
    const title = document.createElement('span');
    title.className = 'text-[11px] font-bold truncate text-primary';
    title.textContent = loc(preset, 'title');
    const badge = document.createElement('span');
    badge.className = 'text-[9px] font-mono-code font-semibold shrink-0';
    badge.style.color = 'var(--c-conv)';
    badge.textContent = filterLabel(data, isEn);
    head.append(title, badge);

    const math = document.createElement('div');
    math.className = 'preset-math text-[10px] pt-0.5 truncate';
    renderMath(math, `${data.latexTime} \\leftrightarrow ${data.latexX}`, false);

    card.append(head, math);
    const choose = () => {
      selectDTFTPreset(key);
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
export const dtftModule = registerModule({
  id: 'dtft',
  hash: 'dtft',
  i18n: { title: 'modDtftTitle', sub: 'modDtftSub', stepPrefix: 'stepDtft', regionsTitle: 'regionsDtftTitle' },
  zenLabel: 'X(e^jΩ)',
  controls: [],
  hudTargets: [],          // as sequências vêm dos pares notáveis; não há editor livre
  defaultHudTarget: null,
  defaultSliderValue: 0,
  notebookEveryFrames: 6,
  layers: [
    {
      id: 'dtftTimeStems', default: true,
      label: { pt: 'Hastes de x[n] (trilho do tempo)', en: 'x[n] stems (time rail)', es: 'Varillas de x[n] (riel del tiempo)' },
      hint: { pt: 'Esconda para olhar só o espectro', en: 'Hide to look only at the spectrum', es: 'Ocúltalo para mirar solo el espectro' }
    },
    {
      id: 'dtftReference', default: true,
      label: { pt: 'Espectro exato atrás da soma parcial', en: 'Exact spectrum behind the partial sum', es: 'Espectro exacto detrás de la suma parcial' },
      hint: { pt: 'Passo 2: a curva-alvo |X| em tom claro', en: 'Step 2: the target curve |X| in a light tone', es: 'Paso 2: la curva objetivo |X| en tono claro' }
    },
    {
      id: 'dtftPeriodicCopies', default: true,
      label: { pt: 'Cópias periódicas a cada 2π', en: 'Periodic copies every 2π', es: 'Copias periódicas cada 2π' },
      hint: { pt: 'Passo 3: desligada, só o período (−π, π] aparece', en: 'Step 3: when off, only the period (−π, π] is drawn', es: 'Paso 3: apagada, solo aparece el período (−π, π]' }
    },
    {
      id: 'dtftPhase', default: true,
      label: { pt: 'Trilho da fase ∠X', en: 'Phase rail ∠X', es: 'Riel de la fase ∠X' },
      hint: { pt: 'Passo 4: a fase na frente da magnitude', en: 'Step 4: the phase in front of the magnitude', es: 'Paso 4: la fase delante de la magnitud' }
    },
    {
      id: 'dtftProbe', default: true,
      label: { pt: 'Sonda em Ω e leitura de |X|', en: 'Probe at Ω and |X| readout', es: 'Sonda en Ω y lectura de |X|' },
      hint: { pt: 'Passo 4: a haste da frequência escolhida no slider', en: 'Step 4: the stem at the frequency chosen on the slider', es: 'Paso 4: la varilla en la frecuencia elegida en el deslizador' }
    }
  ],
  cameraTarget: { x: 0, y: 0.6, z: 3.3 },
  mobileZoomOut: 1.3,   // recuo extra da câmera em telas estreitas

  slider() {
    if (state.step === 2) return termsSlider();
    if (state.step === 4) return omegaSlider();
    return paramSlider(calc()) || omegaSlider();
  },

  onEnter() {
    recomputeDTFT();
  },

  onStepEnter() {},

  tick(spd) {
    const spec = this.slider();
    // Vai e volta entre os extremos; sliders inteiros andam um passo por vez
    tickAcc += 0.012 * spd * (spec.max - spec.min) / 4;
    if (tickAcc < spec.step) return;
    let next = spec.get() + sweepDir * Math.floor(tickAcc / spec.step) * spec.step;
    tickAcc = 0;
    if (next >= spec.max) { next = spec.max; sweepDir = -1; }
    if (next <= spec.min) { next = spec.min; sweepDir = 1; }
    spec.set(next);
  },

  renderScene,
  notebook,
  renderGallery
});

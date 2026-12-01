// ============================================================================
// MODULES/DFT.JS — Transformada Discreta de Fourier e FFT
// ----------------------------------------------------------------------------
// Palco: dois trilhos de N hastes alinhadas — x[n] ao fundo e |X[k]| na frente.
// Passos: 1 definição, 2 a DFT como amostras da DTFT (resolução e vazamento),
//         3 leitura de um bin k (frequência, base cossenoidal, frequências
//         negativas), 4 FFT: o diagrama de borboletas entre os dois trilhos e
//         a comparação de custo N² × (N/2)·log₂N.
// Módulo totalmente plugável: cena, caderno e galeria vivem aqui.
// ============================================================================

import { layerOn } from '../layers.js';
import { state } from '../state.js';
import { renderMath } from '../math-engine.js';
import {
  DFT_PRESETS, DFT_MIN_BITS, DFT_MAX_BITS, DFT_WINDOWS, DFT_WINDOW_KEYS, calculateDFTData, bitReverse, dftNaive
} from '../dft-engine.js';
import { registerModule } from './registry.js';
import { AUX_SLIDER_ROW, syncAuxSlider } from './aux-slider.js';
import { renderSequenceEditor } from './seq-editor.js';
import { loc, tx } from '../lang.js';

// ---- Geometria do palco -----------------------------------------------------
const X_HALF = 4.5;
const Z_T = 0.4;          // trilho do tempo (fundo; a câmera fica em +z)
const Z_S = 3.4;          // trilho do espectro nos passos 1 a 3
const Z_S_FFT = 6.6;      // no passo 4 o espectro vai para a frente e abre espaço às borboletas
const Z_BF0 = 1.3;        // primeira coluna de nós da FFT
const Z_BF1 = 5.7;        // última coluna de nós da FFT
const AMP_T = 1.4;
const AMP_S = 2.0;

let sweepDir = 1;
let tickAcc = 0;

export function recomputeDFT() {
  state.dftCalculated = calculateDFTData(state.dftPresetKey, state.dftBits, state.dftWindow, state.dftCustom);
  state.dftWindow = state.dftCalculated.windowKey;
  const d = state.dftCalculated;
  state.dftPresetKey = d.presetKey;
  state.dftBits = d.bits;
  state.dftK = Math.max(0, Math.min(d.N - 1, Math.round(state.dftK)));
  return d;
}

function calc() {
  return state.dftCalculated || recomputeDFT();
}

export function selectDFTPreset(key) {
  if (!DFT_PRESETS[key] && key !== 'custom') return;
  state.dftPresetKey = key;
  recomputeDFT();
}

// ---- Formatação -------------------------------------------------------------
const num = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};
const thousands = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\\,');

function complexLatex(re, im, d = 2) {
  const eps = 0.5 * 10 ** -d;
  if (Math.abs(im) < eps) return num(re, d);
  if (Math.abs(re) < eps) return `${im < 0 ? '-' : ''}j${num(Math.abs(im), d)}`;
  return `${num(re, d)} ${im < 0 ? '-' : '+'} j${num(Math.abs(im), d)}`;
}

// ---- Slider -----------------------------------------------------------------
function sizeSlider() {
  return {
    // Em sinais do aluno, N não fica menor que o número de amostras digitadas
    titleKey: 'sliderDftN', min: calc().minBits, max: DFT_MAX_BITS, step: 1, keyStep: 1,
    get: () => state.dftBits,
    set: (v) => { state.dftBits = Math.round(v); recomputeDFT(); },
    badge: () => `N = ${2 ** state.dftBits}`
  };
}

function binSlider(d) {
  return {
    titleKey: 'sliderDftK', min: 0, max: d.N - 1, step: 1, keyStep: 1,
    get: () => state.dftK,
    set: (v) => { state.dftK = Math.max(0, Math.min(d.N - 1, Math.round(v))); },
    badge: () => `k = ${state.dftK}`
  };
}

/** Janela aplicada a x[n]: três posições no slider auxiliar. */
function windowSlider() {
  const isEn = state.lang === 'en';
  return {
    key: 'dft-window', titleKey: 'sliderDftWindow', min: 0, max: DFT_WINDOW_KEYS.length - 1, step: 1,
    get: () => Math.max(0, DFT_WINDOW_KEYS.indexOf(state.dftWindow)),
    set: (v) => { state.dftWindow = DFT_WINDOW_KEYS[Math.round(v)] || 'rect'; recomputeDFT(); },
    badge: () => (loc(DFT_WINDOWS[state.dftWindow], 'title'))
  };
}

// ---- Cena -------------------------------------------------------------------
function renderScene(scene, dt) {
  const frame = scene.begin(dt);
  if (!frame) return;
  const { pal, strokeScale } = frame;
  const d = calc();
  const step = state.step;
  const N = d.N;
  const k = state.dftK;
  const zS = step === 4 ? Z_S_FFT : Z_S;
  const xOf = (i) => -X_HALF + ((i + 0.5) / N) * 2 * X_HALF;
  const tScale = AMP_T / Math.max(1, d.maxAbsRaw);
  const sScale = AMP_S / Math.max(d.peakMag, 1e-9);
  const thin = N > 32 ? 0.7 : 1;                  // hastes mais finas quando há muitas
  const radius = (N > 32 ? 2.2 : N > 16 ? 2.8 : 3.6) * strokeScale;
  // Camadas deste módulo (o professor esconde o que não está em discussão)
  const showRuler = step === 3 && layerOn('dftProbeCosine');
  const showEnvelope = (step === 2 || step === 3) && layerOn('dftEnvelope');
  const showWindow = d.windowKey !== 'rect' && layerOn('dftWindow');
  const showButterfly = step === 4 && layerOn('dftButterfly');
  const showBitReverse = step === 4 && layerOn('dftBitReverse');

  // 1. Piso: uma linha por índice (até N = 32) e a marca de Nyquist em k = N/2
  if (layerOn('grid') && N <= 32 && step !== 4) {
    for (let i = 0; i < N; i++) {
      scene.line({ x: xOf(i), y: 0, z: Z_T }, { x: xOf(i), y: 0, z: zS }, pal.gridSub, 0.7);
    }
  }
  if (layerOn('grid')) scene.line({ x: xOf(N / 2), y: 0, z: zS - 0.5 }, { x: xOf(N / 2), y: 0, z: zS + 0.5 }, pal.gridMain, 1.4 * strokeScale, [4, 3]);

  // 2. Trilho do tempo
  scene.line({ x: -X_HALF - 0.3, y: 0, z: Z_T }, { x: X_HALF + 0.3, y: 0, z: Z_T }, pal.axis, 1.4 * strokeScale);
  if (showRuler) {
    // A "régua" do bin k: cos(2πkn/N), a frequência com que x[n] é comparado
    const pts = [];
    for (let i = 0; i <= 240; i++) {
      const t = (i / 240) * N - 0.5;
      pts.push({ x: -X_HALF + ((t + 0.5) / N) * 2 * X_HALF, y: Math.cos((2 * Math.PI * k * t) / N) * tScale, z: Z_T });
    }
    scene.alpha = 0.55;
    scene.polyline(pts, pal.x2, 1.6 * strokeScale, [5, 4]);
    scene.alpha = 1.0;
  }
  if (showWindow) {
    // Com janela: o x[n] original fica apagado atrás e a forma da janela aparece tracejada
    scene.alpha = 0.3;
    for (let n = 0; n < N; n++) {
      const base = { x: xOf(n), y: 0, z: Z_T };
      if (Math.abs(d.rawX[n]) > 1e-9) scene.line(base, { ...base, y: d.rawX[n] * tScale }, pal.x1, 1.6 * thin * strokeScale);
    }
    scene.alpha = 0.7;
    scene.polyline(d.window.map((wv, n) => ({ x: xOf(n), y: wv * tScale * Math.max(1, d.maxAbsRaw), z: Z_T })), pal.prod, 1.6 * strokeScale, [5, 4]);
    scene.alpha = 1.0;
  }
  for (let n = 0; n < N; n++) {
    const base = { x: xOf(n), y: 0, z: Z_T };
    if (Math.abs(d.x[n]) < 1e-9) scene.dot(base, radius * 0.7, pal.x1);
    else scene.stem(base, { ...base, y: d.x[n] * tScale }, pal.x1, 2.2 * thin * strokeScale, radius);
  }

  // 3. Passo 4: diagrama de borboletas da FFT entre os dois trilhos
  if (step === 4) {
    const zStage = (s) => Z_BF0 + (s / d.stages) * (Z_BF1 - Z_BF0);
    const dense = N > 16;
    // Reordenação por inversão de bits: x[n] entra na posição bitReverse(n)
    scene.alpha = dense ? 0.25 : 0.45;
    for (let n = 0; n < N && showBitReverse; n++) {
      scene.line({ x: xOf(n), y: 0, z: Z_T }, { x: xOf(bitReverse(n, d.bits)), y: 0, z: Z_BF0 }, pal.x1, 1.0 * strokeScale);
    }
    for (let s = 0; s < d.stages && showButterfly; s++) {
      const half = 2 ** s;
      const span = 2 * half;
      const z0 = zStage(s);
      const z1 = zStage(s + 1);
      for (let i = 0; i < N; i++) {
        const partner = i % span < half ? i + half : i - half;
        scene.alpha = dense ? 0.3 : 0.6;
        scene.line({ x: xOf(i), y: 0, z: z0 }, { x: xOf(i), y: 0, z: z1 }, pal.gridMain, 1.0 * strokeScale);
        scene.alpha = dense ? 0.3 : 0.7;
        scene.line({ x: xOf(i), y: 0, z: z0 }, { x: xOf(partner), y: 0, z: z1 }, pal.prod, 1.1 * strokeScale);
      }
    }
    scene.alpha = 1.0;
    if (!dense && showButterfly) {
      for (let s = 0; s <= d.stages; s++) {
        for (let i = 0; i < N; i++) scene.dot({ x: xOf(i), y: 0, z: zStage(s) }, 2.6 * strokeScale, pal.prod);
      }
    }
    for (let i = 0; i < N && showButterfly; i++) {
      scene.line({ x: xOf(i), y: 0, z: Z_BF1 }, { x: xOf(i), y: 0, z: zS }, pal.conv, 0.9 * strokeScale);
    }
  }

  // 4. Trilho do espectro: envoltória (DTFT da janela) e as N amostras |X[k]|
  scene.line({ x: -X_HALF - 0.3, y: 0, z: zS }, { x: X_HALF + 0.3, y: 0, z: zS }, pal.axis, 1.4 * strokeScale);
  if (showEnvelope) {
    const pts = [];
    const M = 320;
    for (let i = 0; i <= M; i++) {
      const pos = (i / M) * N - 0.5;                 // posição contínua no eixo k
      const m = d.envelope((2 * Math.PI * pos) / N);
      pts.push({ x: -X_HALF + ((pos + 0.5) / N) * 2 * X_HALF, y: Math.min(m * sScale, AMP_S * 1.15), z: zS });
    }
    scene.alpha = 0.45;
    scene.polygon([{ ...pts[0], y: 0 }, ...pts, { ...pts[pts.length - 1], y: 0 }], pal.convFill, null, 0);
    scene.polyline(pts, pal.conv, 1.4 * strokeScale);
    scene.alpha = 1.0;
  }
  for (let i = 0; i < N; i++) {
    const base = { x: xOf(i), y: 0, z: zS };
    const picked = step === 3 && (i === k || (k !== 0 && i === N - k));
    const color = step === 3 && i === k ? pal.x2 : pal.conv;
    if (d.mag[i] < 1e-9) scene.dot(base, radius * 0.7, color);
    else scene.stem(base, { ...base, y: d.mag[i] * sScale }, color, (picked ? 3.2 : 2.2) * thin * strokeScale, picked ? radius * 1.35 : radius);
  }

  scene.end();

  // 5. Rótulos e leitura
  const left = -X_HALF - 0.6;
  scene.labels([
    { slot: 'lbl-x1', latex: d.windowKey === 'rect' ? `x[n] = ${d.latexTime}` : `x[n]\\,w[n],\\; x[n] = ${d.latexTime}`, x: -X_HALF * 0.55, y: AMP_T + 0.55, z: Z_T },
    { slot: 'lbl-tau', latex: 'n', x: X_HALF + 0.55, y: -0.1, z: Z_T },
    { slot: 'lbl-conv', latex: '|X[k]|', x: left, y: 0.9, z: zS },
    { slot: 'lbl-t', latex: 'k', x: X_HALF + 0.55, y: -0.1, z: zS },
    { slot: 'lbl-z', latex: `k = ${N / 2}\\;(\\Omega = \\pi)`, x: xOf(N / 2), y: -0.4, z: zS + 0.5 },
    { slot: 'lbl-x2', latex: `\\cos\\!\\left(2\\pi \\cdot ${k}\\,\\tfrac{n}{${N}}\\right)`, x: X_HALF * 0.6, y: AMP_T + 0.55, z: Z_T, visible: showRuler },
    { slot: 'lbl-b2', latex: `|X[${k}]| = ${num(d.mag[k])}`, x: xOf(k), y: d.mag[k] * sScale + 0.45, z: zS, visible: step === 3 },
    {
      slot: 'lbl-b1',
      latex: `\\log_2 ${N} = ${d.stages}`,
      x: left, y: 0.3, z: (Z_BF0 + Z_BF1) / 2, visible: showButterfly
    }
  ]);
  scene.livePill(step === 4
    ? `N^2 = ${thousands(d.naiveMults)} \\quad \\text{vs.} \\quad \\tfrac{N}{2}\\log_2 N = ${thousands(d.butterflies)}`
    : `X[k] = \\sum_{n=0}^{${N - 1}} x[n]\\,e^{-j2\\pi kn/${N}}`);
}

// ---- Caderno ----------------------------------------------------------------
// Cada passo devolve linhas { label, latex, note? }: uma manipulação por linha,
// com as amostras, o N, o bin k e a janela atuais. A numeração "p.i" é posta no
// fim por numbered(), então inserir uma linha não exige renumerar.

const TWO_PI = 2 * Math.PI;
const par = (v, d = 2) => (v < -0.5 * 10 ** -d ? `(${num(v, d)})` : num(v, d));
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
const cx = (v, d = 2) => complexLatex(v.re, v.im, d);
const cmul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
/** Número pequeno em notação científica (0.8^64 ≈ 6.3·10⁻⁷). */
const sci = (v) => {
  if (Math.abs(v) >= 1e-3 || v === 0) return num(v, 4);
  const e = Math.floor(Math.log10(Math.abs(v)));
  return `${num(v / 10 ** e, 2)} \\times 10^{${e}}`;
};

/** W_N^m = e^{-j2πm/N}, com o expoente já reduzido módulo N. */
function twiddle(N, m) {
  const r = ((m % N) + N) % N;
  const ang = (-TWO_PI * r) / N;
  return { re: Math.cos(ang), im: Math.sin(ang), r };
}
/** W_N^m escrito em forma exata nos eixos (1, −j, −1, j) e numérica fora deles. */
function twLatex(N, m, d = 2) {
  const { re, im, r } = twiddle(N, m);
  if (r === 0) return '1';
  if (2 * r === N) return '-1';
  if (4 * r === N) return '-j';
  if (4 * r === 3 * N) return 'j';
  return complexLatex(re, im, d);
}
/** Coloca parênteses num complexo que vai ser multiplicado. */
const wrap = (s) => (/^j?[\d.]+$|^j$/.test(s) ? s : `(${s})`);

// DFT do x[n] sem janela (formas fechadas e a conta da janela no domínio k)
let rawCache = { key: null, value: null };
function rawSpectrum(d) {
  const key = `${d.presetKey}|${d.N}|${d.rawX.join(',')}`;
  if (rawCache.key !== key) {
    const r = dftNaive(d.rawX);
    rawCache = { key, value: r.re.map((re, k) => ({ re: Math.abs(re) < 1e-9 ? 0 : re, im: Math.abs(r.im[k]) < 1e-9 ? 0 : r.im[k] })) };
  }
  return rawCache.value;
}

/** Linhas de amostras: até 8 valores, 4 por linha. */
function sampleRows(values, name = 'x') {
  const shown = values.slice(0, 8);
  const rows = chunk(shown, 4).map((g, i) => `${name}[${i * 4}..${i * 4 + g.length - 1}] &= ${g.map((v) => num(v)).join(',\\; ')}`);
  if (values.length > shown.length) rows[rows.length - 1] += ',\\; \\ldots';
  return aligned(rows);
}

function orthogonalityLine(t) {
  return {
    label: t('Orthogonality (finite geometric series):', 'Ortogonalidade (série geométrica finita):', 'Ortogonalidad (serie geométrica finita):'),
    latex: '\\sum_{n=0}^{N-1} W_N^{mn} = \\begin{cases} N, & m \\equiv 0 \\pmod N \\\\ 0, & \\text{' + t('otherwise', 'caso contrário', 'en otro caso') + '} \\end{cases}',
    note: t('For m ≢ 0 the sum is (1 − W_N^{mN})/(1 − W_N^m) = 0, because W_N^{mN} = e^{−j2πm} = 1.', 'Para m ≢ 0 a soma vale (1 − W_N^{mN})/(1 − W_N^m) = 0, porque W_N^{mN} = e^{−j2πm} = 1.', 'Para m ≢ 0 la suma vale (1 − W_N^{mN})/(1 − W_N^m) = 0, porque W_N^{mN} = e^{−j2πm} = 1.')
  };
}

// ---- Passo 1: forma fechada de X[k] para o exemplo atual ----------------------
function closedFormLines(d, t) {
  const N = d.N;
  const raw = rawSpectrum(d);
  switch (d.presetKey) {
    case 'cosbin':
      return [
        {
          label: t('Euler with twiddles:', 'Euler com os fatores W:', 'Euler con los factores W:'),
          latex: '\\cos\\!\\left(\\tfrac{2\\pi\\cdot 2n}{N}\\right) = \\tfrac12 W_N^{-2n} + \\tfrac12 W_N^{2n}',
          note: t('e^{±j2π·2n/N} = W_N^{∓2n}.', 'e^{±j2π·2n/N} = W_N^{∓2n}.', 'e^{±j2π·2n/N} = W_N^{∓2n}.')
        },
        {
          label: t('Into the DFT sum:', 'Na soma da DFT:', 'En la suma de la DFT:'),
          latex: aligned(['X[k] &= \\tfrac12\\sum_{n} W_N^{(k-2)n}', '&+ \\tfrac12\\sum_{n} W_N^{(k+2)n}']),
          note: t('W_N^{kn}·W_N^{∓2n} = W_N^{(k∓2)n}: add the exponents.', 'W_N^{kn}·W_N^{∓2n} = W_N^{(k∓2)n}: somam-se os expoentes.', 'W_N^{kn}·W_N^{∓2n} = W_N^{(k∓2)n}: se suman los exponentes.')
        },
        orthogonalityLine(t),
        N > 4
          ? {
              label: t('Only two bins survive:', 'Só dois bins sobrevivem:', 'Solo sobreviven dos bins:'),
              latex: aligned([`X[2] &= X[${N - 2}] = \\tfrac{${N}}{2} = ${N / 2}`, `X[k] &= 0 \\text{ ${t('otherwise', 'nos demais', 'en los demás')}}`]),
              note: t(`k − 2 ≡ 0 only at k = 2 and k + 2 ≡ 0 (mod ${N}) only at k = ${N - 2}.`, `k − 2 ≡ 0 só em k = 2 e k + 2 ≡ 0 (mod ${N}) só em k = ${N - 2}.`, `k − 2 ≡ 0 solo en k = 2 y k + 2 ≡ 0 (mod ${N}) solo en k = ${N - 2}.`)
            }
          : {
              label: t('With N = 4 both terms land on k = 2:', 'Com N = 4 os dois termos caem em k = 2:', 'Con N = 4 los dos términos caen en k = 2:'),
              latex: 'X[2] = \\tfrac{4}{2} + \\tfrac{4}{2} = 4',
              note: t('k − 2 ≡ 0 and k + 2 ≡ 0 (mod 4) at the same k = 2: cos(πn) = (−1)^n is the Nyquist tone.', 'k − 2 ≡ 0 e k + 2 ≡ 0 (mod 4) no mesmo k = 2: cos(πn) = (−1)^n é o tom de Nyquist.', 'k − 2 ≡ 0 y k + 2 ≡ 0 (mod 4) en el mismo k = 2: cos(πn) = (−1)^n es el tono de Nyquist.')
            }
      ];
    case 'twotone':
      return [
        {
          label: t('Euler on each tone:', 'Euler em cada tom:', 'Euler en cada tono:'),
          latex: aligned(['x[n] &= \\tfrac12\\big(W_N^{-n} + W_N^{n}\\big)', '&+ \\tfrac14\\big(W_N^{-3n} + W_N^{3n}\\big)']),
          note: t('cos θ = (e^{jθ} + e^{−jθ})/2, and the second tone has amplitude 0.5.', 'cos θ = (e^{jθ} + e^{−jθ})/2, e o segundo tom tem amplitude 0,5.', 'cos θ = (e^{jθ} + e^{−jθ})/2, y el segundo tono tiene amplitud 0,5.')
        },
        orthogonalityLine(t),
        N > 4
          ? {
              label: t('Each tone gives a pair of lines:', 'Cada tom dá um par de linhas:', 'Cada tono da un par de líneas:'),
              latex: aligned([`X[1] &= X[${N - 1}] = \\tfrac{${N}}{2} = ${N / 2}`, `X[3] &= X[${N - 3}] = \\tfrac{${N}}{4} = ${N / 4}`]),
              note: t('Amplitude A at an integer bin gives A·N/2 in each of the two mirrored bins.', 'Amplitude A num bin inteiro dá A·N/2 em cada um dos dois bins espelhados.', 'Amplitud A en un bin entero da A·N/2 en cada uno de los dos bins espejados.')
            }
          : {
              label: t('With N = 4 the tones collide (aliasing):', 'Com N = 4 os tons colidem (aliasing):', 'Con N = 4 los tonos chocan (aliasing):'),
              latex: aligned(['3 &\\equiv -1 \\pmod 4', 'X[1] &= X[3] = \\tfrac{4}{2} + \\tfrac{4}{4} = 3']),
              note: t('Tone 3 is above N/2 = 2, so it folds onto tone 1.', 'O tom 3 passa de N/2 = 2, então se dobra sobre o tom 1.', 'El tono 3 pasa de N/2 = 2, así que se pliega sobre el tono 1.')
            }
      ];
    case 'leak': {
      return [
        {
          label: t('Euler (2.5 cycles):', 'Euler (2,5 ciclos):', 'Euler (2,5 ciclos):'),
          latex: '\\cos\\!\\left(\\tfrac{2\\pi\\cdot 2.5\\,n}{N}\\right) = \\tfrac12 e^{j\\frac{2\\pi 2.5 n}{N}} + \\tfrac12 e^{-j\\frac{2\\pi 2.5 n}{N}}'
        },
        {
          label: t('Two geometric series:', 'Duas séries geométricas:', 'Dos series geométricas:'),
          latex: aligned(['X[k] &= \\tfrac12\\sum_{n=0}^{N-1} r_-^{\\,n} + \\tfrac12\\sum_{n=0}^{N-1} r_+^{\\,n}', 'r_\\mp &= e^{-j2\\pi(k \\mp 2.5)/N}'])
        },
        {
          label: t('The ratio never closes a whole turn:', 'A razão nunca fecha uma volta inteira:', 'La razón nunca cierra una vuelta entera:'),
          latex: 'r_\\mp^{\\,N} = e^{-j2\\pi(k \\mp 2.5)} = e^{-j2\\pi k}\\,e^{\\pm j5\\pi} = -1',
          note: t('k is an integer but k ∓ 2.5 is not: r ≠ 1 and r^N = −1 instead of 1, so the series do not vanish.', 'k é inteiro mas k ∓ 2,5 não: r ≠ 1 e r^N = −1 em vez de 1, então as séries não se anulam.', 'k es entero pero k ∓ 2,5 no: r ≠ 1 y r^N = −1 en vez de 1, así que las series no se anulan.')
        },
        {
          label: t('Sum each series:', 'Some cada série:', 'Suma cada serie:'),
          latex: '\\tfrac12\\sum_{n=0}^{N-1} r^{n} = \\tfrac12\\cdot\\frac{1 - (-1)}{1 - r} = \\frac{1}{1 - r}'
        },
        {
          label: t('Closed form:', 'Forma fechada:', 'Forma cerrada:'),
          latex: aligned([`X[k] &= \\frac{1}{1 - e^{-j2\\pi(k - 2.5)/${N}}}`, `&+ \\frac{1}{1 - e^{-j2\\pi(k + 2.5)/${N}}}`])
        },
        {
          label: t('No bin is zero (leakage):', 'Nenhum bin é zero (vazamento):', 'Ningún bin es cero (fuga):'),
          latex: `|X[2]| = ${num(Math.hypot(raw[2].re, raw[2].im), 3)}, \\; |X[3]| = ${num(Math.hypot(raw[3 % N].re, raw[3 % N].im), 3)}, \\; |X[0]| = ${num(Math.hypot(raw[0].re, raw[0].im), 3)}`,
          note: t('The tone sits between bins 2 and 3: its energy spreads over every bin instead of two clean lines.', 'O tom fica entre os bins 2 e 3: a energia se espalha por todos os bins em vez de duas linhas limpas.', 'El tono queda entre los bins 2 y 3: la energía se reparte en todos los bins en lugar de dos líneas limpias.')
        }
      ];
    }
    case 'rect': {
      const L = N / 4;
      const zeros = [];
      for (let k = 4; k < N; k += 4) zeros.push(k);
      const lines = [
        {
          label: t(`Only the first N/4 = ${L} samples are 1:`, `Só as primeiras N/4 = ${L} amostras valem 1:`, `Solo las primeras N/4 = ${L} muestras valen 1:`),
          latex: `X[k] = \\sum_{n=0}^{${L - 1}} W_{${N}}^{kn}`
        }
      ];
      if (L > 1) {
        lines.push(
          {
            label: t('Finite geometric series (r = W_N^k):', 'Série geométrica finita (r = W_N^k):', 'Serie geométrica finita (r = W_N^k):'),
            latex: `= \\frac{1 - W_{${N}}^{${L}k}}{1 - W_{${N}}^{k}}, \\quad k \\ne 0`
          },
          {
            label: t('Half-angle factoring:', 'Fatoração do meio ângulo:', 'Factorización del medio ángulo:'),
            latex: aligned([
              `1 - W_{${N}}^{${L}k} &= e^{-j\\pi k ${L}/${N}}\\,2j\\sin(\\pi k ${L}/${N})`,
              `1 - W_{${N}}^{k} &= e^{-j\\pi k/${N}}\\,2j\\sin(\\pi k/${N})`
            ]),
            note: t('1 − e^{−j2θ} = e^{−jθ}(e^{jθ} − e^{−jθ}) = e^{−jθ}·2j sin θ.', '1 − e^{−j2θ} = e^{−jθ}(e^{jθ} − e^{−jθ}) = e^{−jθ}·2j sen θ.', '1 − e^{−j2θ} = e^{−jθ}(e^{jθ} − e^{−jθ}) = e^{−jθ}·2j sen θ.')
          },
          {
            label: t('Divide (L/N = 1/4):', 'Divida (L/N = 1/4):', 'Divide (L/N = 1/4):'),
            latex: `X[k] = e^{-j\\pi k\\,${L - 1}/${N}}\\,\\frac{\\sin(\\pi k/4)}{\\sin(\\pi k/${N})}`,
            note: t(`Samples of a Dirichlet kernel with linear phase (centre of the pulse at n = ${num((L - 1) / 2, 1)}).`, `Amostras de um núcleo de Dirichlet com fase linear (centro do pulso em n = ${num((L - 1) / 2, 1)}).`, `Muestras de un núcleo de Dirichlet con fase lineal (centro del pulso en n = ${num((L - 1) / 2, 1)}).`)
          }
        );
      }
      lines.push({
        label: t('DC bin = number of ones:', 'Bin DC = número de uns:', 'Bin DC = número de unos:'),
        latex: zeros.length
          ? aligned([`X[0] &= \\textstyle\\sum_n x[n] = ${L}`, `X[${zeros.slice(0, 3).join('] = X[')}${zeros.length > 3 ? '] = \\cdots' : ']'} &= 0`])
          : `X[0] = \\sum_n x[n] = ${L}`,
        note: zeros.length
          ? t('sin(πk/4) = 0 at k = 4, 8, …: those bins fall on zeros of the kernel.', 'sen(πk/4) = 0 em k = 4, 8, …: esses bins caem nos zeros do núcleo.', 'sen(πk/4) = 0 en k = 4, 8, …: esos bins caen en los ceros del núcleo.')
          : t('With N = 4 the pulse is a single sample: X[k] = 1 for every k.', 'Com N = 4 o pulso é uma só amostra: X[k] = 1 para todo k.', 'Con N = 4 el pulso es una sola muestra: X[k] = 1 para todo k.')
      });
      return lines;
    }
    case 'impulse':
      return [{
        label: t('Sifting:', 'Amostragem do impulso:', 'Muestreo del impulso:'),
        latex: 'X[k] = \\sum_{n} \\delta[n]\\,W_N^{kn} = W_N^{0} = 1 \\quad \\forall k',
        note: t('Only n = 0 survives and W_N^0 = 1: a flat spectrum.', 'Só n = 0 sobra e W_N^0 = 1: espectro plano.', 'Solo queda n = 0 y W_N^0 = 1: espectro plano.')
      }];
    case 'alternating':
      return [
        {
          label: t('(−1)^n as a twiddle:', '(−1)^n como fator W:', '(−1)^n como factor W:'),
          latex: `(-1)^n = e^{j\\pi n} = e^{j2\\pi \\frac{${N / 2}n}{${N}}} = W_{${N}}^{-${N / 2}n}`,
          note: t('π = 2π·(N/2)/N: the alternating sequence is the tone of bin N/2.', 'π = 2π·(N/2)/N: a sequência alternada é o tom do bin N/2.', 'π = 2π·(N/2)/N: la secuencia alternada es el tono del bin N/2.')
        },
        { label: t('Into the DFT:', 'Na DFT:', 'En la DFT:'), latex: `X[k] = \\sum_{n=0}^{${N - 1}} W_{${N}}^{(k - ${N / 2})n}` },
        orthogonalityLine(t),
        { label: t('A single line at Nyquist:', 'Uma única linha em Nyquist:', 'Una única línea en Nyquist:'), latex: `X[${N / 2}] = ${N}, \\qquad X[k] = 0 \\;\\; (k \\ne ${N / 2})` }
      ];
    case 'exp': {
      const pN = 0.8 ** N;
      return [
        {
          label: t('Join the powers of n:', 'Junte as potências de n:', 'Junta las potencias de n:'),
          latex: 'X[k] = \\sum_{n=0}^{N-1} 0.8^{n} W_N^{kn} = \\sum_{n=0}^{N-1} \\big(0.8\\,W_N^{k}\\big)^{n}'
        },
        {
          label: t('Finite geometric series:', 'Série geométrica finita:', 'Serie geométrica finita:'),
          latex: '= \\frac{1 - 0.8^{N}\\,W_N^{kN}}{1 - 0.8\\,W_N^{k}}',
          note: t('A finite sum: no convergence condition is needed.', 'Soma finita: não precisa de condição de convergência.', 'Suma finita: no hace falta condición de convergencia.')
        },
        {
          label: t('W_N^{kN} = 1:', 'W_N^{kN} = 1:', 'W_N^{kN} = 1:'),
          latex: `X[k] = \\frac{1 - 0.8^{${N}}}{1 - 0.8\\,e^{-j2\\pi k/${N}}}, \\quad 0.8^{${N}} = ${sci(pN)}`,
          note: t('The factor (1 − 0.8^N) is the truncation; otherwise these are samples of the DTFT 1/(1 − 0.8e^{−jΩ}) at Ω_k = 2πk/N.', 'O fator (1 − 0,8^N) é o truncamento; fora isso são amostras da DTFT 1/(1 − 0,8e^{−jΩ}) em Ω_k = 2πk/N.', 'El factor (1 − 0,8^N) es el truncamiento; aparte de eso son muestras de la DTFT 1/(1 − 0,8e^{−jΩ}) en Ω_k = 2πk/N.')
        },
        {
          label: t('Extreme bins:', 'Bins extremos:', 'Bins extremos:'),
          latex: `X[0] = \\frac{1 - 0.8^{${N}}}{0.2} = ${num((1 - pN) / 0.2, 3)}, \\quad X[${N / 2}] = \\frac{1 - 0.8^{${N}}}{1.8} = ${num((1 - pN) / 1.8, 3)}`
        }
      ];
    }
    case 'ramp': {
      return [
        {
          label: t('DC bin (arithmetic sum):', 'Bin DC (soma aritmética):', 'Bin DC (suma aritmética):'),
          latex: `X[0] = \\tfrac{1}{N}\\sum_{n=0}^{N-1} n = \\tfrac{1}{N}\\cdot\\tfrac{N(N-1)}{2} = \\tfrac{${N - 1}}{2}`
        },
        {
          label: t('For k ≠ 0 call the sum S:', 'Para k ≠ 0 chame a soma de S:', 'Para k ≠ 0 llama S a la suma:'),
          latex: 'X[k] = \\tfrac{1}{N}S, \\quad S = \\sum_{n=0}^{N-1} n\\,r^{n}, \\quad r = W_N^{k} \\ne 1'
        },
        {
          label: t('Subtract r·S (shift the index):', 'Subtraia r·S (deslocando o índice):', 'Resta r·S (desplazando el índice):'),
          latex: '(1 - r)S = \\sum_{n=1}^{N-1} r^{n} - (N-1)\\,r^{N}',
          note: t('In S − rS each power r^n (1 ≤ n ≤ N − 1) appears with n − (n − 1) = 1; the last term of rS is (N − 1)r^N.', 'Em S − rS cada potência r^n (1 ≤ n ≤ N − 1) aparece com n − (n − 1) = 1; o último termo de rS é (N − 1)r^N.', 'En S − rS cada potencia r^n (1 ≤ n ≤ N − 1) aparece con n − (n − 1) = 1; el último término de rS es (N − 1)r^N.')
        },
        {
          label: t('Use r^N = 1 and Σ_{n=0}^{N−1} r^n = 0:', 'Use r^N = 1 e Σ_{n=0}^{N−1} r^n = 0:', 'Usa r^N = 1 y Σ_{n=0}^{N−1} r^n = 0:'),
          latex: '(1 - r)S = (0 - 1) - (N - 1) = -N'
        },
        {
          label: t('Solve for X[k]:', 'Isole X[k]:', 'Despeja X[k]:'),
          latex: 'X[k] = \\frac{1}{N}\\cdot\\frac{-N}{1 - r} = \\frac{1}{W_N^{k} - 1}'
        },
        {
          label: t('Half-angle form:', 'Forma do meio ângulo:', 'Forma del medio ángulo:'),
          latex: `X[k] = -\\tfrac12 + \\tfrac{j}{2}\\cot\\!\\left(\\tfrac{\\pi k}{${N}}\\right)`,
          note: t('W − 1 = −2j sin(θ/2)e^{−jθ/2}; inverting gives −1/2 + (j/2)cot(θ/2). Real part −1/2 in every bin: the jump of the periodic sawtooth.', 'W − 1 = −2j sen(θ/2)e^{−jθ/2}; invertendo sai −1/2 + (j/2)cotg(θ/2). Parte real −1/2 em todo bin: o salto do dente de serra periódico.', 'W − 1 = −2j sen(θ/2)e^{−jθ/2}; invirtiendo sale −1/2 + (j/2)cot(θ/2). Parte real −1/2 en todo bin: el salto del diente de sierra periódico.')
        }
      ];
    }
    default: {
      // Sequência do aluno: as duas leituras rápidas valem para qualquer x[n]
      let alt = 0;
      d.rawX.forEach((v, n) => { alt += (n % 2 ? -1 : 1) * v; });
      const sum = d.rawX.reduce((a, v) => a + v, 0);
      return [
        {
          label: t('DC bin: every twiddle is 1:', 'Bin DC: todo fator W vale 1:', 'Bin DC: todo factor W vale 1:'),
          latex: `X[0] = \\sum_n x[n] = ${num(sum, 3)}`
        },
        {
          label: t('Nyquist bin: W_N^{(N/2)n} = (−1)^n:', 'Bin de Nyquist: W_N^{(N/2)n} = (−1)^n:', 'Bin de Nyquist: W_N^{(N/2)n} = (−1)^n:'),
          latex: `X[${N / 2}] = \\sum_n (-1)^n x[n] = ${num(alt, 3)}`
        }
      ];
    }
  }
}

// ---- Passo 2: janela, vazamento e Parseval -----------------------------------
function leakageLines(d, t, N) {
  const c = d.cycles;
  if (c !== null) {
    const w0 = (TWO_PI * c) / N;
    const whole = !d.leaks;
    const lines = [
      {
        label: t('Tone frequency in bins:', 'Frequência do tom em bins:', 'Frecuencia del tono en bins:'),
        latex: `\\Omega_0 = \\tfrac{2\\pi\\cdot ${num(c)}}{${N}} = ${num(w0, 3)} \\implies \\tfrac{\\Omega_0}{\\Delta\\Omega} = ${num(c)}`,
        note: whole
          ? t(`${num(c)} whole cycles fit in the block: the tone sits exactly on bin ${num(c)}.`, `${num(c)} ciclos inteiros cabem no bloco: o tom cai exatamente no bin ${num(c)}.`, `${num(c)} ciclos enteros caben en el bloque: el tono cae exactamente en el bin ${num(c)}.`)
          : t(`${num(c)} cycles: the tone falls between bins ${Math.floor(c)} and ${Math.ceil(c)}.`, `${num(c)} ciclos: o tom cai entre os bins ${Math.floor(c)} e ${Math.ceil(c)}.`, `${num(c)} ciclos: el tono cae entre los bins ${Math.floor(c)} y ${Math.ceil(c)}.`)
      },
      {
        label: t('Dirichlet numerator at the bins:', 'Numerador de Dirichlet nos bins:', 'Numerador de Dirichlet en los bins:'),
        latex: `\\sin\\!\\big(\\tfrac{N}{2}(\\Omega_k - \\Omega_0)\\big) = \\sin\\big(\\pi(k - ${num(c)})\\big) ${whole ? '= 0' : '= \\pm 1'}`,
        note: whole
          ? t(`Every bin k ≠ ${num(c)} lands exactly on a zero of the kernel: clean lines.`, `Todo bin k ≠ ${num(c)} cai exatamente num zero do núcleo: linhas limpas.`, `Todo bin k ≠ ${num(c)} cae exactamente en un cero del núcleo: líneas limpias.`)
          : t('No bin lands on a zero: every bin picks up a side lobe (leakage).', 'Nenhum bin cai num zero: todo bin pega um lóbulo lateral (vazamento).', 'Ningún bin cae en un cero: todo bin recoge un lóbulo lateral (fuga).')
      }
    ];
    if (!whole) {
      lines.push({
        label: t('The periodic copy has a jump:', 'A cópia periódica tem um salto:', 'La copia periódica tiene un salto:'),
        latex: `x[${N}] \\to \\cos(2\\pi\\cdot ${num(c)}) = ${num(Math.cos(TWO_PI * c), 3)} \\ne x[0] = ${num(d.rawX[0], 3)}`,
        note: t('The DFT sees x[n] repeated with period N; the copies do not join smoothly, and the jump spreads energy everywhere.', 'A DFT enxerga x[n] repetido com período N; as cópias não se emendam suavemente, e o salto espalha energia por toda parte.', 'La DFT ve x[n] repetido con período N; las copias no empalman suavemente, y el salto reparte energía por todas partes.')
      });
    }
    return lines;
  }
  if (d.presetKey === 'twotone') {
    return [{
      label: t('Both tones have whole cycles:', 'Os dois tons têm ciclos inteiros:', 'Los dos tonos tienen ciclos enteros:'),
      latex: '1 \\text{ and } 3 \\text{ cycles} \\implies \\text{' + t('lines only at', 'linhas só em', 'líneas solo en') + '} \\; k = \\pm 1, \\pm 3',
      note: t('Integer cycles: every other bin falls on a zero of the kernel.', 'Ciclos inteiros: os outros bins caem nos zeros do núcleo.', 'Ciclos enteros: los demás bins caen en los ceros del núcleo.')
    }];
  }
  const lines = [{
    label: t('The window matters:', 'A janela importa:', 'La ventana importa:'),
    latex: t('\\text{the DFT sees } x[n] \\text{ repeated with period } N', '\\text{a DFT enxerga } x[n] \\text{ repetido com período } N', '\\text{la DFT ve } x[n] \\text{ repetido con período } N')
  }];
  if (d.zeroPadded > 0) {
    const L = N - d.zeroPadded;
    lines.push({
      label: t('Zero padding:', 'Preenchimento com zeros:', 'Relleno con ceros:'),
      latex: `${L} + ${d.zeroPadded} \\text{ ${t('zeros', 'zeros', 'ceros')}} = ${N} \\text{ ${t('samples of the same DTFT', 'amostras da mesma DTFT', 'muestras de la misma DTFT')}}`,
      note: t(`The zeros change nothing in the DTFT sum: the grid gets finer (2π/${N}) but the true resolution stays 2π/${L}.`, `Os zeros não mudam nada na soma da DTFT: a grade fica mais fina (2π/${N}) mas a resolução real continua 2π/${L}.`, `Los ceros no cambian nada en la suma de la DTFT: la rejilla se afina (2π/${N}) pero la resolución real sigue siendo 2π/${L}.`)
    });
  }
  return lines;
}

function windowLines(d, t, k) {
  const N = d.N;
  const winInfo = DFT_WINDOWS[d.windowKey];
  const sideLobe = { rect: 13, hann: 31, hamming: 43 }[d.windowKey];
  const lines = [{
    label: t(`Window: ${winInfo.titleEn} (try the second slider):`, `Janela: ${winInfo.title} (experimente o segundo slider):`, `Ventana: ${winInfo.title} (prueba el segundo deslizador):`),
    latex: winInfo.latex,
    note: t(`Highest side lobe ≈ −${sideLobe} dB, main lobe ±${winInfo.mainHalf} bin${winInfo.mainHalf > 1 ? 's' : ''}.`, `Maior lóbulo lateral ≈ −${sideLobe} dB, lóbulo principal ±${winInfo.mainHalf} bin${winInfo.mainHalf > 1 ? 's' : ''}.`, `Mayor lóbulo lateral ≈ −${sideLobe} dB, lóbulo principal ±${winInfo.mainHalf} bin${winInfo.mainHalf > 1 ? 's' : ''}.`)
  }];
  if (d.windowKey === 'rect') {
    lines.push({
      label: t('No taper:', 'Sem atenuação nas bordas:', 'Sin atenuación en los bordes:'),
      latex: 'x[n]\\,w[n] = x[n]',
      note: t('The abrupt cut of the block is itself a window: its kernel is the Dirichlet kernel.', 'O corte abrupto do bloco já é uma janela: o seu núcleo é o de Dirichlet.', 'El corte abrupto del bloque ya es una ventana: su núcleo es el de Dirichlet.')
    });
    return lines;
  }
  const a0 = d.windowKey === 'hann' ? 0.5 : 0.54;
  const a1 = (1 - a0) / 2;
  const rows = [0, 1, 2].filter((n) => n < N).map((n) => `x[${n}]\\,w[${n}] &= ${par(d.rawX[n])}\\cdot ${num(d.window[n], 3)} = ${num(d.x[n], 3)}`);
  lines.push(
    {
      label: t('Taper sample by sample:', 'Atenuação amostra a amostra:', 'Atenuación muestra a muestra:'),
      latex: aligned(rows),
      note: t('The edges are pulled towards zero, so the periodic copies join without a jump.', 'As bordas são puxadas para zero, e as cópias periódicas se emendam sem salto.', 'Los bordes se llevan hacia cero, y las copias periódicas empalman sin salto.')
    },
    {
      label: t('The window in twiddles:', 'A janela em fatores W:', 'La ventana en factores W:'),
      latex: `w[n] = ${num(a0)} - ${num(a1, 2)}\\,W_N^{-n} - ${num(a1, 2)}\\,W_N^{n}`,
      note: t('cos(2πn/N) = (W_N^{−n} + W_N^{n})/2.', 'cos(2πn/N) = (W_N^{−n} + W_N^{n})/2.', 'cos(2πn/N) = (W_N^{−n} + W_N^{n})/2.')
    },
    {
      label: t('Multiplying by W_N^{∓n} shifts by ±1 bin:', 'Multiplicar por W_N^{∓n} desloca ±1 bin:', 'Multiplicar por W_N^{∓n} desplaza ±1 bin:'),
      latex: `X_w[k] = ${num(a0)}X[k] - ${num(a1, 2)}X[k-1] - ${num(a1, 2)}X[k+1]`,
      note: t('Σ x[n]W_N^{−n}W_N^{kn} = X[k − 1]: in frequency the window is a 3-tap smoothing.', 'Σ x[n]W_N^{−n}W_N^{kn} = X[k − 1]: na frequência a janela é uma suavização de 3 coeficientes.', 'Σ x[n]W_N^{−n}W_N^{kn} = X[k − 1]: en frecuencia la ventana es un suavizado de 3 coeficientes.')
    }
  );
  const raw = rawSpectrum(d);
  const km = (k - 1 + N) % N;
  const kp = (k + 1) % N;
  lines.push({
    label: t(`With numbers (k = ${k}):`, `Com números (k = ${k}):`, `Con números (k = ${k}):`),
    latex: aligned([
      `X_w[${k}] &= ${num(a0)}\\cdot ${wrap(cx(raw[k]))}`,
      `&\\quad - ${num(a1, 2)}\\cdot ${wrap(cx(raw[km]))}`,
      `&\\quad - ${num(a1, 2)}\\cdot ${wrap(cx(raw[kp]))}`,
      `&= ${complexLatex(d.re[k], d.im[k])}`
    ]),
    note: t(`Neighbours X[${km}] and X[${kp}] (indices mod ${N}) come from the DFT of x[n] without window.`, `Os vizinhos X[${km}] e X[${kp}] (índices mod ${N}) vêm da DFT de x[n] sem janela.`, `Los vecinos X[${km}] y X[${kp}] (índices mod ${N}) vienen de la DFT de x[n] sin ventana.`)
  });
  return lines;
}

const notebook = {
  metric(isEn) {
    const d = calc();
    if (state.step === 1) return { label: isEn ? 'Samples' : tx('Amostras', 'Muestras'), latex: `N = ${d.N}` };
    if (state.step === 2) return { label: isEn ? 'Resolution' : tx('Resolução', 'Resolución'), latex: `\\Delta\\Omega = ${d.resolutionLatex}` };
    if (state.step === 3) return { label: isEn ? 'Bin' : 'Bin', latex: `|X[${state.dftK}]| = ${num(d.mag[state.dftK], 3)}` };
    return { label: isEn ? 'FFT speedup' : tx('Ganho da FFT', 'Ganancia de la FFT'), latex: `\\times\\,${num(d.speedup, 1)}` };
  },

  lines(isEn) {
    const d = calc();
    const N = d.N;
    const k = state.dftK;
    const t = (en, pt, es) => (isEn ? en : tx(pt, es));
    const windowed = d.windowKey !== 'rect';

    if (state.step === 1) {
      const closed = closedFormLines(d, t);
      if (windowed) {
        closed.unshift({
          label: t('About the window:', 'Sobre a janela:', 'Sobre la ventana:'),
          latex: '',
          note: t('The closed form below is for x[n] itself (w[n] = 1); step 2 shows what the window changes.', 'A forma fechada abaixo é a de x[n] puro (w[n] = 1); o passo 2 mostra o que a janela muda.', 'La forma cerrada de abajo es la de x[n] puro (w[n] = 1); el paso 2 muestra lo que cambia la ventana.')
        });
      }
      return numbered(1, [
        {
          label: t('Analysis (DFT):', 'Análise (DFT):', 'Análisis (DFT):'),
          latex: 'X[k] = \\sum_{n=0}^{N-1} x[n]\\,e^{-j2\\pi kn/N}',
          note: t('k = 0, 1, …, N − 1: N frequency samples computed from N time samples.', 'k = 0, 1, …, N − 1: N amostras de frequência calculadas a partir de N amostras no tempo.', 'k = 0, 1, …, N − 1: N muestras de frecuencia calculadas a partir de N muestras en el tiempo.')
        },
        {
          label: t('Synthesis (inverse DFT):', 'Síntese (DFT inversa):', 'Síntesis (DFT inversa):'),
          latex: 'x[n] = \\frac{1}{N}\\sum_{k=0}^{N-1} X[k]\\,e^{j2\\pi kn/N}'
        },
        {
          label: t('Twiddle factor W_N:', 'Fator de giro W_N:', 'Factor de giro W_N:'),
          latex: 'W_N = e^{-j2\\pi/N} \\implies X[k] = \\sum_{n=0}^{N-1} x[n]\\,W_N^{kn}',
          note: t('W_N^{kn} is just e^{−j2πkn/N} written compactly: one step of −2π/N around the unit circle per unit of kn.', 'W_N^{kn} é só e^{−j2πkn/N} escrito de forma compacta: um passo de −2π/N no círculo unitário por unidade de kn.', 'W_N^{kn} es solo e^{−j2πkn/N} escrito de forma compacta: un paso de −2π/N en el círculo unitario por unidad de kn.')
        },
        {
          label: t(`With N = ${N}:`, `Com N = ${N}:`, `Con N = ${N}:`),
          latex: `W_{${N}} = e^{-j2\\pi/${N}} = e^{-j${num(TWO_PI / N, 3)}} = ${twLatex(N, 1)}`
        },
        {
          label: t('Only N distinct twiddles:', 'Só N fatores distintos:', 'Solo N factores distintos:'),
          latex: `W_{${N}}^{${N}} = e^{-j2\\pi} = 1 \\implies W_{${N}}^{kn} = W_{${N}}^{(kn \\bmod ${N})}`,
          note: t('The exponent can be reduced mod N; this reuse is what the FFT exploits (step 4).', 'O expoente pode ser reduzido mod N; é esse reaproveitamento que a FFT explora (passo 4).', 'El exponente puede reducirse mod N; ese reaprovechamiento es lo que explota la FFT (paso 4).')
        },
        {
          label: t('Sequence:', 'Sequência:', 'Secuencia:'),
          latex: aligned([
            `&x[n] = ${d.latexTime}`,
            `&N = ${N}${d.zeroPadded > 0 ? `\\;(${d.zeroPadded}\\ \\text{${isEn ? 'zeros appended' : tx('zeros acrescentados', 'ceros añadidos')}})` : ''}`
          ])
        },
        {
          label: t('The samples:', 'As amostras:', 'Las muestras:'),
          latex: sampleRows(d.rawX)
        },
        ...closed,
        {
          label: t('Periodic in k:', 'Periódica em k:', 'Periódica en k:'),
          latex: 'X[k + N] = X[k]',
          note: t('W_N^{(k+N)n} = W_N^{kn}·W_N^{Nn} = W_N^{kn}: the N values repeat forever, like the DTFT every 2π.', 'W_N^{(k+N)n} = W_N^{kn}·W_N^{Nn} = W_N^{kn}: os N valores se repetem sempre, como a DTFT a cada 2π.', 'W_N^{(k+N)n} = W_N^{kn}·W_N^{Nn} = W_N^{kn}: los N valores se repiten siempre, como la DTFT cada 2π.')
        },
        {
          label: t('Finite on both sides (what a computer can store):', 'Finita nos dois lados (o que um computador consegue guardar):', 'Finita en ambos lados (lo que una computadora puede guardar):'),
          latex: aligned([
            `&${N} \\text{ ${t('time samples', 'amostras no tempo', 'muestras en el tiempo')}}`,
            `&\\;\\longleftrightarrow\\; ${N} \\text{ ${t('frequency samples', 'amostras na frequência', 'muestras en frecuencia')}}`
          ])
        }
      ]);
    }

    if (state.step === 2) {
      const wk = d.binOmega(k);
      const sumX2 = d.mag.reduce((a, v) => a + v * v, 0);
      return numbered(2, [
        {
          label: t('The DFT samples the DTFT:', 'A DFT amostra a DTFT:', 'La DFT muestrea la DTFT:'),
          latex: 'X[k] = X(e^{j\\Omega})\\big|_{\\Omega = 2\\pi k/N}'
        },
        {
          label: t('DTFT of the N-sample block:', 'DTFT do bloco de N amostras:', 'DTFT del bloque de N muestras:'),
          latex: 'X(e^{j\\Omega}) = \\sum_{n=0}^{N-1} x[n]\\,e^{-j\\Omega n}',
          note: t('x[n] = 0 outside 0 … N − 1, so the DTFT sum has the same N terms.', 'x[n] = 0 fora de 0 … N − 1, então a soma da DTFT tem os mesmos N termos.', 'x[n] = 0 fuera de 0 … N − 1, así que la suma de la DTFT tiene los mismos N términos.')
        },
        {
          label: t('Substitute Ω = Ω_k:', 'Substitua Ω = Ω_k:', 'Sustituye Ω = Ω_k:'),
          latex: 'e^{-j\\Omega_k n} = e^{-j2\\pi kn/N} = W_N^{kn}',
          note: t('Term by term it is the DFT sum: X[k] is the envelope read at N equally spaced points.', 'Termo a termo é a soma da DFT: X[k] é a envoltória lida em N pontos igualmente espaçados.', 'Término a término es la suma de la DFT: X[k] es la envolvente leída en N puntos igualmente espaciados.')
        },
        {
          label: t(`With numbers (k = ${k}):`, `Com números (k = ${k}):`, `Con números (k = ${k}):`),
          latex: aligned([
            `\\Omega_{${k}} &= \\tfrac{2\\pi\\cdot ${k}}{${N}} = ${num(wk, 3)}\\ \\text{rad}`,
            `|X(e^{j${num(wk, 3)}})| &= ${num(d.envelope(wk), 3)} = |X[${k}]|`
          ])
        },
        {
          label: t('Frequency resolution:', 'Resolução em frequência:', 'Resolución en frecuencia:'),
          latex: `\\Delta\\Omega = ${d.resolutionLatex}\\ \\text{rad}, \\qquad \\Delta f = \\tfrac{f_s}{${N}}`
        },
        ...leakageLines(d, t, N),
        {
          label: t('Parseval:', 'Parseval:', 'Parseval:'),
          latex: aligned([
            `\\textstyle\\sum_n |x[n]|^2 &= ${num(d.energyTime, 3)}`,
            `\\tfrac{1}{N}\\textstyle\\sum_k |X[k]|^2 &= \\tfrac{${num(sumX2, 3)}}{${N}} = ${num(d.energyFreq, 3)}`
          ]),
          note: t('Same energy counted in time and in frequency (with the 1/N of the inverse DFT).', 'A mesma energia contada no tempo e na frequência (com o 1/N da DFT inversa).', 'La misma energía contada en el tiempo y en frecuencia (con el 1/N de la DFT inversa).')
        },
        ...windowLines(d, t, k),
        {
          label: t('Energy outside the main lobe:', 'Energia fora do lóbulo principal:', 'Energía fuera del lóbulo principal:'),
          latex: `${(100 * d.spread).toFixed(2)}\\% \\quad (${t('\\text{main lobe: } \\pm', '\\text{lóbulo principal: } \\pm', '\\text{lóbulo principal: } \\pm')}${DFT_WINDOWS[d.windowKey].mainHalf}\\ \\text{bin${DFT_WINDOWS[d.windowKey].mainHalf > 1 ? 's' : ''}})`
        }
      ]);
    }

    if (state.step === 3) {
      const ph = d.phase[k];
      const xs = d.x;
      const terms = xs.map((x, n) => {
        const tw = twiddle(N, k * n);
        return { n, x, m: tw.r, prod: { re: x * tw.re, im: x * tw.im } };
      });
      const shown = N <= 8 ? terms : terms.slice(0, 4);
      const rows = shown.map((tm) => `n{=}${tm.n}&:\\, ${par(tm.x)}\\cdot ${wrap(twLatex(N, tm.m))} = ${cx(tm.prod)}`);
      const termLines = chunk(rows, 4).map((grp, i) => ({
        label: i === 0
          ? t(`Term by term x[n]·W_{${N}}^{${k}n}${windowed ? ' (x already windowed)' : ''}:`, `Termo a termo x[n]·W_{${N}}^{${k}n}${windowed ? ' (x já com janela)' : ''}:`, `Término a término x[n]·W_{${N}}^{${k}n}${windowed ? ' (x ya con ventana)' : ''}:`)
          : t('… continued:', '… continuação:', '… continuación:'),
        latex: aligned(grp.concat(N > 8 && i === 0 ? [`&\\;\\;\\vdots \\quad (${N}\\ ${t('\\text{terms}', '\\text{termos}', '\\text{términos}')})`] : []))
      }));
      const reList = terms.map((tm) => tm.prod.re);
      const imList = terms.map((tm) => tm.prod.im);
      const sumRows = (list, name) => {
        if (N > 8) return `${name} = ${num(list.reduce((a, v) => a + v, 0), 3)}`;
        const r = chunk(list.map((v, i) => {
          const z = Math.abs(v) < 5e-3 ? 0 : v;
          return i === 0 ? num(z) : (z < 0 ? `- ${num(-z)}` : `+ ${num(z)}`);
        }), 4)
          .map((g, i) => `${i === 0 ? `${name} &= ` : '&\\quad '}${g.join(' ')}`);
        r.push(`&= ${num(list.reduce((a, v) => a + v, 0), 3)}`);
        return aligned(r);
      };
      const lines = [
        {
          label: t(`Bin k = ${k}:`, `Bin k = ${k}:`, `Bin k = ${k}:`),
          latex: `X[${k}] = \\sum_{n=0}^{${N - 1}} x[n]\\,W_{${N}}^{${k}n}`
        },
        {
          label: t('Exponents reduced mod N:', 'Expoentes reduzidos mod N:', 'Exponentes reducidos mod N:'),
          latex: `${k}n \\bmod ${N}: \\; ${terms.slice(0, 8).map((tm) => tm.m).join(',\\, ')}${N > 8 ? ',\\, \\ldots' : ''}`,
          note: t(`W_{${N}}^{${N}} = 1, so only the remainder of ${k}n by ${N} matters; the twiddle turns ${k} step${k === 1 ? '' : 's'} of 2π/${N} per sample.`, `W_{${N}}^{${N}} = 1, então só importa o resto de ${k}n por ${N}; o fator gira ${k} passo${k === 1 ? '' : 's'} de 2π/${N} por amostra.`, `W_{${N}}^{${N}} = 1, así que solo importa el resto de ${k}n entre ${N}; el factor gira ${k} paso${k === 1 ? '' : 's'} de 2π/${N} por muestra.`)
        },
        ...termLines,
        {
          label: t('Real parts add up:', 'Somam-se as partes reais:', 'Se suman las partes reales:'),
          latex: sumRows(reList, '\\operatorname{Re}X'),
          note: t(`Re X[k] = Σ x[n]cos(2πkn/N): the correlation of x[n] with the cosine drawn on the stage.`, `Re X[k] = Σ x[n]cos(2πkn/N): a correlação de x[n] com o cosseno desenhado no palco.`, `Re X[k] = Σ x[n]cos(2πkn/N): la correlación de x[n] con el coseno dibujado en el escenario.`)
        },
        {
          label: t('Imaginary parts add up:', 'Somam-se as partes imaginárias:', 'Se suman las partes imaginarias:'),
          latex: sumRows(imList, '\\operatorname{Im}X'),
          note: t('Im X[k] = −Σ x[n]sin(2πkn/N): the correlation with the sine.', 'Im X[k] = −Σ x[n]sen(2πkn/N): a correlação com o seno.', 'Im X[k] = −Σ x[n]sen(2πkn/N): la correlación con el seno.')
        },
        {
          label: t('Result:', 'Resultado:', 'Resultado:'),
          latex: `X[${k}] = ${complexLatex(d.re[k], d.im[k], 3)}`
        },
        {
          label: t('Magnitude:', 'Magnitude:', 'Magnitud:'),
          latex: `|X[${k}]| = \\sqrt{${par(d.re[k], 3)}^2 + ${par(d.im[k], 3)}^2} = ${num(d.mag[k], 3)}`
        },
        {
          label: t('Phase:', 'Fase:', 'Fase:'),
          latex: Number.isNaN(ph)
            ? `|X[${k}]| = 0 \\implies \\angle X[${k}] \\ ${t('\\text{undefined}', '\\text{indefinida}', '\\text{indefinida}')}`
            : aligned([`\\angle X[${k}] &= \\operatorname{atan2}(${num(d.im[k], 3)},\\, ${num(d.re[k], 3)})`, `&= ${num(ph, 3)}\\ \\text{rad}`])
        },
        {
          label: t('Frequency of this bin:', 'Frequência deste bin:', 'Frecuencia de este bin:'),
          latex: aligned([`\\Omega_{${k}} &= \\tfrac{2\\pi \\cdot ${k}}{${N}} = ${num(d.binOmega(k), 3)}\\ \\text{rad}`, `f_{${k}} &= \\tfrac{${k}}{${N}}\\,f_s`])
        },
        {
          label: t('Same value as the DTFT at Ω_k:', 'Mesmo valor que a DTFT em Ω_k:', 'Mismo valor que la DTFT en Ω_k:'),
          latex: `|X(e^{j${num(d.binOmega(k), 3)}})| = ${num(d.envelope(d.binOmega(k)), 3)} = |X[${k}]|`
        }
      ];
      const conj = complexLatex(d.re[k], -d.im[k], 3);
      if (k > N / 2) {
        lines.push({
          label: t('Upper half = negative frequencies:', 'Metade superior = frequências negativas:', 'Mitad superior = frecuencias negativas:'),
          latex: aligned([`k = ${k} &\\equiv ${k} - ${N} = ${k - N}`, `X[${N - k}] &= X^*[${k}] = ${conj}`]),
          note: t(`W_N^{${k}n} = W_N^{(${k} − ${N})n}: bin ${k} is the frequency −2π·${N - k}/${N}.`, `W_N^{${k}n} = W_N^{(${k} − ${N})n}: o bin ${k} é a frequência −2π·${N - k}/${N}.`, `W_N^{${k}n} = W_N^{(${k} − ${N})n}: el bin ${k} es la frecuencia −2π·${N - k}/${N}.`)
        });
      } else if (k === N / 2) {
        lines.push({
          label: t('Nyquist bin (fastest oscillation):', 'Bin de Nyquist (oscilação mais rápida):', 'Bin de Nyquist (oscilación más rápida):'),
          latex: `\\Omega_{${k}} = \\pi, \\qquad W_N^{(N/2)n} = (-1)^n, \\qquad f = \\tfrac{f_s}{2}`,
          note: t('Here every twiddle is ±1, so X[N/2] is always real for real x[n].', 'Aqui todo fator vale ±1, então X[N/2] é sempre real para x[n] real.', 'Aquí todo factor vale ±1, así que X[N/2] siempre es real para x[n] real.')
        });
      } else if (k === 0) {
        lines.push({
          label: t('DC bin:', 'Bin DC:', 'Bin DC:'),
          latex: isEn ? 'X[0] = \\sum_n x[n] \\quad (\\text{DC value} \\times N)' : tx('X[0] = \\sum_n x[n] \\quad (\\text{valor médio} \\times N)', 'X[0] = \\sum_n x[n] \\quad (\\text{valor medio} \\times N)'),
          note: t('W_N^0 = 1 for every n.', 'W_N^0 = 1 para todo n.', 'W_N^0 = 1 para todo n.')
        });
      } else {
        lines.push({
          label: t('Conjugate symmetry (real x[n]):', 'Simetria conjugada (x[n] real):', 'Simetría conjugada (x[n] real):'),
          latex: aligned([`X[${N - k}] &= X^*[${k}] = ${conj}`, `|X[${N - k}]| &= |X[${k}]| = ${num(d.mag[k], 3)}`]),
          note: t('W_N^{(N−k)n} = (W_N^{kn})*, and x[n] is real.', 'W_N^{(N−k)n} = (W_N^{kn})*, e x[n] é real.', 'W_N^{(N−k)n} = (W_N^{kn})*, y x[n] es real.')
        });
      }
      return numbered(3, lines);
    }

    // Passo 4: FFT radix-2
    const half = N / 2;
    const k0 = k % half;
    const top = k < half;
    const even = d.x.filter((_, n) => n % 2 === 0);
    const odd = d.x.filter((_, n) => n % 2 === 1);
    const E = dftNaive(even);
    const O = dftNaive(odd);
    const Ek = { re: E.re[k0], im: E.im[k0] };
    const Ok = { re: O.re[k0], im: O.im[k0] };
    const Wk = twiddle(N, k0);
    const WO = cmul(Wk, Ok);
    const Xtop = { re: Ek.re + WO.re, im: Ek.im + WO.im };
    const Xbot = { re: Ek.re - WO.re, im: Ek.im - WO.im };
    const bits = d.bits;
    const bin = (n) => `${n.toString(2).padStart(bits, '0')}_2`;
    const order = Array.from({ length: N }, (_, i) => {
      for (let n = 0; n < N; n++) if (bitReverse(n, bits) === i) return n;
      return i;
    });
    const orderRows = chunk(order.slice(0, N > 16 ? 8 : 16).map((n) => `x[${n}]`), 4).map((g) => `&${g.join(',\\,')}`);
    if (N > 16) orderRows[orderRows.length - 1] += ',\\, \\ldots';
    return numbered(4, [
      {
        label: t('Split n into even and odd:', 'Separe n em pares e ímpares:', 'Separa n en pares e impares:'),
        latex: aligned(['X[k] &= \\sum_{m=0}^{N/2-1} x[2m]\\,W_N^{2mk}', '&+ \\sum_{m=0}^{N/2-1} x[2m+1]\\,W_N^{(2m+1)k}']),
        note: t('n = 2m runs over the even samples and n = 2m + 1 over the odd ones.', 'n = 2m percorre as amostras pares e n = 2m + 1 as ímpares.', 'n = 2m recorre las muestras pares y n = 2m + 1 las impares.')
      },
      {
        label: t('Factor W_N^k out of the odd sum:', 'Ponha W_N^k em evidência na soma ímpar:', 'Saca W_N^k como factor en la suma impar:'),
        latex: 'W_N^{(2m+1)k} = W_N^{k}\\,W_N^{2mk}'
      },
      {
        label: t('Half-size twiddle:', 'Fator da metade do tamanho:', 'Factor de la mitad del tamaño:'),
        latex: aligned([`W_N^{2} &= e^{-j4\\pi/N} = e^{-j2\\pi/(N/2)} = W_{N/2}`, `W_{${N}}^{2} &= W_{${half}}`])
      },
      {
        label: t(`Two DFTs of size N/2 = ${half}:`, `Duas DFTs de tamanho N/2 = ${half}:`, `Dos DFT de tamaño N/2 = ${half}:`),
        latex: aligned([`E[k] &= \\sum_{m=0}^{${half - 1}} x[2m]\\,W_{${half}}^{mk}`, `O[k] &= \\sum_{m=0}^{${half - 1}} x[2m+1]\\,W_{${half}}^{mk}`])
      },
      {
        label: t('Butterfly, top output:', 'Borboleta, saída de cima:', 'Mariposa, salida de arriba:'),
        latex: 'X[k] = E[k] + W_N^{k}\\,O[k]'
      },
      {
        label: t('Half a turn later:', 'Meia volta depois:', 'Media vuelta después:'),
        latex: aligned(['W_N^{k + N/2} &= W_N^{k}\\,e^{-j\\pi} = -W_N^{k}', 'E[k + \\tfrac{N}{2}] &= E[k], \\quad O[k + \\tfrac{N}{2}] = O[k]']),
        note: t('E and O are DFTs of length N/2, so they repeat with period N/2.', 'E e O são DFTs de comprimento N/2, então se repetem com período N/2.', 'E y O son DFT de longitud N/2, así que se repiten con período N/2.')
      },
      {
        label: t('Butterfly, bottom output:', 'Borboleta, saída de baixo:', 'Mariposa, salida de abajo:'),
        latex: 'X[k + \\tfrac{N}{2}] = E[k] - W_N^{k}\\,O[k], \\quad W_N = e^{-j2\\pi/N}',
        note: t('One product W·O feeds two outputs: that is where the saving comes from.', 'Um só produto W·O alimenta duas saídas: é daí que vem a economia.', 'Un solo producto W·O alimenta dos salidas: de ahí viene el ahorro.')
      },
      {
        label: t('Even and odd samples:', 'Amostras pares e ímpares:', 'Muestras pares e impares:'),
        latex: aligned([
          `x_{\\text{${t('even', 'par', 'par')}}} &= ${even.slice(0, 4).map((v) => num(v)).join(',\\; ')}${even.length > 4 ? ',\\; \\ldots' : ''}`,
          `x_{\\text{${t('odd', 'ímpar', 'impar')}}} &= ${odd.slice(0, 4).map((v) => num(v)).join(',\\; ')}${odd.length > 4 ? ',\\; \\ldots' : ''}`
        ])
      },
      {
        label: t(`Half-size DFTs at k = ${k0}:`, `DFTs da metade em k = ${k0}:`, `DFT de la mitad en k = ${k0}:`),
        latex: aligned([`E[${k0}] &= ${cx(Ek, 3)}`, `O[${k0}] &= ${cx(Ok, 3)}`])
      },
      {
        label: t('Twiddle times O:', 'Fator vezes O:', 'Factor por O:'),
        latex: aligned([`W_{${N}}^{${k0}} &= ${twLatex(N, k0, 3)}`, `W_{${N}}^{${k0}}\\,O[${k0}] &= ${cx(WO, 3)}`])
      },
      {
        label: t(`The butterfly for bin ${k}:`, `A borboleta do bin ${k}:`, `La mariposa del bin ${k}:`),
        latex: aligned([`X[${k0}] &= E + WO = ${cx(Xtop, 3)}`, `X[${k0 + half}] &= E - WO = ${cx(Xbot, 3)}`]),
        note: t(`Bin ${k} is the ${top ? 'top' : 'bottom'} output; both agree with the direct sum.`, `O bin ${k} é a saída de ${top ? 'cima' : 'baixo'}; as duas batem com a soma direta.`, `El bin ${k} es la salida de ${top ? 'arriba' : 'abajo'}; las dos coinciden con la suma directa.`)
      },
      {
        label: t('Repeat inside E and O until size 2:', 'Repita dentro de E e O até tamanho 2:', 'Repite dentro de E y O hasta tamaño 2:'),
        latex: `${[N, half, N / 4].filter((v) => v >= 2).join(' \\to ')}${N > 8 ? ' \\to \\cdots \\to 2' : ''}: \\;\\; \\log_2 ${N} = ${d.stages}\\ ${t('\\text{stages}', '\\text{estágios}', '\\text{etapas}')}`
      },
      {
        label: t('Bit reversal (input order):', 'Inversão de bits (ordem de entrada):', 'Inversión de bits (orden de entrada):'),
        latex: aligned([1, 2, 3].map((n) => `${n} = ${bin(n)} &\\to ${bin(bitReverse(n, bits))} = ${bitReverse(n, bits)}`)),
        note: t('Splitting even/odd at every stage sorts the samples by their reversed binary index.', 'Separar pares/ímpares em cada estágio ordena as amostras pelo índice binário invertido.', 'Separar pares/impares en cada etapa ordena las muestras por el índice binario invertido.')
      },
      {
        label: t('Order fed to the first stage:', 'Ordem que entra no primeiro estágio:', 'Orden que entra en la primera etapa:'),
        latex: aligned(orderRows)
      },
      {
        label: t('Direct sum:', 'Soma direta:', 'Suma directa:'),
        latex: `N^2 = ${N}^2 = ${thousands(d.naiveMults)}\\ ${isEn ? '\\text{complex products}' : tx('\\text{produtos complexos}', '\\text{productos complejos}')}`
      },
      {
        label: t('Radix-2 FFT (counted while running):', 'FFT radix-2 (contado na execução):', 'FFT radix-2 (contado durante la ejecución):'),
        latex: `\\tfrac{N}{2}\\log_2 N = ${half} \\cdot ${d.stages} = ${thousands(d.butterflies)}\\ ${isEn ? '\\text{butterflies}' : tx('\\text{borboletas}', '\\text{mariposas}')}`,
        note: t('Each butterfly costs one complex product (W·O) and two additions.', 'Cada borboleta custa um produto complexo (W·O) e duas somas.', 'Cada mariposa cuesta un producto complejo (W·O) y dos sumas.')
      },
      {
        label: t('Speedup:', 'Ganho:', 'Ganancia:'),
        latex: `\\frac{N^2}{\\frac{N}{2}\\log_2 N} = \\frac{2N}{\\log_2 N} = \\frac{${2 * N}}{${d.stages}} = ${num(d.speedup, 1)}`
      },
      {
        label: t('At N = 1024:', 'Em N = 1024:', 'En N = 1024:'),
        latex: '1\\,048\\,576 \\;\\text{vs.}\\; 5\\,120 \\implies \\times\\,204.8'
      },
      {
        label: t('Check: same answer as the direct sum:', 'Conferência: mesma resposta da soma direta:', 'Comprobación: misma respuesta que la suma directa:'),
        latex: `\\max_k \\left|X_{\\text{FFT}}[k] - X_{\\text{DFT}}[k]\\right| = ${d.fftError < 1e-15 ? '0' : d.fftError.toExponential(1).replace('e', '\\times 10^{') + '}'}`
      }
    ]);
  },

  table(container, isEn) {
    const d = calc();
    const header = document.createElement('div');
    header.className = 'grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
    ['k', isEn ? 'Ω (rad)' : 'Ω (rad)', '|X[k]|'].forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (i === 2) span.className = 'text-right';
      header.appendChild(span);
    });
    container.appendChild(header);

    // Metade inferior (0 a N/2): a superior é o espelho conjugado
    const last = Math.min(d.N / 2, 16);
    for (let k = 0; k <= last; k++) {
      const isCurrent = state.dftK === k;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-3 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;
      const cells = [`k = ${k}`, num(d.binOmega(k), 3), num(d.mag[k], 3)].map((latex, i) => {
        const span = document.createElement('span');
        span.className = `text-[10px] truncate ${i === 2 ? 'text-right' : ''}`;
        renderMath(span, latex, false);
        return span;
      });
      btn.append(...cells);
      btn.addEventListener('click', () => {
        state.dftK = k;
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
    title: isEn ? 'Type your own samples (from n = 0)' : tx('Digite as suas amostras (a partir de n = 0)', 'Escribe tus muestras (a partir de n = 0)'),
    active: state.dftPresetKey === 'custom',
    fields: [{ id: 'x', label: 'x[n]:', values: state.dftCustom, hasStart: false, maxLen: 64 }],
    onApply: (result) => {
      state.dftCustom = result.x.values;
      selectDFTPreset('custom');
      refresh();
    }
  });

  Object.entries(DFT_PRESETS).forEach(([key, preset]) => {
    const isActive = state.dftPresetKey === key;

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
    renderMath(math, `x[n] = ${preset.latex()}`, false);

    card.append(title, idea, math);
    const choose = () => {
      selectDFTPreset(key);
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
export const dftModule = registerModule({
  id: 'dft',
  hash: 'dft',
  i18n: { title: 'modDftTitle', sub: 'modDftSub', stepPrefix: 'stepDft', regionsTitle: 'regionsDftTitle' },
  zenLabel: 'X[k]',
  controls: [AUX_SLIDER_ROW],
  hudTargets: [],          // os sinais vêm dos exemplos; não há editor livre
  defaultHudTarget: null,
  defaultSliderValue: 0,
  notebookEveryFrames: 6,
  layers: [
    {
      id: 'dftEnvelope', default: true,
      label: { pt: 'Envoltória |X(e^jΩ)| (a DTFT amostrada)', en: 'Envelope |X(e^jΩ)| (the sampled DTFT)', es: 'Envolvente |X(e^jΩ)| (la DTFT muestreada)' },
      hint: { pt: 'Passos 2 e 3: a curva contínua por trás das N hastes', en: 'Steps 2 and 3: the continuous curve behind the N stems', es: 'Pasos 2 y 3: la curva continua detrás de las N varillas' }
    },
    {
      id: 'dftProbeCosine', default: true,
      label: { pt: 'Cosseno de prova do bin k', en: 'Probe cosine of bin k', es: 'Coseno de prueba del bin k' },
      hint: { pt: 'Passo 3: cos(2πkn/N) tracejado sobre x[n]', en: 'Step 3: dashed cos(2πkn/N) over x[n]', es: 'Paso 3: cos(2πkn/N) punteado sobre x[n]' }
    },
    {
      id: 'dftWindow', default: true,
      label: { pt: 'Forma da janela e x[n] original', en: 'Window shape and original x[n]', es: 'Forma de la ventana y x[n] original' },
      hint: { pt: 'Com Hann ou Hamming: w[n] tracejada e x[n] sem janela apagado', en: 'With Hann or Hamming: dashed w[n] and faded unwindowed x[n]', es: 'Con Hann o Hamming: w[n] punteada y x[n] sin ventana atenuado' }
    },
    {
      id: 'dftButterfly', default: true,
      label: { pt: 'Diagrama de borboletas da FFT', en: 'FFT butterfly diagram', es: 'Diagrama de mariposas de la FFT' },
      hint: { pt: 'Passo 4: os estágios entre o tempo e o espectro', en: 'Step 4: the stages between time and spectrum', es: 'Paso 4: las etapas entre el tiempo y el espectro' }
    },
    {
      id: 'dftBitReverse', default: true,
      label: { pt: 'Reordenação por inversão de bits', en: 'Bit-reversal reordering', es: 'Reordenamiento por inversión de bits' },
      hint: { pt: 'Passo 4: as linhas cruzadas que levam x[n] à entrada da FFT', en: 'Step 4: the crossing lines taking x[n] to the FFT input', es: 'Paso 4: las líneas cruzadas que llevan x[n] a la entrada de la FFT' }
    }
  ],
  cameraTarget: { x: 0, y: 0.6, z: 3.3 },
  mobileZoomOut: 1.3,   // recuo extra da câmera em telas estreitas

  slider() {
    syncAuxSlider(windowSlider());
    return state.step === 3 ? binSlider(calc()) : sizeSlider();
  },

  onEnter() {
    recomputeDFT();
  },

  onStepEnter() {},

  tick(spd) {
    const spec = this.slider();
    // Sliders inteiros: anda um passo por vez, em vai e volta
    tickAcc += 0.02 * spd * (state.step === 3 ? 1.6 : 0.5);
    if (tickAcc < 1) return;
    tickAcc = 0;
    let next = spec.get() + sweepDir;
    if (next >= spec.max) { next = spec.max; sweepDir = -1; }
    if (next <= spec.min) { next = spec.min; sweepDir = 1; }
    spec.set(next);
  },

  renderScene,
  notebook,
  renderGallery
});

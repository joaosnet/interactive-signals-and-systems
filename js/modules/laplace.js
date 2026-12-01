// ============================================================================
// MODULES/LAPLACE.JS — Transformada de Laplace no plano s
// ----------------------------------------------------------------------------
// Palco: o plano s fica no piso (σ na horizontal, jω na profundidade) e |X(s)|
// é a altura — os polos viram "mastros de tenda". A parede do fundo mostra x(t)
// e x(t)·e^{-σt}, o fator de convergência que explica a ROC.
// Passos: 1 definição, 2 polos/zeros/ROC, 3 superfície |X(s)| com corte em σ,
//         4 corte no eixo jω (Fourier) e estabilidade.
// Módulo totalmente plugável: cena, caderno e galeria vivem aqui.
// ============================================================================

import { layerOn } from '../layers.js';
import { state } from '../state.js';
import { renderMath } from '../math-engine.js';
import { LAPLACE_PRESETS, calculateLaplaceData } from '../laplace-engine.js';
import { registerModule } from './registry.js';
import { AUX_SLIDER_ROW, syncAuxSlider } from './aux-slider.js';
import { renderPZEditor } from './pz-editor.js';
import { buildLaplaceCustom, laplaceRocOptions } from '../pz-engine.js';
import { langKey, loc, tx } from '../lang.js';

// ---- Geometria do palco -----------------------------------------------------
const S_MAX = 4.0;      // σ ∈ [-4, 4] → x
const W_MAX = 6.0;      // ω ∈ [-6, 6] → z ∈ [0, 6]
const Z_MID = 3.0;
const Z_WALL = -0.9;    // parede do domínio do tempo (atrás do plano s; a câmera fica em +z)
const MAG_CAP = 2.6;    // |X(s)| é cortado aqui (perto dos polos vai a infinito)
const MAG_SCALE = 0.9;
const T_MIN = -3.0;     // t ∈ [-3, 5] na parede do fundo
const T_MAX = 5.0;
const AMP_CLAMP = 2.4;

const zOf = (omega) => Z_MID + omega / 2;
const xOfT = (t) => -S_MAX + (t - T_MIN);
const height = (mag) => Math.min(mag, MAG_CAP) * MAG_SCALE;

const SIGMA = { min: -3.5, max: 3.5 };
let sweepDir = 1;

export function recomputeLaplace() {
  state.laplaceCalculated = calculateLaplaceData(state.laplacePresetKey, state.laplaceA, state.laplaceW0, state.laplaceCustom);
  state.laplacePresetKey = state.laplaceCalculated.presetKey;
  // O motor limita os parâmetros à faixa do preset; o estado acompanha.
  if (state.laplaceCalculated.hasParamA) state.laplaceA = state.laplaceCalculated.a;
  if (state.laplaceCalculated.hasParamW0) state.laplaceW0 = state.laplaceCalculated.w0;
  return state.laplaceCalculated;
}

function calc() {
  return state.laplaceCalculated || recomputeLaplace();
}

export function selectLaplacePreset(key) {
  if (key === 'custom') {
    state.laplacePresetKey = key;
    recomputeLaplace();
    return;
  }
  const preset = LAPLACE_PRESETS[key];
  if (!preset) return;
  state.laplacePresetKey = key;
  if (preset.params.a) state.laplaceA = preset.params.a.def;
  if (preset.params.w0) state.laplaceW0 = preset.params.w0.def;
  recomputeLaplace();
}

/** σ do corte desenhado: no passo 4 o corte é sempre o eixo jω (Fourier). */
function cutSigma() {
  return state.step === 4 ? 0 : state.laplaceSigma;
}

// ---- Formatação -------------------------------------------------------------
const num = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};

function complexLatex(p) {
  const hasRe = Math.abs(p.re) > 1e-9;
  const hasIm = Math.abs(p.im) > 1e-9;
  if (!hasIm) return num(p.re);
  const imPart = `${p.im < 0 ? '-' : (hasRe ? '+' : '')} j${num(Math.abs(p.im))}`;
  return hasRe ? `${num(p.re)} ${imPart}` : imPart.trim();
}

function listLatex(points, emptyText) {
  if (points.length === 0) return `\\text{${emptyText}}`;
  // Polos repetidos aparecem uma vez, com a multiplicidade
  const groups = [];
  points.forEach((p) => {
    const g = groups.find((it) => Math.abs(it.p.re - p.re) < 1e-9 && Math.abs(it.p.im - p.im) < 1e-9);
    if (g) g.n += 1;
    else groups.push({ p, n: 1 });
  });
  return groups.map((g) => (g.n > 1 ? `${complexLatex(g.p)}\\;(\\times ${g.n})` : complexLatex(g.p))).join(',\\quad ');
}

const STABILITY_TEXT = {
  stable: { pt: 'Estável', en: 'Stable', es: 'Estable' },
  marginal: { pt: 'Marginalmente estável', en: 'Marginally stable', es: 'Marginalmente estable' },
  unstable: { pt: 'Instável', en: 'Unstable', es: 'Inestable' }
};

// ---- Slider -----------------------------------------------------------------
function sigmaSlider() {
  return {
    titleKey: 'sliderLaplaceSigma', ...SIGMA, step: 0.05, keyStep: 0.1,
    get: () => state.laplaceSigma,
    set: (v) => { state.laplaceSigma = v; },
    badge: () => `σ = ${state.laplaceSigma.toFixed(2)}`
  };
}

function paramSlider(c) {
  if (c.hasParamA) {
    const spec = c.paramSpec.a;
    return {
      titleKey: 'sliderLaplaceA', min: spec.min, max: spec.max, step: 0.05, keyStep: 0.1,
      get: () => state.laplaceA,
      set: (v) => { state.laplaceA = v; recomputeLaplace(); },
      badge: () => `a = ${state.laplaceA.toFixed(2)}`
    };
  }
  if (c.hasParamW0) {
    const spec = c.paramSpec.w0;
    return {
      titleKey: 'sliderLaplaceW0', min: spec.min, max: spec.max, step: 0.05, keyStep: 0.1,
      get: () => state.laplaceW0,
      set: (v) => { state.laplaceW0 = v; recomputeLaplace(); },
      badge: () => `ω₀ = ${state.laplaceW0.toFixed(2)} rad/s`
    };
  }
  return null;
}

/** Pares com dois parâmetros (amortecidos): ω₀ ganha o slider auxiliar. */
function auxSlider(c) {
  if (!(c.hasParamA && c.hasParamW0)) return null;
  const spec = c.paramSpec.w0;
  return {
    key: `laplace-w0-${c.presetKey}`, titleKey: 'sliderLaplaceW0', min: spec.min, max: spec.max, step: 0.05,
    get: () => state.laplaceW0,
    set: (v) => { state.laplaceW0 = v; recomputeLaplace(); },
    badge: () => `ω₀ = ${state.laplaceW0.toFixed(2)} rad/s`
  };
}

// ---- Cena -------------------------------------------------------------------
function renderScene(scene, dt) {
  const frame = scene.begin(dt);
  if (!frame) return;
  const { pal, strokeScale } = frame;
  const c = calc();
  const sc = cutSigma();
  const showSurface = state.step >= 3;
  const cutOk = c.inROC(sc);
  const cutColor = cutOk ? pal.conv : pal.x2;
  // Camadas deste módulo (botão "Camadas"); polos, zeros e eixos ficam sempre visíveis
  const showWall = layerOn('laplaceTimeWall');
  const showRoc = layerOn('laplaceRoc');
  const showMesh = showSurface && layerOn('laplaceSurface');
  const showCut = showSurface && layerOn('laplaceCut');

  // 1. Parede do fundo: domínio do tempo
  if (showWall && layerOn('grid')) {
    scene.polygon([
      { x: -S_MAX, y: -1.4, z: Z_WALL }, { x: S_MAX, y: -1.4, z: Z_WALL },
      { x: S_MAX, y: AMP_CLAMP, z: Z_WALL }, { x: -S_MAX, y: AMP_CLAMP, z: Z_WALL }
    ], pal.wallFill, pal.wallBorder, 1);
    scene.line({ x: -S_MAX, y: 0, z: Z_WALL }, { x: S_MAX, y: 0, z: Z_WALL }, pal.gridMain, 1.2 * strokeScale);
    scene.line({ x: xOfT(0), y: -1.4, z: Z_WALL }, { x: xOfT(0), y: AMP_CLAMP, z: Z_WALL }, pal.gridMain, 1.2 * strokeScale);
  }

  // Curvas no tempo; interrompe o traço onde a amplitude estoura a parede
  const drawTimeCurve = (fn, color, width, dash) => {
    let seg = [];
    const flush = () => {
      if (seg.length > 1) scene.polyline(seg, color, width, dash);
      seg = [];
    };
    const steps = 240;
    for (let i = 0; i <= steps; i++) {
      const t = T_MIN + (i / steps) * (T_MAX - T_MIN);
      const y = fn(t);
      if (!Number.isFinite(y) || y > AMP_CLAMP || y < -1.4) flush();
      else seg.push({ x: xOfT(t), y, z: Z_WALL });
    }
    flush();
  };
  if (showWall && showSurface) {
    // x(t)·e^{-σt}: é deste sinal que se tira a transformada de Fourier no corte σ
    drawTimeCurve((t) => c.fnTime(t) * Math.exp(-sc * t), cutColor, 1.8 * strokeScale, [4, 3]);
  }
  if (showWall) drawTimeCurve(c.fnTime, pal.x1, 2.6 * strokeScale, []);

  // 2. Piso: plano s com a ROC sombreada
  const rocLo = Math.max(-S_MAX, c.roc.min);
  const rocHi = Math.min(S_MAX, c.roc.max);
  if (showRoc && rocHi > rocLo) {
    scene.polygon([
      { x: rocLo, y: 0, z: 0 }, { x: rocHi, y: 0, z: 0 },
      { x: rocHi, y: 0, z: 2 * Z_MID }, { x: rocLo, y: 0, z: 2 * Z_MID }
    ], pal.convFill, null, 0);
  }
  [c.roc.min, c.roc.max].filter((v) => showRoc && Number.isFinite(v) && Math.abs(v) <= S_MAX).forEach((edge) => {
    scene.line({ x: edge, y: 0, z: 0 }, { x: edge, y: 0, z: 2 * Z_MID }, pal.conv, 1.6 * strokeScale, [5, 4]);
  });

  if (layerOn('grid')) {
    for (let s = -S_MAX; s <= S_MAX + 1e-9; s += 1) {
      scene.line({ x: s, y: 0, z: 0 }, { x: s, y: 0, z: 2 * Z_MID }, pal.gridSub, 0.8);
    }
    for (let w = -W_MAX; w <= W_MAX + 1e-9; w += 2) {
      scene.line({ x: -S_MAX, y: 0, z: zOf(w) }, { x: S_MAX, y: 0, z: zOf(w) }, pal.gridSub, 0.8);
    }
  }
  // Eixos σ e jω
  scene.line({ x: -S_MAX, y: 0, z: Z_MID }, { x: S_MAX, y: 0, z: Z_MID }, pal.axis, 1.6 * strokeScale);
  scene.line({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 * Z_MID }, pal.axis, 1.8 * strokeScale);

  // 3. Superfície |X(s)| em malha de arame (do fundo para a frente)
  if (showMesh) {
    const N = 32;
    scene.alpha = 0.55;
    for (let j = 0; j <= N; j += 2) {
      const w = -W_MAX + (j / N) * 2 * W_MAX;
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const s = -S_MAX + (i / N) * 2 * S_MAX;
        pts.push({ x: s, y: height(c.mag(s, w)), z: zOf(w) });
      }
      scene.polyline(pts, pal.gridMain, 1.0 * strokeScale);
    }
    for (let i = 0; i <= N; i += 2) {
      const s = -S_MAX + (i / N) * 2 * S_MAX;
      const pts = [];
      for (let j = 0; j <= N; j++) {
        const w = -W_MAX + (j / N) * 2 * W_MAX;
        pts.push({ x: s, y: height(c.mag(s, w)), z: zOf(w) });
      }
      // Dentro da ROC a integral converge: essas fatias ganham a cor de destaque
      scene.polyline(pts, c.inROC(s) ? pal.conv : pal.gridMain, (c.inROC(s) ? 1.3 : 1.0) * strokeScale);
    }
    scene.alpha = 1.0;
  }

  // 4. Corte em σ: a curva |X(σ + jω)| e a sua "cortina" até o piso
  if (showCut) {
    const cutPts = [];
    const M = 160;
    for (let j = 0; j <= M; j++) {
      const w = -W_MAX + (j / M) * 2 * W_MAX;
      cutPts.push({ x: sc, y: height(c.mag(sc, w)), z: zOf(w) });
    }
    scene.alpha = 0.22;
    scene.polygon([{ x: sc, y: 0, z: 0 }, ...cutPts, { x: sc, y: 0, z: 2 * Z_MID }], cutColor, null, 0);
    scene.alpha = 1.0;
    scene.line({ x: sc, y: 0, z: 0 }, { x: sc, y: 0, z: 2 * Z_MID }, cutColor, 1.6 * strokeScale);
    scene.polyline(cutPts, cutColor, 3.0 * strokeScale, cutOk ? [] : [6, 4]);
  }

  // 5. Polos (×) e zeros (○)
  c.zeros.forEach((z) => {
    scene.ring({ x: z.re, y: 0, z: zOf(z.im) }, 6.5 * strokeScale, pal.x1, 2.4 * strokeScale);
  });
  c.poles.forEach((p) => {
    const base = { x: p.re, y: 0, z: zOf(p.im) };
    if (Math.abs(p.re) > S_MAX || Math.abs(p.im) > W_MAX) return;
    if (showMesh) scene.line(base, { ...base, y: MAG_CAP * MAG_SCALE }, pal.x2, 1.4 * strokeScale, [3, 3]);
    scene.cross(base, 6.5 * strokeScale, pal.x2, 2.8 * strokeScale);
  });

  scene.end();

  // 6. Rótulos e leitura
  const rocCenter = rocHi > rocLo ? (rocLo + rocHi) / 2 : 0;
  scene.labels([
    { slot: 'lbl-tau', latex: '\\sigma', x: S_MAX - 0.3, y: -0.15, z: Z_MID },
    { slot: 'lbl-t', latex: 'j\\omega', x: 0, y: -0.15, z: 2 * Z_MID - 0.2 },
    { slot: 'lbl-z', latex: '|X(s)|', x: -S_MAX, y: 2.0, z: Z_MID, visible: showMesh },
    { slot: 'lbl-x1', latex: `x(t) = ${c.latexTime}`, x: xOfT(2.6), y: 1.9, z: Z_WALL, visible: showWall },
    { slot: 'lbl-x2', latex: `x(t)\\,e^{-${num(sc)}t}`.replace('e^{--', 'e^{'), x: xOfT(-1.6), y: 1.3, z: Z_WALL, visible: showWall && showSurface && Math.abs(sc) > 1e-9 },
    { slot: 'lbl-conv', latex: '\\text{ROC}', x: rocCenter, y: 0.05, z: 2 * Z_MID - 1.2, visible: showRoc && rocHi > rocLo },
    {
      slot: 'lbl-b1',
      latex: Math.abs(sc) < 1e-9 ? 's = j\\omega' : `\\sigma = ${num(sc)}`,
      x: sc, y: height(c.mag(sc, 0)) + 0.35, z: Z_MID, visible: showCut
    }
  ]);
  scene.livePill(`X(s) = ${c.latexX} \\quad \\text{ROC: } ${c.latexROC}`);
}

// ---- Caderno: peças da derivação -----------------------------------------------
// O caderno escreve, em cada passo, a conta inteira: definição → manipulações
// (uma por linha, com uma nota curta dizendo o que foi feito) → os valores atuais
// dos sliders substituídos e a aritmética. As linhas são numeradas no fim.

const SMALL = 5e-3; // abaixo disto um coeficiente é tratado como zero na escrita

/** Número entre parênteses quando negativo, para substituir dentro de uma fórmula. */
const pv = (v, d = 2) => (v < 0 && num(v, d) !== '0' ? `(${num(v, d)})` : num(v, d));

/** "s + a" com o sinal certo: a=0.5 → "s + 0.5", a=-1 → "s - 1", a=0 → "s". */
const sPlus = (a, v = 's') => (Math.abs(a) < SMALL ? v : `${v} ${a > 0 ? '+' : '-'} ${num(Math.abs(a))}`);

/** Termo com sinal de um polinômio: tm(1, 's') → " + s", tm(-2.5) → " - 2.5". */
function tm(coef, tail = '') {
  if (Math.abs(coef) < SMALL) return '';
  const mag = Math.abs(coef);
  const body = tail && Math.abs(mag - 1) < SMALL ? tail : `${num(mag)}${tail}`;
  return ` ${coef < 0 ? '-' : '+'} ${body}`;
}

/** e^{k·t} legível; k = 0 → '' (fator 1). */
function eKt(k, v = 't') {
  if (Math.abs(k) < SMALL) return '';
  const mag = Math.abs(k);
  return `e^{${k < 0 ? '-' : ''}${Math.abs(mag - 1) < SMALL ? '' : num(mag)}${v}}`;
}

const valTex = (v, d = 3) => (Number.isFinite(v) ? num(v, d) : '\\infty');
const OK = '\\;\\checkmark';
const NO = '\\;\\boldsymbol{\\times}';

/** Polos (ou zeros) agrupados: par conjugado vira uma entrada com im > 0; repetidos ganham multiplicidade. */
function pointGroups(points) {
  const groups = [];
  points.forEach((p) => {
    const im = Math.abs(p.im);
    const g = groups.find((it) => Math.abs(it.re - p.re) < 1e-6 && Math.abs(it.im - im) < 1e-6);
    if (g) g.count += 1;
    else groups.push({ re: p.re, im, count: 1 });
  });
  return groups.map((g) => ({ ...g, conj: g.im > SMALL, mult: g.im > SMALL ? Math.max(1, g.count / 2) : g.count }));
}

/** "-0.5 ± j3", "± j2" ou "-1" */
function groupLatex(g) {
  if (!g.conj) return num(g.re);
  return `${Math.abs(g.re) < SMALL ? '' : `${num(g.re)} `}\\pm j${num(g.im)}`;
}

/** Fator (v - p) de um grupo; par conjugado vira dois fatores. */
function factorLatex(g, v) {
  const reTxt = Math.abs(g.re) < SMALL ? '' : ` ${g.re > 0 ? '-' : '+'} ${num(Math.abs(g.re))}`;
  const pow = g.mult > 1 ? `^{${g.mult}}` : '';
  if (g.conj) return `(${v}${reTxt} - j${num(g.im)})${pow}(${v}${reTxt} + j${num(g.im)})${pow}`;
  const f = reTxt ? `(${v}${reTxt})` : v;
  return `${f}${pow}`;
}

/** X = K·Π(v - z_i)/Π(v - p_k) com os valores atuais. */
function factoredLatex(c, v = 's') {
  // Um único fator real dispensa os parênteses: 1/(s + 1) em vez de 1/((s + 1))
  const joinFactors = (groups) => {
    const txt = groups.map((g) => factorLatex(g, v)).join('');
    return groups.length === 1 && !groups[0].conj && groups[0].mult === 1 ? txt.replace(/^\((.*)\)$/, '$1') : txt;
  };
  const zs = joinFactors(pointGroups(c.zeros));
  const ps = joinFactors(pointGroups(c.poles));
  const k = c.gain;
  const kTxt = Math.abs(k - 1) < SMALL ? '' : (Math.abs(k + 1) < SMALL ? '-' : num(k));
  const zTop = kTxt && pointGroups(c.zeros).length === 1 && zs && !zs.startsWith('(') && zs !== v ? `(${zs})` : zs;
  const top = zs ? `${kTxt}${kTxt && kTxt !== '-' ? '\\,' : ''}${zTop}` : (kTxt === '' ? '1' : (kTxt === '-' ? '-1' : kTxt));
  return ps ? `\\frac{${top}}{${ps}}` : top;
}

const cabs = (z) => Math.hypot(z.re, z.im);
const cplx = (re, im) => complexLatex({ re: Math.abs(re) < SMALL ? 0 : re, im: Math.abs(im) < SMALL ? 0 : im });

/** Lado de um polo em relação à ROC: à esquerda → termo causal; à direita → termo anticausal. */
const poleSide = (c, re) => (re <= c.roc.min + 2e-3 ? 'causal' : 'anti');

/** x(t) com os valores atuais (duas casas, igual ao resto do caderno). */
function timeNum(c) {
  const { a, w0 } = c;
  const env = eKt(-a);
  switch (c.presetKey) {
    case 'step': return 'u(t)';
    case 'exp': return `${env}u(t)`;
    case 'anticausal': return `-${env || '1\\cdot '}u(-t)`;
    case 'bilateral': return eKt(-a, '|t|') || '1';
    case 'ramp': return 't\\,u(t)';
    case 'cos': return `\\cos(${num(w0)}t)\\,u(t)`;
    case 'sin': return `\\sin(${num(w0)}t)\\,u(t)`;
    case 'dampedsin': return `${env}\\sin(${num(w0)}t)\\,u(t)`;
    case 'dampedcos': return `${env}\\cos(${num(w0)}t)\\,u(t)`;
    default: return c.latexTime;
  }
}

/** X(s) com os valores atuais, na forma "de tabela" de cada par. */
function closedNum(c) {
  const { a, w0 } = c;
  const w2 = num(w0 * w0);
  switch (c.presetKey) {
    case 'step': return '\\frac{1}{s}';
    case 'exp':
    case 'anticausal': return `\\frac{1}{${sPlus(a)}}`;
    case 'bilateral': return `\\frac{${num(2 * a)}}{${num(a * a)} - s^2}`;
    case 'ramp': return '\\frac{1}{s^2}';
    case 'cos': return `\\frac{s}{s^2 + ${w2}}`;
    case 'sin': return `\\frac{${num(w0)}}{s^2 + ${w2}}`;
    case 'dampedsin': return `\\frac{${num(w0)}}{(${sPlus(a)})^2 + ${w2}}`;
    case 'dampedcos': return `\\frac{${sPlus(a)}}{(${sPlus(a)})^2 + ${w2}}`;
    default: return c.latexX;
  }
}

function paramsTex(c) {
  const parts = [];
  if (c.hasParamA) parts.push(`a = ${num(c.a)}`);
  if (c.hasParamW0) parts.push(`\\omega_0 = ${num(c.w0)}`);
  return parts.join(',\\;\\; ');
}

/** Derivação simbólica de X(s) pela definição, uma manipulação por linha. */
function deriveLaplace(c, L, T) {
  const lim = T.limits;
  switch (c.presetKey) {
    case 'step':
      return [
        [T.subst, 'X(s) = \\int_{-\\infty}^{+\\infty} u(t)\\,e^{-st}\\,dt', L('Put x(t) = u(t) into the definition.', 'Colocamos x(t) = u(t) na definição.', 'Ponemos x(t) = u(t) en la definición.')],
        [lim, '= \\int_{0}^{\\infty} e^{-st}\\,dt', L('u(t) is 0 for t < 0 and 1 for t > 0, so the lower limit becomes 0; the single point u(0) = 1/2 does not change the integral.', 'u(t) vale 0 para t < 0 e 1 para t > 0, então o limite inferior vira 0; o ponto isolado u(0) = 1/2 não altera a integral.', 'u(t) vale 0 para t < 0 y 1 para t > 0, así que el límite inferior pasa a 0; el punto aislado u(0) = 1/2 no altera la integral.')],
        [T.integrate, '= \\left[\\frac{-e^{-st}}{s}\\right]_{0}^{\\infty}', L('The antiderivative of e^(−st) is −e^(−st)/s.', 'A primitiva de e^(−st) é −e^(−st)/s.', 'La primitiva de e^(−st) es −e^(−st)/s.')],
        [T.converge, '|e^{-st}| = e^{-\\sigma t} \\xrightarrow{t \\to \\infty} 0 \\iff \\sigma > 0', L('Only the real part σ sets the size of e^(−st); the term at infinity vanishes only for σ > 0.', 'Só a parte real σ define o tamanho de e^(−st); o termo no infinito só some para σ > 0.', 'Solo la parte real σ define el tamaño de e^(−st); el término en el infinito solo se anula para σ > 0.')],
        [T.evaluate, 'X(s) = 0 - \\frac{-1}{s} = \\frac{1}{s}', L('Upper limit minus lower limit, with e^0 = 1.', 'Limite superior menos limite inferior, com e^0 = 1.', 'Límite superior menos límite inferior, con e^0 = 1.')]
      ];
    case 'exp':
      return [
        [T.subst, 'X(s) = \\int_{-\\infty}^{+\\infty} e^{-at}u(t)\\,e^{-st}\\,dt', L('Put x(t) = e^(−at)u(t) into the definition.', 'Colocamos x(t) = e^(−at)u(t) na definição.', 'Ponemos x(t) = e^(−at)u(t) en la definición.')],
        [lim, '= \\int_{0}^{\\infty} e^{-at}\\,e^{-st}\\,dt', L('u(t) = 0 for t < 0, so the integral starts at 0 (u(0) = 1/2 is a single point and does not count).', 'u(t) = 0 para t < 0, então a integral começa em 0 (u(0) = 1/2 é um ponto só e não conta).', 'u(t) = 0 para t < 0, así que la integral empieza en 0 (u(0) = 1/2 es un solo punto y no cuenta).')],
        [T.combine, '= \\int_{0}^{\\infty} e^{-(s+a)t}\\,dt', L('Same base, so the exponents add: e^(−at)·e^(−st) = e^(−(s+a)t).', 'Mesma base, os expoentes se somam: e^(−at)·e^(−st) = e^(−(s+a)t).', 'Misma base, los exponentes se suman: e^(−at)·e^(−st) = e^(−(s+a)t).')],
        [T.integrate, '= \\left[\\frac{-e^{-(s+a)t}}{s+a}\\right]_{0}^{\\infty}', L('The antiderivative of e^(−bt) is −e^(−bt)/b, here with b = s + a.', 'A primitiva de e^(−bt) é −e^(−bt)/b, aqui com b = s + a.', 'La primitiva de e^(−bt) es −e^(−bt)/b, aquí con b = s + a.')],
        [T.converge, '|e^{-(s+a)t}| = e^{-(\\sigma + a)t} \\to 0 \\iff \\sigma > -a', L('At t → ∞ the exponential only vanishes if σ + a > 0: this is where the ROC comes from.', 'Em t → ∞ a exponencial só some se σ + a > 0: é daqui que sai a ROC.', 'En t → ∞ la exponencial solo se anula si σ + a > 0: de aquí sale la ROC.')],
        [T.evaluate, 'X(s) = 0 - \\frac{-1}{s+a} = \\frac{1}{s+a}', L('Upper limit (0) minus lower limit (−1/(s+a)), since e^0 = 1.', 'Limite superior (0) menos limite inferior (−1/(s+a)), pois e^0 = 1.', 'Límite superior (0) menos límite inferior (−1/(s+a)), pues e^0 = 1.')]
      ];
    case 'anticausal':
      return [
        [T.subst, 'X(s) = \\int_{-\\infty}^{+\\infty} -e^{-at}u(-t)\\,e^{-st}\\,dt', L('Put x(t) = −e^(−at)u(−t) into the definition.', 'Colocamos x(t) = −e^(−at)u(−t) na definição.', 'Ponemos x(t) = −e^(−at)u(−t) en la definición.')],
        [lim, '= -\\int_{-\\infty}^{0} e^{-(s+a)t}\\,dt', L('u(−t) = 0 for t > 0, so the upper limit becomes 0; the exponents are combined as e^(−(s+a)t).', 'u(−t) = 0 para t > 0, então o limite superior vira 0; os expoentes se juntam em e^(−(s+a)t).', 'u(−t) = 0 para t > 0, así que el límite superior pasa a 0; los exponentes se juntan en e^(−(s+a)t).')],
        [T.integrate, '= -\\left[\\frac{-e^{-(s+a)t}}{s+a}\\right]_{-\\infty}^{0}', L('Same antiderivative as in the causal case, now between −∞ and 0.', 'Mesma primitiva do caso causal, agora entre −∞ e 0.', 'Misma primitiva del caso causal, ahora entre −∞ y 0.')],
        [T.converge, '\\begin{aligned} t \\to -\\infty:\\;\\; &|e^{-(s+a)t}| = e^{(\\sigma + a)|t|} \\\\ &\\to 0 \\iff \\sigma < -a \\end{aligned}', L('Now the dangerous end is t → −∞, where −t = |t|: the exponential vanishes only if σ + a < 0.', 'Agora a ponta perigosa é t → −∞, onde −t = |t|: a exponencial só some se σ + a < 0.', 'Ahora el extremo peligroso es t → −∞, donde −t = |t|: la exponencial solo se anula si σ + a < 0.')],
        [T.evaluate, 'X(s) = -\\left(\\frac{-1}{s+a} - 0\\right) = \\frac{1}{s+a}', L('Same X(s) as the causal exponential, but with the opposite ROC: the ROC is what tells the two signals apart.', 'Mesma X(s) da exponencial causal, mas com a ROC oposta: é a ROC que distingue os dois sinais.', 'Misma X(s) que la exponencial causal, pero con la ROC opuesta: es la ROC la que distingue las dos señales.')]
      ];
    case 'bilateral':
      return [
        [T.subst, 'X(s) = \\int_{-\\infty}^{+\\infty} e^{-a|t|}\\,e^{-st}\\,dt', L('Put x(t) = e^(−a|t|) into the definition.', 'Colocamos x(t) = e^(−a|t|) na definição.', 'Ponemos x(t) = e^(−a|t|) en la definición.')],
        [L('Split at t = 0', 'Separando em t = 0', 'Separando en t = 0'), '\\begin{aligned} X(s) &= \\int_{-\\infty}^{0} e^{at}\\,e^{-st}\\,dt \\\\ &\\quad + \\int_{0}^{\\infty} e^{-at}\\,e^{-st}\\,dt \\end{aligned}', L('|t| = −t for t < 0 and |t| = t for t > 0, so the integral breaks into two pieces.', '|t| = −t para t < 0 e |t| = t para t > 0, então a integral se divide em dois pedaços.', '|t| = −t para t < 0 y |t| = t para t > 0, así que la integral se divide en dos partes.')],
        [T.combine, '\\begin{aligned} &= \\int_{-\\infty}^{0} e^{-(s-a)t}\\,dt \\\\ &\\quad + \\int_{0}^{\\infty} e^{-(s+a)t}\\,dt \\end{aligned}', L('In each piece the exponents add: e^(at)e^(−st) = e^(−(s−a)t) and e^(−at)e^(−st) = e^(−(s+a)t).', 'Em cada pedaço os expoentes se somam: e^(at)e^(−st) = e^(−(s−a)t) e e^(−at)e^(−st) = e^(−(s+a)t).', 'En cada parte los exponentes se suman: e^(at)e^(−st) = e^(−(s−a)t) y e^(−at)e^(−st) = e^(−(s+a)t).')],
        [L('Left piece (t < 0)', 'Pedaço da esquerda (t < 0)', 'Parte izquierda (t < 0)'), '\\int_{-\\infty}^{0} e^{-(s-a)t}\\,dt = \\frac{-1}{s-a},\\;\\; \\sigma < a', L('Like the anticausal exponential: it converges at t → −∞ only if σ − a < 0.', 'Como na exponencial anticausal: converge em t → −∞ só se σ − a < 0.', 'Como en la exponencial anticausal: converge en t → −∞ solo si σ − a < 0.')],
        [L('Right piece (t > 0)', 'Pedaço da direita (t > 0)', 'Parte derecha (t > 0)'), '\\int_{0}^{\\infty} e^{-(s+a)t}\\,dt = \\frac{1}{s+a},\\;\\; \\sigma > -a', L('Like the causal exponential: it converges at t → ∞ only if σ + a > 0.', 'Como na exponencial causal: converge em t → ∞ só se σ + a > 0.', 'Como en la exponencial causal: converge en t → ∞ solo si σ + a > 0.')],
        [L('Add the pieces', 'Somando os pedaços', 'Sumando las partes'), 'X(s) = \\frac{1}{s+a} - \\frac{1}{s-a}', L('Both pieces must converge at once, so the ROC is the intersection −a < σ < a.', 'Os dois pedaços precisam convergir juntos, então a ROC é a interseção −a < σ < a.', 'Las dos partes deben converger a la vez, así que la ROC es la intersección −a < σ < a.')],
        [T.common, '= \\frac{(s-a) - (s+a)}{(s+a)(s-a)} = \\frac{-2a}{s^2 - a^2}', L('Common denominator: (s+a)(s−a) = s² − a².', 'Denominador comum: (s+a)(s−a) = s² − a².', 'Denominador común: (s+a)(s−a) = s² − a².')],
        [T.simplify, 'X(s) = \\frac{2a}{a^2 - s^2},\\;\\; -a < \\sigma < a', L('Multiply numerator and denominator by −1.', 'Multiplicamos numerador e denominador por −1.', 'Multiplicamos numerador y denominador por −1.')]
      ];
    case 'ramp':
      return [
        [T.subst, 'X(s) = \\int_{0}^{\\infty} t\\,e^{-st}\\,dt', L('Put x(t) = t·u(t) into the definition; u(t) cuts the integral at t = 0.', 'Colocamos x(t) = t·u(t) na definição; u(t) corta a integral em t = 0.', 'Ponemos x(t) = t·u(t) en la definición; u(t) corta la integral en t = 0.')],
        [L('Integration by parts', 'Integração por partes', 'Integración por partes'), 'f = t,\\;\\; dg = e^{-st}dt \\;\\Rightarrow\\; g = -\\tfrac{e^{-st}}{s}', L('Choose f = t (its derivative is 1) and dg = e^(−st)dt.', 'Escolhemos f = t (sua derivada é 1) e dg = e^(−st)dt.', 'Elegimos f = t (su derivada es 1) y dg = e^(−st)dt.')],
        [L('Apply ∫f dg = fg − ∫g df', 'Aplicando ∫f dg = fg − ∫g df', 'Aplicando ∫f dg = fg − ∫g df'), '= \\left[-\\frac{t\\,e^{-st}}{s}\\right]_{0}^{\\infty} + \\frac{1}{s}\\int_{0}^{\\infty} e^{-st}\\,dt', L('The minus sign of g turns −∫g df into +(1/s)∫e^(−st)dt.', 'O sinal de menos de g transforma −∫g df em +(1/s)∫e^(−st)dt.', 'El signo menos de g convierte −∫g df en +(1/s)∫e^(−st)dt.')],
        [T.converge, '\\sigma > 0 \\implies t\\,e^{-\\sigma t} \\xrightarrow{t \\to \\infty} 0', L('For σ > 0 the exponential decays faster than t grows, so the bracket is 0 at both limits.', 'Para σ > 0 a exponencial decai mais rápido do que t cresce, então o colchete vale 0 nos dois limites.', 'Para σ > 0 la exponencial decae más rápido de lo que t crece, así que el corchete vale 0 en ambos límites.')],
        [T.evaluate, 'X(s) = 0 + \\frac{1}{s}\\cdot\\frac{1}{s} = \\frac{1}{s^2}', L('The remaining integral is the transform of u(t), 1/s.', 'A integral que sobra é a transformada de u(t), 1/s.', 'La integral que queda es la transformada de u(t), 1/s.')],
        [L('Check by a property', 'Conferindo por propriedade', 'Comprobando por propiedad'), '\\mathcal{L}\\{t\\,x(t)\\} = -\\tfrac{d}{ds}X(s) = -\\tfrac{d}{ds}\\tfrac{1}{s} = \\tfrac{1}{s^2}', L('Same answer from differentiation in s applied to the step.', 'Mesmo resultado pela derivação em s aplicada ao degrau.', 'Mismo resultado con la derivación en s aplicada al escalón.')]
      ];
    case 'cos':
    case 'sin': {
      const isCos = c.presetKey === 'cos';
      const op = isCos ? '+' : '-';
      const k = isCos ? '\\tfrac{1}{2}' : '\\tfrac{1}{2j}';
      return [
        [T.euler, isCos
          ? '\\cos(\\omega_0 t) = \\tfrac{1}{2}\\left(e^{j\\omega_0 t} + e^{-j\\omega_0 t}\\right)'
          : '\\sin(\\omega_0 t) = \\tfrac{1}{2j}\\left(e^{j\\omega_0 t} - e^{-j\\omega_0 t}\\right)',
        L('Write the sinusoid as two complex exponentials.', 'Escrevemos a senoide como duas exponenciais complexas.', 'Escribimos la sinusoide como dos exponenciales complejas.')],
        [T.subst, `\\begin{aligned} X(s) &= ${k}\\int_{0}^{\\infty} e^{-(s-j\\omega_0)t}\\,dt \\\\ &\\quad ${op} ${k}\\int_{0}^{\\infty} e^{-(s+j\\omega_0)t}\\,dt \\end{aligned}`,
          L('u(t) starts the integral at 0, and each e^(±jω₀t) joins e^(−st) in one exponent.', 'u(t) faz a integral começar em 0, e cada e^(±jω₀t) se junta a e^(−st) num só expoente.', 'u(t) hace que la integral empiece en 0, y cada e^(±jω₀t) se une a e^(−st) en un solo exponente.')],
        [L('Each integral', 'Cada integral', 'Cada integral'), '\\int_{0}^{\\infty} e^{-(s \\mp j\\omega_0)t}\\,dt = \\frac{1}{s \\mp j\\omega_0},\\;\\; \\sigma > 0',
          L('Same integral as the causal exponential with a = ∓jω₀; since Re{s ∓ jω₀} = σ, both need σ > 0.', 'Mesma integral da exponencial causal com a = ∓jω₀; como Re{s ∓ jω₀} = σ, as duas exigem σ > 0.', 'Misma integral que la exponencial causal con a = ∓jω₀; como Re{s ∓ jω₀} = σ, ambas exigen σ > 0.')],
        [T.sum, `X(s) = ${k}\\left(\\frac{1}{s - j\\omega_0} ${op} \\frac{1}{s + j\\omega_0}\\right)`, L('Put the two results back together.', 'Juntamos os dois resultados.', 'Juntamos los dos resultados.')],
        [T.common, `= ${k}\\cdot\\frac{(s + j\\omega_0) ${op} (s - j\\omega_0)}{s^2 + \\omega_0^2}`, L('Common denominator: (s − jω₀)(s + jω₀) = s² − (jω₀)² = s² + ω₀².', 'Denominador comum: (s − jω₀)(s + jω₀) = s² − (jω₀)² = s² + ω₀².', 'Denominador común: (s − jω₀)(s + jω₀) = s² − (jω₀)² = s² + ω₀².')],
        [T.simplify, isCos
          ? '\\begin{aligned} &= \\tfrac{1}{2}\\cdot\\frac{2s}{s^2 + \\omega_0^2} \\\\ X(s) &= \\frac{s}{s^2 + \\omega_0^2} \\end{aligned}'
          : '\\begin{aligned} &= \\tfrac{1}{2j}\\cdot\\frac{2j\\omega_0}{s^2 + \\omega_0^2} \\\\ X(s) &= \\frac{\\omega_0}{s^2 + \\omega_0^2} \\end{aligned}',
        isCos
          ? L('In the numerator the ±jω₀ cancel, leaving 2s.', 'No numerador os ±jω₀ se cancelam e sobra 2s.', 'En el numerador los ±jω₀ se cancelan y queda 2s.')
          : L('In the numerator the s cancel, leaving 2jω₀, which cancels the 2j.', 'No numerador os s se cancelam e sobra 2jω₀, que cancela o 2j.', 'En el numerador las s se cancelan y queda 2jω₀, que cancela el 2j.')]
      ];
    }
    case 'dampedsin':
    case 'dampedcos': {
      const isCos = c.presetKey === 'dampedcos';
      const op = isCos ? '+' : '-';
      const k = isCos ? '\\tfrac{1}{2}' : '\\tfrac{1}{2j}';
      return [
        [T.euler, isCos
          ? '\\begin{aligned} e^{-at}\\cos(\\omega_0 t) &= \\tfrac{1}{2}\\big(e^{-(a - j\\omega_0)t} \\\\ &\\qquad + e^{-(a + j\\omega_0)t}\\big) \\end{aligned}'
          : '\\begin{aligned} e^{-at}\\sin(\\omega_0 t) &= \\tfrac{1}{2j}\\big(e^{-(a - j\\omega_0)t} \\\\ &\\qquad - e^{-(a + j\\omega_0)t}\\big) \\end{aligned}',
        L('Euler for the sinusoid, then each exponential absorbs e^(−at).', 'Euler na senoide; depois cada exponencial absorve e^(−at).', 'Euler en la sinusoide; luego cada exponencial absorbe e^(−at).')],
        [T.subst, `\\begin{aligned} X(s) &= ${k}\\int_{0}^{\\infty} e^{-(s+a-j\\omega_0)t}\\,dt \\\\ &\\quad ${op} ${k}\\int_{0}^{\\infty} e^{-(s+a+j\\omega_0)t}\\,dt \\end{aligned}`,
          L('u(t) starts the integral at 0 and e^(−st) joins each exponent.', 'u(t) faz a integral começar em 0 e e^(−st) se junta a cada expoente.', 'u(t) hace que la integral empiece en 0 y e^(−st) se une a cada exponente.')],
        [L('Each integral', 'Cada integral', 'Cada integral'), '\\int_{0}^{\\infty} e^{-(s+a\\mp j\\omega_0)t}dt = \\frac{1}{s + a \\mp j\\omega_0}',
          L('Re{s + a ∓ jω₀} = σ + a must be positive for the exponential to vanish at t → ∞.', 'Re{s + a ∓ jω₀} = σ + a precisa ser positivo para a exponencial sumir em t → ∞.', 'Re{s + a ∓ jω₀} = σ + a debe ser positivo para que la exponencial se anule en t → ∞.')],
        [T.sum, `X(s) = ${k}\\left(\\frac{1}{s + a - j\\omega_0} ${op} \\frac{1}{s + a + j\\omega_0}\\right)`, L('Put the two results back together.', 'Juntamos os dois resultados.', 'Juntamos los dos resultados.')],
        [T.common, '(s + a - j\\omega_0)(s + a + j\\omega_0) = (s + a)^2 + \\omega_0^2', L('Product of conjugates: (x − jy)(x + jy) = x² + y², with x = s + a.', 'Produto de conjugados: (x − jy)(x + jy) = x² + y², com x = s + a.', 'Producto de conjugados: (x − jy)(x + jy) = x² + y², con x = s + a.')],
        [T.simplify, isCos
          ? '\\begin{aligned} X(s) &= \\tfrac{1}{2}\\cdot\\frac{2(s + a)}{(s + a)^2 + \\omega_0^2} \\\\ &= \\frac{s + a}{(s + a)^2 + \\omega_0^2} \\end{aligned}'
          : '\\begin{aligned} X(s) &= \\tfrac{1}{2j}\\cdot\\frac{2j\\omega_0}{(s + a)^2 + \\omega_0^2} \\\\ &= \\frac{\\omega_0}{(s + a)^2 + \\omega_0^2} \\end{aligned}',
        L('Numerator of the sum, then cancel the constant.', 'Numerador da soma, depois cancelamos a constante.', 'Numerador de la suma, luego cancelamos la constante.')],
        [L('Shortcut: shift in s', 'Atalho: deslocamento em s', 'Atajo: desplazamiento en s'), '\\mathcal{L}\\{e^{-at}x(t)\\} = X(s + a)',
          L(`Same result as the undamped ${isCos ? 'cosine' : 'sine'} with s replaced by s + a; the ROC moves by −a.`, tx(`Mesmo resultado do ${isCos ? 'cosseno' : 'seno'} sem amortecimento trocando s por s + a; a ROC anda −a.`, `Mismo resultado que el ${isCos ? 'coseno' : 'seno'} sin amortiguar cambiando s por s + a; la ROC se desplaza −a.`))]
      ];
    }
    default:
      return [];
  }
}

/** Derivação genérica do sinal montado pelo aluno (frações parciais). */
function deriveLaplaceCustom(c, L, T) {
  const left = L('left', 'à esq.', 'a la izq.');
  const right = L('right', 'à dir.', 'a la der.');
  return [
    [T.partial, 'X(s) = \\sum_{k} \\frac{r_k}{s - p_k}', L('X(s) is proper (fewer zeros than poles) and its poles are distinct, so it splits into simple fractions.', 'X(s) é própria (menos zeros que polos) e tem polos distintos, então se separa em frações simples.', 'X(s) es propia (menos ceros que polos) y sus polos son distintos, así que se separa en fracciones simples.')],
    [L('Pole left of the ROC', 'Polo à esquerda da ROC', 'Polo a la izquierda de la ROC'), 'e^{p t}u(t) \\;\\longleftrightarrow\\; \\frac{1}{s - p},\\;\\; \\sigma > \\operatorname{Re}\\{p\\}', L('Same integral as the causal exponential with a = −p.', 'Mesma integral da exponencial causal com a = −p.', 'Misma integral que la exponencial causal con a = −p.')],
    [L('Pole right of the ROC', 'Polo à direita da ROC', 'Polo a la derecha de la ROC'), '-e^{p t}u(-t) \\;\\longleftrightarrow\\; \\frac{1}{s - p},\\;\\; \\sigma < \\operatorname{Re}\\{p\\}', L('Same integral as the anticausal exponential: same fraction, opposite side.', 'Mesma integral da exponencial anticausal: mesma fração, lado oposto.', 'Misma integral que la exponencial anticausal: misma fracción, lado opuesto.')],
    [L('Term by term', 'Termo a termo', 'Término a término'), `\\begin{aligned} x(t) &= \\sum_{p_k\\,\\text{${left}}} r_k\\,e^{p_k t}u(t) \\\\ &\\quad - \\sum_{p_k\\,\\text{${right}}} r_k\\,e^{p_k t}u(-t) \\end{aligned}`, L('The ROC decides, pole by pole, which of the two pairs to use.', 'A ROC decide, polo a polo, qual dos dois pares usar.', 'La ROC decide, polo a polo, cuál de los dos pares usar.')],
    [L('Conjugate poles', 'Polos conjugados', 'Polos conjugados'), 'r\\,e^{pt} + r^{*}e^{p^{*}t} = 2|r|\\,e^{\\sigma_p t}\\cos(\\omega_p t + \\angle r)', L('Conjugate poles have conjugate residues, so their two terms add up to a real cosine (p = σp + jωp).', 'Polos conjugados têm resíduos conjugados, então os dois termos somam um cosseno real (p = σp + jωp).', 'Polos conjugados tienen residuos conjugados, así que los dos términos suman un coseno real (p = σp + jωp).')]
  ];
}

/** Condição de convergência da derivação, com o valor atual de a. */
function rocConditionLaplace(c, L) {
  const a = c.a;
  switch (c.presetKey) {
    case 'exp':
    case 'dampedsin':
    case 'dampedcos':
      return [`\\sigma + a > 0 \\implies \\operatorname{Re}\\{s\\} > -a = ${num(-a)}`, L('The exponential e^(−(σ+a)t) must decay at t → ∞.', 'A exponencial e^(−(σ+a)t) precisa decair em t → ∞.', 'La exponencial e^(−(σ+a)t) debe decaer en t → ∞.')];
    case 'anticausal':
      return [`\\sigma + a < 0 \\implies \\operatorname{Re}\\{s\\} < -a = ${num(-a)}`, L('The exponential must decay at t → −∞, the only end where this signal lives.', 'A exponencial precisa decair em t → −∞, a única ponta onde este sinal existe.', 'La exponencial debe decaer en t → −∞, el único extremo donde vive esta señal.')];
    case 'bilateral':
      return [`-a < \\sigma < a \\implies ${num(-a)} < \\operatorname{Re}\\{s\\} < ${num(a)}`, L('Intersection of σ > −a (right piece) and σ < a (left piece); it exists because a > 0.', 'Interseção de σ > −a (pedaço da direita) com σ < a (pedaço da esquerda); existe porque a > 0.', 'Intersección de σ > −a (parte derecha) con σ < a (parte izquierda); existe porque a > 0.')];
    case 'custom':
      return null;
    default:
      return ['\\sigma > 0 \\implies \\operatorname{Re}\\{s\\} > 0', L('Without an exponential decay of its own, the signal needs e^(−σt) with σ > 0 to converge.', 'Sem decaimento exponencial próprio, o sinal precisa de e^(−σt) com σ > 0 para convergir.', 'Sin decaimiento exponencial propio, la señal necesita e^(−σt) con σ > 0 para converger.')];
  }
}

/** Raízes do denominador (polos) e do numerador (zeros), com a conta. */
function rootsLaplace(c, L) {
  const { a, w0 } = c;
  const numer = { step: '1', exp: '1', anticausal: '1', ramp: '1', bilateral: num(2 * a), sin: num(w0), dampedsin: num(w0) }[c.presetKey] || '1';
  const noZeros = [`N(s) = ${numer} \\neq 0`, L('The numerator is a constant: no finite zeros.', 'O numerador é constante: não há zeros finitos.', 'El numerador es constante: no hay ceros finitos.')];
  switch (c.presetKey) {
    case 'step':
      return { poles: ['s = 0 \\implies p = 0', L('The denominator s vanishes at the origin.', 'O denominador s se anula na origem.', 'El denominador s se anula en el origen.')], zeros: noZeros };
    case 'exp':
    case 'anticausal':
      return { poles: [`s + a = 0 \\implies p = -a = ${num(-a)}`, L('One real pole, at s = −a.', 'Um polo real, em s = −a.', 'Un polo real, en s = −a.')], zeros: noZeros };
    case 'bilateral':
      return { poles: [`a^2 - s^2 = 0 \\implies p = \\pm a = \\pm ${num(a)}`, L('One pole on each side of the jω axis; the ROC is the strip between them.', 'Um polo de cada lado do eixo jω; a ROC é a faixa entre eles.', 'Un polo a cada lado del eje jω; la ROC es la franja entre ellos.')], zeros: noZeros };
    case 'ramp':
      return { poles: ['s^2 = 0 \\implies p = 0\\;(\\times 2)', L('A double pole at the origin.', 'Um polo duplo na origem.', 'Un polo doble en el origen.')], zeros: noZeros };
    case 'cos':
    case 'sin':
      return {
        poles: [`\\begin{aligned} s^2 + ${num(w0 * w0)} &= 0 \\\\ s^2 &= -${num(w0 * w0)} \\\\ p &= \\pm j${num(w0)} \\end{aligned}`, L('The square root of a negative number is imaginary: both poles sit on the jω axis.', 'A raiz quadrada de um número negativo é imaginária: os dois polos ficam sobre o eixo jω.', 'La raíz cuadrada de un número negativo es imaginaria: los dos polos quedan sobre el eje jω.')],
        zeros: c.presetKey === 'cos'
          ? ['s = 0 \\implies z = 0', L('The numerator s vanishes at the origin.', 'O numerador s se anula na origem.', 'El numerador s se anula en el origen.')]
          : noZeros
      };
    case 'dampedsin':
    case 'dampedcos':
      return {
        poles: [`\\begin{aligned} (${sPlus(a)})^2 + ${num(w0 * w0)} &= 0 \\\\ ${sPlus(a)} &= \\pm j${num(w0)} \\\\ p &= ${groupLatex({ re: -a, im: w0, conj: true })} \\end{aligned}`, L('Isolate (s + a)², take the square root (it is imaginary) and subtract a.', 'Isolamos (s + a)², tiramos a raiz (que é imaginária) e subtraímos a.', 'Aislamos (s + a)², sacamos la raíz (que es imaginaria) y restamos a.')],
        zeros: c.presetKey === 'dampedcos'
          ? [`${sPlus(a)} = 0 \\implies z = ${num(-a)}`, L('The numerator s + a vanishes at s = −a, right below the poles.', 'O numerador s + a se anula em s = −a, bem no meio dos polos.', 'El numerador s + a se anula en s = −a, justo en medio de los polos.')]
          : noZeros
      };
    default:
      return null;
  }
}

/** Uma linha por grupo de polos: em que lado da ROC ele fica e o que isso exige de σ. */
function poleSideRows(c, sigma, L) {
  return pointGroups(c.poles).map((g) => {
    const side = poleSide(c, g.re);
    const ok = side === 'causal' ? sigma > g.re + 1e-9 : sigma < g.re - 1e-9;
    const rel = side === 'causal' ? (ok ? '>' : '\\ngtr') : (ok ? '<' : '\\nless');
    return `p = ${groupLatex(g)}: & \\;\\; ${num(sigma)} ${rel} ${num(g.re)}${ok ? OK : NO}`;
  });
}

function laplaceLines(isEn) {
  const c = calc();
  const sc = cutSigma();
  const L = (en, pt, es) => (isEn ? en : tx(pt, es));
  const T = {
    subst: L('Substitute x(t)', 'Substituindo x(t)', 'Sustituyendo x(t)'),
    limits: L('Limits set by u(t)', 'Limites impostos por u(t)', 'Límites impuestos por u(t)'),
    combine: L('Combine the exponents', 'Juntando os expoentes', 'Juntando los exponentes'),
    integrate: L('Integrate', 'Integrando', 'Integrando'),
    converge: L('Convergence condition', 'Condição de convergência', 'Condición de convergencia'),
    evaluate: L('Evaluate the limits', 'Avaliando os limites', 'Evaluando los límites'),
    euler: L('Euler formula', 'Fórmula de Euler', 'Fórmula de Euler'),
    sum: L('Add the two parts', 'Somando as duas partes', 'Sumando las dos partes'),
    common: L('Common denominator', 'Denominador comum', 'Denominador común'),
    simplify: L('Simplify', 'Simplificando', 'Simplificando'),
    partial: L('Partial fractions', 'Frações parciais', 'Fracciones parciales'),
    current: L('With the current values', 'Com os valores atuais', 'Con los valores actuales')
  };
  const out = [];
  const add = (label, latex, note) => out.push(note ? { label, latex, note } : { label, latex });
  const isCustom = c.presetKey === 'custom';
  const stab = STABILITY_TEXT[c.stability][langKey()];

  if (state.step === 1) {
    add(L('Definition (bilateral Laplace)', 'Definição (Laplace bilateral)', 'Definición (Laplace bilateral)'),
      '\\begin{aligned} X(s) &= \\int_{-\\infty}^{+\\infty} x(t)\\,e^{-st}\\,dt \\\\ s &= \\sigma + j\\omega \\end{aligned}',
      L('s is a complex frequency: σ weighs the signal with e^(−σt) and ω is the oscillation frequency.', 's é uma frequência complexa: σ pondera o sinal com e^(−σt) e ω é a frequência de oscilação.', 's es una frecuencia compleja: σ pondera la señal con e^(−σt) y ω es la frecuencia de oscilación.'));
    add(L('Signal', 'Sinal', 'Señal'), `x(t) = ${timeNum(c)}`, {
      causal: L('Causal: x(t) = 0 for t < 0.', 'Causal: x(t) = 0 para t < 0.', 'Causal: x(t) = 0 para t < 0.'),
      anticausal: L('Anticausal: x(t) = 0 for t > 0.', 'Anticausal: x(t) = 0 para t > 0.', 'Anticausal: x(t) = 0 para t > 0.'),
      bilateral: L('Two-sided: nonzero for t < 0 and for t > 0.', 'Bilateral: não nulo para t < 0 e para t > 0.', 'Bilateral: no nula para t < 0 y para t > 0.')
    }[c.causality]);
    const steps = isCustom ? deriveLaplaceCustom(c, L, T) : deriveLaplace(c, L, T);
    steps.forEach(([label, latex, note]) => add(label, latex, note));
    if (isCustom) {
      add(T.current, `X(s) = ${factoredLatex(c)}`, L('The poles, zeros and gain placed in the editor.', 'Os polos, zeros e o ganho colocados no editor.', 'Los polos, ceros y la ganancia colocados en el editor.'));
    } else if (c.hasParamA || c.hasParamW0) {
      add(T.current, `\\begin{gathered} ${paramsTex(c)} \\\\ X(s) = ${closedNum(c)} \\end{gathered}`, L('Replace the parameters by the slider values.', 'Trocamos os parâmetros pelos valores dos sliders.', 'Cambiamos los parámetros por los valores de los sliders.'));
    }
    if (c.presetKey === 'dampedsin' || c.presetKey === 'dampedcos') {
      const a = c.a;
      const den = `s^2${tm(2 * a, 's')}${tm(a * a + c.w0 * c.w0)}`;
      add(L('Expand the denominator', 'Expandindo o denominador', 'Expandiendo el denominador'),
        `(${sPlus(a)})^2 + ${num(c.w0 * c.w0)} = ${den}`,
        `(s + a)² + ω₀² = s² + 2a·s + (a² + ω₀²), with 2a = ${num(2 * a)} and a² + ω₀² = ${num(a * a)} + ${num(c.w0 * c.w0)}.`
          .replace('with', isEn ? 'with' : tx('com', 'con')).replace(' and ', isEn ? ' and ' : tx(' e ', ' y ')));
    }
    add('ROC', c.latexROC, L('Values of σ for which the integral converges (Step 2 shows why).', 'Valores de σ para os quais a integral converge (o Passo 2 mostra o porquê).', 'Valores de σ para los que la integral converge (el Paso 2 muestra por qué).'));
    add(L('Laplace = Fourier of a weighted signal', 'Laplace = Fourier de um sinal ponderado', 'Laplace = Fourier de una señal ponderada'),
      'X(\\sigma + j\\omega) = \\mathcal{F}\\{x(t)\\,e^{-\\sigma t}\\}',
      L('Splitting e^(−st) = e^(−σt)e^(−jωt): for each σ, X is the Fourier transform of x(t)e^(−σt).', 'Separando e^(−st) = e^(−σt)e^(−jωt): para cada σ, X é a Fourier de x(t)e^(−σt).', 'Separando e^(−st) = e^(−σt)e^(−jωt): para cada σ, X es la Fourier de x(t)e^(−σt).'));
  } else if (state.step === 2) {
    const cond = rocConditionLaplace(c, L);
    if (cond) add(L('Convergence → ROC', 'Convergência → ROC', 'Convergencia → ROC'), cond[0], cond[1]);
    else {
      const rows = pointGroups(c.poles).map((g) => {
        const side = poleSide(c, g.re);
        return `p = ${groupLatex(g)}: & \\;\\; \\sigma ${side === 'causal' ? '>' : '<'} ${num(g.re)}`;
      });
      add(L('Convergence pole by pole', 'Convergência polo a polo', 'Convergencia polo a polo'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('A pole left of the ROC gives a causal term (needs σ > Re{p}); one on the right gives an anticausal term (needs σ < Re{p}).', 'Polo à esquerda da ROC gera termo causal (exige σ > Re{p}); polo à direita gera termo anticausal (exige σ < Re{p}).', 'Un polo a la izquierda de la ROC da un término causal (exige σ > Re{p}); uno a la derecha da un término anticausal (exige σ < Re{p}).'));
      add(L('Intersection', 'Interseção', 'Intersección'), `\\text{ROC: } ${c.latexROC}`, L('All the conditions at once.', 'Todas as condições ao mesmo tempo.', 'Todas las condiciones a la vez.'));
    }
    const roots = rootsLaplace(c, L);
    if (roots) {
      add(L('Poles: denominator = 0', 'Polos: denominador = 0', 'Polos: denominador = 0'), roots.poles[0], roots.poles[1]);
      add(L('Zeros: numerator = 0', 'Zeros: numerador = 0', 'Ceros: numerador = 0'), roots.zeros[0], roots.zeros[1]);
    }
    add(L('Factored form', 'Forma fatorada', 'Forma factorizada'), `X(s) = ${factoredLatex(c)}`,
      L('X(s) = K·Π(s − zᵢ)/Π(s − pₖ): each factor of the denominator is one pole.', 'X(s) = K·Π(s − zᵢ)/Π(s − pₖ): cada fator do denominador é um polo.', 'X(s) = K·Π(s − zᵢ)/Π(s − pₖ): cada factor del denominador es un polo.'));
    add(L('Poles (×) and zeros (○)', 'Polos (×) e zeros (○)', 'Polos (×) y ceros (○)'),
      `\\begin{aligned} p &: \\; ${listLatex(c.poles, isEn ? 'none' : tx('nenhum', 'ninguno'))} \\\\ z &: \\; ${listLatex(c.zeros, isEn ? 'none' : tx('nenhum', 'ninguno'))} \\end{aligned}`);
    const edges = [c.roc.min, c.roc.max].filter(Number.isFinite).map((e) => num(e));
    add(L('Region of convergence', 'Região de convergência', 'Región de convergencia'), c.latexROC,
      edges.length
        ? L(`The ROC never contains a pole: its edge${edges.length > 1 ? 's pass' : ' passes'} through Re{s} = ${edges.join(' and ')}.`, tx(`A ROC nunca contém polo: ${edges.length > 1 ? 'suas bordas passam' : 'sua borda passa'} por Re{s} = ${edges.join(' e ')}.`, `La ROC nunca contiene polos: ${edges.length > 1 ? 'sus bordes pasan' : 'su borde pasa'} por Re{s} = ${edges.join(' y ')}.`))
        : undefined);
    add(L('Why this ROC', 'Por que essa ROC', 'Por qué esta ROC'), {
      causal: L('\\text{right-sided} \\implies \\sigma > \\max_k \\operatorname{Re}\\{p_k\\}', '\\text{lateral direito} \\implies \\sigma > \\max_k \\operatorname{Re}\\{p_k\\}', '\\text{lateral derecha} \\implies \\sigma > \\max_k \\operatorname{Re}\\{p_k\\}'),
      anticausal: L('\\text{left-sided} \\implies \\sigma < \\min_k \\operatorname{Re}\\{p_k\\}', '\\text{lateral esquerdo} \\implies \\sigma < \\min_k \\operatorname{Re}\\{p_k\\}', '\\text{lateral izquierda} \\implies \\sigma < \\min_k \\operatorname{Re}\\{p_k\\}'),
      bilateral: L('\\text{two-sided} \\implies \\text{strip between poles}', '\\text{bilateral} \\implies \\text{faixa entre polos}', '\\text{bilateral} \\implies \\text{franja entre polos}')
    }[c.causality], {
      causal: L('A causal signal only needs to be tamed at t → ∞, which any σ large enough does.', 'Um sinal causal só precisa ser domado em t → ∞, o que qualquer σ grande o bastante faz.', 'Una señal causal solo necesita ser domada en t → ∞, lo que cualquier σ suficientemente grande logra.'),
      anticausal: L('An anticausal signal only needs to be tamed at t → −∞, which any σ small enough does.', 'Um sinal anticausal só precisa ser domado em t → −∞, o que qualquer σ pequeno o bastante faz.', 'Una señal anticausal solo necesita ser domada en t → −∞, lo que cualquier σ suficientemente pequeño logra.'),
      bilateral: L('A two-sided signal must be tamed at both ends at once, which leaves a vertical strip.', 'Um sinal bilateral precisa ser domado nas duas pontas ao mesmo tempo, o que deixa uma faixa vertical.', 'Una señal bilateral debe ser domada en los dos extremos a la vez, lo que deja una franja vertical.')
    }[c.causality]);
    if (isCustom && c.residues) {
      add(L('Residues', 'Resíduos', 'Residuos'), 'r_k = (s - p_k)\\,X(s)\\big|_{s = p_k}',
        L('Multiply by the factor of the pole and set s = pₖ: every other fraction vanishes.', 'Multiplicamos pelo fator do polo e fazemos s = pₖ: todas as outras frações somem.', 'Multiplicamos por el factor del polo y hacemos s = pₖ: todas las demás fracciones desaparecen.'));
      const shown = c.residues.filter((t) => t.p.im >= -1e-9).slice(0, 4);
      const rows = shown.map((t) => `p = ${cplx(t.p.re, t.p.im)}: & \\;\\; r = ${cplx(t.r.re, t.r.im)}`);
      add(L('Residues with the current values', 'Resíduos com os valores atuais', 'Residuos con los valores actuales'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        c.residues.some((t) => t.p.im > 1e-9) ? L('The conjugate pole has the conjugate residue (not repeated here).', 'O polo conjugado tem o resíduo conjugado (não repetido aqui).', 'El polo conjugado tiene el residuo conjugado (no se repite aquí).') : undefined);
      add(L('Inverse, side by side', 'Inversa, lado a lado', 'Inversa, lado a lado'), `x(t) = ${c.latexTime}`,
        L('Poles left of the ROC give u(t) terms, poles right of it give −u(−t) terms.', 'Polos à esquerda da ROC dão termos com u(t); à direita, termos com −u(−t).', 'Polos a la izquierda de la ROC dan términos con u(t); a la derecha, términos con −u(−t).'));
    }
    add(L('Transform pair', 'Par de transformada', 'Par de transformada'),
      `\\begin{aligned} x(t) &= ${timeNum(c)} \\\\ X(s) &= ${closedNum(c)} \\end{aligned}`,
      `ROC: ${c.latexROC.replace(/\\operatorname\{Re\}\\\{s\\\}/g, 'Re{s}')}. ${L('Formula and ROC together identify the signal.', 'Fórmula e ROC, juntas, identificam o sinal.', 'Fórmula y ROC, juntas, identifican la señal.')}`);
  } else if (state.step === 3) {
    const inside = c.inROC(sc);
    add(L(`Vertical cut at σ = ${num(sc)}`, `Corte vertical em σ = ${num(sc)}`, `Corte vertical en σ = ${num(sc)}`),
      `X(${num(sc)} + j\\omega) = \\int_{-\\infty}^{+\\infty} ${eKt(-sc) ? `\\left[x(t)\\,${eKt(-sc)}\\right]` : 'x(t)'} e^{-j\\omega t}\\,dt`,
      L('Fix σ on the slider: what is left is a Fourier transform in ω of the weighted signal.', 'Fixamos σ no slider: sobra uma transformada de Fourier em ω do sinal ponderado.', 'Fijamos σ en el slider: queda una transformada de Fourier en ω de la señal ponderada.'));
    const weighted = weightedLaplace(c, sc);
    if (weighted) add(L('Weighted signal', 'Sinal ponderado', 'Señal ponderada'), weighted[0], weighted[1] && L(...weighted[1]));
    add(L('Convergence pole by pole', 'Convergência polo a polo', 'Convergencia polo a polo'), `\\begin{aligned} ${poleSideRows(c, sc, L).join(' \\\\ ')} \\end{aligned}`,
      L('Causal terms (pole left of the ROC) need σ > Re{p}; anticausal ones (pole on the right) need σ < Re{p}.', 'Termos causais (polo à esquerda da ROC) exigem σ > Re{p}; os anticausais (polo à direita) exigem σ < Re{p}.', 'Los términos causales (polo a la izquierda de la ROC) exigen σ > Re{p}; los anticausales (polo a la derecha) exigen σ < Re{p}.'));
    // Valor no ponto s0 = σ + j0, onde o rótulo do corte fica no palco
    const X0 = c.evalX(sc, 0);
    const mag0 = cabs(X0);
    const s0 = num(sc);
    const subst = substLaplace(c, sc);
    if (subst) {
      add(L(`Evaluate at s₀ = ${s0}`, `Avaliando em s₀ = ${s0}`, `Evaluando en s₀ = ${s0}`), subst,
        L('On the real axis (ω = 0) X(s) is real: substitute s = σ in the closed form.', 'No eixo real (ω = 0) X(s) é real: substituímos s = σ na forma fechada.', 'En el eje real (ω = 0) X(s) es real: sustituimos s = σ en la forma cerrada.'));
    } else {
      const dists = pointGroups(c.poles).map((g) => {
        const d = Math.hypot(sc - g.re, g.im);
        const pw = g.conj ? 2 * g.mult : g.mult;
        return `${num(d)}${pw > 1 ? `^{${pw}}` : ''}`;
      });
      const zd = pointGroups(c.zeros).map((g) => {
        const d = Math.hypot(sc - g.re, g.im);
        const pw = g.conj ? 2 * g.mult : g.mult;
        return `${num(d)}${pw > 1 ? `^{${pw}}` : ''}`;
      });
      add(L('Geometric evaluation', 'Avaliação geométrica', 'Evaluación geométrica'), '|X(s_0)| = |K|\\,\\frac{\\prod_i |s_0 - z_i|}{\\prod_k |s_0 - p_k|}',
        L('Each factor is the distance from s₀ to a zero (top) or to a pole (bottom).', 'Cada fator é a distância de s₀ a um zero (em cima) ou a um polo (embaixo).', 'Cada factor es la distancia de s₀ a un cero (arriba) o a un polo (abajo).'));
      add(L(`At s₀ = ${s0}`, `Em s₀ = ${s0}`, `En s₀ = ${s0}`),
        `|X(${s0})| = \\frac{${num(Math.abs(c.gain))}${zd.length ? `\\cdot ${zd.join('\\cdot ')}` : ''}}{${dists.join('\\cdot ') || '1'}} = ${valTex(mag0)}`,
        zd.length ? undefined : L('No zeros: the numerator is just |K|.', 'Sem zeros: o numerador é só |K|.', 'Sin ceros: el numerador es solo |K|.'));
    }
    add(L('Does the integral converge here?', 'A integral converge aqui?', '¿La integral converge aquí?'),
      inside
        ? `\\sigma = ${s0} \\in \\text{ROC} \\implies |X(${s0})| = ${valTex(mag0)}`
        : `\\sigma = ${s0} \\notin \\text{ROC}`,
      inside
        ? L('Inside the ROC the integral converges and equals the value of the formula.', 'Dentro da ROC a integral converge e vale exatamente o valor da fórmula.', 'Dentro de la ROC la integral converge y vale exactamente lo que da la fórmula.')
        : L('Outside the ROC x(t)e^(−σt) is not absolutely integrable: the integral diverges, and the surface only shows the analytic continuation of the formula.', 'Fora da ROC x(t)e^(−σt) não é absolutamente integrável: a integral diverge, e a superfície mostra só a continuação analítica da fórmula.', 'Fuera de la ROC x(t)e^(−σt) no es absolutamente integrable: la integral diverge, y la superficie solo muestra la continuación analítica de la fórmula.'));
    add(L('Reading the surface', 'Leitura da superfície', 'Lectura de la superficie'),
      L('|X| \\to \\infty \\text{ at poles},\\;\\; |X| = 0 \\text{ at zeros}', '|X| \\to \\infty \\text{ nos polos},\\;\\; |X| = 0 \\text{ nos zeros}', '|X| \\to \\infty \\text{ en los polos},\\;\\; |X| = 0 \\text{ en los ceros}'),
      L('That is why the poles look like tent poles holding the surface up.', 'Por isso os polos parecem mastros de tenda segurando a superfície.', 'Por eso los polos parecen mástiles de carpa sosteniendo la superficie.'));
  } else {
    // Passo 4: o corte é o eixo jω (σ = 0)
    const fourierLine = c.hasFourier
      ? 'j\\omega \\in \\text{ROC} \\implies X(\\omega) = X(s)\\big|_{s = j\\omega}'
      : (c.stability === 'marginal'
        ? L('\\text{Pole on the } j\\omega \\text{ axis}', '\\text{Polo sobre o eixo } j\\omega', '\\text{Polo sobre el eje } j\\omega')
        : 'j\\omega \\notin \\text{ROC}');
    add(L('Bridge to the Fourier transform', 'Ponte com a transformada de Fourier', 'Puente con la transformada de Fourier'), fourierLine,
      c.hasFourier
        ? L('Setting σ = 0 turns the Laplace integral into the Fourier integral.', 'Com σ = 0 a integral de Laplace vira a integral de Fourier.', 'Con σ = 0 la integral de Laplace se vuelve la integral de Fourier.')
        : (c.stability === 'marginal'
          ? L('The Fourier transform exists only in the generalized sense, with impulses δ(ω).', 'A transformada de Fourier só existe no sentido generalizado, com impulsos δ(ω).', 'La transformada de Fourier solo existe en sentido generalizado, con impulsos δ(ω).')
          : L('The jω axis is outside the ROC: the Fourier transform does not exist.', 'O eixo jω está fora da ROC: a transformada de Fourier não existe.', 'El eje jω está fuera de la ROC: la transformada de Fourier no existe.')));
    if (c.hasFourier) {
      const fj = fourierLaplace(c);
      if (fj) add(L('Substitute s = jω', 'Substituindo s = jω', 'Sustituyendo s = jω'), fj[0], L(...fj[1]));
      const dc = c.evalX(0, 0).re;
      add(L('DC value = area of h(t)', 'Valor em ω = 0 = área de h(t)', 'Valor en ω = 0 = área de h(t)'), `X(j0) = \\int_{-\\infty}^{+\\infty} h(t)\\,dt = ${valTex(dc)}`,
        L('At ω = 0 the kernel e^(−jωt) is 1, so X(j0) is the area under h(t).', 'Em ω = 0 o núcleo e^(−jωt) vale 1, então X(j0) é a área sob h(t).', 'En ω = 0 el núcleo e^(−jωt) vale 1, así que X(j0) es el área bajo h(t).'));
    }
    const rows = pointGroups(c.poles).map((g) => {
      const side = poleSide(c, g.re);
      const ok = side === 'causal' ? g.re < -1e-9 : g.re > 1e-9;
      const rel = Math.abs(g.re) < 1e-9 ? '=' : (g.re < 0 ? '<' : '>');
      return `p = ${groupLatex(g)}: & \\;\\; \\operatorname{Re}\\{p\\} = ${num(g.re)} ${rel} 0${ok ? OK : NO}`;
    });
    add(L('Poles against the jω axis', 'Polos contra o eixo jω', 'Polos frente al eje jω'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
      L('σ = 0 lies in the ROC only if poles of causal terms have Re{p} < 0 and poles of anticausal terms have Re{p} > 0.', 'σ = 0 só está na ROC se os polos dos termos causais têm Re{p} < 0 e os dos termos anticausais têm Re{p} > 0.', 'σ = 0 solo está en la ROC si los polos de los términos causales tienen Re{p} < 0 y los de los anticausales tienen Re{p} > 0.'));
    const bibo = biboLaplace(c, L);
    add(L('Absolute integral of h(t) = x(t)', 'Integral absoluta de h(t) = x(t)', 'Integral absoluta de h(t) = x(t)'), bibo[0], bibo[1]);
    const verdict = c.stability === 'stable'
      ? `\\int_{-\\infty}^{+\\infty} |h(t)|\\,dt < \\infty \\implies \\textbf{${stab}}`
      : (c.stability === 'marginal'
        ? `\\int_{-\\infty}^{+\\infty} |h(t)|\\,dt = \\infty \\implies \\textbf{${stab}}`
        : `\\int_{-\\infty}^{+\\infty} |h(t)|\\,dt = \\infty \\implies \\textbf{${stab}}`);
    add(L('BIBO stability', 'Estabilidade BIBO', 'Estabilidad BIBO'), verdict,
      c.stability === 'marginal'
        ? L('Pole on the jω axis: bounded oscillation, but not BIBO stable (a resonant input makes the output grow).', 'Polo sobre o eixo jω: oscilação limitada, mas não é BIBO estável (uma entrada ressonante faz a saída crescer).', 'Polo sobre el eje jω: oscilación acotada, pero no es BIBO estable (una entrada resonante hace crecer la salida).')
        : L('BIBO stable ⇔ h(t) absolutely integrable ⇔ the jω axis is inside the ROC.', 'BIBO estável ⇔ h(t) absolutamente integrável ⇔ o eixo jω está dentro da ROC.', 'BIBO estable ⇔ h(t) absolutamente integrable ⇔ el eje jω está dentro de la ROC.'));
    add(L('Causal systems shortcut', 'Atalho para sistemas causais', 'Atajo para sistemas causales'),
      L('\\text{causal and stable} \\iff \\operatorname{Re}\\{p_k\\} < 0\\;\\forall k', '\\text{causal e estável} \\iff \\operatorname{Re}\\{p_k\\} < 0\\;\\forall k', '\\text{causal y estable} \\iff \\operatorname{Re}\\{p_k\\} < 0\\;\\forall k'),
      L('All poles in the left half-plane.', 'Todos os polos no semiplano esquerdo.', 'Todos los polos en el semiplano izquierdo.'));
    add(L('Operational properties', 'Propriedades operacionais', 'Propiedades operacionales'),
      '\\begin{aligned} x(t - t_0) &\\leftrightarrow e^{-st_0}X(s) \\\\ \\tfrac{dx}{dt} &\\leftrightarrow sX(s) \\\\ x * h &\\leftrightarrow X(s)H(s) \\end{aligned}');
  }
  return out.map((line, i) => ({ ...line, label: `${state.step}.${i + 1} ${line.label}` }));
}

/** x(t)·e^{-σt} com os números atuais e o que precisa acontecer para convergir. */
function weightedLaplace(c, sigma) {
  const { a, w0 } = c;
  const ew = eKt(-sigma);
  switch (c.presetKey) {
    case 'step':
      return [`u(t)\\,e^{-${pv(sigma)}t} = ${ew || '1\\cdot '}u(t)`, ['It decays for t → ∞ only if σ > 0.', 'Decai em t → ∞ só se σ > 0.', 'Decae en t → ∞ solo si σ > 0.']];
    case 'exp':
      return [`e^{-(a + \\sigma)t}u(t) = ${eKt(-(a + sigma)) || '1\\cdot '}u(t)`, [`a + σ = ${num(a)} + ${pv(sigma)} = ${num(a + sigma)}: it decays if this is positive.`, `a + σ = ${num(a)} + ${pv(sigma)} = ${num(a + sigma)}: decai se isso for positivo.`, `a + σ = ${num(a)} + ${pv(sigma)} = ${num(a + sigma)}: decae si esto es positivo.`]];
    case 'anticausal':
      return [`-e^{-(a + \\sigma)t}u(-t) = -${eKt(-(a + sigma)) || '1\\cdot '}u(-t)`, [`a + σ = ${num(a + sigma)}: for t → −∞ it decays only if this is negative.`, `a + σ = ${num(a + sigma)}: para t → −∞ só decai se isso for negativo.`, `a + σ = ${num(a + sigma)}: para t → −∞ solo decae si esto es negativo.`]];
    case 'bilateral':
      return [`x(t)\\,e^{-${pv(sigma)}t} = \\begin{cases} ${eKt(-(a + sigma)) || '1'}, & t > 0 \\\\ ${eKt(a - sigma) || '1'}, & t < 0 \\end{cases}`, [`Right side needs a + σ = ${num(a + sigma)} > 0; left side needs a − σ = ${num(a - sigma)} > 0.`, `O lado direito exige a + σ = ${num(a + sigma)} > 0; o esquerdo exige a − σ = ${num(a - sigma)} > 0.`, `El lado derecho exige a + σ = ${num(a + sigma)} > 0; el izquierdo exige a − σ = ${num(a - sigma)} > 0.`]];
    case 'ramp':
      return [`t\\,${ew}u(t)`, ['A polynomial times an exponential: it decays only if σ > 0.', 'Polinômio vezes exponencial: só decai se σ > 0.', 'Polinomio por exponencial: solo decae si σ > 0.']];
    case 'cos':
    case 'sin':
      return [`${ew}\\${c.presetKey}(${num(w0)}t)\\,u(t)`, ['The sinusoid does not decay on its own: e^(−σt) must do it, so σ > 0.', 'A senoide não decai sozinha: quem decai é e^(−σt), então σ > 0.', 'La sinusoide no decae sola: quien decae es e^(−σt), así que σ > 0.']];
    case 'dampedsin':
    case 'dampedcos':
      return [`x(t)\\,${ew || ''} = ${eKt(-(a + sigma))}\\${c.presetKey === 'dampedsin' ? 'sin' : 'cos'}(${num(w0)}t)\\,u(t)`, [`Envelope exponent −(a + σ) = −(${num(a)} + ${pv(sigma)}) = ${num(-(a + sigma))}.`, `Expoente do envelope −(a + σ) = −(${num(a)} + ${pv(sigma)}) = ${num(-(a + sigma))}.`, `Exponente de la envolvente −(a + σ) = −(${num(a)} + ${pv(sigma)}) = ${num(-(a + sigma))}.`]];
    default:
      return [`x(t)\\,e^{-${pv(sigma)}t} = \\sum_k (\\cdots)\\,e^{(p_k - ${pv(sigma)})t}`, ['Each partial-fraction term e^(pₖt) gets multiplied by e^(−σt).', 'Cada termo e^(pₖt) das frações parciais é multiplicado por e^(−σt).', 'Cada término e^(pₖt) de las fracciones parciales se multiplica por e^(−σt).']];
  }
}

/** X(σ) substituído na forma fechada, com a conta. */
function substLaplace(c, sigma) {
  const { a, w0 } = c;
  const s = pv(sigma);
  const v = c.evalX(sigma, 0);
  const res = Number.isFinite(v.re) ? num(v.re, 3) : '\\infty';
  const sg = num(sigma);
  const w2 = num(w0 * w0);
  switch (c.presetKey) {
    case 'step': return `X(${sg}) = \\frac{1}{${sg}} = ${res}`;
    case 'exp':
    case 'anticausal': return `X(${sg}) = \\frac{1}{${s} + ${pv(a)}} = \\frac{1}{${num(sigma + a)}} = ${res}`;
    case 'bilateral': return `X(${sg}) = \\frac{${num(2 * a)}}{${num(a * a)} - ${s}^2} = \\frac{${num(2 * a)}}{${num(a * a - sigma * sigma, 4)}} = ${res}`;
    case 'ramp': return `X(${sg}) = \\frac{1}{${s}^2} = \\frac{1}{${num(sigma * sigma, 4)}} = ${res}`;
    case 'cos': return `X(${sg}) = \\frac{${sg}}{${s}^2 + ${w2}} = \\frac{${sg}}{${num(sigma * sigma + w0 * w0, 4)}} = ${res}`;
    case 'sin': return `X(${sg}) = \\frac{${num(w0)}}{${s}^2 + ${w2}} = \\frac{${num(w0)}}{${num(sigma * sigma + w0 * w0, 4)}} = ${res}`;
    case 'dampedsin': return `\\begin{aligned} X(${sg}) &= \\frac{${num(w0)}}{(${s} + ${pv(a)})^2 + ${w2}} \\\\ &= \\frac{${num(w0)}}{${num((sigma + a) ** 2 + w0 * w0, 4)}} = ${res} \\end{aligned}`;
    case 'dampedcos': return `\\begin{aligned} X(${sg}) &= \\frac{${s} + ${pv(a)}}{(${s} + ${pv(a)})^2 + ${w2}} \\\\ &= \\frac{${num(sigma + a)}}{${num((sigma + a) ** 2 + w0 * w0, 4)}} = ${res} \\end{aligned}`;
    default: return null;
  }
}

/** X(jω) dos pares estáveis, com os números atuais. Devolve [latex, nota trilíngue]. */
function fourierLaplace(c) {
  const { a, w0 } = c;
  const w2 = num(a * a + w0 * w0);
  switch (c.presetKey) {
    case 'exp':
    case 'anticausal':
      return [`\\begin{aligned} X(j\\omega) &= \\frac{1}{${num(a)} + j\\omega} \\\\ |X(j\\omega)| &= \\frac{1}{\\sqrt{${num(a * a)} + \\omega^2}} \\end{aligned}`, ['The modulus of a + jω is √(a² + ω²).', 'O módulo de a + jω é √(a² + ω²).', 'El módulo de a + jω es √(a² + ω²).']];
    case 'bilateral':
      return [`X(j\\omega) = \\frac{${num(2 * a)}}{${num(a * a)} - (j\\omega)^2} = \\frac{${num(2 * a)}}{${num(a * a)} + \\omega^2}`, ['(jω)² = −ω²: the result is real and even, like the signal.', '(jω)² = −ω²: o resultado é real e par, como o sinal.', '(jω)² = −ω²: el resultado es real y par, como la señal.']];
    case 'dampedsin':
    case 'dampedcos': {
      const top = c.presetKey === 'dampedsin' ? num(w0) : `${num(a)} + j\\omega`;
      return [`\\begin{aligned} X(j\\omega) &= \\frac{${top}}{(${num(a)} + j\\omega)^2 + ${num(w0 * w0)}} \\\\ &= \\frac{${top}}{${w2} - \\omega^2${tm(2 * a, 'j\\omega')}} \\end{aligned}`, ['(a + jω)² = a² − ω² + j2aω.', '(a + jω)² = a² − ω² + j2aω.', '(a + jω)² = a² − ω² + j2aω.']];
    }
    default:
      return null;
  }
}

/** ∫|h(t)|dt calculada (ou limitada) com os valores atuais. Devolve [latex, nota]. */
function biboLaplace(c, L) {
  const { a } = c;
  const stable = c.stability === 'stable';
  const grows = L('The integrand does not decay, so the area is infinite.', 'O integrando não decai, então a área é infinita.', 'El integrando no decae, así que el área es infinita.');
  switch (c.presetKey) {
    case 'step':
      return ['\\int_{0}^{\\infty} 1\\,dt = \\infty', grows];
    case 'exp':
      return stable
        ? [`\\int_{0}^{\\infty} ${eKt(-a)}\\,dt = \\frac{1}{a} = \\frac{1}{${num(a)}} = ${num(1 / a, 3)}`, L('The integral already computed in Step 1, now at s = 0.', 'A mesma integral do Passo 1, agora em s = 0.', 'La misma integral del Paso 1, ahora en s = 0.')]
        : [`\\int_{0}^{\\infty} ${eKt(-a) || '1\\,'}dt = \\infty`, grows];
    case 'anticausal':
      return stable
        ? [`\\int_{-\\infty}^{0} ${eKt(-a)}\\,dt = \\frac{1}{-a} = \\frac{1}{${num(-a)}} = ${num(-1 / a, 3)}`, L('For a < 0 the exponential vanishes at t → −∞.', 'Para a < 0 a exponencial some em t → −∞.', 'Para a < 0 la exponencial se anula en t → −∞.')]
        : [`\\int_{-\\infty}^{0} ${eKt(-a) || '1\\,'}dt = \\infty`, L('For a ≥ 0 the exponential does not vanish at t → −∞.', 'Para a ≥ 0 a exponencial não some em t → −∞.', 'Para a ≥ 0 la exponencial no se anula en t → −∞.')];
    case 'bilateral':
      return [`2\\int_{0}^{\\infty} ${eKt(-a)}\\,dt = \\frac{2}{a} = \\frac{2}{${num(a)}} = ${num(2 / a, 3)}`, L('e^(−a|t|) is even: twice the area of the right half.', 'e^(−a|t|) é par: duas vezes a área da metade direita.', 'e^(−a|t|) es par: dos veces el área de la mitad derecha.')];
    case 'ramp':
      return ['\\int_{0}^{\\infty} t\\,dt = \\infty', grows];
    case 'cos':
    case 'sin':
      return [`\\int_{0}^{\\infty} |\\${c.presetKey}(${num(c.w0)}t)|\\,dt = \\infty`, L(`Each half period adds the same area 2/ω₀ = ${num(2 / c.w0)}, forever.`, `Cada meio período soma a mesma área 2/ω₀ = ${num(2 / c.w0)}, para sempre.`, `Cada medio período suma la misma área 2/ω₀ = ${num(2 / c.w0)}, para siempre.`)];
    case 'dampedsin':
    case 'dampedcos': {
      const fn = c.presetKey === 'dampedsin' ? 'sin' : 'cos';
      return stable
        ? [`\\begin{aligned} \\int_{0}^{\\infty} ${eKt(-a)}|\\${fn}(\\cdot)|\\,dt &\\le \\int_{0}^{\\infty} ${eKt(-a)}\\,dt \\\\ &= \\frac{1}{${num(a)}} = ${num(1 / a, 3)} \\end{aligned}`, L(`|${fn}| ≤ 1, so the area is at most that of the envelope.`, `|${fn}| ≤ 1, então a área é no máximo a do envelope.`, `|${fn}| ≤ 1, así que el área es como máximo la de la envolvente.`)]
        : [`\\int_{0}^{\\infty} ${eKt(-a)}|\\${fn}(${num(c.w0)}t)|\\,dt = \\infty`, grows];
    }
    default: {
      if (!stable || !c.residues) return ['\\int_{-\\infty}^{+\\infty} |h(t)|\\,dt = \\infty', L('At least one term does not decay on its side of t = 0.', 'Pelo menos um termo não decai do seu lado de t = 0.', 'Al menos un término no decae en su lado de t = 0.')];
      const parts = c.residues.map((t) => cabs(t.r) / Math.abs(t.p.re));
      const total = parts.reduce((s, v) => s + v, 0);
      return [`\\int |h(t)|\\,dt \\le \\sum_k \\frac{|r_k|}{|\\operatorname{Re}\\{p_k\\}|} = ${num(total, 3)}`, L('Triangle inequality term by term: each |rₖ|e^(Re{pₖ}t) integrates to |rₖ|/|Re{pₖ}| on its side.', 'Desigualdade triangular termo a termo: cada |rₖ|e^(Re{pₖ}t) integra |rₖ|/|Re{pₖ}| do seu lado.', 'Desigualdad triangular término a término: cada |rₖ|e^(Re{pₖ}t) integra |rₖ|/|Re{pₖ}| en su lado.')];
    }
  }
}

// ---- Caderno ----------------------------------------------------------------
const notebook = {
  metric(isEn) {
    const c = calc();
    if (state.step === 1) return { label: isEn ? 'Complex frequency' : tx('Frequência complexa', 'Frecuencia compleja'), latex: 's = \\sigma + j\\omega' };
    if (state.step === 2) return { label: 'ROC', latex: c.latexROC };
    if (state.step === 3) {
      const sc = cutSigma();
      const verdict = c.inROC(sc)
        ? (isEn ? '\\in \\text{ROC}' : '\\in \\text{ROC}')
        : (isEn ? '\\notin \\text{ROC (diverges)}' : '\\notin \\text{ROC (diverge)}');
      return { label: isEn ? 'Cut' : 'Corte', latex: `\\sigma = ${num(sc)} \\; ${verdict}` };
    }
    const txt = STABILITY_TEXT[c.stability][langKey()];
    return { label: isEn ? 'System h(t) = x(t)' : 'Sistema h(t) = x(t)', latex: `\\text{${txt}}` };
  },

  lines(isEn) {
    return laplaceLines(isEn);
  },

  table(container, isEn) {
    const header = document.createElement('div');
    header.className = 'grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
    [isEn ? 'Signal x(t)' : tx('Sinal x(t)', 'Señal x(t)'), 'X(s)', 'ROC'].forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (i === 2) span.className = 'text-right';
      header.appendChild(span);
    });
    container.appendChild(header);

    Object.keys(LAPLACE_PRESETS).forEach((key) => {
      const isCurrent = state.laplacePresetKey === key;
      // A linha do par ativo acompanha os parâmetros atuais; as demais usam os valores padrão
      const spec = LAPLACE_PRESETS[key].params;
      const data = isCurrent ? calc() : calculateLaplaceData(key, spec.a?.def, spec.w0?.def);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `region-row w-full text-left px-2 py-1.5 rounded-lg grid grid-cols-3 items-center gap-2 ui-control ${isCurrent ? 'active font-semibold' : ''}`;
      const cells = [data.latexTime, data.latexX, data.latexROC].map((latex, i) => {
        const span = document.createElement('span');
        span.className = `text-[10px] truncate ${i === 2 ? 'text-right' : ''}`;
        renderMath(span, latex, false);
        return span;
      });
      btn.append(...cells);
      btn.addEventListener('click', () => {
        selectLaplacePreset(key);
        window.dispatchEvent(new CustomEvent('module-preset-changed'));
      });
      container.appendChild(btn);
    });
  }
};


// ---- Editor de polos e zeros --------------------------------------------------
const clone = (c) => ({ poles: c.poles.map((p) => ({ ...p })), zeros: c.zeros.map((p) => ({ ...p })), gain: c.gain, rocIndex: c.rocIndex });
let pendingGalleryRefresh = false;

/** O editor chama isto a cada edição do rascunho; só montagens válidas vão para o palco. */
function onDraftChange(draft, { final, dryRun }, refresh) {
  const result = buildLaplaceCustom(draft);
  const info = { ok: result.ok, error: result.error, regions: result.regions || laplaceRocOptions(draft.poles), rocIndex: result.rocIndex ?? 0 };
  // Montagem inválida: a lista de ROCs continua mostrando a escolha do rascunho
  if (!result.ok) info.rocIndex = Math.max(0, Math.min(info.regions.length - 1, draft.rocIndex ?? info.regions.length - 1));
  if (dryRun || !result.ok) return info;
  const first = state.laplacePresetKey !== 'custom';
  state.laplaceCustom = clone(draft);
  state.laplacePresetKey = 'custom';
  recomputeLaplace();
  if (first) pendingGalleryRefresh = true;
  if (final && pendingGalleryRefresh) {
    // Primeira edição: a galeria inteira é redesenhada para marcar o editor como "em uso"
    pendingGalleryRefresh = false;
    refresh();
  } else {
    // Durante o arrasto só o caderno e a cena são atualizados (redesenhar a galeria soltaria o ponteiro)
    import('../notebook.js').then((m) => m.updateNotebookUI(false));
    import('../stage-3d.js').then((m) => m.updateScene3D());
  }
  return info;
}

// ---- Galeria ----------------------------------------------------------------
function renderGallery(gallery, isEn, refresh) {
  renderPZEditor(gallery, {
    kind: 's', isEn, active: state.laplacePresetKey === 'custom', draft: state.laplaceDraft,
    onChange: (draft, flags) => onDraftChange(draft, flags, refresh)
  });

  Object.entries(LAPLACE_PRESETS).forEach(([key, preset]) => {
    const isActive = state.laplacePresetKey === key;
    const data = isActive ? calc() : calculateLaplaceData(key, preset.params.a?.def, preset.params.w0?.def);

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
    badge.className = 'text-[9px] font-mono-code font-semibold';
    badge.style.color = 'var(--c-conv)';
    badge.textContent = { causal: isEn ? 'causal' : 'causal', anticausal: isEn ? 'anticausal' : 'anticausal', bilateral: isEn ? 'two-sided' : 'bilateral' }[data.causality];
    head.append(title, badge);

    const math = document.createElement('div');
    math.className = 'preset-math text-[10px] pt-0.5 truncate';
    renderMath(math, `${data.latexTime} \\leftrightarrow ${data.latexX}`, false);

    card.append(head, math);
    const choose = () => {
      selectLaplacePreset(key);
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
export const laplaceModule = registerModule({
  id: 'laplace',
  hash: 'laplace',
  i18n: { title: 'modLaplaceTitle', sub: 'modLaplaceSub', stepPrefix: 'stepLaplace', regionsTitle: 'regionsLaplaceTitle' },
  zenLabel: 'X(s)',
  controls: [AUX_SLIDER_ROW],
  layers: [
    {
      id: 'laplaceSurface', default: true,
      label: { pt: 'Superfície |X(s)|', en: 'Surface |X(s)|', es: 'Superficie |X(s)|' },
      hint: { pt: 'Malha 3D do módulo e os mastros dos polos (passos 3 e 4)', en: '3D magnitude mesh and the pole masts (steps 3 and 4)', es: 'Malla 3D del módulo y los mástiles de los polos (pasos 3 y 4)' }
    },
    {
      id: 'laplaceCut', default: true,
      label: { pt: 'Corte em σ (curva e cortina)', en: 'Cut at σ (curve and curtain)', es: 'Corte en σ (curva y cortina)' },
      hint: { pt: '|X(σ + jω)| sobre a reta vertical do slider; no passo 4, o eixo jω', en: '|X(σ + jω)| along the slider line; in step 4, the jω axis', es: '|X(σ + jω)| sobre la recta del slider; en el paso 4, el eje jω' }
    },
    {
      id: 'laplaceRoc', default: true,
      label: { pt: 'Região de convergência (ROC)', en: 'Region of convergence (ROC)', es: 'Región de convergencia (ROC)' },
      hint: { pt: 'Faixa sombreada e bordas tracejadas no plano s', en: 'Shaded strip and dashed edges on the s-plane', es: 'Franja sombreada y bordes discontinuos en el plano s' }
    },
    {
      id: 'laplaceTimeWall', default: true,
      label: { pt: 'Parede do tempo: x(t) e x(t)·e^(−σt)', en: 'Time wall: x(t) and x(t)·e^(−σt)', es: 'Pared del tiempo: x(t) y x(t)·e^(−σt)' },
      hint: { pt: 'O sinal e o sinal ponderado na parede do fundo', en: 'The signal and the weighted signal on the back wall', es: 'La señal y la señal ponderada en la pared del fondo' }
    }
  ],
  hudTargets: [],          // os sinais vêm dos pares notáveis; não há editor livre
  defaultHudTarget: null,
  defaultSliderValue: 0,
  notebookEveryFrames: 6,
  cameraTarget: { x: 0, y: 0.7, z: 3.3 },

  slider() {
    syncAuxSlider(auxSlider(calc()));
    if (state.step === 3) return sigmaSlider();
    return paramSlider(calc()) || sigmaSlider();
  },

  onEnter() {
    recomputeLaplace();
  },

  onStepEnter() {},

  tick(spd) {
    const spec = this.slider();
    // Vai e volta entre os extremos do slider: o polo atravessa o eixo jω nos dois sentidos
    let next = spec.get() + sweepDir * 0.012 * spd * (spec.max - spec.min) / 4;
    if (next >= spec.max) { next = spec.max; sweepDir = -1; }
    if (next <= spec.min) { next = spec.min; sweepDir = 1; }
    spec.set(next);
  },

  renderScene,
  notebook,
  renderGallery
});

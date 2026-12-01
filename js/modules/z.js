// ============================================================================
// MODULES/Z.JS — Transformada Z no plano z
// ----------------------------------------------------------------------------
// Palco: o plano z fica no piso (Re{z} na horizontal, Im{z} na profundidade) e
// |X(z)| é a altura. A ROC é um anel; o círculo unitário faz o papel que o
// eixo jω faz em Laplace. A parede do fundo mostra as hastes de x[n] e de
// x[n]·r^{-n}, o fator de convergência que explica a ROC.
// Passos: 1 definição, 2 polos/zeros/ROC, 3 superfície |X(z)| com corte em
//         |z| = r, 4 corte no círculo unitário (DTFT) e estabilidade.
// Módulo totalmente plugável: cena, caderno e galeria vivem aqui.
// ============================================================================

import { layerOn } from '../layers.js';
import { state } from '../state.js';
import { renderMath } from '../math-engine.js';
import { Z_PRESETS, calculateZData } from '../z-engine.js';
import { registerModule } from './registry.js';
import { AUX_SLIDER_ROW, syncAuxSlider } from './aux-slider.js';
import { renderPZEditor } from './pz-editor.js';
import { buildZCustom, zRocOptions } from '../pz-engine.js';
import { langKey, loc, tx } from '../lang.js';

// ---- Geometria do palco -----------------------------------------------------
const K = 1.5;          // unidades de cena por unidade do plano z
const R_MAX = 2.2;      // o piso mostra |z| ≤ 2.2
const Z_MID = 3.3;      // origem do plano z na profundidade
const Z_WALL = -0.9;    // parede do domínio do tempo (atrás do plano z; a câmera fica em +z)
const WALL_HALF = 4.0;
const MAG_CAP = 4.0;    // |X(z)| é cortado aqui (perto dos polos vai a infinito)
const MAG_SCALE = 0.6;
const N_MIN = -6;       // n ∈ [-6, 10] na parede do fundo
const N_MAX = 10;
const AMP_MAX = 2.4;
const AMP_MIN = -1.4;

// Im{z} positivo se afasta da câmera: visto de cima, o ângulo Ω cresce no sentido anti-horário.
const floorPt = (re, im, y = 0) => ({ x: re * K, y, z: Z_MID - im * K });
const polarPt = (r, omega, y = 0) => floorPt(r * Math.cos(omega), r * Math.sin(omega), y);
const xOfN = (n) => -WALL_HALF + (n - N_MIN) * (2 * WALL_HALF / (N_MAX - N_MIN));
const height = (mag) => Math.min(mag, MAG_CAP) * MAG_SCALE;

const RADIUS = { min: 0.2, max: 2.1 };
let sweepDir = 1;

export function recomputeZ() {
  state.zCalculated = calculateZData(state.zPresetKey, state.zA, state.zW0, state.zCustom);
  state.zPresetKey = state.zCalculated.presetKey;
  // O motor limita os parâmetros à faixa do preset; o estado acompanha.
  if (state.zCalculated.hasParamA) state.zA = state.zCalculated.a;
  if (state.zCalculated.hasParamW0) state.zW0 = state.zCalculated.w0;
  return state.zCalculated;
}

function calc() {
  return state.zCalculated || recomputeZ();
}

export function selectZPreset(key) {
  if (key === 'custom') {
    state.zPresetKey = key;
    recomputeZ();
    return;
  }
  const preset = Z_PRESETS[key];
  if (!preset) return;
  state.zPresetKey = key;
  if (preset.params.a) state.zA = preset.params.a.def;
  if (preset.params.w0) state.zW0 = preset.params.w0.def;
  recomputeZ();
}

/** Raio do corte desenhado: no passo 4 o corte é sempre o círculo unitário (DTFT). */
function cutRadius() {
  return state.step === 4 ? 1 : state.zR;
}

// ---- Formatação -------------------------------------------------------------
const num = (v, d = 2) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return Object.is(r, -0) ? '0' : String(r);
};

function complexLatex(p) {
  const hasRe = Math.abs(p.re) > 5e-3;
  const hasIm = Math.abs(p.im) > 5e-3;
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

const CAUSALITY_TEXT = {
  causal: { pt: 'causal', en: 'causal', es: 'causal' },
  anticausal: { pt: 'anticausal', en: 'anticausal', es: 'anticausal' },
  bilateral: { pt: 'bilateral', en: 'two-sided', es: 'bilateral' },
  finite: { pt: 'finita', en: 'finite', es: 'finita' }
};

// ---- Slider -----------------------------------------------------------------
function radiusSlider() {
  return {
    titleKey: 'sliderZR', ...RADIUS, step: 0.05, keyStep: 0.05,
    get: () => state.zR,
    set: (v) => { state.zR = v; },
    badge: () => `|z| = ${state.zR.toFixed(2)}`
  };
}

function paramSlider(c) {
  if (c.hasParamA) {
    const spec = c.paramSpec.a;
    return {
      titleKey: 'sliderZA', min: spec.min, max: spec.max, step: 0.05, keyStep: 0.05,
      get: () => state.zA,
      set: (v) => { state.zA = v; recomputeZ(); },
      badge: () => `a = ${state.zA.toFixed(2)}`
    };
  }
  if (c.hasParamW0) {
    const spec = c.paramSpec.w0;
    return {
      titleKey: 'sliderZW0', min: spec.min, max: spec.max, step: 0.05, keyStep: 0.05,
      get: () => state.zW0,
      set: (v) => { state.zW0 = v; recomputeZ(); },
      badge: () => `Ω₀ = ${state.zW0.toFixed(2)} rad`
    };
  }
  return null;
}

/** Pares com dois parâmetros (amortecidos): Ω₀ ganha o slider auxiliar. */
function auxSlider(c) {
  if (!(c.hasParamA && c.hasParamW0)) return null;
  const spec = c.paramSpec.w0;
  return {
    key: `z-w0-${c.presetKey}`, titleKey: 'sliderZW0', min: spec.min, max: spec.max, step: 0.05,
    get: () => state.zW0,
    set: (v) => { state.zW0 = v; recomputeZ(); },
    badge: () => `Ω₀ = ${state.zW0.toFixed(2)} rad`
  };
}

// ---- Cena -------------------------------------------------------------------
function circlePts(r, y = 0, segments = 72) {
  const pts = [];
  for (let i = 0; i <= segments; i++) pts.push(polarPt(r, (i / segments) * 2 * Math.PI, y));
  return pts;
}

function renderScene(scene, dt) {
  const frame = scene.begin(dt);
  if (!frame) return;
  const { pal, strokeScale } = frame;
  const c = calc();
  const rc = cutRadius();
  const showSurface = state.step >= 3;
  const cutOk = c.inROC(rc);
  const cutColor = cutOk ? pal.conv : pal.x2;
  // Camadas deste módulo (botão "Camadas"); polos, zeros e eixos ficam sempre visíveis
  const showStems = layerOn('zStems');
  const showRoc = layerOn('zRoc');
  const showUnit = layerOn('zUnitCircle');
  const showMesh = showSurface && layerOn('zSurface');
  const showCut = showSurface && layerOn('zCut');

  // 1. Parede do fundo: domínio do tempo discreto
  if (showStems && layerOn('grid')) {
    scene.polygon([
      { x: -WALL_HALF - 0.3, y: AMP_MIN, z: Z_WALL }, { x: WALL_HALF + 0.3, y: AMP_MIN, z: Z_WALL },
      { x: WALL_HALF + 0.3, y: AMP_MAX, z: Z_WALL }, { x: -WALL_HALF - 0.3, y: AMP_MAX, z: Z_WALL }
    ], pal.wallFill, pal.wallBorder, 1);
    scene.line({ x: -WALL_HALF - 0.3, y: 0, z: Z_WALL }, { x: WALL_HALF + 0.3, y: 0, z: Z_WALL }, pal.gridMain, 1.2 * strokeScale);
    scene.line({ x: xOfN(0), y: AMP_MIN, z: Z_WALL }, { x: xOfN(0), y: AMP_MAX, z: Z_WALL }, pal.gridMain, 1.2 * strokeScale);
  }

  // Hastes; a que estoura a parede é cortada e fica sem a bolinha
  const drawStems = (fn, color, width, radius, dx) => {
    for (let n = N_MIN; n <= N_MAX; n++) {
      const y = fn(n);
      if (!Number.isFinite(y) && !(Math.abs(y) === Infinity)) continue;
      const x = xOfN(n) + dx;
      const base = { x, y: 0, z: Z_WALL };
      if (y > AMP_MAX || y < AMP_MIN) {
        scene.line(base, { x, y: y > 0 ? AMP_MAX : AMP_MIN, z: Z_WALL }, color, width, [3, 3]);
      } else if (Math.abs(y) < 1e-9) {
        scene.dot(base, radius * 0.7, color);
      } else {
        scene.stem(base, { x, y, z: Z_WALL }, color, width, radius);
      }
    }
  };
  if (showStems && showSurface && Math.abs(rc - 1) > 1e-9) {
    // x[n]·r^{-n}: é desta sequência que se tira a DTFT no corte |z| = r
    drawStems((n) => c.fnSeq(n) * rc ** -n, cutColor, 1.5 * strokeScale, 2.6 * strokeScale, 0.13);
  }
  if (showStems) drawStems(c.fnSeq, pal.x1, 2.4 * strokeScale, 3.6 * strokeScale, 0);

  // 2. Piso: plano z com a ROC (anel) sombreada
  const rocLo = Math.max(0, c.roc.min);
  const rocHi = Math.min(R_MAX, c.roc.max);
  if (showRoc && rocHi > rocLo) {
    const ring = circlePts(rocHi);
    // Anel = círculo externo + círculo interno percorrido ao contrário (deixa o furo)
    if (rocLo > 1e-9) ring.push(...circlePts(rocLo).reverse());
    scene.polygon(ring, pal.convFill, null, 0);
  }
  [c.roc.min, c.roc.max].filter((v) => showRoc && Number.isFinite(v) && v > 1e-9 && v <= R_MAX).forEach((edge) => {
    scene.polyline(circlePts(edge), pal.conv, 1.6 * strokeScale, [5, 4]);
  });

  if (layerOn('grid')) {
    for (let r = 0.5; r <= R_MAX + 1e-9; r += 0.5) {
      if (Math.abs(r - 1) < 1e-9) continue;
      scene.polyline(circlePts(r), pal.gridSub, 0.8);
    }
    scene.polyline(circlePts(R_MAX), pal.gridSub, 0.8);
    for (let k = 0; k < 12; k++) {
      if (k % 3 === 0) continue; // os eixos são desenhados à parte
      scene.line(floorPt(0, 0), polarPt(R_MAX, (k / 12) * 2 * Math.PI), pal.gridSub, 0.8);
    }
  }
  // Eixos Re e Im
  scene.line(floorPt(-R_MAX, 0), floorPt(R_MAX, 0), pal.axis, 1.6 * strokeScale);
  scene.line(floorPt(0, -R_MAX), floorPt(0, R_MAX), pal.axis, 1.6 * strokeScale);
  // Círculo unitário: a "fronteira" da estabilidade
  if (showUnit) scene.polyline(circlePts(1), pal.axis, 2.0 * strokeScale);

  // 3. Superfície |X(z)| em malha polar
  if (showMesh) {
    scene.alpha = 0.5;
    for (let k = 0; k < 24; k++) {
      const omega = (k / 24) * 2 * Math.PI;
      const pts = [];
      for (let i = 1; i <= 22; i++) {
        const r = (i / 22) * R_MAX;
        pts.push(polarPt(r, omega, height(c.magPolar(r, omega))));
      }
      scene.polyline(pts, pal.gridMain, 1.0 * strokeScale);
    }
    for (let r = 0.2; r <= R_MAX + 1e-9; r += 0.2) {
      const pts = [];
      for (let i = 0; i <= 72; i++) {
        const omega = (i / 72) * 2 * Math.PI;
        pts.push(polarPt(r, omega, height(c.magPolar(r, omega))));
      }
      // Dentro da ROC a soma converge: esses anéis ganham a cor de destaque
      scene.polyline(pts, c.inROC(r) ? pal.conv : pal.gridMain, (c.inROC(r) ? 1.3 : 1.0) * strokeScale);
    }
    scene.alpha = 1.0;
  }

  // 4. Corte em |z| = r: a curva |X(r·e^{jΩ})| enrolada no cilindro e a sua "cortina"
  if (showCut) {
    const M = 180;
    const cutPts = [];
    for (let i = 0; i <= M; i++) {
      const omega = -Math.PI + (i / M) * 2 * Math.PI;
      cutPts.push(polarPt(rc, omega, height(c.magPolar(rc, omega))));
    }
    scene.alpha = 0.28;
    for (let i = 0; i < M; i += 3) {
      scene.line({ ...cutPts[i], y: 0 }, cutPts[i], cutColor, 1.0 * strokeScale);
    }
    scene.alpha = 1.0;
    scene.polyline(circlePts(rc), cutColor, 1.8 * strokeScale);
    scene.polyline(cutPts, cutColor, 3.0 * strokeScale, cutOk ? [] : [6, 4]);
  }

  // 5. Polos (×) e zeros (○)
  c.zeros.forEach((z) => {
    scene.ring(floorPt(z.re, z.im), 6.5 * strokeScale, pal.x1, 2.4 * strokeScale);
  });
  c.poles.forEach((p) => {
    if (Math.hypot(p.re, p.im) > R_MAX) return;
    const base = floorPt(p.re, p.im);
    if (showMesh) scene.line(base, { ...base, y: MAG_CAP * MAG_SCALE }, pal.x2, 1.4 * strokeScale, [3, 3]);
    scene.cross(base, 6.5 * strokeScale, pal.x2, 2.8 * strokeScale);
  });

  scene.end();

  // 6. Rótulos e leitura
  const rocMid = (rocLo + rocHi) / 2;
  const rocLabel = polarPt(rocMid, -Math.PI / 2, 0.05); // na frente, perto da câmera
  const unitLabel = polarPt(1, -Math.PI / 4, 0.05);
  const cutLabel = polarPt(rc, Math.PI, height(c.magPolar(rc, Math.PI)) + 0.35);
  const onUnit = Math.abs(rc - 1) < 1e-9;
  scene.labels([
    { slot: 'lbl-tau', latex: '\\operatorname{Re}\\{z\\}', ...floorPt(R_MAX + 0.15, 0, -0.15) },
    { slot: 'lbl-t', latex: '\\operatorname{Im}\\{z\\}', ...floorPt(0, R_MAX + 0.1, -0.15) },
    { slot: 'lbl-z', latex: '|X(z)|', ...floorPt(-R_MAX, 0, 2.0), visible: showMesh },
    { slot: 'lbl-x1', latex: `x[n] = ${c.latexTime}`, x: xOfN(7), y: 2.0, z: Z_WALL, visible: showStems },
    { slot: 'lbl-x2', latex: `x[n]\\,${num(rc)}^{-n}`, x: xOfN(-3.5), y: 1.5, z: Z_WALL, visible: showStems && showSurface && !onUnit },
    { slot: 'lbl-conv', latex: '\\text{ROC}', ...rocLabel, visible: showRoc && rocHi > rocLo },
    { slot: 'lbl-b1', latex: onUnit ? 'z = e^{j\\Omega}' : `|z| = ${num(rc)}`, ...cutLabel, visible: showCut },
    { slot: 'lbl-b2', latex: '|z| = 1', ...unitLabel, visible: showUnit && !(showCut && Math.abs(rc - 1) < 0.15) }
  ]);
  scene.livePill(`X(z) = ${c.latexX} \\quad \\text{ROC: } ${c.latexROC}`);
}

// ---- Caderno: peças da derivação -----------------------------------------------
// O caderno escreve, em cada passo, a conta inteira: definição → manipulações
// (uma por linha, com uma nota curta dizendo o que foi feito) → os valores atuais
// dos sliders substituídos e a aritmética. As linhas são numeradas no fim.

const SMALL = 5e-3; // abaixo disto um coeficiente é tratado como zero na escrita

/** Número entre parênteses quando negativo, para substituir dentro de uma fórmula. */
const pv = (v, d = 2) => (v < 0 && num(v, d) !== '0' ? `(${num(v, d)})` : num(v, d));

/** "z - a" com o sinal certo: a=0.8 → "z - 0.8", a=-0.5 → "z + 0.5", a=0 → "z". */
const zMinus = (a, v = 'z') => (Math.abs(a) < SMALL ? v : `${v} ${a > 0 ? '-' : '+'} ${num(Math.abs(a))}`);

/** Termo com sinal de um polinômio: tm(1, 'z') → " + z", tm(-2.5) → " - 2.5". */
function tm(coef, tail = '') {
  if (Math.abs(coef) < SMALL) return '';
  const mag = Math.abs(coef);
  const body = tail && Math.abs(mag - 1) < SMALL ? tail : `${num(mag)}${tail}`;
  return ` ${coef < 0 ? '-' : '+'} ${body}`;
}

const valTex = (v, d = 3) => (Number.isFinite(v) ? num(v, d) : '\\infty');
const OK = '\\;\\checkmark';
const NO = '\\;\\boldsymbol{\\times}';
const cabs = (z) => Math.hypot(z.re, z.im);
const cplx = (re, im) => complexLatex({ re: Math.abs(re) < SMALL ? 0 : re, im: Math.abs(im) < SMALL ? 0 : im }).replace(/^- j/, '-j');

/** Polos (ou zeros) agrupados: par conjugado vira uma entrada com im > 0; repetidos ganham multiplicidade. */
function pointGroups(points) {
  const groups = [];
  points.forEach((p) => {
    const im = Math.abs(p.im);
    const g = groups.find((it) => Math.abs(it.re - p.re) < 1e-6 && Math.abs(it.im - im) < 1e-6);
    if (g) g.count += 1;
    else groups.push({ re: p.re, im, count: 1 });
  });
  return groups.map((g) => ({ ...g, conj: g.im > SMALL, mult: g.im > SMALL ? Math.max(1, g.count / 2) : g.count, mag: Math.hypot(g.re, g.im) }));
}

/** "0.56 ± j0.57", "± j2" ou "-1" */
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
function factoredLatex(c, v = 'z') {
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

/** Lado de um polo em relação à ROC: dentro do anel interno → termo causal; fora → anticausal. */
const poleSide = (c, mag) => (mag <= c.roc.min + 2e-3 ? 'causal' : 'anti');

/** Raio a dos pares senoidais (1 nos não amortecidos). */
const rhoOf = (c) => (c.presetKey === 'dampedcos' || c.presetKey === 'dampedsin' ? c.a : 1);
const isSinusoid = (c) => ['cos', 'sin', 'dampedcos', 'dampedsin'].includes(c.presetKey);

function paramsTex(c) {
  const parts = [];
  if (c.hasParamA) parts.push(`a = ${num(c.a)}`);
  if (c.hasParamW0) parts.push(`\\Omega_0 = ${num(c.w0)}`);
  return parts.join(',\\;\\; ');
}

/** Derivação simbólica de X(z) pela definição, uma manipulação por linha. */
function deriveZ(c, L, T) {
  const geo = [T.geometric, '\\sum_{n=0}^{\\infty} q^n = \\frac{1}{1 - q},\\;\\; |q| < 1', L('Partial sum (1 − q^(N+1))/(1 − q); q^(N+1) → 0 only when |q| < 1.', 'Soma parcial (1 − q^(N+1))/(1 − q); q^(N+1) → 0 só quando |q| < 1.', 'Suma parcial (1 − q^(N+1))/(1 − q); q^(N+1) → 0 solo cuando |q| < 1.')];
  const limitsU = L('u[n] = 0 for n < 0 and u[n] = 1 for n ≥ 0 (in discrete time u[0] = 1).', 'u[n] = 0 para n < 0 e u[n] = 1 para n ≥ 0 (no tempo discreto u[0] = 1).', 'u[n] = 0 para n < 0 y u[n] = 1 para n ≥ 0 (en tiempo discreto u[0] = 1).');
  const timesZ = L('Multiply numerator and denominator by z.', 'Multiplicamos numerador e denominador por z.', 'Multiplicamos numerador y denominador por z.');
  switch (c.presetKey) {
    case 'delta':
      return [
        [T.subst, 'X(z) = \\sum_{n=-\\infty}^{+\\infty} \\delta[n]\\,z^{-n}', L('Put x[n] = δ[n] into the definition.', 'Colocamos x[n] = δ[n] na definição.', 'Ponemos x[n] = δ[n] en la definición.')],
        [L('Sifting', 'Peneiramento', 'Selección'), '= \\delta[0]\\,z^{-0} = 1', L('δ[n] is zero except at n = 0, so a single term of the sum survives.', 'δ[n] é zero fora de n = 0, então sobra um único termo da soma.', 'δ[n] es cero fuera de n = 0, así que queda un único término de la suma.')],
        [T.converge, '|X(z)| = 1 < \\infty \\;\\;\\forall\\, z', L('One finite term: the sum converges for every z, including z = 0 and z → ∞.', 'Um termo finito: a soma converge para todo z, inclusive z = 0 e z → ∞.', 'Un término finito: la suma converge para todo z, incluso z = 0 y z → ∞.')]
      ];
    case 'step':
      return [
        [T.subst, 'X(z) = \\sum_{n=-\\infty}^{+\\infty} u[n]\\,z^{-n}', L('Put x[n] = u[n] into the definition.', 'Colocamos x[n] = u[n] na definição.', 'Ponemos x[n] = u[n] en la definición.')],
        [T.limits, '= \\sum_{n=0}^{\\infty} z^{-n} = \\sum_{n=0}^{\\infty} (z^{-1})^n', L('u[n] starts the sum at n = 0; z^(−n) = (z^(−1))^n is a geometric series with ratio q = z^(−1).', 'u[n] faz a soma começar em n = 0; z^(−n) = (z^(−1))^n é uma série geométrica de razão q = z^(−1).', 'u[n] hace que la suma empiece en n = 0; z^(−n) = (z^(−1))^n es una serie geométrica de razón q = z^(−1).')],
        geo,
        [T.converge, '|z^{-1}| < 1 \\iff |z| > 1', L('The ratio must have modulus below 1: outside the unit circle.', 'A razão precisa ter módulo menor que 1: fora do círculo unitário.', 'La razón debe tener módulo menor que 1: fuera del círculo unitario.')],
        [T.closed, 'X(z) = \\frac{1}{1 - z^{-1}} = \\frac{z}{z - 1}', timesZ]
      ];
    case 'exp': {
      const rows = [
        [T.subst, 'X(z) = \\sum_{n=-\\infty}^{+\\infty} a^n u[n]\\,z^{-n}', L('Put x[n] = aⁿu[n] into the definition.', 'Colocamos x[n] = aⁿu[n] na definição.', 'Ponemos x[n] = aⁿu[n] en la definición.')],
        [T.limits, '= \\sum_{n=0}^{\\infty} a^n z^{-n}', limitsU],
        [T.combine, '= \\sum_{n=0}^{\\infty} \\left(a\\,z^{-1}\\right)^n', L('Same exponent n: aⁿz^(−n) = (a·z^(−1))ⁿ, a geometric series with ratio q = a·z^(−1).', 'Mesmo expoente n: aⁿz^(−n) = (a·z^(−1))ⁿ, série geométrica de razão q = a·z^(−1).', 'Mismo exponente n: aⁿz^(−n) = (a·z^(−1))ⁿ, serie geométrica de razón q = a·z^(−1).')],
        geo,
        [T.converge, '|a\\,z^{-1}| < 1 \\iff |z| > |a|', L('|a·z^(−1)| = |a|/|z| < 1: outside the circle of radius |a|.', '|a·z^(−1)| = |a|/|z| < 1: fora do círculo de raio |a|.', '|a·z^(−1)| = |a|/|z| < 1: fuera del círculo de radio |a|.')],
        [T.closed, 'X(z) = \\frac{1}{1 - a\\,z^{-1}} = \\frac{z}{z - a}', timesZ]
      ];
      if (c.poles.length === 0) {
        rows.push([L('Special case a = 0', 'Caso especial a = 0', 'Caso especial a = 0'), '0^n u[n] = \\delta[n] \\;\\longleftrightarrow\\; \\frac{z}{z} = 1', L('With 0⁰ = 1 only the sample n = 0 remains; the pole and the zero at the origin cancel.', 'Com 0⁰ = 1 sobra só a amostra n = 0; o polo e o zero na origem se cancelam.', 'Con 0⁰ = 1 solo queda la muestra n = 0; el polo y el cero en el origen se cancelan.')]);
      }
      return rows;
    }
    case 'anticausal':
      return [
        [T.subst, 'X(z) = -\\sum_{n=-\\infty}^{-1} a^n z^{-n}', L('u[−n−1] = 1 only for n ≤ −1, so the sum stops at n = −1.', 'u[−n−1] = 1 só para n ≤ −1, então a soma para em n = −1.', 'u[−n−1] = 1 solo para n ≤ −1, así que la suma termina en n = −1.')],
        [L('Change of index m = −n', 'Troca de índice m = −n', 'Cambio de índice m = −n'), '= -\\sum_{m=1}^{\\infty} a^{-m} z^{m} = -\\sum_{m=1}^{\\infty} \\left(\\tfrac{z}{a}\\right)^m', L('n from −∞ to −1 becomes m from 1 to ∞; a^(−m)z^m = (z/a)^m.', 'n de −∞ a −1 vira m de 1 a ∞; a^(−m)z^m = (z/a)^m.', 'n de −∞ a −1 pasa a m de 1 a ∞; a^(−m)z^m = (z/a)^m.')],
        [T.geometric, '\\sum_{m=1}^{\\infty} q^m = \\frac{q}{1 - q},\\;\\; |q| < 1', L('Geometric series starting at m = 1: the first term is q.', 'Série geométrica começando em m = 1: o primeiro termo é q.', 'Serie geométrica que empieza en m = 1: el primer término es q.')],
        [T.converge, '\\left|\\tfrac{z}{a}\\right| < 1 \\iff |z| < |a|', L('Now the ratio grows with |z|: the sum converges INSIDE the circle of radius |a|.', 'Agora a razão cresce com |z|: a soma converge DENTRO do círculo de raio |a|.', 'Ahora la razón crece con |z|: la suma converge DENTRO del círculo de radio |a|.')],
        [T.closed, 'X(z) = -\\frac{z/a}{1 - z/a} = \\frac{-z}{a - z} = \\frac{z}{z - a}', L('Multiply numerator and denominator by a, then by −1.', 'Multiplicamos numerador e denominador por a e depois por −1.', 'Multiplicamos numerador y denominador por a y luego por −1.')],
        [L('Same X(z), other ROC', 'Mesma X(z), outra ROC', 'Misma X(z), otra ROC'), '\\frac{z}{z-a}:\\;\\; |z| > |a| \\text{ vs. } |z| < |a|', L('Identical to the causal exponential except for the ROC: the ROC is what tells the two sequences apart.', 'Igual à exponencial causal, exceto pela ROC: é a ROC que distingue as duas sequências.', 'Igual a la exponencial causal, salvo por la ROC: es la ROC la que distingue las dos secuencias.')]
      ];
    case 'bilateral':
      return [
        [L('Split at n = 0', 'Separando em n = 0', 'Separando en n = 0'), '\\begin{aligned} X(z) &= \\sum_{n=0}^{\\infty} a^{n} z^{-n} \\\\ &\\quad + \\sum_{n=-\\infty}^{-1} a^{-n} z^{-n} \\end{aligned}', L('|n| = n for n ≥ 0 and |n| = −n for n < 0.', '|n| = n para n ≥ 0 e |n| = −n para n < 0.', '|n| = n para n ≥ 0 y |n| = −n para n < 0.')],
        [L('Right part (n ≥ 0)', 'Parte direita (n ≥ 0)', 'Parte derecha (n ≥ 0)'), '\\sum_{n=0}^{\\infty} (a z^{-1})^n = \\frac{z}{z - a},\\;\\; |z| > a', L('The causal exponential: ratio a·z^(−1).', 'A exponencial causal: razão a·z^(−1).', 'La exponencial causal: razón a·z^(−1).')],
        [L('Left part (n < 0), m = −n', 'Parte esquerda (n < 0), m = −n', 'Parte izquierda (n < 0), m = −n'), '\\sum_{m=1}^{\\infty} (a z)^m = \\frac{az}{1 - az},\\;\\; |z| < \\tfrac{1}{a}', L('a^(−n)z^(−n) = (az)^m; geometric series from m = 1 with ratio az.', 'a^(−n)z^(−n) = (az)^m; série geométrica a partir de m = 1 com razão az.', 'a^(−n)z^(−n) = (az)^m; serie geométrica desde m = 1 con razón az.')],
        [L('Rewrite the left part', 'Reescrevendo a parte esquerda', 'Reescribiendo la parte izquierda'), '\\frac{az}{1 - az} = \\frac{-z}{z - 1/a}', L('Divide numerator and denominator by −a.', 'Dividimos numerador e denominador por −a.', 'Dividimos numerador y denominador por −a.')],
        [T.sum, 'X(z) = \\frac{z}{z - a} - \\frac{z}{z - 1/a}', L('Both parts must converge at once: a < |z| < 1/a, a ring that exists only because a < 1.', 'As duas partes precisam convergir juntas: a < |z| < 1/a, um anel que só existe porque a < 1.', 'Las dos partes deben converger a la vez: a < |z| < 1/a, un anillo que solo existe porque a < 1.')],
        [T.common, '= \\frac{z\\left[(z - 1/a) - (z - a)\\right]}{(z - a)(z - 1/a)}', L('Common denominator (z − a)(z − 1/a).', 'Denominador comum (z − a)(z − 1/a).', 'Denominador común (z − a)(z − 1/a).')],
        [T.simplify, 'X(z) = \\frac{(a - 1/a)\\,z}{(z - a)(z - 1/a)}', L('In the bracket the z cancel, leaving a − 1/a.', 'No colchete os z se cancelam e sobra a − 1/a.', 'En el corchete las z se cancelan y queda a − 1/a.')]
      ];
    case 'ramp':
      return [
        [T.subst, 'X(z) = \\sum_{n=0}^{\\infty} n\\,z^{-n} = \\sum_{n=0}^{\\infty} n\\,w^{n},\\;\\; w = z^{-1}', L('u[n] starts the sum at 0; call w = z^(−1) to see a known series.', 'u[n] faz a soma começar em 0; chamamos w = z^(−1) para ver uma série conhecida.', 'u[n] hace que la suma empiece en 0; llamamos w = z^(−1) para ver una serie conocida.')],
        [L('Differentiate the geometric series', 'Derivando a série geométrica', 'Derivando la serie geométrica'), '\\begin{aligned} \\sum_{n=0}^{\\infty} w^n &= \\frac{1}{1 - w} \\\\ \\sum_{n=0}^{\\infty} n\\,w^{n-1} &= \\frac{1}{(1 - w)^2} \\end{aligned}', L('Differentiate both sides with respect to w, valid for |w| < 1.', 'Derivamos os dois lados em relação a w, o que vale para |w| < 1.', 'Derivamos ambos lados respecto de w, válido para |w| < 1.')],
        [L('Multiply by w', 'Multiplicando por w', 'Multiplicando por w'), '\\sum_{n=0}^{\\infty} n\\,w^{n} = \\frac{w}{(1 - w)^2}', L('wⁿ⁻¹·w = wⁿ: exactly our sum.', 'wⁿ⁻¹·w = wⁿ: exatamente a nossa soma.', 'wⁿ⁻¹·w = wⁿ: exactamente nuestra suma.')],
        [T.converge, '|w| = |z^{-1}| < 1 \\iff |z| > 1', L('Same condition as the step.', 'Mesma condição do degrau.', 'Misma condición que el escalón.')],
        [T.closed, 'X(z) = \\frac{z^{-1}}{(1 - z^{-1})^2} = \\frac{z}{(z - 1)^2}', L('Multiply numerator and denominator by z².', 'Multiplicamos numerador e denominador por z².', 'Multiplicamos numerador y denominador por z².')],
        [L('Check by a property', 'Conferindo por propriedade', 'Comprobando por propiedad'), '\\mathcal{Z}\\{n\\,x[n]\\} = -z\\tfrac{d}{dz}X(z) = -z\\cdot\\frac{-1}{(z - 1)^2}', L('Differentiation in z applied to the step, d/dz[z/(z − 1)] = −1/(z − 1)².', 'Derivação em z aplicada ao degrau, d/dz[z/(z − 1)] = −1/(z − 1)².', 'Derivación en z aplicada al escalón, d/dz[z/(z − 1)] = −1/(z − 1)².')]
      ];
    case 'cos':
    case 'sin':
    case 'dampedcos':
    case 'dampedsin': {
      const damped = c.presetKey.startsWith('damped');
      const isCos = c.presetKey.endsWith('cos');
      const A = damped ? 'a' : '';
      const env = damped ? 'a^n' : '';
      const fn = isCos ? '\\cos' : '\\sin';
      const k = isCos ? '\\tfrac{1}{2}' : '\\tfrac{1}{2j}';
      const op = isCos ? '+' : '-';
      const R = damped ? 'a' : '1';
      return [
        [T.euler, `\\begin{aligned} ${env}${fn}(\\Omega_0 n) &= ${k}\\big[(${A}e^{j\\Omega_0})^n \\\\ &\\qquad ${op} (${A}e^{-j\\Omega_0})^n\\big] \\end{aligned}`, L(`Euler: two geometric sequences pⁿ and (p*)ⁿ with p = ${damped ? 'a·' : ''}e^(jΩ₀).`, `Euler: duas sequências geométricas pⁿ e (p*)ⁿ com p = ${damped ? 'a·' : ''}e^(jΩ₀).`, `Euler: dos secuencias geométricas pⁿ y (p*)ⁿ con p = ${damped ? 'a·' : ''}e^(jΩ₀).`)],
        [L('Each geometric series', 'Cada série geométrica', 'Cada serie geométrica'), `\\sum_{n=0}^{\\infty} (p\\,z^{-1})^n = \\frac{z}{z - p},\\;\\; |z| > ${R}`, L(`Same as the causal exponential with a = p; |p| = ${R}, so both need |z| > ${R}.`, `Igual à exponencial causal com a = p; |p| = ${R}, então as duas exigem |z| > ${R}.`, `Igual que la exponencial causal con a = p; |p| = ${R}, así que ambas exigen |z| > ${R}.`)],
        [T.sum, `X(z) = ${k}\\left(\\frac{z}{z - p} ${op} \\frac{z}{z - p^{*}}\\right)`, L('Put the two results back together (u[n] made both sums start at 0).', 'Juntamos os dois resultados (u[n] fez as duas somas começarem em 0).', 'Juntamos los dos resultados (u[n] hizo que ambas sumas empiecen en 0).')],
        [L('Sum and product of the poles', 'Soma e produto dos polos', 'Suma y producto de los polos'), `p + p^{*} = 2${A}\\cos\\Omega_0,\\quad p\\,p^{*} = ${damped ? 'a^2' : '1'}`, L('Conjugates: the imaginary parts cancel in the sum and |p|² is the product.', 'Conjugados: as partes imaginárias se cancelam na soma e o produto é |p|².', 'Conjugados: las partes imaginarias se cancelan en la suma y el producto es |p|².')],
        [T.common, `(z - p)(z - p^{*}) = z^2 - 2${A}\\cos\\Omega_0\\,z + ${damped ? 'a^2' : '1'}`, L('Expand: z² − (p + p*)z + pp*.', 'Expandindo: z² − (p + p*)z + pp*.', 'Expandiendo: z² − (p + p*)z + pp*.')],
        [L('Numerator', 'Numerador', 'Numerador'), isCos
          ? `\\tfrac{1}{2}z\\left[(z - p^{*}) + (z - p)\\right] = z(z - ${A}\\cos\\Omega_0)`
          : `\\tfrac{1}{2j}z\\left[(z - p^{*}) - (z - p)\\right] = ${A}\\sin\\Omega_0\\,z`,
        isCos
          ? L(`2z − (p + p*) = 2z − 2${damped ? 'a·' : ''}cos Ω₀, and the 2 cancels the ½.`, `2z − (p + p*) = 2z − 2${damped ? 'a·' : ''}cos Ω₀, e o 2 cancela o ½.`, `2z − (p + p*) = 2z − 2${damped ? 'a·' : ''}cos Ω₀, y el 2 cancela el ½.`)
          : L(`p − p* = 2j·Im{p} = 2j·${damped ? 'a·' : ''}sin Ω₀, and the 2j cancels.`, `p − p* = 2j·Im{p} = 2j·${damped ? 'a·' : ''}sin Ω₀, e o 2j se cancela.`, `p − p* = 2j·Im{p} = 2j·${damped ? 'a·' : ''}sin Ω₀, y el 2j se cancela.`)],
        [T.closed, isCos
          ? `X(z) = \\frac{z(z - ${A}\\cos\\Omega_0)}{z^2 - 2${A}\\cos\\Omega_0\\,z + ${damped ? 'a^2' : '1'}}`
          : `X(z) = \\frac{${A}\\sin\\Omega_0\\,z}{z^2 - 2${A}\\cos\\Omega_0\\,z + ${damped ? 'a^2' : '1'}}`,
        L(`ROC |z| > ${R}: outside the circle that holds both poles.`, `ROC |z| > ${R}: fora do círculo que contém os dois polos.`, `ROC |z| > ${R}: fuera del círculo que contiene los dos polos.`)]
      ];
    }
    default:
      return [];
  }
}

/** Derivação genérica da sequência montada pelo aluno (frações parciais de X(z)/z). */
function deriveZCustom(c, L, T) {
  const inner = L('inside', 'dentro', 'dentro');
  const outer = L('outside', 'fora', 'fuera');
  const rows = [
    [L('Pole inside the ROC hole', 'Polo dentro do furo da ROC', 'Polo dentro del hueco de la ROC'), 'p^n u[n] \\;\\longleftrightarrow\\; \\frac{z}{z - p},\\;\\; |z| > |p|', L('The causal exponential with a = p.', 'A exponencial causal com a = p.', 'La exponencial causal con a = p.')],
    [L('Pole outside the ROC', 'Polo fora da ROC', 'Polo fuera de la ROC'), '-p^n u[-n-1] \\;\\longleftrightarrow\\; \\frac{z}{z - p},\\;\\; |z| < |p|', L('The anticausal exponential: same fraction, opposite side of the circle |z| = |p|.', 'A exponencial anticausal: mesma fração, lado oposto do círculo |z| = |p|.', 'La exponencial anticausal: misma fracción, lado opuesto del círculo |z| = |p|.')]
  ];
  if (c.poles.length === 0) {
    rows.push([L('Polynomial in z', 'Polinômio em z', 'Polinomio en z'), 'X(z) = K\\prod_i (z - z_i) = \\sum_n x[n]\\,z^{-n}', L('Without poles X(z) is a polynomial: the coefficient of z^(−n) is the sample x[n] (positive powers of z are samples at n < 0).', 'Sem polos X(z) é um polinômio: o coeficiente de z^(−n) é a amostra x[n] (potências positivas de z são amostras em n < 0).', 'Sin polos X(z) es un polinomio: el coeficiente de z^(−n) es la muestra x[n] (potencias positivas de z son muestras en n < 0).')]);
  } else if (c.residues) {
    rows.push(
      [T.partial, '\\frac{X(z)}{z} = \\frac{c_0}{z} + \\sum_k \\frac{c_k}{z - p_k}', L('Divide by z first: then each fraction comes back as z/(z − pₖ), which is a table pair.', 'Dividimos por z primeiro: assim cada fração volta como z/(z − pₖ), que é par de tabela.', 'Dividimos por z primero: así cada fracción vuelve como z/(z − pₖ), que es par de tabla.')],
      [L('Term by term', 'Termo a termo', 'Término a término'), `\\begin{aligned} x[n] &= c_0\\,\\delta[n] + \\sum_{|p_k|\\,\\text{${inner}}} c_k\\,p_k^n u[n] \\\\ &\\quad - \\sum_{|p_k|\\,\\text{${outer}}} c_k\\,p_k^n u[-n-1] \\end{aligned}`, L('The ROC decides, pole by pole, which of the two pairs to use; the constant c₀ is the transform of c₀δ[n].', 'A ROC decide, polo a polo, qual dos dois pares usar; a constante c₀ é a transformada de c₀δ[n].', 'La ROC decide, polo a polo, cuál de los dos pares usar; la constante c₀ es la transformada de c₀δ[n].')],
      [L('Conjugate poles', 'Polos conjugados', 'Polos conjugados'), 'c\\,p^n + c^{*}(p^{*})^n = 2|c|\\,|p|^n\\cos(n\\angle p + \\angle c)', L('Conjugate poles have conjugate coefficients: their terms add up to a real cosine.', 'Polos conjugados têm coeficientes conjugados: os termos somam um cosseno real.', 'Polos conjugados tienen coeficientes conjugados: los términos suman un coseno real.')]
    );
  } else {
    rows.push([L('Inversion integral', 'Integral de inversão', 'Integral de inversión'), 'x[n] = \\frac{1}{2\\pi j}\\oint_{|z| = r_0} X(z)\\,z^{n-1}\\,dz', L('Here X(z)/z has a pole at the origin or more zeros than poles, so the samples are computed numerically on a circle inside the ROC.', 'Aqui X(z)/z tem polo na origem ou mais zeros que polos, então as amostras são calculadas numericamente num círculo dentro da ROC.', 'Aquí X(z)/z tiene un polo en el origen o más ceros que polos, así que las muestras se calculan numéricamente en un círculo dentro de la ROC.')]);
  }
  return rows;
}

/** Condição de convergência da derivação, com o valor atual de a. */
function rocConditionZ(c, L) {
  const { a } = c;
  switch (c.presetKey) {
    case 'delta':
      return ['\\text{ROC} = \\text{' + L('whole z-plane', 'todo o plano z', 'todo el plano z') + '}', L('A single sample at n = 0 never diverges.', 'Uma única amostra em n = 0 nunca diverge.', 'Una única muestra en n = 0 nunca diverge.')];
    case 'step':
    case 'ramp':
    case 'cos':
    case 'sin':
      return ['|z^{-1}| < 1 \\implies |z| > 1', L('The ratio of the geometric series must be smaller than 1 in modulus.', 'A razão da série geométrica precisa ter módulo menor que 1.', 'La razón de la serie geométrica debe tener módulo menor que 1.')];
    case 'exp':
      if (c.poles.length === 0) return ['a = 0 \\implies \\text{ROC} = \\forall\\, z', L('Only δ[n] is left: no pole, so no restriction.', 'Sobra só δ[n]: sem polo, sem restrição.', 'Solo queda δ[n]: sin polo, sin restricción.')];
      return [`|a\\,z^{-1}| < 1 \\implies |z| > |a| = ${num(Math.abs(a))}`, L('Outside the circle through the pole.', 'Fora do círculo que passa pelo polo.', 'Fuera del círculo que pasa por el polo.')];
    case 'anticausal':
      return [`\\left|\\tfrac{z}{a}\\right| < 1 \\implies |z| < |a| = ${num(Math.abs(a))}`, L('Inside the circle through the pole.', 'Dentro do círculo que passa pelo polo.', 'Dentro del círculo que pasa por el polo.')];
    case 'bilateral':
      return [`a < |z| < \\tfrac{1}{a} \\implies ${num(a)} < |z| < ${num(1 / a)}`, L(`1/a = 1/${num(a)} = ${num(1 / a)}: the ring between the two poles.`, `1/a = 1/${num(a)} = ${num(1 / a)}: o anel entre os dois polos.`, `1/a = 1/${num(a)} = ${num(1 / a)}: el anillo entre los dos polos.`)];
    case 'dampedcos':
    case 'dampedsin':
      return [`|a\\,e^{\\pm j\\Omega_0}z^{-1}| < 1 \\implies |z| > a = ${num(a)}`, L('|e^(±jΩ₀)| = 1, so only the radius a matters.', '|e^(±jΩ₀)| = 1, então só o raio a importa.', '|e^(±jΩ₀)| = 1, así que solo importa el radio a.')];
    default:
      return null;
  }
}

/** Raízes do denominador (polos) e do numerador (zeros), com a conta. */
function rootsZ(c, L) {
  const { a, w0 } = c;
  const zeroAt0 = ['z = 0', L('The factor z in the numerator puts a zero at the origin.', 'O fator z do numerador põe um zero na origem.', 'El factor z del numerador pone un cero en el origen.')];
  switch (c.presetKey) {
    case 'delta':
      return { poles: ['D(z) = 1', L('X(z) = 1 has no poles and no zeros.', 'X(z) = 1 não tem polos nem zeros.', 'X(z) = 1 no tiene polos ni ceros.')], zeros: null };
    case 'step':
      return { poles: ['z - 1 = 0 \\implies p = 1', L('The pole sits on the unit circle.', 'O polo fica sobre o círculo unitário.', 'El polo queda sobre el círculo unitario.')], zeros: zeroAt0 };
    case 'exp':
      if (c.poles.length === 0) return null;
      return { poles: [`z - a = 0 \\implies p = a = ${num(a)}`, L('One real pole at z = a.', 'Um polo real em z = a.', 'Un polo real en z = a.')], zeros: zeroAt0 };
    case 'anticausal':
      return { poles: [`z - a = 0 \\implies p = a = ${num(a)}`, L('One real pole at z = a.', 'Um polo real em z = a.', 'Un polo real en z = a.')], zeros: zeroAt0 };
    case 'bilateral':
      return { poles: [`(z - a)(z - \\tfrac{1}{a}) = 0 \\implies p = ${num(a)},\\; ${num(1 / a)}`, L('One pole inside and one outside the unit circle; the ROC is the ring between them.', 'Um polo dentro e outro fora do círculo unitário; a ROC é o anel entre eles.', 'Un polo dentro y otro fuera del círculo unitario; la ROC es el anillo entre ellos.')], zeros: zeroAt0 };
    case 'ramp':
      return { poles: ['(z - 1)^2 = 0 \\implies p = 1\\;(\\times 2)', L('A double pole on the unit circle.', 'Um polo duplo sobre o círculo unitário.', 'Un polo doble sobre el círculo unitario.')], zeros: zeroAt0 };
    case 'cos':
    case 'sin':
    case 'dampedcos':
    case 'dampedsin': {
      const r = rhoOf(c);
      const rc = r * Math.cos(w0);
      const rs = r * Math.sin(w0);
      const den = `z^2${tm(-2 * rc, 'z')}${tm(r * r)}`;
      const poles = [`\\begin{aligned} ${den} &= 0 \\\\ z &= ${num(rc)} \\pm \\sqrt{${pv(rc)}^2 - ${num(r * r)}} \\\\ p &= ${groupLatex({ re: rc, im: Math.abs(rs), conj: Math.abs(rs) > SMALL })} = ${num(r)}\\,e^{\\pm j${num(w0)}} \\end{aligned}`,
        L(`Quadratic formula: the discriminant (a cos Ω₀)² − a² = −a² sin² Ω₀ is negative, so the poles are a·e^(±jΩ₀) with a = ${num(r)}.`, `Fórmula quadrática: o discriminante (a cos Ω₀)² − a² = −a² sen² Ω₀ é negativo, então os polos são a·e^(±jΩ₀) com a = ${num(r)}.`, `Fórmula cuadrática: el discriminante (a cos Ω₀)² − a² = −a² sen² Ω₀ es negativo, así que los polos son a·e^(±jΩ₀) con a = ${num(r)}.`)];
      const zeros = c.presetKey.endsWith('cos')
        ? [`z(z - ${num(rc)}) = 0 \\implies z = 0,\\; ${num(rc)}`, L('One zero at the origin and one at a cos Ω₀, the real part of the poles.', 'Um zero na origem e outro em a cos Ω₀, a parte real dos polos.', 'Un cero en el origen y otro en a cos Ω₀, la parte real de los polos.')]
        : zeroAt0;
      return { poles, zeros };
    }
    default:
      return null;
  }
}

/** Valores numéricos que aparecem nos pares senoidais. */
function sinusoidNumbers(c, L) {
  const r = rhoOf(c);
  const w0 = c.w0;
  const damped = r !== 1;
  const rows = [
    `\\cos(${num(w0)}) = ${num(Math.cos(w0), 3)},\\;\\; \\sin(${num(w0)}) = ${num(Math.sin(w0), 3)}`,
    `2${damped ? 'a' : ''}\\cos\\Omega_0 = ${num(2 * r * Math.cos(w0), 3)}${damped ? `,\\;\\; a^2 = ${num(r * r, 3)}` : ''}`,
    c.presetKey.endsWith('cos') ? `${damped ? 'a' : ''}\\cos\\Omega_0 = ${num(r * Math.cos(w0), 3)}` : `${damped ? 'a' : ''}\\sin\\Omega_0 = ${num(r * Math.sin(w0), 3)}`
  ];
  return [`\\begin{aligned} ${rows.map((x) => `&${x}`).join(' \\\\ ')} \\end{aligned}`, L('Ω₀ in radians per sample; these are the coefficients that appear in X(z).', 'Ω₀ em radianos por amostra; esses são os coeficientes que aparecem em X(z).', 'Ω₀ en radianes por muestra; estos son los coeficientes que aparecen en X(z).')];
}

/** Uma linha por grupo de polos: dentro ou fora da ROC e o que isso exige do raio r. */
function poleSideRows(c, r) {
  return pointGroups(c.poles).filter((g) => g.mag > 1e-6).map((g) => {
    const side = poleSide(c, g.mag);
    const ok = side === 'causal' ? r > g.mag + 1e-9 : r < g.mag - 1e-9;
    const rel = side === 'causal' ? (ok ? '>' : '\\ngtr') : (ok ? '<' : '\\nless');
    return `|p| = ${num(g.mag)}: & \\;\\; ${num(r)} ${rel} ${num(g.mag)}${ok ? OK : NO}`;
  });
}

/** x[n]·r^{-n} com os números atuais. Devolve [latex, nota trilíngue] ou null. */
function weightedZ(c, r) {
  const { a, w0 } = c;
  const rr = num(r);
  switch (c.presetKey) {
    case 'delta':
      return [`\\delta[n]\\,${rr}^{-n} = \\delta[n]`, ['Only n = 0 survives and r⁰ = 1: any r works.', 'Só n = 0 sobra e r⁰ = 1: qualquer r serve.', 'Solo queda n = 0 y r⁰ = 1: cualquier r sirve.']];
    case 'step':
      return [`u[n]\\,${rr}^{-n} = \\left(\\tfrac{1}{${rr}}\\right)^n u[n] = ${pv(1 / r)}^n u[n]`, [`Ratio 1/r = ${num(1 / r)}: summable only if it is below 1.`, `Razão 1/r = ${num(1 / r)}: somável só se for menor que 1.`, `Razón 1/r = ${num(1 / r)}: sumable solo si es menor que 1.`]];
    case 'exp':
      if (c.poles.length === 0) return null;
      return [`\\left(\\tfrac{${num(a)}}{${rr}}\\right)^n u[n] = ${pv(a / r)}^n u[n]`, [`|a/r| = ${num(Math.abs(a / r))}: summable only if it is below 1.`, `|a/r| = ${num(Math.abs(a / r))}: somável só se for menor que 1.`, `|a/r| = ${num(Math.abs(a / r))}: sumable solo si es menor que 1.`]];
    case 'anticausal':
      return [`-\\left(\\tfrac{${num(a)}}{${rr}}\\right)^n u[-n-1] = -${pv(a / r)}^n u[-n-1]`, [`For n → −∞ the terms are (r/a)^|n| with r/a = ${num(r / a)}: summable only if it is below 1.`, `Para n → −∞ os termos são (r/a)^|n| com r/a = ${num(r / a)}: somável só se for menor que 1.`, `Para n → −∞ los términos son (r/a)^|n| con r/a = ${num(r / a)}: sumable solo si es menor que 1.`]];
    case 'bilateral':
      return [`x[n]\\,${rr}^{-n} = \\begin{cases} ${pv(a / r)}^{n}, & n \\ge 0 \\\\ ${pv(a * r)}^{|n|}, & n < 0 \\end{cases}`, [`Right side ratio a/r = ${num(a / r)}, left side ratio a·r = ${num(a * r)}: both must be below 1.`, `Razão do lado direito a/r = ${num(a / r)}, do lado esquerdo a·r = ${num(a * r)}: as duas precisam ser menores que 1.`, `Razón del lado derecho a/r = ${num(a / r)}, del lado izquierdo a·r = ${num(a * r)}: ambas deben ser menores que 1.`]];
    case 'ramp':
      return [`n\\,${rr}^{-n}u[n] = n\\,${pv(1 / r)}^n u[n]`, ['A geometric factor beats the linear growth of n only if the ratio is below 1.', 'Um fator geométrico vence o crescimento linear de n só se a razão for menor que 1.', 'Un factor geométrico vence el crecimiento lineal de n solo si la razón es menor que 1.']];
    case 'cos':
    case 'sin':
    case 'dampedcos':
    case 'dampedsin': {
      const fn = c.presetKey.endsWith('cos') ? '\\cos' : '\\sin';
      const q = rhoOf(c) / r;
      return [`${pv(q)}^n\\,${fn}(${num(w0)}n)\\,u[n]`, [`Envelope ratio ${rhoOf(c) === 1 ? '1' : 'a'}/r = ${num(q)}: the sinusoid is bounded, so only this ratio decides.`, `Razão do envelope ${rhoOf(c) === 1 ? '1' : 'a'}/r = ${num(q)}: a senoide é limitada, então só essa razão decide.`, `Razón de la envolvente ${rhoOf(c) === 1 ? '1' : 'a'}/r = ${num(q)}: la sinusoide es acotada, así que solo esa razón decide.`]];
    }
    default:
      return [`x[n]\\,${rr}^{-n} = \\sum_k (\\cdots)\\left(\\tfrac{p_k}{${rr}}\\right)^n`, ['Each partial-fraction term pₖⁿ is divided by rⁿ.', 'Cada termo pₖⁿ das frações parciais é dividido por rⁿ.', 'Cada término pₖⁿ de las fracciones parciales se divide por rⁿ.']];
  }
}

/** X(r) substituído na forma fechada, com a conta (z₀ = r, no eixo real positivo). */
function substZ(c, r) {
  const { a, w0 } = c;
  const rr = num(r);
  const v = c.evalX(r, 0);
  const res = Number.isFinite(v.re) ? num(v.re, 3) : '\\infty';
  switch (c.presetKey) {
    case 'delta': return `X(${rr}) = 1`;
    case 'step': return `X(${rr}) = \\frac{${rr}}{${rr} - 1} = \\frac{${rr}}{${num(r - 1)}} = ${res}`;
    case 'exp':
      if (c.poles.length === 0) return `X(${rr}) = 1`;
      return `X(${rr}) = \\frac{${rr}}{${rr} - ${pv(a)}} = \\frac{${rr}}{${num(r - a)}} = ${res}`;
    case 'anticausal': return `X(${rr}) = \\frac{${rr}}{${rr} - ${pv(a)}} = \\frac{${rr}}{${num(r - a)}} = ${res}`;
    case 'bilateral': return `\\begin{aligned} X(${rr}) &= \\frac{${num(a - 1 / a)}\\cdot ${rr}}{(${rr} - ${num(a)})(${rr} - ${num(1 / a)})} \\\\ &= \\frac{${num((a - 1 / a) * r, 3)}}{${num((r - a) * (r - 1 / a), 4)}} = ${res} \\end{aligned}`;
    case 'ramp': return `X(${rr}) = \\frac{${rr}}{(${rr} - 1)^2} = \\frac{${rr}}{${num((r - 1) ** 2, 4)}} = ${res}`;
    case 'cos':
    case 'sin':
    case 'dampedcos':
    case 'dampedsin': {
      const q = rhoOf(c);
      const rc = q * Math.cos(w0);
      const den = r * r - 2 * rc * r + q * q;
      const top = c.presetKey.endsWith('cos') ? `${rr}(${rr} - ${pv(rc, 3)})` : `${num(q * Math.sin(w0))}\\cdot ${rr}`;
      const topV = c.presetKey.endsWith('cos') ? r * (r - rc) : q * Math.sin(w0) * r;
      return `\\begin{aligned} X(${rr}) &= \\frac{${top}}{${rr}^2 - ${pv(2 * rc, 3)}\\cdot ${rr} + ${num(q * q, 3)}} \\\\ &= \\frac{${num(topV, 3)}}{${num(den, 4)}} = ${res} \\end{aligned}`;
    }
    default: return null;
  }
}

/** X(e^{jΩ}) dos pares estáveis, com os números atuais. Devolve [latex, nota] ou null. */
function dtftZ(c) {
  const { a, w0 } = c;
  switch (c.presetKey) {
    case 'delta': return ['X(e^{j\\Omega}) = 1', ['Flat spectrum: the impulse contains every frequency equally.', 'Espectro plano: o impulso contém todas as frequências por igual.', 'Espectro plano: el impulso contiene todas las frecuencias por igual.']];
    case 'exp':
      if (c.poles.length === 0) return ['X(e^{j\\Omega}) = 1', ['a = 0 leaves δ[n], whose spectrum is flat.', 'a = 0 deixa δ[n], cujo espectro é plano.', 'a = 0 deja δ[n], cuyo espectro es plano.']];
      return [`X(e^{j\\Omega}) = \\frac{1}{1 ${a < 0 ? '+' : '-'} ${num(Math.abs(a))}\\,e^{-j\\Omega}}`, ['Divide z/(z − a) by z, then set z = e^(jΩ).', 'Dividimos z/(z − a) por z e fazemos z = e^(jΩ).', 'Dividimos z/(z − a) por z y hacemos z = e^(jΩ).']];
    case 'anticausal':
      return [`X(e^{j\\Omega}) = \\frac{1}{1 - ${num(a)}\\,e^{-j\\Omega}}`, ['Same expression as the causal case; it converges on |z| = 1 because a > 1 here.', 'Mesma expressão do caso causal; converge em |z| = 1 porque aqui a > 1.', 'Misma expresión que el caso causal; converge en |z| = 1 porque aquí a > 1.']];
    case 'bilateral':
      return [`\\begin{aligned} X(e^{j\\Omega}) &= \\frac{1 - a^2}{1 - 2a\\cos\\Omega + a^2} \\\\ &= \\frac{${num(1 - a * a)}}{${num(1 + a * a)} - ${num(2 * a)}\\cos\\Omega} \\end{aligned}`, ['Real and even in Ω, like the symmetric sequence.', 'Real e par em Ω, como a sequência simétrica.', 'Real y par en Ω, como la secuencia simétrica.']];
    case 'dampedcos':
    case 'dampedsin': {
      const rc = a * Math.cos(w0);
      const top = c.presetKey === 'dampedcos' ? `1${tm(-rc, 'e^{-j\\Omega}')}` : `${num(a * Math.sin(w0))}\\,e^{-j\\Omega}`;
      return [`X(e^{j\\Omega}) = \\frac{${top}}{1${tm(-2 * rc, 'e^{-j\\Omega}')}${tm(a * a, 'e^{-j2\\Omega}')}}`, ['Divide numerator and denominator by z², then set z = e^(jΩ).', 'Dividimos numerador e denominador por z² e fazemos z = e^(jΩ).', 'Dividimos numerador y denominador por z² y hacemos z = e^(jΩ).']];
    }
    default: return null;
  }
}

/** Σ|h[n]| calculada (ou limitada) com os valores atuais. Devolve [latex, nota]. */
function biboZ(c, L) {
  const { a } = c;
  const stable = c.stability === 'stable';
  const noDecay = L('The samples do not go to zero, so the sum of their moduli is infinite.', 'As amostras não vão a zero, então a soma dos módulos é infinita.', 'Las muestras no tienden a cero, así que la suma de los módulos es infinita.');
  switch (c.presetKey) {
    case 'delta':
      return ['\\sum_n |\\delta[n]| = 1', L('A single sample of height 1.', 'Uma única amostra de altura 1.', 'Una única muestra de altura 1.')];
    case 'step':
      return ['\\sum_{n=0}^{\\infty} 1 = \\infty', noDecay];
    case 'exp':
      if (c.poles.length === 0) return ['\\sum_n |\\delta[n]| = 1', L('a = 0 leaves a single sample.', 'a = 0 deixa uma única amostra.', 'a = 0 deja una única muestra.')];
      return stable
        ? [`\\sum_{n=0}^{\\infty} |a|^n = \\frac{1}{1 - |a|} = \\frac{1}{${num(1 - Math.abs(a))}} = ${num(1 / (1 - Math.abs(a)), 3)}`, L('Geometric series with ratio |a| < 1.', 'Série geométrica de razão |a| < 1.', 'Serie geométrica de razón |a| < 1.')]
        : [`\\sum_{n=0}^{\\infty} ${num(Math.abs(a))}^n = \\infty`, L('|a| ≥ 1: the terms do not decay.', '|a| ≥ 1: os termos não decaem.', '|a| ≥ 1: los términos no decaen.')];
    case 'anticausal':
      return stable
        ? [`\\sum_{m=1}^{\\infty} a^{-m} = \\frac{1}{a - 1} = \\frac{1}{${num(a - 1)}} = ${num(1 / (a - 1), 3)}`, L('With m = −n the ratio is 1/a < 1 because a > 1: (1/a)/(1 − 1/a) = 1/(a − 1).', 'Com m = −n a razão é 1/a < 1, pois a > 1: (1/a)/(1 − 1/a) = 1/(a − 1).', 'Con m = −n la razón es 1/a < 1, pues a > 1: (1/a)/(1 − 1/a) = 1/(a − 1).')]
        : [`\\sum_{m=1}^{\\infty} ${pv(1 / a)}^{m} = \\infty`, L('a ≤ 1: the ratio 1/a is not below 1, so the left tail does not decay.', 'a ≤ 1: a razão 1/a não é menor que 1, então a cauda esquerda não decai.', 'a ≤ 1: la razón 1/a no es menor que 1, así que la cola izquierda no decae.')];
    case 'bilateral':
      return [`1 + 2\\sum_{n=1}^{\\infty} a^n = \\frac{1 + a}{1 - a} = ${num((1 + a) / (1 - a), 3)}`, L('Sample n = 0 plus two equal tails, each a/(1 − a).', 'A amostra n = 0 mais duas caudas iguais, cada uma a/(1 − a).', 'La muestra n = 0 más dos colas iguales, cada una a/(1 − a).')];
    case 'ramp':
      return ['\\sum_{n=0}^{\\infty} n = \\infty', noDecay];
    case 'cos':
    case 'sin':
      return [`\\sum_{n=0}^{\\infty} |\\${c.presetKey}(${num(c.w0)}n)| = \\infty`, noDecay];
    case 'dampedcos':
    case 'dampedsin':
      return stable
        ? [`\\sum_{n=0}^{\\infty} a^n|\\cdots| \\le \\frac{1}{1 - a} = \\frac{1}{${num(1 - a)}} = ${num(1 / (1 - a), 3)}`, L('|cos| and |sin| are at most 1: bounded by the geometric envelope.', '|cos| e |sen| são no máximo 1: limitada pelo envelope geométrico.', '|cos| y |sen| son como máximo 1: acotada por la envolvente geométrica.')]
        : [`\\sum_{n=0}^{\\infty} ${num(a)}^n|\\cdots| = \\infty`, L('a ≥ 1: the envelope does not decay.', 'a ≥ 1: o envelope não decai.', 'a ≥ 1: la envolvente no decae.')];
    default: {
      if (!stable) return ['\\sum_n |h[n]| = \\infty', L('At least one pole is on the wrong side of the unit circle for its term.', 'Pelo menos um polo está do lado errado do círculo unitário para o seu termo.', 'Al menos un polo está del lado equivocado del círculo unitario para su término.')];
      let total = 0;
      for (let n = -400; n <= 400; n++) total += Math.abs(c.fnSeq(n));
      return [`\\sum_{n=-400}^{400} |h[n]| \\approx ${num(total, 3)}`, L('Computed from the samples themselves: the tails beyond |n| = 400 are negligible.', 'Calculada com as próprias amostras: as caudas além de |n| = 400 são desprezíveis.', 'Calculada con las propias muestras: las colas más allá de |n| = 400 son despreciables.')];
    }
  }
}

function zLines(isEn) {
  const c = calc();
  const rc = cutRadius();
  const L = (en, pt, es) => (isEn ? en : tx(pt, es));
  const T = {
    subst: L('Substitute x[n]', 'Substituindo x[n]', 'Sustituyendo x[n]'),
    limits: L('Limits set by u[n]', 'Limites impostos por u[n]', 'Límites impuestos por u[n]'),
    combine: L('Combine the powers', 'Juntando as potências', 'Juntando las potencias'),
    geometric: L('Geometric series', 'Série geométrica', 'Serie geométrica'),
    converge: L('Convergence condition', 'Condição de convergência', 'Condición de convergencia'),
    closed: L('Closed form', 'Forma fechada', 'Forma cerrada'),
    euler: L('Euler formula', 'Fórmula de Euler', 'Fórmula de Euler'),
    sum: L('Add the two parts', 'Somando as duas partes', 'Sumando las dos partes'),
    common: L('Common denominator', 'Denominador comum', 'Denominador común'),
    simplify: L('Simplify', 'Simplificando', 'Simplificando'),
    partial: L('Partial fractions of X(z)/z', 'Frações parciais de X(z)/z', 'Fracciones parciales de X(z)/z'),
    current: L('With the current values', 'Com os valores atuais', 'Con los valores actuales')
  };
  const out = [];
  const add = (label, latex, note) => out.push(note ? { label, latex, note } : { label, latex });
  const isCustom = c.presetKey === 'custom';
  const stab = STABILITY_TEXT[c.stability][langKey()];
  const nonOrigin = pointGroups(c.poles).filter((g) => g.mag > 1e-6);

  if (state.step === 1) {
    add(L('Definition (bilateral Z-transform)', 'Definição (Transformada Z bilateral)', 'Definición (Transformada Z bilateral)'),
      '\\begin{aligned} X(z) &= \\sum_{n=-\\infty}^{+\\infty} x[n]\\,z^{-n} \\\\ z &= r\\,e^{j\\Omega} \\end{aligned}',
      L('z is a complex number: its radius r weighs the samples with r^(−n) and its angle Ω is the frequency in rad/sample.', 'z é um número complexo: o raio r pondera as amostras com r^(−n) e o ângulo Ω é a frequência em rad/amostra.', 'z es un número complejo: el radio r pondera las muestras con r^(−n) y el ángulo Ω es la frecuencia en rad/muestra.'));
    add(L('Sequence', 'Sequência', 'Secuencia'), `x[n] = ${c.latexTime}`, {
      causal: L('Causal: x[n] = 0 for n < 0.', 'Causal: x[n] = 0 para n < 0.', 'Causal: x[n] = 0 para n < 0.'),
      anticausal: L('Anticausal: x[n] = 0 for n ≥ 0.', 'Anticausal: x[n] = 0 para n ≥ 0.', 'Anticausal: x[n] = 0 para n ≥ 0.'),
      bilateral: L('Two-sided: nonzero for n < 0 and for n ≥ 0.', 'Bilateral: não nula para n < 0 e para n ≥ 0.', 'Bilateral: no nula para n < 0 y para n ≥ 0.'),
      finite: L('Finite length: only a few nonzero samples.', 'Duração finita: só algumas amostras não nulas.', 'Duración finita: solo algunas muestras no nulas.')
    }[c.causality]);
    const steps = isCustom ? deriveZCustom(c, L, T) : deriveZ(c, L, T);
    steps.forEach(([label, latex, note]) => add(label, latex, note));
    if (isCustom) {
      add(T.current, `X(z) = ${factoredLatex(c)}`, L('The poles, zeros and gain placed in the editor.', 'Os polos, zeros e o ganho colocados no editor.', 'Los polos, ceros y la ganancia colocados en el editor.'));
    } else if (c.hasParamA || c.hasParamW0) {
      add(T.current, `\\begin{gathered} ${paramsTex(c)} \\\\ X(z) = ${c.latexX} \\end{gathered}`, L('Replace the parameters by the slider values.', 'Trocamos os parâmetros pelos valores dos sliders.', 'Cambiamos los parámetros por los valores de los sliders.'));
    }
    if (isSinusoid(c)) {
      const nums = sinusoidNumbers(c, L);
      add(L('The numbers', 'Os números', 'Los números'), nums[0], nums[1]);
    }
    add('ROC', c.latexROC, L('Values of |z| for which the sum converges (Step 2 shows why).', 'Valores de |z| para os quais a soma converge (o Passo 2 mostra o porquê).', 'Valores de |z| para los que la suma converge (el Paso 2 muestra por qué).'));
    add(L('Z = DTFT of a weighted sequence', 'Z = DTFT de uma sequência ponderada', 'Z = DTFT de una secuencia ponderada'),
      '\\begin{aligned} X(r\\,e^{j\\Omega}) &= \\sum_{n} \\left[x[n]\\,r^{-n}\\right] e^{-j\\Omega n} \\\\ &= \\text{DTFT}\\{x[n]\\,r^{-n}\\} \\end{aligned}',
      L('z^(−n) = r^(−n)e^(−jΩn): for each radius r, X is the DTFT of x[n]r^(−n).', 'z^(−n) = r^(−n)e^(−jΩn): para cada raio r, X é a DTFT de x[n]r^(−n).', 'z^(−n) = r^(−n)e^(−jΩn): para cada radio r, X es la DTFT de x[n]r^(−n).'));
  } else if (state.step === 2) {
    const cond = rocConditionZ(c, L);
    if (cond) add(L('Convergence → ROC', 'Convergência → ROC', 'Convergencia → ROC'), cond[0], cond[1]);
    else if (nonOrigin.length) {
      const rows = nonOrigin.map((g) => `|p| = ${num(g.mag)}: & \\;\\; |z| ${poleSide(c, g.mag) === 'causal' ? '>' : '<'} ${num(g.mag)}`);
      add(L('Convergence pole by pole', 'Convergência polo a polo', 'Convergencia polo a polo'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('A pole inside the ROC hole gives a causal term (needs |z| > |p|); one outside gives an anticausal term (needs |z| < |p|).', 'Polo dentro do furo da ROC gera termo causal (exige |z| > |p|); polo fora gera termo anticausal (exige |z| < |p|).', 'Un polo dentro del hueco de la ROC da un término causal (exige |z| > |p|); uno fuera da un término anticausal (exige |z| < |p|).'));
      add(L('Intersection', 'Interseção', 'Intersección'), `\\text{ROC: } ${c.latexROC}`, L('All the conditions at once.', 'Todas as condições ao mesmo tempo.', 'Todas las condiciones a la vez.'));
    } else {
      add('ROC', `\\text{ROC: } ${c.latexROC}`, L('Without poles away from the origin nothing limits |z| from outside.', 'Sem polos fora da origem nada limita |z| por fora.', 'Sin polos fuera del origen nada limita |z| por fuera.'));
    }
    const roots = rootsZ(c, L);
    if (roots) {
      add(L('Poles: denominator = 0', 'Polos: denominador = 0', 'Polos: denominador = 0'), roots.poles[0], roots.poles[1]);
      if (roots.zeros) add(L('Zeros: numerator = 0', 'Zeros: numerador = 0', 'Ceros: numerador = 0'), roots.zeros[0], roots.zeros[1]);
    }
    if (c.poles.length || c.zeros.length) {
      add(L('Factored form', 'Forma fatorada', 'Forma factorizada'), `X(z) = ${factoredLatex(c)}`,
        L('X(z) = K·Π(z − zᵢ)/Π(z − pₖ): each factor of the denominator is one pole.', 'X(z) = K·Π(z − zᵢ)/Π(z − pₖ): cada fator do denominador é um polo.', 'X(z) = K·Π(z − zᵢ)/Π(z − pₖ): cada factor del denominador es un polo.'));
    }
    add(L('Poles (×) and zeros (○)', 'Polos (×) e zeros (○)', 'Polos (×) y ceros (○)'),
      `\\begin{aligned} p &: \\; ${listLatex(c.poles, isEn ? 'none' : tx('nenhum', 'ninguno'))} \\\\ z &: \\; ${listLatex(c.zeros, isEn ? 'none' : tx('nenhum', 'ninguno'))} \\end{aligned}`);
    if (nonOrigin.length) {
      const rows = nonOrigin.map((g) => (g.conj
        ? `|${groupLatex(g)}| &= \\sqrt{${pv(g.re)}^2 + ${num(g.im)}^2} = ${num(g.mag)}`
        : `|${num(g.re)}| &= ${num(g.mag)}`));
      add(L('Pole radii', 'Raios dos polos', 'Radios de los polos'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('In the z-plane the ROC edges are circles, so what matters is |p|, not Re{p}.', 'No plano z as bordas da ROC são círculos, então o que importa é |p|, não Re{p}.', 'En el plano z los bordes de la ROC son círculos, así que lo que importa es |p|, no Re{p}.'));
    }
    add(L('Region of convergence', 'Região de convergência', 'Región de convergencia'), c.latexROC,
      L('A ring centered at the origin (a disk or the outside of a circle are limiting cases) that never contains a pole.', 'Um anel centrado na origem (disco e exterior de círculo são casos-limite) que nunca contém polo.', 'Un anillo centrado en el origen (disco y exterior de un círculo son casos límite) que nunca contiene polos.'));
    add(L('Why this ROC', 'Por que essa ROC', 'Por qué esta ROC'), {
      causal: L('\\text{right-sided} \\implies |z| > \\max_k |p_k|', '\\text{lateral direita} \\implies |z| > \\max_k |p_k|', '\\text{lateral derecha} \\implies |z| > \\max_k |p_k|'),
      anticausal: L('\\text{left-sided} \\implies |z| < \\min_k |p_k|', '\\text{lateral esquerda} \\implies |z| < \\min_k |p_k|', '\\text{lateral izquierda} \\implies |z| < \\min_k |p_k|'),
      bilateral: L('\\text{two-sided} \\implies \\text{ring between poles}', '\\text{bilateral} \\implies \\text{anel entre polos}', '\\text{bilateral} \\implies \\text{anillo entre polos}'),
      finite: L('\\text{finite length} \\implies \\text{whole plane}', '\\text{duração finita} \\implies \\text{plano todo}', '\\text{duración finita} \\implies \\text{plano entero}')
    }[c.causality], {
      causal: L('A causal sequence only needs r^(−n) to win at n → ∞, which any r large enough does.', 'Uma sequência causal só precisa que r^(−n) vença em n → ∞, o que qualquer r grande o bastante faz.', 'Una secuencia causal solo necesita que r^(−n) gane en n → ∞, lo que cualquier r suficientemente grande logra.'),
      anticausal: L('An anticausal sequence only needs r^(−n) to win at n → −∞, which any r small enough does.', 'Uma sequência anticausal só precisa que r^(−n) vença em n → −∞, o que qualquer r pequeno o bastante faz.', 'Una secuencia anticausal solo necesita que r^(−n) gane en n → −∞, lo que cualquier r suficientemente pequeño logra.'),
      bilateral: L('Both tails must be tamed at once, which leaves a ring.', 'As duas caudas precisam ser domadas ao mesmo tempo, o que deixa um anel.', 'Las dos colas deben ser domadas a la vez, lo que deja un anillo.'),
      finite: L('A finite sum of powers of z only fails at z = 0 or z → ∞, if at all.', 'Uma soma finita de potências de z só falha em z = 0 ou z → ∞, se falhar.', 'Una suma finita de potencias de z solo falla en z = 0 o z → ∞, si falla.')
    }[c.causality]);
    if (isCustom && c.residues) {
      const { c0, terms } = c.residues;
      add(L('Coefficients', 'Coeficientes', 'Coeficientes'), '\\begin{aligned} c_0 &= X(0) \\\\ c_k &= (z - p_k)\\tfrac{X(z)}{z}\\Big|_{z = p_k} \\end{aligned}',
        L('Multiply by the factor of the pole and set z = pₖ: every other fraction vanishes.', 'Multiplicamos pelo fator do polo e fazemos z = pₖ: todas as outras frações somem.', 'Multiplicamos por el factor del polo y hacemos z = pₖ: todas las demás fracciones desaparecen.'));
      const rows = [`c_0 &= ${cplx(c0.re, c0.im)}`].concat(terms.filter((t) => t.p.im >= -1e-9).slice(0, 4).map((t) => `p = ${cplx(t.p.re, t.p.im)}: \\;\\; c &= ${cplx(t.c.re, t.c.im)}`));
      add(L('Coefficients with the current values', 'Coeficientes com os valores atuais', 'Coeficientes con los valores actuales'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        terms.some((t) => t.p.im > 1e-9) ? L('The conjugate pole has the conjugate coefficient (not repeated here).', 'O polo conjugado tem o coeficiente conjugado (não repetido aqui).', 'El polo conjugado tiene el coeficiente conjugado (no se repite aquí).') : undefined);
      add(L('Inverse, first samples', 'Inversa, primeiras amostras', 'Inversa, primeras muestras'), `x[n] = ${c.latexTime}`,
        L('Poles inside the ROC hole give pⁿu[n] terms; poles outside give −pⁿu[−n−1] terms. The arrow marks n = 0.', 'Polos dentro do furo da ROC dão termos pⁿu[n]; polos fora dão termos −pⁿu[−n−1]. A seta marca n = 0.', 'Polos dentro del hueco de la ROC dan términos pⁿu[n]; polos fuera dan términos −pⁿu[−n−1]. La flecha marca n = 0.'));
    }
    add(L('Transform pair', 'Par de transformada', 'Par de transformada'),
      `\\begin{aligned} x[n] &= ${c.latexTime} \\\\ X(z) &= ${c.latexX} \\end{aligned}`,
      `ROC: ${c.latexROC.replace('\\forall\\, z', L('all z', 'todo z', 'todo z'))}. ${L('Formula and ROC together identify the sequence.', 'Fórmula e ROC, juntas, identificam a sequência.', 'Fórmula y ROC, juntas, identifican la secuencia.')}`);
  } else if (state.step === 3) {
    const inside = c.inROC(rc);
    const rr = num(rc);
    add(L(`Circular cut at |z| = ${rr}`, `Corte circular em |z| = ${rr}`, `Corte circular en |z| = ${rr}`),
      `X(${rr}\\,e^{j\\Omega}) = \\sum_{n} \\left[x[n]\\,${rr}^{-n}\\right] e^{-j\\Omega n}`,
      L('Fix the radius on the slider: what is left is a DTFT in Ω of the weighted sequence.', 'Fixamos o raio no slider: sobra uma DTFT em Ω da sequência ponderada.', 'Fijamos el radio en el slider: queda una DTFT en Ω de la secuencia ponderada.'));
    const weighted = weightedZ(c, rc);
    if (weighted) add(L('Weighted sequence', 'Sequência ponderada', 'Secuencia ponderada'), weighted[0], L(...weighted[1]));
    const rows = poleSideRows(c, rc);
    if (rows.length) {
      add(L('Convergence pole by pole', 'Convergência polo a polo', 'Convergencia polo a polo'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('Causal terms (pole inside the ROC hole) need r > |p|; anticausal ones (pole outside) need r < |p|.', 'Termos causais (polo dentro do furo da ROC) exigem r > |p|; os anticausais (polo fora) exigem r < |p|.', 'Los términos causales (polo dentro del hueco de la ROC) exigen r > |p|; los anticausales (polo fuera) exigen r < |p|.'));
    }
    const X0 = c.evalX(rc, 0);
    const mag0 = cabs(X0);
    const subst = substZ(c, rc);
    if (subst) {
      add(L(`Evaluate at z₀ = ${rr}`, `Avaliando em z₀ = ${rr}`, `Evaluando en z₀ = ${rr}`), subst,
        L('At Ω = 0 the point is z₀ = r on the positive real axis, where X(z) is real: substitute z = r in the closed form.', 'Em Ω = 0 o ponto é z₀ = r no eixo real positivo, onde X(z) é real: substituímos z = r na forma fechada.', 'En Ω = 0 el punto es z₀ = r en el eje real positivo, donde X(z) es real: sustituimos z = r en la forma cerrada.'));
    } else {
      const dist = (list) => pointGroups(list).map((g) => {
        const d = Math.hypot(rc - g.re, g.im);
        const pw = g.conj ? 2 * g.mult : g.mult;
        return `${num(d)}${pw > 1 ? `^{${pw}}` : ''}`;
      });
      const zd = dist(c.zeros);
      const pd = dist(c.poles);
      add(L('Geometric evaluation', 'Avaliação geométrica', 'Evaluación geométrica'), '|X(z_0)| = |K|\\,\\frac{\\prod_i |z_0 - z_i|}{\\prod_k |z_0 - p_k|}',
        L('Each factor is the distance from z₀ to a zero (top) or to a pole (bottom).', 'Cada fator é a distância de z₀ a um zero (em cima) ou a um polo (embaixo).', 'Cada factor es la distancia de z₀ a un cero (arriba) o a un polo (abajo).'));
      add(L(`At z₀ = ${rr}`, `Em z₀ = ${rr}`, `En z₀ = ${rr}`),
        `|X(${rr})| = \\frac{${num(Math.abs(c.gain))}${zd.length ? `\\cdot ${zd.join('\\cdot ')}` : ''}}{${pd.join('\\cdot ') || '1'}} = ${valTex(mag0)}`,
        zd.length ? undefined : L('No zeros: the numerator is just |K|.', 'Sem zeros: o numerador é só |K|.', 'Sin ceros: el numerador es solo |K|.'));
    }
    add(L('Does the sum converge here?', 'A soma converge aqui?', '¿La suma converge aquí?'),
      inside ? `|z| = ${rr} \\in \\text{ROC} \\implies |X(${rr})| = ${valTex(mag0)}` : `|z| = ${rr} \\notin \\text{ROC}`,
      inside
        ? L('Inside the ROC the sum converges and equals the value of the formula.', 'Dentro da ROC a soma converge e vale exatamente o valor da fórmula.', 'Dentro de la ROC la suma converge y vale exactamente lo que da la fórmula.')
        : L('Outside the ROC x[n]r^(−n) is not absolutely summable: the sum diverges, and the surface only shows the analytic continuation of the formula.', 'Fora da ROC x[n]r^(−n) não é absolutamente somável: a soma diverge, e a superfície mostra só a continuação analítica da fórmula.', 'Fuera de la ROC x[n]r^(−n) no es absolutamente sumable: la suma diverge, y la superficie solo muestra la continuación analítica de la fórmula.'));
    add(L('Reading the surface', 'Leitura da superfície', 'Lectura de la superficie'),
      L('|X| \\to \\infty \\text{ at poles},\\;\\; |X| = 0 \\text{ at zeros}', '|X| \\to \\infty \\text{ nos polos},\\;\\; |X| = 0 \\text{ nos zeros}', '|X| \\to \\infty \\text{ en los polos},\\;\\; |X| = 0 \\text{ en los ceros}'));
    add(L('One turn = 2π (periodic cut)', 'Uma volta = 2π (corte periódico)', 'Una vuelta = 2π (corte periódico)'), 'X(r\\,e^{j(\\Omega + 2\\pi)}) = X(r\\,e^{j\\Omega})',
      L('Going once around the circle returns to the same point, so every circular cut is 2π-periodic in Ω.', 'Dar uma volta no círculo volta ao mesmo ponto, então todo corte circular é periódico em Ω com período 2π.', 'Dar una vuelta al círculo vuelve al mismo punto, así que todo corte circular es periódico en Ω con período 2π.'));
  } else {
    // Passo 4: o corte é o círculo unitário
    const dtftLine = c.hasDTFT
      ? '|z| = 1 \\in \\text{ROC} \\implies X(e^{j\\Omega}) = X(z)\\big|_{z = e^{j\\Omega}}'
      : (c.stability === 'marginal'
        ? L('\\text{Pole on the unit circle}', '\\text{Polo sobre o círculo unitário}', '\\text{Polo sobre el círculo unitario}')
        : '|z| = 1 \\notin \\text{ROC}');
    add(L('Bridge to the DTFT', 'Ponte com a DTFT', 'Puente con la DTFT'), dtftLine,
      c.hasDTFT
        ? L('With r = 1 the weight r^(−n) disappears and the Z-transform becomes the DTFT.', 'Com r = 1 o peso r^(−n) some e a Transformada Z vira a DTFT.', 'Con r = 1 el peso r^(−n) desaparece y la Transformada Z se vuelve la DTFT.')
        : (c.stability === 'marginal'
          ? L('The DTFT exists only in the generalized sense, with impulses δ(Ω − Ω₀).', 'A DTFT só existe no sentido generalizado, com impulsos δ(Ω − Ω₀).', 'La DTFT solo existe en sentido generalizado, con impulsos δ(Ω − Ω₀).')
          : L('The unit circle is outside the ROC: the DTFT does not exist.', 'O círculo unitário está fora da ROC: a DTFT não existe.', 'El círculo unitario está fuera de la ROC: la DTFT no existe.')));
    if (c.hasDTFT) {
      const d = dtftZ(c);
      if (d) add(L('Substitute z = e^(jΩ)', 'Substituindo z = e^(jΩ)', 'Sustituyendo z = e^(jΩ)'), d[0], L(...d[1]));
      const dc = c.evalX(1, 0).re;
      const ny = c.evalX(-1, 0).re;
      add(L('Ω = 0 and Ω = π', 'Ω = 0 e Ω = π', 'Ω = 0 y Ω = π'),
        `\\begin{aligned} X(e^{j0}) &= X(1) = \\textstyle\\sum_n h[n] = ${valTex(dc)} \\\\ X(e^{j\\pi}) &= X(-1) = \\textstyle\\sum_n (-1)^n h[n] = ${valTex(ny)} \\end{aligned}`,
        L('e^(j0) = 1 gives the sum of the samples (DC gain); e^(jπ) = −1 alternates their signs (highest frequency).', 'e^(j0) = 1 dá a soma das amostras (ganho DC); e^(jπ) = −1 alterna os sinais (frequência mais alta).', 'e^(j0) = 1 da la suma de las muestras (ganancia DC); e^(jπ) = −1 alterna los signos (frecuencia más alta).'));
    }
    if (nonOrigin.length) {
      const rows = nonOrigin.map((g) => {
        const side = poleSide(c, g.mag);
        const ok = side === 'causal' ? g.mag < 1 - 1e-9 : g.mag > 1 + 1e-9;
        const rel = Math.abs(g.mag - 1) < 1e-9 ? '=' : (g.mag < 1 ? '<' : '>');
        return `p = ${groupLatex(g)}: & \\;\\; |p| = ${num(g.mag)} ${rel} 1${ok ? OK : NO}`;
      });
      add(L('Poles against the unit circle', 'Polos contra o círculo unitário', 'Polos frente al círculo unitario'), `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`,
        L('|z| = 1 lies in the ROC only if poles of causal terms have |p| < 1 and poles of anticausal terms have |p| > 1.', '|z| = 1 só está na ROC se os polos dos termos causais têm |p| < 1 e os dos termos anticausais têm |p| > 1.', '|z| = 1 solo está en la ROC si los polos de los términos causales tienen |p| < 1 y los de los anticausales tienen |p| > 1.'));
    }
    const bibo = biboZ(c, L);
    add(L('Absolute sum of h[n] = x[n]', 'Soma absoluta de h[n] = x[n]', 'Suma absoluta de h[n] = x[n]'), bibo[0], bibo[1]);
    const sumAbs = '\\sum_{n} |h[n]|';
    add(L('BIBO stability', 'Estabilidade BIBO', 'Estabilidad BIBO'),
      `${sumAbs} ${c.stability === 'stable' ? '< \\infty' : '= \\infty'} \\implies \\textbf{${stab}}`,
      c.stability === 'marginal'
        ? L('Pole on the unit circle: bounded oscillation, but not BIBO stable (a resonant input makes the output grow).', 'Polo sobre o círculo unitário: oscilação limitada, mas não é BIBO estável (uma entrada ressonante faz a saída crescer).', 'Polo sobre el círculo unitario: oscilación acotada, pero no es BIBO estable (una entrada resonante hace crecer la salida).')
        : L('BIBO stable ⇔ h[n] absolutely summable ⇔ the unit circle is inside the ROC.', 'BIBO estável ⇔ h[n] absolutamente somável ⇔ o círculo unitário está dentro da ROC.', 'BIBO estable ⇔ h[n] absolutamente sumable ⇔ el círculo unitario está dentro de la ROC.'));
    add(L('Causal systems shortcut', 'Atalho para sistemas causais', 'Atajo para sistemas causales'),
      L('\\text{causal and stable} \\iff |p_k| < 1 \\;\\; \\forall k', '\\text{causal e estável} \\iff |p_k| < 1 \\;\\; \\forall k', '\\text{causal y estable} \\iff |p_k| < 1 \\;\\; \\forall k'),
      L('All poles strictly inside the unit circle.', 'Todos os polos estritamente dentro do círculo unitário.', 'Todos los polos estrictamente dentro del círculo unitario.'));
    add(L('Bridge to Laplace', 'Ponte com Laplace', 'Puente con Laplace'), 'z = e^{sT}:\\quad \\operatorname{Re}\\{s\\} < 0 \\iff |z| < 1',
      L('|e^(sT)| = e^(σT): the jω axis maps onto the unit circle and the left half-plane onto its inside.', '|e^(sT)| = e^(σT): o eixo jω vai para o círculo unitário e o semiplano esquerdo para o seu interior.', '|e^(sT)| = e^(σT): el eje jω va al círculo unitario y el semiplano izquierdo a su interior.'));
    add(L('Operational properties', 'Propriedades operacionais', 'Propiedades operacionales'),
      '\\begin{aligned} x[n - k] &\\leftrightarrow z^{-k}X(z) \\\\ a^n x[n] &\\leftrightarrow X(z/a) \\\\ x * h &\\leftrightarrow X(z)H(z) \\end{aligned}');
  }
  return out.map((line, i) => ({ ...line, label: `${state.step}.${i + 1} ${line.label}` }));
}

// ---- Caderno ----------------------------------------------------------------
const notebook = {
  metric(isEn) {
    const c = calc();
    if (state.step === 1) return { label: isEn ? 'Complex variable' : tx('Variável complexa', 'Variable compleja'), latex: 'z = r\\,e^{j\\Omega}' };
    if (state.step === 2) return { label: 'ROC', latex: c.latexROC };
    if (state.step === 3) {
      const rc = cutRadius();
      const verdict = c.inROC(rc)
        ? '\\in \\text{ROC}'
        : (isEn ? '\\notin \\text{ROC (diverges)}' : '\\notin \\text{ROC (diverge)}');
      return { label: isEn ? 'Cut' : 'Corte', latex: `|z| = ${num(rc)} \\; ${verdict}` };
    }
    const txt = STABILITY_TEXT[c.stability][langKey()];
    return { label: isEn ? 'System h[n] = x[n]' : 'Sistema h[n] = x[n]', latex: `\\text{${txt}}` };
  },

  lines(isEn) {
    return zLines(isEn);
  },

  table(container, isEn) {
    const header = document.createElement('div');
    header.className = 'grid grid-cols-3 gap-2 px-2 py-1.5 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[10px] font-bold text-sec uppercase tracking-wider mb-1';
    [isEn ? 'Sequence x[n]' : tx('Sequência x[n]', 'Secuencia x[n]'), 'X(z)', 'ROC'].forEach((text, i) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (i === 2) span.className = 'text-right';
      header.appendChild(span);
    });
    container.appendChild(header);

    Object.keys(Z_PRESETS).forEach((key) => {
      const isCurrent = state.zPresetKey === key;
      // A linha do par ativo acompanha os parâmetros atuais; as demais usam os valores padrão
      const spec = Z_PRESETS[key].params;
      const data = isCurrent ? calc() : calculateZData(key, spec.a?.def, spec.w0?.def);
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
        selectZPreset(key);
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
  const result = buildZCustom(draft);
  const info = { ok: result.ok, error: result.error, regions: result.regions || zRocOptions(draft.poles), rocIndex: result.rocIndex ?? 0 };
  // Montagem inválida: a lista de ROCs continua mostrando a escolha do rascunho
  if (!result.ok) info.rocIndex = Math.max(0, Math.min(info.regions.length - 1, draft.rocIndex ?? info.regions.length - 1));
  if (dryRun || !result.ok) return info;
  const first = state.zPresetKey !== 'custom';
  state.zCustom = clone(draft);
  state.zPresetKey = 'custom';
  recomputeZ();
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
    kind: 'z', isEn, active: state.zPresetKey === 'custom', draft: state.zDraft,
    onChange: (draft, flags) => onDraftChange(draft, flags, refresh)
  });

  Object.entries(Z_PRESETS).forEach(([key, preset]) => {
    const isActive = state.zPresetKey === key;
    const data = isActive ? calc() : calculateZData(key, preset.params.a?.def, preset.params.w0?.def);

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
    badge.textContent = CAUSALITY_TEXT[data.causality][langKey()];
    head.append(title, badge);

    const math = document.createElement('div');
    math.className = 'preset-math text-[10px] pt-0.5 truncate';
    renderMath(math, `${data.latexTime} \\leftrightarrow ${data.latexX}`, false);

    card.append(head, math);
    const choose = () => {
      selectZPreset(key);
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
export const zModule = registerModule({
  id: 'ztransform',
  hash: 'z',
  i18n: { title: 'modZTitle', sub: 'modZSub', stepPrefix: 'stepZ', regionsTitle: 'regionsZTitle' },
  zenLabel: 'X(z)',
  controls: [AUX_SLIDER_ROW],
  layers: [
    {
      id: 'zSurface', default: true,
      label: { pt: 'Superfície |X(z)|', en: 'Surface |X(z)|', es: 'Superficie |X(z)|' },
      hint: { pt: 'Malha polar do módulo e os mastros dos polos (passos 3 e 4)', en: 'Polar magnitude mesh and the pole masts (steps 3 and 4)', es: 'Malla polar del módulo y los mástiles de los polos (pasos 3 y 4)' }
    },
    {
      id: 'zCut', default: true,
      label: { pt: 'Corte em |z| = r (curva e cortina)', en: 'Cut at |z| = r (curve and curtain)', es: 'Corte en |z| = r (curva y cortina)' },
      hint: { pt: '|X(r·e^(jΩ))| no círculo do slider; no passo 4, o círculo unitário', en: '|X(r·e^(jΩ))| on the slider circle; in step 4, the unit circle', es: '|X(r·e^(jΩ))| en el círculo del slider; en el paso 4, el círculo unitario' }
    },
    {
      id: 'zRoc', default: true,
      label: { pt: 'Região de convergência (ROC)', en: 'Region of convergence (ROC)', es: 'Región de convergencia (ROC)' },
      hint: { pt: 'Anel sombreado e bordas tracejadas no plano z', en: 'Shaded ring and dashed edges on the z-plane', es: 'Anillo sombreado y bordes discontinuos en el plano z' }
    },
    {
      id: 'zUnitCircle', default: true,
      label: { pt: 'Círculo unitário |z| = 1', en: 'Unit circle |z| = 1', es: 'Círculo unitario |z| = 1' },
      hint: { pt: 'A fronteira da estabilidade e da DTFT', en: 'The boundary of stability and of the DTFT', es: 'La frontera de la estabilidad y de la DTFT' }
    },
    {
      id: 'zStems', default: true,
      label: { pt: 'Parede do tempo: x[n] e x[n]·r^(−n)', en: 'Time wall: x[n] and x[n]·r^(−n)', es: 'Pared del tiempo: x[n] y x[n]·r^(−n)' },
      hint: { pt: 'As hastes da sequência e da sequência ponderada', en: 'The stems of the sequence and of the weighted sequence', es: 'Las varillas de la secuencia y de la secuencia ponderada' }
    }
  ],
  hudTargets: [],          // as sequências vêm dos pares notáveis; não há editor livre
  defaultHudTarget: null,
  defaultSliderValue: 0,
  notebookEveryFrames: 6,
  cameraTarget: { x: 0, y: 0.7, z: 3.3 },
  mobileZoomOut: 1.18,   // recuo extra da câmera em telas estreitas

  slider() {
    syncAuxSlider(auxSlider(calc()));
    if (state.step === 3) return radiusSlider();
    return paramSlider(calc()) || radiusSlider();
  },

  onEnter() {
    recomputeZ();
  },

  onStepEnter() {},

  tick(spd) {
    const spec = this.slider();
    // Vai e volta entre os extremos do slider: o polo atravessa o círculo unitário nos dois sentidos
    let next = spec.get() + sweepDir * 0.012 * spd * (spec.max - spec.min) / 4;
    if (next >= spec.max) { next = spec.max; sweepDir = -1; }
    if (next <= spec.min) { next = spec.min; sweepDir = 1; }
    spec.set(next);
  },

  renderScene,
  notebook,
  renderGallery
});

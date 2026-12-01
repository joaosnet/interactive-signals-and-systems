// ============================================================================
// MODULES/CONVOLUTION.JS — Convolução contínua y(t) = (x * h)(t)
// Passos: 1 varredura em τ, 2 reflexão de h, 3 deslizamento, 4 integral.
// ============================================================================

import { state } from '../state.js';
import { getEffectiveSignals, renderConvolutionScene3D } from '../stage-3d.js';
import { convolutionNotebookLines, convolutionNotebookMetric, convolutionNotebookTable } from '../notebook.js';
import { renderConvolutionGallery } from '../ui.js';
import { registerModule } from './registry.js';

let step2PauseFrames = 0;

// Desacelera a animação perto dos instantes críticos (onde as bordas dos suportes se cruzam).
function boundarySlowdown(tVal) {
  const sig = getEffectiveSignals();
  if (!sig || !sig.supportFixed || !sig.supportMoving) return 1.0;
  const [fA, fB] = sig.supportFixed;
  const [mA, mB] = sig.supportMoving;
  const critPts = [fA + mA, fA + mB, fB + mA, fB + mB].filter(Number.isFinite);
  return critPts.some((pt) => Math.abs(tVal - pt) < 0.14) ? 0.45 : 1.0;
}

const SWEEP = { min: -3.5, max: 5.5 };
const SHIFT = { min: -2.0, max: 5.8 };

export const convolutionModule = registerModule({
  id: 'convolution',
  hash: 'convolution',
  i18n: { title: 'modConvTitle', sub: 'modConvSub', stepPrefix: 'stepConv', regionsTitle: 'regionsTitle' },
  zenLabel: 'x ∗ h',
  controls: ['conv-slider-row', 'btn-commute'],
  hudTargets: ['x', 'h'],
  defaultHudTarget: 'x',
  defaultSliderValue: 1.5,
  notebookEveryFrames: 4,

  // Camadas próprias da cena (ver js/layers.js); "waterfall" mantém o id antigo,
  // que já pode estar salvo nas preferências dos alunos
  layers: [
    {
      id: 'waterfall',
      default: true,
      label: { pt: 'Cascata 3D de fatias anteriores', en: '3D waterfall of earlier slices', es: 'Cascada 3D de cortes anteriores' },
      hint: { pt: 'Cópias de x(τ) e h(t−τ) em outros instantes t (passos 3 e 4)', en: 'Copies of x(τ) and h(t−τ) at other instants t (steps 3 and 4)', es: 'Copias de x(τ) y h(t−τ) en otros instantes t (pasos 3 y 4)' }
    },
    {
      id: 'convProductArea',
      default: true,
      label: { pt: 'Área do produto x(τ)h(t−τ)', en: 'Product area x(τ)h(t−τ)', es: 'Área del producto x(τ)h(t−τ)' },
      hint: { pt: 'Região sombreada cuja área é y(t), com as hachuras de Riemann', en: 'Shaded region whose area is y(t), with Riemann hatching', es: 'Región sombreada cuya área es y(t), con el rayado de Riemann' }
    },
    {
      id: 'convOutputTrace',
      default: true,
      label: { pt: 'Curva y(t) traçada na parede', en: 'y(t) curve traced on the wall', es: 'Curva y(t) trazada en la pared' },
      hint: { pt: 'Resultado acumulado até o t atual (passo 4)', en: 'Result accumulated up to the current t (step 4)', es: 'Resultado acumulado hasta el t actual (paso 4)' }
    },
    {
      id: 'convSupportMarkers',
      default: true,
      label: { pt: 'Bordas do suporte e limites da integral', en: 'Support edges and integral limits', es: 'Bordes del soporte y límites de la integral' },
      hint: { pt: 'Tracejados em t − b e t − a, rótulos das bordas e marcas dos limites', en: 'Dashes at t − b and t − a, edge labels and limit ticks', es: 'Trazos en t − b y t − a, etiquetas de los bordes y marcas de los límites' }
    }
  ],

  // Cena, caderno e galeria vivem em stage-3d.js, notebook.js e ui.js
  renderScene: (scene, dt) => renderConvolutionScene3D(dt),
  notebook: {
    lines: () => convolutionNotebookLines(),
    renderMetric: (el, isEn) => convolutionNotebookMetric(el, isEn),
    table: (container, isEn) => convolutionNotebookTable(container, isEn)
  },
  renderGallery: (gallery, isEn) => renderConvolutionGallery(gallery, isEn),

  slider() {
    if (state.step === 1) {
      return {
        titleKey: 'sliderSweep', ...SWEEP, step: 0.02, keyStep: 0.05,
        get: () => state.tauSweep,
        set: (v) => { state.tauSweep = v; },
        badge: () => `τ = ${state.tauSweep.toFixed(2)}`
      };
    }
    if (state.step === 2) {
      return {
        titleKey: 'sliderFlip', min: 0, max: 3.1416, step: 0.02, keyStep: 0.05,
        get: () => state.flipAngle,
        set: (v) => { state.flipAngle = Math.min(Math.PI, v); },
        badge: () => `θ = ${Math.round((state.flipAngle / Math.PI) * 180)}°`
      };
    }
    return {
      titleKey: state.step === 3 ? 'sliderShift3' : 'sliderShift4', ...SHIFT, step: 0.02, keyStep: 0.05,
      get: () => state.t,
      set: (v) => { state.t = v; },
      badge: () => `t = ${state.t.toFixed(2)}`
    };
  },

  onEnter() {},

  onStepEnter(stepNum, restartAnim) {
    if (stepNum === 1) {
      if (restartAnim) state.tauSweep = -3.0;
    } else if (stepNum === 2) {
      if (restartAnim) state.flipAngle = 0;
    } else {
      state.flipAngle = Math.PI;
    }
  },

  tick(spd, { setStep }) {
    if (state.step === 1) {
      state.tauSweep += 0.035 * spd;
      if (state.tauSweep > SWEEP.max) {
        if (state.seqMode) setStep(2, true);
        else state.tauSweep = -3.2;
      }
    } else if (state.step === 2) {
      if (state.flipAngle < Math.PI) {
        const norm = state.flipAngle / Math.PI;
        const speed = (0.014 + 0.026 * Math.sin(Math.max(0.08, Math.min(0.92, norm)) * Math.PI)) * spd;
        state.flipAngle = Math.min(Math.PI, state.flipAngle + speed);
      } else {
        step2PauseFrames += spd;
        if (step2PauseFrames > 42) {
          step2PauseFrames = 0;
          if (state.seqMode) {
            state.t = SHIFT.min;
            setStep(3, true);
          } else {
            state.flipAngle = 0;
          }
        }
      }
    } else {
      // Passos 3 e 4: desliza t; no modo sequencial encadeia 3 → 4 → 1
      state.t += (state.step === 3 ? 0.022 : 0.02) * spd * boundarySlowdown(state.t);
      if (state.t > SHIFT.max) {
        state.t = SHIFT.min;
        if (state.seqMode) setStep(state.step === 3 ? 4 : 1, true);
      }
    }
  }
});

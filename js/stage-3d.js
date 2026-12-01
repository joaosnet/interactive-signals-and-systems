// ============================================================================
// STAGE-3D.JS — Motor Gráfico 3D/2D Unificado de Alta Precisão (Canvas 2D + Three.js)
// ============================================================================

import { layerOn, strokeScaleFor } from './layers.js';
import { state } from './state.js';
import { reconstructionCurve } from './ctft-extras.js';
import { renderMath, compileSignalExpr, detectSupportAndRegions, makeConvolver } from './math-engine.js';
import { BUILTIN_CONV_PRESETS } from './presets.js';
import { getModule } from './modules/registry.js';
import { tx } from './lang.js';

let canvasContainer = null;
let stageCanvas = null;
let ctx3d = null;
// Câmera em perspectiva: posição e base (frente, direita, cima) recalculadas uma vez
// por quadro em updateCameraFromOrbit e usadas por projectPoint3D em cada ponto.
const FOV_DEG = 38;
const cam = {
  x: 0, y: 0, z: 10,
  fwd: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 },
  w: 384, h: 260, fovScale: 1
};

// Orbit target and spherical parameters with Critically Damped Spring (Emil Kowalski)
export const camOrbit = {
  theta: -0.62,
  phi: 1.05,
  radius: 13.2,
  targetTheta: -0.62,
  targetPhi: 1.05,
  targetRadius: 13.2,
  velTheta: 0,
  velPhi: 0,
  velRadius: 0,
  autoOrient: true,
  target: { x: 1.2, y: 0.42, z: 1.6 }
};

// Ponto para onde a câmera olha; um módulo pode declarar o seu em `cameraTarget`.
const DEFAULT_CAMERA_TARGET = { x: 1.2, y: 0.42, z: 1.6 };

const harmonicMorphWeights = {};

export function setCameraPreset(presetName) {
  state.cameraPreset = presetName;
  camOrbit.autoOrient = true;

  if (state.activeModule === 'fourier') {
    if (presetName === '2d-time') {
      camOrbit.targetTheta = 0.0;
      camOrbit.targetPhi = Math.PI / 2;
      camOrbit.targetRadius = 11.5;
    } else if (presetName === '2d-spec') {
      camOrbit.targetTheta = -Math.PI / 2;
      camOrbit.targetPhi = Math.PI / 2;
      camOrbit.targetRadius = 12.0;
    } else if (presetName === 'top') {
      camOrbit.targetTheta = 0.0;
      camOrbit.targetPhi = 0.05;
      camOrbit.targetRadius = 13.5;
    } else {
      camOrbit.targetTheta = -0.58;
      camOrbit.targetPhi = 1.05;
      camOrbit.targetRadius = 13.2;
    }
  } else {
    if (presetName === '2d-time') {
      camOrbit.targetTheta = 0.0;
      camOrbit.targetPhi = Math.PI / 2;
      camOrbit.targetRadius = 12.0;
    } else if (presetName === '2d-spec') {
      camOrbit.targetTheta = -Math.PI / 2;
      camOrbit.targetPhi = Math.PI / 2;
      camOrbit.targetRadius = 12.2;
    } else if (presetName === 'top') {
      camOrbit.targetTheta = 0.0;
      camOrbit.targetPhi = 0.05;
      camOrbit.targetRadius = 13.8;
    } else {
      camOrbit.targetTheta = -0.62;
      camOrbit.targetPhi = 1.05;
      camOrbit.targetRadius = 13.2;
    }
  }
}

// Compilar as expressões e detectar suportes custa ~5000 avaliações; como
// getEffectiveSignals roda a cada frame, o resultado fica em cache por expressão.
let customSignalCache = { key: null, value: null };

function buildCustomSignals(base, exprX, exprH) {
  const key = `${base.id}|${exprX}|${exprH}|${state.isCommuted}`;
  if (customSignalCache.key === key) return customSignalCache.value;
  const fnX = compileSignalExpr(exprX);
  const fnH = compileSignalExpr(exprH);
  const auto = detectSupportAndRegions(fnX, fnH, exprX, exprH, state.isCommuted);
  const value = {
    ...base,
    exprX,
    exprH,
    fnX,
    fnH,
    supportX: auto.supportX,
    supportH: auto.supportH,
    conv: makeConvolver(fnX, fnH, auto.supportX, auto.supportH),
    regions: auto.regions
  };
  customSignalCache = { key, value };
  return value;
}

export function getEffectiveSignals() {
  let p = BUILTIN_CONV_PRESETS[state.presetKey];
  if (!p) {
    const foundCustom = state.customPresets.find(cp => cp.id === state.presetKey);
    p = foundCustom
      ? buildCustomSignals(foundCustom, foundCustom.exprX, foundCustom.exprH)
      : buildCustomSignals({ id: 'custom_live' }, state.exprX, state.exprH);
  }

  if (!state.isCommuted) {
    return {
      fixedSym: 'x',
      movingSym: 'h',
      exprFixed: p.exprX,
      exprMoving: p.exprH,
      fnFixed: p.fnX,
      fnMoving: p.fnH,
      supportFixed: p.supportX || [0, 3],
      supportMoving: p.supportH || [0, 3],
      conv: p.conv,
      regions: p.regions,
      preset: p
    };
  } else {
    return {
      fixedSym: 'h',
      movingSym: 'x',
      exprFixed: p.exprH,
      exprMoving: p.exprX,
      fnFixed: p.fnH,
      fnMoving: p.fnX,
      supportFixed: p.supportH || [0, 3],
      supportMoving: p.supportX || [0, 3],
      conv: p.conv,
      regions: p.regions,
      preset: p
    };
  }
}

export function getThemePalette() {
  if (state.theme === 'projector') {
    return {
      bgCss: '#ffffff',
      wallFill: 'rgba(241, 245, 249, 0.75)',
      wallBorder: 'rgba(15, 23, 42, 0.45)',
      gridMain: 'rgba(15, 23, 42, 0.32)',
      gridSub: 'rgba(100, 116, 139, 0.22)',
      axis: '#0f172a',
      tickText: '#0f172a',
      x1: '#00449e',
      x1Fill: 'rgba(0, 68, 158, 0.16)',
      x2: '#be123c',
      x2Fill: 'rgba(190, 18, 60, 0.16)',
      prod: '#6b21a8',
      prodFill: 'rgba(107, 33, 168, 0.42)',
      prodSliceFill: 'rgba(107, 33, 168, 0.16)',
      prodSliceStroke: 'rgba(107, 33, 168, 0.55)',
      conv: '#047857',
      convFill: 'rgba(4, 120, 87, 0.25)',
      activePlaneFill: 'rgba(0, 68, 158, 0.05)',
      activePlaneBorder: 'rgba(15, 23, 42, 0.35)',
      specStem: '#047857',
      specSphere: '#047857'
    };
  }
  if (state.theme === 'light') {
    return {
      bgCss: '#f1f5f9',
      wallFill: 'rgba(255, 255, 255, 0.65)',
      wallBorder: 'rgba(100, 116, 139, 0.3)',
      gridMain: 'rgba(71, 85, 105, 0.28)',
      gridSub: 'rgba(148, 163, 184, 0.22)',
      axis: '#1e293b',
      tickText: '#334155',
      x1: '#0284c7',
      x1Fill: 'rgba(2, 132, 199, 0.16)',
      x2: '#e11d48',
      x2Fill: 'rgba(225, 29, 72, 0.15)',
      prod: '#7e22ce',
      prodFill: 'rgba(126, 34, 206, 0.38)',
      prodSliceFill: 'rgba(126, 34, 206, 0.15)',
      prodSliceStroke: 'rgba(126, 34, 206, 0.45)',
      conv: '#059669',
      convFill: 'rgba(5, 150, 105, 0.22)',
      activePlaneFill: 'rgba(2, 132, 199, 0.05)',
      activePlaneBorder: 'rgba(100, 116, 139, 0.3)',
      specStem: '#059669',
      specSphere: '#059669'
    };
  }
  return {
    bgCss: '#090b10',
    wallFill: 'rgba(15, 23, 42, 0.45)',
    wallBorder: 'rgba(148, 163, 184, 0.2)',
    gridMain: 'rgba(148, 163, 184, 0.22)',
    gridSub: 'rgba(71, 85, 105, 0.22)',
    axis: '#94a3b8',
    tickText: '#94a3b8',
    x1: '#38bdf8',
    x1Fill: 'rgba(56, 189, 248, 0.16)',
    x2: '#fb7185',
    x2Fill: 'rgba(251, 113, 133, 0.16)',
    prod: '#c084fc',
    prodFill: 'rgba(168, 85, 247, 0.44)',
    prodSliceFill: 'rgba(168, 85, 247, 0.19)',
    prodSliceStroke: 'rgba(192, 132, 252, 0.55)',
    conv: '#10b981',
    convFill: 'rgba(16, 185, 129, 0.24)',
    activePlaneFill: 'rgba(56, 189, 248, 0.05)',
    activePlaneBorder: 'rgba(148, 163, 184, 0.24)',
    specStem: '#10b981',
    specSphere: '#38bdf8'
  };
}

function stepCriticallyDampedSpring(pos, vel, target, dt) {
  const omega = 14.0;
  const f = 1.0 + 2.0 * dt * omega;
  const oo = omega * omega;
  const hoo = dt * oo;
  const hhoo = dt * hoo;
  const detInv = 1.0 / (f + hhoo);
  const detX = f * pos + dt * vel + hhoo * target;
  const detV = vel + hoo * (target - pos);
  return {
    pos: detX * detInv,
    vel: detV * detInv
  };
}


export function updateCameraFromOrbit(dt = 0.016) {
  if (camOrbit.autoOrient) {
    const safeDt = Math.max(0.004, Math.min(0.05, dt || 0.016));
    const sTheta = stepCriticallyDampedSpring(camOrbit.theta, camOrbit.velTheta || 0, camOrbit.targetTheta, safeDt);
    const sPhi = stepCriticallyDampedSpring(camOrbit.phi, camOrbit.velPhi || 0, camOrbit.targetPhi, safeDt);
    const sRad = stepCriticallyDampedSpring(camOrbit.radius, camOrbit.velRadius || 0, camOrbit.targetRadius, safeDt);
    camOrbit.theta = sTheta.pos;
    camOrbit.velTheta = sTheta.vel;
    camOrbit.phi = sPhi.pos;
    camOrbit.velPhi = sPhi.vel;
    camOrbit.radius = sRad.pos;
    camOrbit.velRadius = sRad.vel;
  }

  const w = canvasContainer ? (canvasContainer.clientWidth || 384) : 384;
  const h = canvasContainer ? (canvasContainer.clientHeight || 260) : 260;
  const aspect = w / Math.max(h, 1);
  const responsiveScale = aspect < 0.85 ? 1.24 : aspect < 1.2 ? 1.08 : 0.95;
  // Em telas estreitas, módulos de cena larga pedem um recuo extra para caber inteiros
  const narrowFit = w < 520 ? (getModule(state.activeModule)?.mobileZoomOut || 1) : 1;
  const r = camOrbit.radius * responsiveScale * narrowFit;

  const sinPhi = Math.sin(camOrbit.phi);
  const cx = camOrbit.target.x + r * sinPhi * Math.sin(camOrbit.theta);
  const cy = camOrbit.target.y + r * Math.cos(camOrbit.phi);
  const cz = camOrbit.target.z + r * Math.cos(camOrbit.theta) * sinPhi;

  // Base da câmera olhando para o alvo, com o eixo y do mundo como "cima"
  const fx = camOrbit.target.x - cx;
  const fy = camOrbit.target.y - cy;
  const fz = camOrbit.target.z - cz;
  const flen = Math.hypot(fx, fy, fz) || 1;
  const fwd = { x: fx / flen, y: fy / flen, z: fz / flen };
  const rlen = Math.hypot(fwd.z, fwd.x) || 1;
  const right = { x: -fwd.z / rlen, y: 0, z: fwd.x / rlen };   // frente × cima do mundo
  cam.x = cx;
  cam.y = cy;
  cam.z = cz;
  cam.fwd = fwd;
  cam.right = right;
  cam.up = {                                                    // direita × frente
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x
  };
  cam.w = w;
  cam.h = h;
  cam.fovScale = (h * 0.5) / Math.tan((FOV_DEG * Math.PI) / 360);
  return { cx, cy, cz };
}

export function projectPoint3D(x, y, z) {
  const dx = x - cam.x;
  const dy = y - cam.y;
  const dz = z - cam.z;
  const zCam = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (zCam <= 0.1) return null; // atrás da câmera (ou colado nela)
  const xCam = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const yCam = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return {
    x: cam.w * 0.5 + (xCam / zCam) * cam.fovScale,
    y: cam.h * 0.5 - (yCam / zCam) * cam.fovScale,
    depth: Math.hypot(dx, dy, dz)
  };
}

function draw3DLine(p1, p2, color, width = 1.5, dash = []) {
  const a = projectPoint3D(p1.x, p1.y, p1.z);
  const b = projectPoint3D(p2.x, p2.y, p2.z);
  if (!a || !b) return;
  ctx3d.save();
  ctx3d.beginPath();
  ctx3d.setLineDash(dash);
  ctx3d.moveTo(a.x, a.y);
  ctx3d.lineTo(b.x, b.y);
  ctx3d.strokeStyle = color;
  ctx3d.lineWidth = width;
  ctx3d.lineCap = 'round';
  ctx3d.stroke();
  ctx3d.restore();
}

let interactiveCurves2D = [];

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
  if (l2 === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

function findHitSignalCurve(localX, localY, thresholdPx = 16) {
  const maxDistSq = thresholdPx * thresholdPx;
  let bestTarget = null;
  let bestDistSq = maxDistSq;
  for (let c = 0; c < interactiveCurves2D.length; c++) {
    const { target, pts2d } = interactiveCurves2D[c];
    for (let i = 0; i < pts2d.length - 1; i++) {
      const dSq = distToSegmentSq(localX, localY, pts2d[i].x, pts2d[i].y, pts2d[i + 1].x, pts2d[i + 1].y);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestTarget = target;
      }
    }
  }
  return bestTarget;
}

function draw3DPolyline(pts3d, color, width = 2.2, dash = [], glow = false, hitTarget = null) {
  if (pts3d.length < 2) return;
  ctx3d.save();
  ctx3d.beginPath();
  ctx3d.setLineDash(dash);
  let started = false;
  const pts2d = hitTarget ? [] : null;
  for (let i = 0; i < pts3d.length; i++) {
    const p = projectPoint3D(pts3d[i].x, pts3d[i].y, pts3d[i].z);
    if (!p) continue;
    if (pts2d) pts2d.push(p);
    if (!started) {
      ctx3d.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx3d.lineTo(p.x, p.y);
    }
  }
  if (pts2d && pts2d.length >= 2) {
    interactiveCurves2D.push({ target: hitTarget, pts2d });
  }
  ctx3d.strokeStyle = color;
  ctx3d.lineWidth = width;
  ctx3d.lineJoin = 'round';
  ctx3d.lineCap = 'round';
  if (glow) {
    ctx3d.shadowColor = color;
    ctx3d.shadowBlur = state.theme === 'dark' ? 14 : (state.theme === 'projector' ? 10 : 8);
  }
  ctx3d.stroke();
  ctx3d.restore();
}

function draw3DPolygon(pts3d, fillColor, strokeColor = null, strokeWidth = 1) {
  if (pts3d.length < 3) return;
  ctx3d.save();
  ctx3d.beginPath();
  let started = false;
  for (let i = 0; i < pts3d.length; i++) {
    const p = projectPoint3D(pts3d[i].x, pts3d[i].y, pts3d[i].z);
    if (!p) continue;
    if (!started) {
      ctx3d.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx3d.lineTo(p.x, p.y);
    }
  }
  ctx3d.closePath();
  if (fillColor) {
    ctx3d.fillStyle = fillColor;
    ctx3d.fill();
  }
  if (strokeColor) {
    ctx3d.strokeStyle = strokeColor;
    ctx3d.lineWidth = strokeWidth;
    ctx3d.stroke();
  }
  ctx3d.restore();
}

function buildCurveAreaPolygon(curvePts) {
  if (curvePts.length < 2) return [];
  const first = curvePts[0];
  const last = curvePts[curvePts.length - 1];
  return [
    { x: first.x, y: 0, z: first.z },
    ...curvePts,
    { x: last.x, y: 0, z: last.z }
  ];
}

export function updateScene3D(dt = 0.016) {
  if (!ctx3d || !stageCanvas) return;
  interactiveCurves2D = [];

  const mod = getModule(state.activeModule);
  Object.assign(camOrbit.target, (mod && mod.cameraTarget) || DEFAULT_CAMERA_TARGET);
  // Cada módulo desenha a própria cena: os novos com a API `scene` (fim do arquivo),
  // os três originais com os renderizadores abaixo.
  if (mod && mod.renderScene) mod.renderScene(scene, dt);
}

// Renderizador da Cena 3D de Convolução Contínua (superfície, fatias e produto)
export function renderConvolutionScene3D(dt = 0.016) {
  if (!ctx3d || !stageCanvas) return;
  const sig = getEffectiveSignals();
  const pal = getThemePalette();

  const w = canvasContainer.clientWidth || 384;
  const h = canvasContainer.clientHeight || 260;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (stageCanvas.width !== Math.floor(w * dpr) || stageCanvas.height !== Math.floor(h * dpr)) {
    stageCanvas.width = Math.floor(w * dpr);
    stageCanvas.height = Math.floor(h * dpr);
  }

  updateCameraFromOrbit(dt);

  ctx3d.save();
  ctx3d.scale(dpr, dpr);
  ctx3d.fillStyle = pal.bgCss;
  ctx3d.fillRect(0, 0, w, h);

  const TAU_MIN = -3.5;
  const TAU_MAX = 6.0;
  const T_MIN = -2.0;
  const T_MAX = 6.0;
  let maxPeak = 1.1;
  let minPeak = 0.0;
  for (let s = TAU_MIN; s <= TAU_MAX; s += 0.25) {
    const vx = sig.fnFixed(s);
    const vh = sig.fnMoving(s);
    if (vx > maxPeak) maxPeak = vx;
    if (vh > maxPeak) maxPeak = vh;
    if (vx < minPeak) minPeak = vx;
    if (vh < minPeak) minPeak = vh;
  }
  const AMP_MAX = maxPeak > 1.25 ? Math.min(2.4, maxPeak + 0.25) : 1.35;
  const AMP_MIN = minPeak < -0.05 ? Math.max(-2.2, minPeak - 0.2) : 0.0;
  const WALL_TAU = 6.0;
  const SAMPLES = 220;
  const dTau = (TAU_MAX - TAU_MIN) / SAMPLES;
  const strokeScale = strokeScaleFor();

  const maxTauStep1 = state.step === 1 ? state.tauSweep : TAU_MAX;
  const effectiveT = state.step >= 3 ? state.t : 0;
  const yNow = sig.conv(effectiveT);

  const isFocusActive = Boolean(state.focusHUDActive);
  const focusTarget = state.focusHUDTarget || 'x';
  const isFixedFocused = isFocusActive && ((!state.isCommuted && focusTarget === 'x') || (state.isCommuted && focusTarget === 'h'));
  const isMovingFocused = isFocusActive && ((!state.isCommuted && focusTarget === 'h') || (state.isCommuted && focusTarget === 'x'));
  const hudPulse = isFocusActive ? (1.0 + 0.22 * Math.sin(performance.now() * 0.007)) : 1.0;

  // 1. Paredes 3D e Grade
  if (layerOn('grid')) {
    if (isFocusActive) ctx3d.globalAlpha = 0.35;
    // Parede Traseira
    draw3DPolygon(
      [
        { x: TAU_MIN, y: AMP_MIN, z: T_MAX },
        { x: TAU_MAX, y: AMP_MIN, z: T_MAX },
        { x: TAU_MAX, y: AMP_MAX, z: T_MAX },
        { x: TAU_MIN, y: AMP_MAX, z: T_MAX }
      ],
      pal.wallFill,
      pal.wallBorder,
      1
    );

    // Parede Lateral Direita (Resposta y(t))
    draw3DPolygon(
      [
        { x: WALL_TAU, y: AMP_MIN, z: T_MIN },
        { x: WALL_TAU, y: AMP_MIN, z: T_MAX },
        { x: WALL_TAU, y: AMP_MAX, z: T_MAX },
        { x: WALL_TAU, y: AMP_MAX, z: T_MIN }
      ],
      pal.wallFill,
      pal.wallBorder,
      1
    );

    // Linhas de Grade no Piso
    for (let tauG = -3; tauG <= 6; tauG += 1) {
      const isZero = tauG === 0;
      draw3DLine({ x: tauG, y: 0, z: T_MIN }, { x: tauG, y: 0, z: T_MAX }, isZero ? pal.axis : pal.gridMain, isZero ? 1.6 * strokeScale : 0.75);
      draw3DLine({ x: tauG, y: AMP_MIN, z: T_MAX }, { x: tauG, y: AMP_MAX, z: T_MAX }, pal.gridSub, 0.6);
    }
    for (let tG = -2; tG <= 6; tG += 1) {
      const isZero = tG === 0;
      draw3DLine({ x: TAU_MIN, y: 0, z: tG }, { x: TAU_MAX, y: 0, z: tG }, isZero ? pal.axis : pal.gridMain, isZero ? 1.6 * strokeScale : 0.75);
      draw3DLine({ x: WALL_TAU, y: AMP_MIN, z: tG }, { x: WALL_TAU, y: AMP_MAX, z: tG }, pal.gridSub, 0.6);
    }

    [-2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0].forEach((ampG) => {
      if (ampG < AMP_MIN || ampG > AMP_MAX) return;
      draw3DLine({ x: TAU_MIN, y: ampG, z: T_MAX }, { x: TAU_MAX, y: ampG, z: T_MAX }, pal.gridSub, 0.65);
      draw3DLine({ x: WALL_TAU, y: ampG, z: T_MIN }, { x: WALL_TAU, y: ampG, z: T_MAX }, pal.gridSub, 0.65);
    });

    draw3DLine({ x: 0, y: Math.min(-0.1, AMP_MIN), z: 0 }, { x: 0, y: AMP_MAX + 0.15, z: 0 }, pal.axis, 1.6 * strokeScale);
    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  // 2. Cascata 3D de Fatias Históricas
  if (state.step >= 3 && layerOn('waterfall')) {
    if (isFocusActive) ctx3d.globalAlpha = 0.22;
    const numSlices = 14;
    const sliceStep = (T_MAX - T_MIN) / numSlices;
    const sliceTValues = [];
    for (let s = 0; s <= numSlices; s++) sliceTValues.push(T_MIN + s * sliceStep);

    sliceTValues.sort((tA, tB) => {
      const pA = projectPoint3D(1.0, 0.3, tA);
      const pB = projectPoint3D(1.0, 0.3, tB);
      return (pB ? pB.depth : 0) - (pA ? pA.depth : 0);
    });

    sliceTValues.forEach((tSlice) => {
      if (Math.abs(tSlice - effectiveT) < 0.18) return;
      const isReached = tSlice <= effectiveT + 0.05;

      const xCurve = [];
      const hCurve = [];
      const prodCurve = [];
      for (let i = 0; i <= SAMPLES; i += 2) {
        const tau = TAU_MIN + i * dTau;
        const xv = sig.fnFixed(tau);
        const hv = sig.fnMoving(tSlice - tau);
        xCurve.push({ x: tau, y: xv, z: tSlice });
        hCurve.push({ x: tau, y: hv, z: tSlice });
        prodCurve.push({ x: tau, y: xv * hv, z: tSlice });
      }

      draw3DPolyline(xCurve, pal.x1Fill, 0.9 * strokeScale);
      draw3DPolyline(hCurve, pal.x2Fill, 0.9 * strokeScale, [3, 3]);

      if (state.step === 4 && isReached) {
        draw3DPolygon(buildCurveAreaPolygon(prodCurve), pal.prodSliceFill, null);
        draw3DPolyline(prodCurve, pal.prodSliceStroke, 1.35 * strokeScale);
      }
    });
    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  // 3. Plano Ativo e Coreografia dos Passos 1 a 4
  const activeZ = state.step >= 3 ? effectiveT : 0.0;
  if (state.step >= 3) {
    if (isFocusActive) ctx3d.globalAlpha = 0.35;
    draw3DPolygon(
      [
        { x: TAU_MIN, y: 0, z: activeZ },
        { x: TAU_MAX, y: 0, z: activeZ },
        { x: TAU_MAX, y: AMP_MAX * 0.92, z: activeZ },
        { x: TAU_MIN, y: AMP_MAX * 0.92, z: activeZ }
      ],
      pal.activePlaneFill,
      pal.activePlaneBorder,
      1
    );
    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  // 3.1 Curva Fixa x(τ)
  const fixedTarget = state.isCommuted ? 'h' : 'x';
  const movingTarget = state.isCommuted ? 'x' : 'h';
  const fixedPts = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const tau = TAU_MIN + i * dTau;
    if (tau <= maxTauStep1) fixedPts.push({ x: tau, y: sig.fnFixed(tau), z: activeZ });
  }
  const fixedWidth = (isFixedFocused ? 4.2 * hudPulse : (isFocusActive ? 1.6 : 2.6)) * strokeScale;
  ctx3d.globalAlpha = isFixedFocused ? 1.0 : (isFocusActive ? 0.28 : 1.0);
  draw3DPolygon(buildCurveAreaPolygon(fixedPts), pal.x1Fill, null);
  draw3DPolyline(fixedPts, pal.x1, fixedWidth, [], isFixedFocused, fixedTarget);
  ctx3d.globalAlpha = 1.0;

  // 3.2 Curva Móvel
  if (state.step === 1) {
    const movZ = 1.4;
    const movPts = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const tau = TAU_MIN + i * dTau;
      if (tau <= maxTauStep1) movPts.push({ x: tau, y: sig.fnMoving(tau), z: movZ });
    }
    const movWidth = (isMovingFocused ? 4.2 * hudPulse : (isFocusActive ? 1.6 : 2.6)) * strokeScale;
    ctx3d.globalAlpha = isMovingFocused ? 1.0 : (isFocusActive ? 0.28 : 1.0);
    draw3DPolygon(buildCurveAreaPolygon(movPts), pal.x2Fill, null);
    draw3DPolyline(movPts, pal.x2, movWidth, [], isMovingFocused, movingTarget);
    ctx3d.globalAlpha = 1.0;

    const tauCur = state.tauSweep;
    const vf = sig.fnFixed(tauCur);
    const vm = sig.fnMoving(tauCur);
    draw3DLine({ x: tauCur, y: 0, z: 0 }, { x: tauCur, y: vf, z: 0 }, pal.conv, 2.2 * strokeScale);
    draw3DLine({ x: tauCur, y: 0, z: 0 }, { x: tauCur, y: 0, z: movZ }, pal.conv, 1.5 * strokeScale, [4, 3]);
    draw3DLine({ x: tauCur, y: 0, z: movZ }, { x: tauCur, y: vm, z: movZ }, pal.conv, 2.2 * strokeScale);
  } else if (state.step === 2) {
    const ghostPts = [];
    const rotatedPts = [];
    const cosA = Math.cos(state.flipAngle);
    const sinA = Math.sin(state.flipAngle);

    for (let i = 0; i <= SAMPLES; i++) {
      const tau = TAU_MIN + i * dTau;
      const hv = sig.fnMoving(tau);
      ghostPts.push({ x: tau, y: hv, z: 0.0 });
      rotatedPts.push({ x: tau * cosA, y: hv, z: tau * sinA * 0.75 });
    }
    draw3DPolygon(buildCurveAreaPolygon(ghostPts), pal.x2Fill, null);
    draw3DPolyline(ghostPts, pal.x2, 1.3 * strokeScale, [4, 4]);

    [1.5, 3.0].forEach((rArc) => {
      const arcPts = [];
      for (let k = 0; k <= 36; k++) {
        const ang = (state.flipAngle * k) / 36;
        arcPts.push({ x: rArc * Math.cos(ang), y: 0.05, z: rArc * Math.sin(ang) * 0.75 });
      }
      draw3DPolyline(arcPts, pal.x2, 1.5 * strokeScale, [3, 3]);
    });

    const rotWidth = (isMovingFocused ? 4.2 * hudPulse : (isFocusActive ? 1.6 : 2.8)) * strokeScale;
    ctx3d.globalAlpha = isMovingFocused ? 1.0 : (isFocusActive ? 0.28 : 1.0);
    draw3DPolygon(buildCurveAreaPolygon(rotatedPts), pal.x2Fill, null);
    draw3DPolyline(rotatedPts, pal.x2, rotWidth, [], isMovingFocused, movingTarget);
    ctx3d.globalAlpha = 1.0;
  } else {
    // Passos 3 e 4
    const shiftedPts = [];
    const prodPts = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const tau = TAU_MIN + i * dTau;
      const xv = sig.fnFixed(tau);
      const hv = sig.fnMoving(effectiveT - tau);
      shiftedPts.push({ x: tau, y: hv, z: activeZ });
      prodPts.push({ x: tau, y: xv * hv, z: activeZ });
    }

    const shiftWidth = (isMovingFocused ? 4.2 * hudPulse : (isFocusActive ? 1.6 : 2.5)) * strokeScale;
    ctx3d.globalAlpha = isMovingFocused ? 1.0 : (isFocusActive ? 0.28 : 1.0);
    draw3DPolygon(buildCurveAreaPolygon(shiftedPts), pal.x2Fill, null);
    draw3DPolyline(shiftedPts, pal.x2, shiftWidth, [], isMovingFocused, movingTarget);
    ctx3d.globalAlpha = 1.0;

    // Camada "convSupportMarkers": bordas t - b e t - a de h(t-τ) e, no passo 4,
    // os limites da integral (max das bordas esquerdas, min das direitas)
    if (layerOn('convSupportMarkers')) {
      const [mA, mB] = sig.supportMoving;
      [effectiveT - mB, effectiveT - mA].forEach((edgeTau) => {
        if (Number.isFinite(edgeTau) && edgeTau >= TAU_MIN && edgeTau <= TAU_MAX) {
          draw3DLine({ x: edgeTau, y: -0.08, z: activeZ }, { x: edgeTau, y: 1.18, z: activeZ }, pal.x2, 1.4 * strokeScale, [4, 3]);
        }
      });
      const [fA, fB] = sig.supportFixed;
      const lowLim = Math.max(fA, effectiveT - mB);
      const highLim = Math.min(fB, effectiveT - mA);
      if (state.step === 4 && highLim > lowLim) {
        [lowLim, highLim].forEach((limTau) => {
          if (Number.isFinite(limTau) && limTau >= TAU_MIN && limTau <= TAU_MAX) {
            draw3DLine({ x: limTau, y: 0, z: activeZ - 0.35 }, { x: limTau, y: 0, z: activeZ + 0.35 }, pal.prod, 2.6 * strokeScale);
          }
        });
      }
    }

    // Camada "convProductArea": área sob x(τ)h(t-τ), hachuras de Riemann e a curva do produto
    if (layerOn('convProductArea')) {
      if (isFocusActive) ctx3d.globalAlpha = 0.22;
      const prodPoly = buildCurveAreaPolygon(prodPts);
      draw3DPolygon(prodPoly, pal.prodFill, null);

      // Hachuras de Riemann
      for (let i = 0; i <= SAMPLES; i += 6) {
        const tau = TAU_MIN + i * dTau;
        const pv = sig.fnFixed(tau) * sig.fnMoving(effectiveT - tau);
        if (Math.abs(pv) > 0.015) {
          draw3DLine({ x: tau, y: 0, z: activeZ }, { x: tau, y: pv, z: activeZ }, pal.prod, 0.85 * strokeScale);
        }
      }
      draw3DPolyline(prodPts, pal.prod, 2.8 * strokeScale, [], true);
      if (isFocusActive) ctx3d.globalAlpha = 1.0;
    }
  }

  // 4. Curva Resultante y(t) na parede lateral (camada "convOutputTrace")
  if (state.step === 4 && layerOn('convOutputTrace')) {
    if (isFocusActive) ctx3d.globalAlpha = 0.22;
    const fullConvPts = [];
    for (let i = 0; i <= 100; i++) {
      const tc = T_MIN + (T_MAX - T_MIN) * (i / 100);
      fullConvPts.push({ x: WALL_TAU, y: sig.conv(tc), z: tc });
    }
    draw3DPolyline(fullConvPts, pal.gridMain, 1.2 * strokeScale, [3, 3]);

    const convPts = [];
    for (let i = 0; i <= 100; i++) {
      const tc = T_MIN + (effectiveT - T_MIN) * (i / 100);
      convPts.push({ x: WALL_TAU, y: sig.conv(tc), z: tc });
    }
    draw3DPolygon(buildCurveAreaPolygon(convPts), pal.convFill, null);
    draw3DPolyline(convPts, pal.conv, 3.2 * strokeScale, [], true);

    draw3DLine({ x: WALL_TAU, y: 0, z: effectiveT }, { x: WALL_TAU, y: yNow, z: effectiveT }, pal.conv, 2.0 * strokeScale);

    const pMarker = projectPoint3D(WALL_TAU, yNow, effectiveT);
    if (pMarker) {
      const pulseRadius = 7 + 2.5 * Math.sin(performance.now() * 0.008);
      ctx3d.beginPath();
      ctx3d.arc(pMarker.x, pMarker.y, pulseRadius, 0, Math.PI * 2);
      ctx3d.strokeStyle = pal.conv;
      ctx3d.lineWidth = 1.8;
      ctx3d.stroke();

      ctx3d.beginPath();
      ctx3d.arc(pMarker.x, pMarker.y, 4.8, 0, Math.PI * 2);
      ctx3d.fillStyle = pal.conv;
      ctx3d.fill();
    }
    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  ctx3d.restore();
  updateFloatingLabels(sig, effectiveT, yNow, WALL_TAU);
}

// Renderizador da Cena 3D de Fourier com Parede de Espectro
export function renderFourierScene3D(dt = 0.016) {
  if (!ctx3d || !stageCanvas) return;
  const calc = state.fourierCalculated;
  if (!calc) return;
  const pal = getThemePalette();

  const w = canvasContainer.clientWidth || 384;
  const h = canvasContainer.clientHeight || 260;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (stageCanvas.width !== Math.floor(w * dpr) || stageCanvas.height !== Math.floor(h * dpr)) {
    stageCanvas.width = Math.floor(w * dpr);
    stageCanvas.height = Math.floor(h * dpr);
  }

  updateCameraFromOrbit(dt);

  ctx3d.save();
  ctx3d.scale(dpr, dpr);
  ctx3d.fillStyle = pal.bgCss;
  ctx3d.fillRect(0, 0, w, h);

  const T0 = calc.T0;
  const tNow = state.t;
  const strokeScale = strokeScaleFor();
  const cycles = state.waterfallCycles || 2;

  const T_MIN = -T0 * (cycles * 0.5);
  const T_MAX = T0 * (cycles * 0.5);
  const AMP_MAX = 1.35;
  const AMP_MIN = -1.25;
  const N_HARM = calc.harmonics.length;
  const Z_MAX = Math.max(4.0, N_HARM * 0.45 + 0.5);

  const isFocusActive = Boolean(state.focusHUDActive);
  const hudPulse = isFocusActive ? (1.0 + 0.22 * Math.sin(performance.now() * 0.007)) : 1.0;

  // 1. Parede Traseira e Piso da Caixa 3D
  if (layerOn('grid')) {
    if (isFocusActive) ctx3d.globalAlpha = 0.35;
    draw3DPolygon(
      [
        { x: T_MIN, y: AMP_MIN, z: Z_MAX },
        { x: T_MAX, y: AMP_MIN, z: Z_MAX },
        { x: T_MAX, y: AMP_MAX, z: Z_MAX },
        { x: T_MIN, y: AMP_MAX, z: Z_MAX }
      ],
      pal.wallFill,
      pal.wallBorder,
      1
    );

    // Parede Lateral Direita (Espectro Discreto)
    if (layerOn('spectrumWall')) {
      draw3DPolygon(
        [
          { x: T_MAX, y: 0, z: 0 },
          { x: T_MAX, y: 0, z: Z_MAX },
          { x: T_MAX, y: AMP_MAX, z: Z_MAX },
          { x: T_MAX, y: AMP_MAX, z: 0 }
        ],
        pal.wallFill,
        pal.wallBorder,
        1
      );
    }

    for (let tv = Math.ceil(T_MIN); tv <= Math.floor(T_MAX); tv += 1) {
      draw3DLine({ x: tv, y: 0, z: 0 }, { x: tv, y: 0, z: Z_MAX }, tv === 0 ? pal.axis : pal.gridMain, tv === 0 ? 1.6 * strokeScale : 0.75);
    }
    draw3DLine({ x: 0, y: AMP_MIN, z: 0 }, { x: 0, y: AMP_MAX + 0.15, z: 0 }, pal.axis, 1.5 * strokeScale);
    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  // 2. Sinal Original Periódico f(t) no plano frontal z = 0
  const origPts = [];
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const tv = T_MIN + (i / steps) * (T_MAX - T_MIN);
    origPts.push({ x: tv, y: calc.fPeriodic(tv), z: 0 });
  }
  const origWidth = (isFocusActive ? 4.2 * hudPulse : 2.5) * strokeScale;
  draw3DPolyline(origPts, pal.x1, origWidth, [], isFocusActive, 'fourier');

  if (isFocusActive) ctx3d.globalAlpha = 0.28;

  // 3. Linha e Plano do Nível Médio DC a0 em z = 0
  if (layerOn('fourierDC')) {
    draw3DLine({ x: T_MIN, y: calc.a0, z: 0 }, { x: T_MAX, y: calc.a0, z: 0 }, pal.prod, 1.8 * strokeScale, [4, 3]);
  }
  const showHarmonics = layerOn('fourierHarmonics');

  // 4. Harmônicas Individuais ao Longo do Eixo de Profundidade z = n (Alinhadas em fase com f(t) e S_N(t))
  const harmCrossPoints = [];
  calc.harmonics.forEach((hItem, idx) => {
    const prevW = harmonicMorphWeights[hItem.n] ?? 0.15;
    const morphW = prevW + (1.0 - prevW) * 0.22;
    harmonicMorphWeights[hItem.n] = morphW;

    const zPos = (idx + 1) * 0.45;
    const isHighlighted = state.highlightedHarmonic === hItem.n;
    const isDimmed = state.highlightedHarmonic !== null && !isHighlighted;
    const harmColor = isHighlighted ? '#f59e0b' : (isDimmed ? 'rgba(192, 132, 252, 0.25)' : pal.prod);
    const harmWidth = (isHighlighted ? 3.0 : 1.4) * strokeScale;

    const harmPts = [];
    const nw0 = hItem.nw0;
    for (let i = 0; i <= steps; i++) {
      const tv = T_MIN + (i / steps) * (T_MAX - T_MIN);
      const yVal = (hItem.an * Math.cos(nw0 * tv) + hItem.bn * Math.sin(nw0 * tv)) * morphW;
      harmPts.push({ x: tv, y: yVal, z: zPos });
    }
    if (showHarmonics) draw3DPolyline(harmPts, harmColor, harmWidth);

    const yInst = (hItem.an * Math.cos(nw0 * tNow) + hItem.bn * Math.sin(nw0 * tNow)) * morphW;
    harmCrossPoints.push({ x: tNow, y: yInst, z: zPos, color: harmColor, isHighlighted });

    // 5. Hastes do Espectro Discreto na Parede Lateral x = T_MAX (Colapso Espectral 3D -> 2D)
    if (layerOn('spectrumWall')) {
      const stemHeight = (state.fourierForm === 'exp' ? hItem.dnMagnitude : hItem.cn) * morphW;
      const stemTop = { x: T_MAX, y: stemHeight, z: zPos };
      const stemColor = isHighlighted ? '#f59e0b' : pal.conv;
      draw3DLine({ x: T_MAX, y: 0, z: zPos }, stemTop, stemColor, (isHighlighted ? 3.2 : 2.2) * strokeScale);

      const dotProj = projectPoint3D(stemTop.x, stemTop.y, stemTop.z);
      if (dotProj) {
        ctx3d.beginPath();
        ctx3d.arc(dotProj.x, dotProj.y, (isHighlighted ? 5.5 : 3.8) * strokeScale, 0, Math.PI * 2);
        ctx3d.fillStyle = stemColor;
        ctx3d.fill();
        ctx3d.strokeStyle = '#ffffff';
        ctx3d.lineWidth = 1.2;
        ctx3d.stroke();
      }
    }
  });

  // Haste DC a0 na parede lateral
  if (layerOn('spectrumWall')) {
    const dcHeight = Math.abs(calc.a0);
    draw3DLine({ x: T_MAX, y: 0, z: 0 }, { x: T_MAX, y: dcHeight, z: 0 }, pal.conv, 2.4 * strokeScale);
    const dcDot = projectPoint3D(T_MAX, dcHeight, 0);
    if (dcDot) {
      ctx3d.beginPath();
      ctx3d.arc(dcDot.x, dcDot.y, 4.0 * strokeScale, 0, Math.PI * 2);
      ctx3d.fillStyle = pal.conv;
      ctx3d.fill();
    }
  }

  // 6. Curva Reconstruída SN(t) no plano z = 0.1 (sempre alinhada sobre f(t))
  const recPts = [];
  for (let i = 0; i <= steps; i++) {
    const tv = T_MIN + (i / steps) * (T_MAX - T_MIN);
    recPts.push({ x: tv, y: calc.reconstruct(tv), z: 0.1 });
  }
  const reconColor = state.theme === 'projector' ? '#be123c' : '#10b981';
  if (layerOn('fourierSynthesis')) draw3DPolyline(recPts, reconColor, 2.6 * strokeScale);

  // 7. Plano e Cursor Transversal de Varredura Temporal t ao longo de todas as harmônicas
  if (layerOn('fourierScan') && tNow >= T_MIN && tNow <= T_MAX) {
    draw3DPolygon(
      [
        { x: tNow, y: AMP_MIN * 0.72, z: 0 },
        { x: tNow, y: AMP_MIN * 0.72, z: Z_MAX },
        { x: tNow, y: AMP_MAX * 0.85, z: Z_MAX },
        { x: tNow, y: AMP_MAX * 0.85, z: 0 }
      ],
      pal.activePlaneFill,
      pal.activePlaneBorder,
      0.8
    );

    (showHarmonics ? harmCrossPoints : []).forEach((hp) => {
      draw3DLine({ x: hp.x, y: 0, z: hp.z }, { x: hp.x, y: hp.y, z: hp.z }, hp.color, (hp.isHighlighted ? 2.0 : 1.1) * strokeScale);
      const pDot = projectPoint3D(hp.x, hp.y, hp.z);
      if (pDot) {
        ctx3d.beginPath();
        ctx3d.arc(pDot.x, pDot.y, (hp.isHighlighted ? 3.5 : 2.3) * strokeScale, 0, Math.PI * 2);
        ctx3d.fillStyle = hp.color;
        ctx3d.fill();
      }
    });
  }

  const recNow = calc.reconstruct(tNow);
  draw3DLine({ x: tNow, y: 0, z: 0.1 }, { x: tNow, y: recNow, z: 0.1 }, pal.conv, 2.0 * strokeScale);
  draw3DLine({ x: tNow, y: -0.05, z: 0 }, { x: tNow, y: -0.05, z: Z_MAX }, 'rgba(16, 185, 129, 0.45)', 1.2 * strokeScale, [3, 3]);
  const ptRec = projectPoint3D(tNow, recNow, 0.1);
  if (ptRec) {
    ctx3d.fillStyle = pal.conv;
    ctx3d.beginPath();
    ctx3d.arc(ptRec.x, ptRec.y, 5.0 * strokeScale, 0, Math.PI * 2);
    ctx3d.fill();
    ctx3d.strokeStyle = '#ffffff';
    ctx3d.lineWidth = 1.5;
    ctx3d.stroke();
  }

  if (isFocusActive) ctx3d.globalAlpha = 1.0;

  ctx3d.restore();
  updateFloatingLabelsFourier(calc, tNow, Z_MAX);
}

function setLabelMath(id, latex, allowEdit = true) {
  const el = document.getElementById(id);
  if (!el) return;
  const isEditable = allowEdit && (id === 'lbl-x1' || (id === 'lbl-x2' && state.activeModule === 'convolution'));
  const cacheKey = `${latex}|${isEditable}|${state.lang}`;
  if (el.dataset.lastLatex === cacheKey) return;
  el.dataset.lastLatex = cacheKey;

  if (isEditable) {
    el.innerHTML = `<span class="lbl-math-inner"></span><span class="lbl-edit-badge" aria-hidden="true"><svg class="w-2 h-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg></span>`;
    const mathSpan = el.querySelector('.lbl-math-inner');
    renderMath(mathSpan, latex, false);
    const isEn = state.lang === 'en';
    el.title = isEn ? 'Click to edit signal formula' : tx('Clique para editar a fórmula deste sinal', 'Haz clic para editar la fórmula de esta señal');
    el.classList.add('label-3d-editable');
  } else {
    el.classList.remove('label-3d-editable');
    el.removeAttribute('title');
    renderMath(el, latex, false);
  }
}

function hideAllFloatingLabels() {
  ['lbl-tau', 'lbl-t', 'lbl-z', 'lbl-x1', 'lbl-x2', 'lbl-conv', 'lbl-b1', 'lbl-b2'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.opacity = '0';
  });
}

function layoutFloatingLabels(placements) {
  const w = canvasContainer ? (canvasContainer.clientWidth || 384) : 384;
  const h = canvasContainer ? (canvasContainer.clientHeight || 260) : 260;
  const minX = 28;
  const maxX = Math.max(minX + 10, w - 28);
  const minY = 44;
  const maxY = Math.max(minY + 10, h - 42);

  const visibleNodes = [];
  placements.forEach((item) => {
    const el = document.getElementById(item.id);
    if (!el) return;
    if (!item.visible) {
      el.style.opacity = '0';
      return;
    }
    const pt = projectPoint3D(item.x, item.y, item.z);
    if (!pt || pt.x < -30 || pt.x > w + 30 || pt.y < -30 || pt.y > h + 30) {
      el.style.opacity = '0';
      return;
    }
    visibleNodes.push({
      id: item.id,
      el,
      px: Math.max(minX, Math.min(maxX, pt.x)),
      py: Math.max(minY, Math.min(maxY, pt.y)),
      priority: item.priority || 1
    });
  });

  // Separação 2D anti-colisão (especialmente importante no viewport compacto mobile)
  const minDx = w < 500 ? 64 : 56;
  const minDy = w < 500 ? 22 : 20;
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < visibleNodes.length; i++) {
      for (let j = i + 1; j < visibleNodes.length; j++) {
        const a = visibleNodes[i];
        const b = visibleNodes[j];
        const dx = Math.abs(a.px - b.px);
        const dy = b.py - a.py;
        if (dx < minDx && Math.abs(dy) < minDy) {
          const push = (minDy - Math.abs(dy)) * 0.55;
          const dir = dy >= 0 ? 1 : -1;
          a.py = Math.max(minY, Math.min(maxY, a.py - dir * push));
          b.py = Math.max(minY, Math.min(maxY, b.py + dir * push));
        }
      }
    }
  }

  visibleNodes.forEach((node) => {
    node.el.style.opacity = '1';
    node.el.style.left = `${node.px}px`;
    node.el.style.top = `${node.py}px`;
  });
}

function updateFloatingLabels(sig, effectiveT, yNow, WALL_X) {
  const livePill = document.getElementById('stage-live-pill');
  if (livePill) {
    const isEn = state.lang === 'en';
    const latex = state.step === 1
      ? `\\text{${isEn ? 'Step 1' : tx('Passo 1', 'Paso 1')}} \\; (t \\to \\tau): \\; \\tau = ${state.tauSweep.toFixed(2)}`
      : state.step === 2
      ? `\\text{${isEn ? 'Step 2' : tx('Passo 2', 'Paso 2')}} \\; (\\theta = ${Math.round((state.flipAngle / Math.PI) * 180)}^\\circ)`
      : state.step === 3
      ? `\\text{${isEn ? 'Step 3' : tx('Passo 3', 'Paso 3')}} \\; (t = ${effectiveT.toFixed(2)})`
      : `y(${effectiveT.toFixed(2)}) = ${yNow.toFixed(4)}`;
    if (livePill.dataset.lastLatex !== latex) {
      livePill.dataset.lastLatex = latex;
      renderMath(livePill, latex, false);
    }
  }

  if (!layerOn('labels')) {
    hideAllFloatingLabels();
    return;
  }

  setLabelMath('lbl-tau', '\\tau');
  setLabelMath('lbl-t', 't');
  setLabelMath('lbl-z', '\\text{Amp}');
  setLabelMath('lbl-x1', `${sig.fixedSym}(\\tau)`);
  setLabelMath(
    'lbl-x2',
    state.step === 1
      ? `${sig.movingSym}(\\tau)`
      : state.step === 2
      ? `${sig.movingSym}(-\\tau)`
      : `${sig.movingSym}(t-\\tau)`
  );
  setLabelMath('lbl-conv', 'y(t)');

  const activeZ = state.step >= 3 ? effectiveT : 0.0;
  const [mA, mB] = sig.supportMoving;
  // Rótulos das bordas acompanham a camada dos marcadores de suporte
  const markersOn = layerOn('convSupportMarkers');
  const showB1 = markersOn && state.step >= 3 && Number.isFinite(mB);
  const showB2 = markersOn && state.step >= 3 && Number.isFinite(mA);
  const b1Val = showB1 ? effectiveT - mB : 0;
  const b2Val = showB2 ? effectiveT - mA : 0;

  if (showB1) {
    const elB1 = document.getElementById('lbl-b1');
    if (elB1) {
      delete elB1.dataset.lastLatex;
      elB1.textContent = mB === 0 ? `t=${b1Val.toFixed(1)}` : `${-mB}+t=${b1Val.toFixed(1)}`;
    }
  }
  if (showB2) {
    const elB2 = document.getElementById('lbl-b2');
    if (elB2) {
      delete elB2.dataset.lastLatex;
      elB2.textContent = mA === 0 ? `t=${b2Val.toFixed(1)}` : `${-mA}+t=${b2Val.toFixed(1)}`;
    }
  }

  layoutFloatingLabels([
    { id: 'lbl-tau', x: 1.2, y: -0.22, z: -2.6, visible: true },
    { id: 'lbl-t', x: WALL_X + 0.85, y: -0.18, z: 2.2, visible: true },
    { id: 'lbl-z', x: -3.5, y: 1.48, z: 6.0, visible: true },
    { id: 'lbl-x1', x: 0.4, y: Math.max(0.7, sig.fnFixed(0.3)) + 0.25, z: activeZ, visible: true },
    { id: 'lbl-x2', x: effectiveT - 1.1, y: 1.18, z: state.step === 1 ? 1.4 : activeZ, visible: true },
    { id: 'lbl-conv', x: WALL_X, y: yNow + 0.28, z: effectiveT, visible: state.step === 4 && layerOn('convOutputTrace') },
    { id: 'lbl-b1', x: b1Val, y: -0.2, z: activeZ, visible: showB1 },
    { id: 'lbl-b2', x: b2Val, y: -0.2, z: activeZ, visible: showB2 }
  ]);
}

function updateFloatingLabelsFourier(calc, tNow, Z_MAX) {
  const livePill = document.getElementById('stage-live-pill');
  if (livePill) {
    const latex = `S_{${calc.harmonics.length}}(${tNow.toFixed(2)}) = ${calc.reconstruct(tNow).toFixed(4)} \\quad (\\eta = ${calc.efficiency.toFixed(1)}\\%)`;
    if (livePill.dataset.lastLatex !== latex) {
      livePill.dataset.lastLatex = latex;
      renderMath(livePill, latex, false);
    }
  }

  if (!layerOn('labels')) {
    hideAllFloatingLabels();
    return;
  }

  setLabelMath('lbl-tau', 't');
  setLabelMath('lbl-t', 'n\\omega_0');
  setLabelMath('lbl-z', '\\text{Amp}');
  setLabelMath('lbl-x1', 'f(t)');
  setLabelMath('lbl-x2', 'S_N(t)');
  setLabelMath('lbl-conv', state.fourierForm === 'exp' ? '|D_n|' : '|C_n|');

  const cycles = state.waterfallCycles || 2;
  const T_MAX = calc.T0 * (cycles * 0.5);

  layoutFloatingLabels([
    { id: 'lbl-tau', x: 1.8, y: -0.22, z: 0, visible: true },
    { id: 'lbl-t', x: 0.0, y: -0.2, z: Z_MAX * 0.7, visible: true },
    { id: 'lbl-z', x: -2.5, y: 1.45, z: 0, visible: true },
    { id: 'lbl-x1', x: 0.5, y: calc.fPeriodic(0.5) + 0.25, z: 0, visible: true },
    { id: 'lbl-x2', x: tNow, y: calc.reconstruct(tNow) + 0.28, z: 0.1, visible: layerOn('fourierSynthesis') },
    { id: 'lbl-conv', x: T_MAX, y: 1.15, z: Z_MAX * 0.4, visible: layerOn('spectrumWall') },
    { id: 'lbl-b1', x: 0, y: 0, z: 0, visible: false },
    { id: 'lbl-b2', x: 0, y: 0, z: 0, visible: false }
  ]);
}

// ============================================================================
// Renderizador da Cena 3D de Transformada de Fourier Contínua (CTFT)
// Com Espectro de Magnitude |X(w)|, Fase ∠X(w) e Ponte de Khutoryansky (T0 -> inf)
// ============================================================================
export function renderCTFTScene3D(dt = 0.016) {
  if (!ctx3d || !stageCanvas) return;
  const calc = state.ctftCalculated;
  if (!calc) return;
  const pal = getThemePalette();

  const w = canvasContainer.clientWidth || 384;
  const h = canvasContainer.clientHeight || 260;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (stageCanvas.width !== Math.floor(w * dpr) || stageCanvas.height !== Math.floor(h * dpr)) {
    stageCanvas.width = Math.floor(w * dpr);
    stageCanvas.height = Math.floor(h * dpr);
  }

  updateCameraFromOrbit(dt);

  ctx3d.save();
  ctx3d.scale(dpr, dpr);
  ctx3d.fillStyle = pal.bgCss;
  ctx3d.fillRect(0, 0, w, h);

  const strokeScale = strokeScaleFor();
  const isFocusActive = Boolean(state.focusHUDActive);
  const hudPulse = isFocusActive ? (1.0 + 0.22 * Math.sin(performance.now() * 0.007)) : 1.0;

  const T_MIN = -5.0;
  const T_MAX = 5.0;
  const AMP_MIN = -1.2;
  const AMP_MAX = 2.4;
  const Z_MAX = 5.0;
  const showPhaseCurve = layerOn('phaseSpectrum') && (state.step === 2 || state.step === 3);

  // 1. Parede Traseira e Piso da Caixa 3D
  if (layerOn('grid')) {
    if (isFocusActive) ctx3d.globalAlpha = 0.35;
    draw3DPolygon(
      [
        { x: T_MIN, y: AMP_MIN, z: Z_MAX },
        { x: T_MAX, y: AMP_MIN, z: Z_MAX },
        { x: T_MAX, y: AMP_MAX, z: Z_MAX },
        { x: T_MIN, y: AMP_MAX, z: Z_MAX }
      ],
      pal.wallFill,
      pal.wallBorder,
      1
    );

    // Eixos do Domínio do Tempo (Plano Frontal z = 0)
    draw3DLine({ x: T_MIN, y: 0, z: 0 }, { x: T_MAX, y: 0, z: 0 }, pal.axis, 1.6 * strokeScale);
    draw3DLine({ x: 0, y: AMP_MIN, z: 0 }, { x: 0, y: AMP_MAX, z: 0 }, pal.axis, 1.6 * strokeScale);

    // Eixo de Frequência / Profundidade (z = 0 -> Z_MAX)
    draw3DLine({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: Z_MAX }, pal.axis, 1.6 * strokeScale);

    // Parede Traseira: Eixos da Frequência
    draw3DLine({ x: T_MIN, y: 0, z: Z_MAX }, { x: T_MAX, y: 0, z: Z_MAX }, pal.gridMain, 1.2 * strokeScale);
    draw3DLine({ x: 0, y: AMP_MIN, z: Z_MAX }, { x: 0, y: AMP_MAX, z: Z_MAX }, pal.gridMain, 1.2 * strokeScale);

    if (isFocusActive) ctx3d.globalAlpha = 1.0;
  }

  // 2. Sinal no Domínio do Tempo x(t) no plano frontal z = 0
  const timePts = [];
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const tVal = T_MIN + (i / steps) * (T_MAX - T_MIN);
    timePts.push({ x: tVal, y: calc.fnTime(tVal), z: 0 });
  }
  const timeWidth = (isFocusActive ? 4.2 * hudPulse : 2.5) * strokeScale;
  draw3DPolyline(timePts, pal.x1, timeWidth, [], isFocusActive, 'ctft');

  // Preenchimento de área sob x(t)
  const timeArea = buildCurveAreaPolygon(timePts);
  if (timeArea.length > 2) {
    draw3DPolygon(timeArea, pal.x1Fill, null, 0);
  }

  // Propriedade ativa: o x(t) original fica como "fantasma" atrás de y(t)
  if (calc.base && layerOn('ctftGhost')) {
    const ghostPts = [];
    for (let i = 0; i <= steps; i++) {
      const tVal = T_MIN + (i / steps) * (T_MAX - T_MIN);
      ghostPts.push({ x: tVal, y: calc.base.fnTime(tVal), z: 0 });
    }
    ctx3d.globalAlpha = 0.5;
    draw3DPolyline(ghostPts, pal.x1, 1.4 * strokeScale, [5, 4]);
    ctx3d.globalAlpha = 1.0;
  }

  // Transformada inversa: reconstrução x_W(t) usando só a banda |ω| ≤ W
  const inverseW = calc.mode === 'inverse' ? calc.value : null;
  if (inverseW !== null) {
    const recPts = reconstructionCurve(calc, inverseW, T_MIN, T_MAX, steps).map((p) => ({ x: p.t, y: p.y, z: 0 }));
    draw3DPolyline(recPts, pal.prod, 2.6 * strokeScale);
  }

  // Modo foco: só x(t) fica em destaque; o restante da cena esmaece (como na série de Fourier)
  if (isFocusActive) ctx3d.globalAlpha = 0.28;

  // 2.1 Núcleo da transformada na frequência da sonda ω (passos 1 a 3):
  //   x(t)·e^{-jωt} = x(t)cos(ωt) − j·x(t)sin(ωt)
  // A parte real fica no plano z = Z_RE e a imaginária em z = Z_IM. A área com
  // sinal sob cada produto é Re{X(ω)} e Im{X(ω)}: verde onde soma, vermelho onde
  // subtrai. As portadoras cos(ωt) e −sin(ωt) aparecem finas, como a "régua"
  // que mede x(t) naquela frequência.
  const W_SPAN = 16.0;
  const wProbe = Math.max(-W_SPAN, Math.min(W_SPAN, state.t || 0));
  const probeOn = state.step <= 3 && inverseW === null;
  const Z_RE = 1.85;
  const Z_IM = 3.25;
  if (probeOn && layerOn('ctftKernel')) {
    const reCurve = [];
    const imCurve = [];
    const cosCurve = [];
    const sinCurve = [];
    const kSteps = 360;
    // As portadoras só aparecem onde x(t) existe (com folga): fora do suporte o
    // produto é zero e as ondas só poluiriam a cena. A altura acompanha max|x|.
    let supLo = Infinity;
    let supHi = -Infinity;
    let xPeak = 0;
    for (let i = 0; i <= kSteps; i++) {
      const tVal = T_MIN + (i / kSteps) * (T_MAX - T_MIN);
      const ax = Math.abs(calc.fnTime(tVal));
      if (ax > 1e-3) { supLo = Math.min(supLo, tVal); supHi = Math.max(supHi, tVal); }
      xPeak = Math.max(xPeak, ax);
    }
    const carrierAmp = Math.min(1.0, Math.max(0.35, xPeak));
    for (let i = 0; i <= kSteps; i++) {
      const tVal = T_MIN + (i / kSteps) * (T_MAX - T_MIN);
      const xv = calc.fnTime(tVal);
      const c = Math.cos(wProbe * tVal);
      const sn = Math.sin(wProbe * tVal);
      reCurve.push({ x: tVal, y: xv * c, z: Z_RE });
      imCurve.push({ x: tVal, y: -xv * sn, z: Z_IM });
      if (tVal >= supLo - 0.6 && tVal <= supHi + 0.6) {
        cosCurve.push({ x: tVal, y: carrierAmp * c, z: Z_RE });
        sinCurve.push({ x: tVal, y: -carrierAmp * sn, z: Z_IM });
      }
    }
    const baseAlpha = isFocusActive ? 0.28 : 1.0;
    [Z_RE, Z_IM].forEach((zp) => draw3DLine({ x: T_MIN, y: 0, z: zp }, { x: T_MAX, y: 0, z: zp }, pal.gridMain, 0.9 * strokeScale, [2, 3]));
    ctx3d.globalAlpha = baseAlpha * 0.38;
    if (cosCurve.length > 1) draw3DPolyline(cosCurve, pal.axis, 1.0 * strokeScale, [2, 3]);
    if (sinCurve.length > 1) draw3DPolyline(sinCurve, pal.axis, 1.0 * strokeScale, [2, 3]);
    ctx3d.globalAlpha = baseAlpha;
    fillSignedArea(reCurve, 'rgba(16, 185, 129, 0.30)', 'rgba(239, 68, 68, 0.26)');
    fillSignedArea(imCurve, 'rgba(16, 185, 129, 0.22)', 'rgba(239, 68, 68, 0.20)');
    draw3DPolyline(reCurve, pal.prod, 2.0 * strokeScale);
    draw3DPolyline(imCurve, pal.x2, 1.8 * strokeScale);
  }

  // 3. Espectro Contínuo de Magnitude |X(w)| no plano traseiro z = Z_MAX
  const magPts = [];
  for (let i = 0; i <= steps; i++) {
    const wVal = -W_SPAN + (i / steps) * (2 * W_SPAN);
    const xCoord = (wVal / W_SPAN) * T_MAX;
    const magVal = calc.fnMag(wVal);
    magPts.push({ x: xCoord, y: magVal, z: Z_MAX });
  }
  // Passos 1 e 2: a sonda "constrói" |X(ω)| ponto a ponto. A curva inteira fica
  // tracejada e clara; o trecho já varrido (de −16 até ω) é desenhado cheio.
  const tracing = probeOn && state.step <= 2 && layerOn('ctftTrace');
  if (tracing) {
    const probeXc = (wProbe / W_SPAN) * T_MAX;
    const done = magPts.filter((p) => p.x <= probeXc);
    done.push({ x: probeXc, y: calc.fnMag(wProbe), z: Z_MAX });
    const keepAlpha = ctx3d.globalAlpha;
    ctx3d.globalAlpha = keepAlpha * 0.45;
    draw3DPolyline(magPts, pal.conv, 1.3 * strokeScale, [4, 4]);
    ctx3d.globalAlpha = keepAlpha;
    const doneArea = buildCurveAreaPolygon(done);
    if (doneArea.length > 2) draw3DPolygon(doneArea, pal.convFill, null, 0);
    if (done.length > 1) draw3DPolyline(done, pal.conv, 2.8 * strokeScale);
  } else {
    draw3DPolyline(magPts, pal.conv, 2.6 * strokeScale);
    const magArea = buildCurveAreaPolygon(magPts);
    if (magArea.length > 2) {
      draw3DPolygon(magArea, pal.convFill, null, 0);
    }
  }

  // Propriedade ativa: |X(ω)| original como "fantasma" atrás de |Y(ω)|
  if (calc.base && layerOn('ctftGhost')) {
    const ghostMag = [];
    for (let i = 0; i <= steps; i++) {
      const wVal = -W_SPAN + (i / steps) * (2 * W_SPAN);
      ghostMag.push({ x: (wVal / W_SPAN) * T_MAX, y: calc.base.fnMag(wVal), z: Z_MAX });
    }
    ctx3d.globalAlpha = (isFocusActive ? 0.28 : 1.0) * 0.5;
    draw3DPolyline(ghostMag, pal.conv, 1.4 * strokeScale, [5, 4]);
    ctx3d.globalAlpha = isFocusActive ? 0.28 : 1.0;
  }

  // Transformada inversa: a banda |ω| ≤ W usada na reconstrução fica destacada
  if (inverseW !== null) {
    const wEdge = Math.min(inverseW, W_SPAN);
    const bandPts = magPts.filter((p) => Math.abs(p.x) <= (wEdge / W_SPAN) * T_MAX + 1e-9);
    const bandArea = buildCurveAreaPolygon(bandPts);
    if (bandArea.length > 2) draw3DPolygon(bandArea, pal.prodFill, null, 0);
    [-wEdge, wEdge].forEach((wVal) => {
      const xCoord = (wVal / W_SPAN) * T_MAX;
      draw3DLine({ x: xCoord, y: 0, z: Z_MAX }, { x: xCoord, y: AMP_MAX * 0.8, z: Z_MAX }, pal.prod, 1.6 * strokeScale, [4, 3]);
    });
  }

  // 3.1 Espectro Contínuo de Fase ∠X(w) (escala [-pi, pi] -> [-0.88, 0.88] em z = Z_MAX - 0.75)
  if (showPhaseCurve && typeof calc.fnPhase === 'function') {
    const zPhase = Z_MAX - 0.75;
    const phaseScale = 0.28;
    draw3DLine({ x: T_MIN, y: 0, z: zPhase }, { x: T_MAX, y: 0, z: zPhase }, pal.gridSub, 0.9 * strokeScale, [2, 3]);
    let segPts = [];
    let prevPh = null;
    for (let i = 0; i <= steps; i++) {
      const wVal = -W_SPAN + (i / steps) * (2 * W_SPAN);
      const xCoord = (wVal / W_SPAN) * T_MAX;
      const ph = calc.fnPhase(wVal);
      if (prevPh !== null && Math.abs(ph - prevPh) > 2.4) {
        if (segPts.length >= 2) draw3DPolyline(segPts, pal.x2, 1.9 * strokeScale, [5, 3]);
        segPts = [];
      }
      segPts.push({ x: xCoord, y: ph * phaseScale, z: zPhase });
      prevPh = ph;
    }
    if (segPts.length >= 2) {
      draw3DPolyline(segPts, pal.x2, 1.9 * strokeScale, [5, 3]);
    }
  }

  // 4. Ponte de Khutoryansky (Raias Discretas de Fourier T0 * Dn)
  const bridgeShown = layerOn('ctftBridge') && (state.step === 4 || state.ctftPresetKey === 'bridge');
  if (bridgeShown && calc.bridgeHarmonics) {
    calc.bridgeHarmonics.forEach((bh) => {
      if (Math.abs(bh.wn) > W_SPAN) return;
      const xCoord = (bh.wn / W_SPAN) * T_MAX;
      const stemHeight = bh.scaledDn;
      draw3DLine({ x: xCoord, y: 0, z: Z_MAX }, { x: xCoord, y: stemHeight, z: Z_MAX }, '#f59e0b', 1.8 * strokeScale);

      const dot = projectPoint3D(xCoord, stemHeight, Z_MAX);
      if (dot) {
        ctx3d.beginPath();
        ctx3d.arc(dot.x, dot.y, 3.2 * strokeScale, 0, Math.PI * 2);
        ctx3d.fillStyle = '#f59e0b';
        ctx3d.fill();
      }
    });
  }

  // 5. Cursor de frequência ω no espectro |X(ω)|. Com o núcleo visível, a linha
  // de chamada sai dos planos do produto (onde a área foi medida) até o ponto
  // de |X(ω)| que essa área produz.
  const probeX = (wProbe / W_SPAN) * T_MAX;
  const probeMag = calc.fnMag(wProbe);
  const kernelShown = probeOn && layerOn('ctftKernel');
  const fromPt = kernelShown ? { x: 0, y: 0, z: Z_IM } : { x: 0, y: calc.fnTime(0), z: 0 };
  draw3DLine(fromPt, { x: probeX, y: probeMag, z: Z_MAX }, 'rgba(192, 132, 252, 0.65)', 1.5 * strokeScale, [4, 4]);
  if (kernelShown) {
    draw3DLine({ x: 0, y: 0, z: Z_RE }, { x: 0, y: 0, z: Z_IM }, 'rgba(192, 132, 252, 0.65)', 1.2 * strokeScale, [4, 4]);
    // Plano da sonda atravessando a caixa em ω: liga o produto ao espectro
    draw3DLine({ x: probeX, y: 0, z: Z_IM }, { x: probeX, y: 0, z: Z_MAX }, pal.gridMain, 1.0 * strokeScale, [3, 3]);
  }
  draw3DLine({ x: probeX, y: 0, z: Z_MAX }, { x: probeX, y: probeMag, z: Z_MAX }, pal.conv, 2.4 * strokeScale);
  const probeDot = projectPoint3D(probeX, probeMag, Z_MAX);
  if (probeDot) {
    ctx3d.beginPath();
    ctx3d.arc(probeDot.x, probeDot.y, 4.8 * strokeScale, 0, Math.PI * 2);
    ctx3d.fillStyle = pal.conv;
    ctx3d.fill();
    ctx3d.strokeStyle = '#ffffff';
    ctx3d.lineWidth = 1.4;
    ctx3d.stroke();
  }

  if (isFocusActive) ctx3d.globalAlpha = 1.0;

  // 6. Fasor X(ω) no plano complexo (inserto 2D no canto do palco)
  if (probeOn && layerOn('ctftPhasor') && typeof calc.fnPhase === 'function') {
    drawCTFTPhasorInset(calc, wProbe, W_SPAN, w, h, pal, strokeScale);
  }

  ctx3d.restore();
  updateFloatingLabelsCTFT(calc, Z_MAX, showPhaseCurve);
}

/**
 * Preenche a área entre a curva e y = 0 separando o sinal: um polígono por
 * trecho positivo (posFill) ou negativo (negFill), com os cruzamentos por zero
 * interpolados. Mostra de onde vem cada parcela de uma integral.
 */
function fillSignedArea(pts, posFill, negFill) {
  let run = [];
  let sign = 0;
  const flush = () => {
    if (run.length > 1) {
      const poly = [...run, ...run.slice().reverse().map((p) => ({ x: p.x, y: 0, z: p.z }))];
      draw3DPolygon(poly, sign > 0 ? posFill : negFill, null, 0);
    }
    run = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const sg = p.y > 1e-9 ? 1 : (p.y < -1e-9 ? -1 : 0);
    if (sg === 0) {
      if (run.length) { run.push({ x: p.x, y: 0, z: p.z }); flush(); }
      continue;
    }
    if (sign !== 0 && sg !== sign && run.length) {
      const prev = pts[i - 1];
      const f = prev.y / (prev.y - p.y);
      const cross = { x: prev.x + f * (p.x - prev.x), y: 0, z: p.z };
      run.push(cross);
      flush();
      run.push(cross);
    }
    sign = sg;
    run.push(p);
  }
  flush();
}

/**
 * Inserto no canto superior esquerdo do palco: o plano complexo com o lugar
 * geométrico de X(ω) (ω de −W a W, tracejado) e o fasor atual
 * X(ω) = Re + j·Im, que é o que |X(ω)| e ∠X(ω) medem.
 */
function drawCTFTPhasorInset(calc, wProbe, W_SPAN, w, h, pal, strokeScale) {
  const size = Math.round(Math.max(78, Math.min(128, Math.min(w, h) * 0.26)));
  // Canto superior direito, logo abaixo dos botões Camadas/Foco
  const x0 = w - size - 8;
  const y0 = 42;
  if (y0 + size > h - 40) return; // palco baixo demais: o inserto cobriria a cena
  const cx = x0 + size / 2;
  const cy = y0 + size / 2;
  const reIm = (wv) => {
    const m = calc.fnMag(wv);
    const ph = calc.fnPhase(wv);
    return { re: m * Math.cos(ph), im: m * Math.sin(ph) };
  };
  let rMax = 1e-6;
  const locus = [];
  for (let i = 0; i <= 240; i++) {
    const wv = -W_SPAN + (i / 240) * 2 * W_SPAN;
    const z = reIm(wv);
    rMax = Math.max(rMax, Math.hypot(z.re, z.im));
    locus.push(z);
  }
  const k = (size / 2 - 10) / rMax;
  const toPx = (z) => ({ x: cx + z.re * k, y: cy - z.im * k });

  ctx3d.save();
  ctx3d.globalAlpha = 0.92;
  ctx3d.fillStyle = pal.bgCss;
  ctx3d.strokeStyle = pal.wallBorder;
  ctx3d.lineWidth = 1;
  ctx3d.beginPath();
  if (ctx3d.roundRect) ctx3d.roundRect(x0, y0, size, size, 8); else ctx3d.rect(x0, y0, size, size);
  ctx3d.fill();
  ctx3d.stroke();
  ctx3d.globalAlpha = 1;

  // Eixos Re e Im e o círculo de raio max|X|
  ctx3d.strokeStyle = pal.gridMain;
  ctx3d.setLineDash([]);
  ctx3d.beginPath();
  ctx3d.moveTo(x0 + 6, cy); ctx3d.lineTo(x0 + size - 6, cy);
  ctx3d.moveTo(cx, y0 + 6); ctx3d.lineTo(cx, y0 + size - 6);
  ctx3d.stroke();
  ctx3d.setLineDash([2, 3]);
  ctx3d.beginPath();
  ctx3d.arc(cx, cy, rMax * k, 0, Math.PI * 2);
  ctx3d.stroke();

  // Lugar geométrico de X(ω)
  ctx3d.strokeStyle = pal.conv;
  ctx3d.globalAlpha = 0.55;
  ctx3d.setLineDash([3, 3]);
  ctx3d.beginPath();
  locus.forEach((z, i) => {
    const p = toPx(z);
    if (i === 0) ctx3d.moveTo(p.x, p.y); else ctx3d.lineTo(p.x, p.y);
  });
  ctx3d.stroke();
  ctx3d.globalAlpha = 1;
  ctx3d.setLineDash([]);

  // Projeções: Re (roxo, como o plano do cosseno) e Im (vermelho, como o do seno)
  const now = reIm(wProbe);
  const tip = toPx(now);
  ctx3d.lineWidth = 2 * strokeScale;
  ctx3d.strokeStyle = pal.prod;
  ctx3d.beginPath(); ctx3d.moveTo(cx, cy); ctx3d.lineTo(tip.x, cy); ctx3d.stroke();
  ctx3d.strokeStyle = pal.x2;
  ctx3d.beginPath(); ctx3d.moveTo(tip.x, cy); ctx3d.lineTo(tip.x, tip.y); ctx3d.stroke();

  // Fasor com ponta de seta
  ctx3d.strokeStyle = pal.conv;
  ctx3d.fillStyle = pal.conv;
  ctx3d.lineWidth = 2.4 * strokeScale;
  ctx3d.beginPath(); ctx3d.moveTo(cx, cy); ctx3d.lineTo(tip.x, tip.y); ctx3d.stroke();
  const ang = Math.atan2(tip.y - cy, tip.x - cx);
  if (Math.hypot(tip.x - cx, tip.y - cy) > 6) {
    ctx3d.beginPath();
    ctx3d.moveTo(tip.x, tip.y);
    ctx3d.lineTo(tip.x - 7 * Math.cos(ang - 0.45), tip.y - 7 * Math.sin(ang - 0.45));
    ctx3d.lineTo(tip.x - 7 * Math.cos(ang + 0.45), tip.y - 7 * Math.sin(ang + 0.45));
    ctx3d.closePath();
    ctx3d.fill();
  }

  ctx3d.fillStyle = pal.tickText;
  ctx3d.font = '600 10px Inter, system-ui, sans-serif';
  ctx3d.textBaseline = 'top';
  ctx3d.fillText('X(ω)', x0 + 6, y0 + 4);
  ctx3d.font = '9px Inter, system-ui, sans-serif';
  ctx3d.fillText('Re', x0 + size - 18, cy + 2);
  ctx3d.fillText('Im', cx + 3, y0 + 4);
  ctx3d.textBaseline = 'bottom';
  const fmt = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2));
  ctx3d.fillText(`${fmt(now.re)} ${now.im < 0 ? '−' : '+'} j${fmt(Math.abs(now.im))}`, x0 + 6, y0 + size - 3);
  ctx3d.restore();
}

function updateFloatingLabelsCTFT(calc, Z_MAX, showPhaseCurve = false) {
  const W_SPAN = 16.0;
  const wProbe = Math.max(-W_SPAN, Math.min(W_SPAN, state.t || 0));
  const probeOn = state.step <= 3 && calc.mode !== 'inverse';
  const kernelShown = probeOn && layerOn('ctftKernel');
  const bridgeShown = layerOn('ctftBridge') && (state.step === 4 || state.ctftPresetKey === 'bridge');
  const livePill = document.getElementById('stage-live-pill');
  if (livePill) {
    const x0Display = (calc.valX0 !== undefined ? calc.valX0 : calc.fnMag(0)).toFixed(2);
    let latex;
    if (calc.mode === 'inverse') {
      latex = `x_W(t) = \\tfrac{1}{2\\pi}\\int_{-${calc.value.toFixed(1)}}^{${calc.value.toFixed(1)}} X(\\omega)e^{j\\omega t}d\\omega`;
    } else if (probeOn && typeof calc.fnPhase === 'function') {
      // Valor do fasor na sonda: é a área dos dois produtos no palco
      const mag = calc.fnMag(wProbe);
      const ph = calc.fnPhase(wProbe);
      const re = mag * Math.cos(ph);
      const im = mag * Math.sin(ph);
      const f = (v) => (Math.abs(v) < 0.005 ? '0.00' : v.toFixed(2));
      const X = calc.base ? 'Y' : 'X';
      latex = `${X}(${f(wProbe)}) = ${f(re)} ${im < 0 ? '-' : '+'} j\\,${f(Math.abs(im))}`;
      // Em telas largas cabe também a forma polar
      if ((canvasContainer?.clientWidth || 0) >= 560) latex += ` \\;\\Rightarrow\\; |${X}| = ${f(mag)},\\ \\angle ${X} = ${f(ph)}`;
    } else {
      latex = calc.base
        ? `Y(0) = ${x0Display} \\quad (E_y = ${calc.energyTime.toFixed(2)}\\text{ J})`
        : `X(0) = ${x0Display} \\quad (E_x = ${calc.energyTime.toFixed(2)}\\text{ J}, \\; T_0 = ${calc.T0.toFixed(1)}\\text{s})`;
    }
    if (livePill.dataset.lastLatex !== latex) {
      livePill.dataset.lastLatex = latex;
      renderMath(livePill, latex, false);
    }
  }

  if (!layerOn('labels')) {
    hideAllFloatingLabels();
    return;
  }

  setLabelMath('lbl-tau', 't');
  setLabelMath('lbl-t', '\\omega');
  setLabelMath('lbl-z', '\\text{Amp}');
  setLabelMath('lbl-x1', calc.base ? `y(t) = ${calc.labelTime}` : 'x(t)');
  setLabelMath('lbl-x2', calc.base ? '|Y(\\omega)|' : '|X(\\omega)|');
  if (kernelShown) {
    setLabelMath('lbl-conv', '-x(t)\\sin(\\omega t)', false);
    setLabelMath('lbl-b2', 'x(t)\\cos(\\omega t)', false);
  } else {
    setLabelMath('lbl-conv', 'T_0 D_n');
    if (calc.mode === 'inverse') setLabelMath('lbl-b2', 'x_W(t)', false);
  }
  if (showPhaseCurve) {
    setLabelMath('lbl-b1', '\\angle X(\\omega)');
  }

  layoutFloatingLabels([
    { id: 'lbl-tau', x: 2.0, y: -0.22, z: 0, visible: true },
    { id: 'lbl-t', x: 0.0, y: -0.2, z: Z_MAX, visible: true },
    { id: 'lbl-z', x: -2.5, y: 1.45, z: 0, visible: true },
    { id: 'lbl-x1', x: 0.0, y: 1.15, z: 0, visible: true },
    { id: 'lbl-x2', x: 0.0, y: calc.fnMag(0) + 0.25, z: Z_MAX, visible: true },
    kernelShown
      ? { id: 'lbl-conv', x: -2.6, y: 1.05, z: 3.25, visible: true }
      : { id: 'lbl-conv', x: 2.5, y: 0.8, z: Z_MAX, visible: bridgeShown },
    { id: 'lbl-b1', x: -3.2, y: 0.72, z: Z_MAX - 0.75, visible: showPhaseCurve },
    kernelShown
      ? { id: 'lbl-b2', x: -2.6, y: 1.05, z: 1.85, visible: true }
      : { id: 'lbl-b2', x: 2.6, y: 1.0, z: 0, visible: calc.mode === 'inverse' }
  ]);
}

export function init3DStage() {
  canvasContainer = document.getElementById('canvas-container');
  if (!canvasContainer) return;
  stageCanvas = document.createElement('canvas');
  ctx3d = stageCanvas.getContext('2d');
  canvasContainer.innerHTML = '';
  canvasContainer.appendChild(stageCanvas);

  initPointerOrbitControls();
  window.addEventListener('resize', handleResize);
  handleResize();
}

function handleResize() {
  if (!canvasContainer || !stageCanvas) return;
  const w = canvasContainer.clientWidth || 384;
  const h = canvasContainer.clientHeight || 250;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  stageCanvas.width = Math.floor(w * dpr);
  stageCanvas.height = Math.floor(h * dpr);
  updateScene3D();
}

function initPointerOrbitControls() {
  let isDragging = false;
  let downX = 0;
  let downY = 0;
  let prevX = 0;
  let prevY = 0;
  let pinchDist = 0;

  // Clique direto nos rótulos 3D flutuantes de sinal (x(τ), h(t-τ), f(t), x(t) CTFT)
  const lblX1 = document.getElementById('lbl-x1');
  const lblX2 = document.getElementById('lbl-x2');
  // Módulos sem editor de sinal (hudTargets vazio) não abrem o HUD pelos rótulos.
  const hasSignalEditor = () => (getModule(state.activeModule)?.hudTargets || []).length > 0;
  if (lblX1) {
    lblX1.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!hasSignalEditor()) return;
      const target = state.activeModule === 'ctft'
        ? 'ctft'
        : (state.activeModule === 'fourier' ? 'fourier' : (state.isCommuted ? 'h' : 'x'));
      window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target } }));
    });
  }
  if (lblX2) {
    lblX2.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!hasSignalEditor()) return;
      if (state.activeModule === 'ctft') {
        window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target: 'ctft' } }));
      } else if (state.activeModule === 'fourier') {
        window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target: 'fourier' } }));
      } else {
        const target = state.isCommuted ? 'x' : 'h';
        window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target } }));
      }
    });
  }

  canvasContainer.addEventListener('mousedown', (e) => {
    isDragging = true;
    camOrbit.autoOrient = false;
    downX = e.clientX;
    downY = e.clientY;
    prevX = e.clientX;
    prevY = e.clientY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) {
      if (stageCanvas && e.target === stageCanvas) {
        const rect = stageCanvas.getBoundingClientRect();
        const hit = findHitSignalCurve(e.clientX - rect.left, e.clientY - rect.top);
        stageCanvas.style.cursor = hit ? 'pointer' : 'grab';
      }
      return;
    }
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;
    camOrbit.theta -= dx * 0.007;
    camOrbit.phi = Math.max(0.04, Math.min(1.52, camOrbit.phi - dy * 0.007));
  });

  window.addEventListener('mouseup', (e) => {
    if (isDragging) {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 6 && stageCanvas && e.target === stageCanvas) {
        const rect = stageCanvas.getBoundingClientRect();
        const hit = findHitSignalCurve(e.clientX - rect.left, e.clientY - rect.top);
        if (hit) {
          window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target: hit } }));
        }
      }
    }
    isDragging = false;
  });

  canvasContainer.addEventListener('wheel', (e) => {
    e.preventDefault();
    camOrbit.autoOrient = false;
    camOrbit.radius = Math.max(4.5, Math.min(22.0, camOrbit.radius + e.deltaY * 0.006));
  }, { passive: false });

  canvasContainer.addEventListener('touchstart', (e) => {
    camOrbit.autoOrient = false;
    if (e.touches.length === 1) {
      isDragging = true;
      downX = e.touches[0].clientX;
      downY = e.touches[0].clientY;
      prevX = e.touches[0].clientX;
      prevY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      isDragging = false;
      pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    }
  }, { passive: true });

  canvasContainer.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1 && isDragging) {
      const dx = e.touches[0].clientX - prevX;
      const dy = e.touches[0].clientY - prevY;
      prevX = e.touches[0].clientX;
      prevY = e.touches[0].clientY;
      camOrbit.theta -= dx * 0.008;
      camOrbit.phi = Math.max(0.04, Math.min(1.52, camOrbit.phi - dy * 0.008));
    } else if (e.touches.length === 2 && pinchDist > 0) {
      const newDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      const delta = pinchDist - newDist;
      camOrbit.radius = Math.max(4.5, Math.min(22.0, camOrbit.radius + delta * 0.03));
      pinchDist = newDist;
    }
  }, { passive: true });

  canvasContainer.addEventListener('touchend', (e) => {
    if (isDragging && e.changedTouches && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const moved = Math.hypot(t.clientX - downX, t.clientY - downY);
      if (moved < 8 && stageCanvas) {
        const rect = stageCanvas.getBoundingClientRect();
        const hit = findHitSignalCurve(t.clientX - rect.left, t.clientY - rect.top, 22);
        if (hit) {
          window.dispatchEvent(new CustomEvent('open-signal-hud', { detail: { target: hit } }));
        }
      }
    }
    isDragging = false;
    pinchDist = 0;
  });
}

// ============================================================================
// API DE CENA PARA MÓDULOS PLUGÁVEIS
// ----------------------------------------------------------------------------
// Um módulo que define `renderScene(scene, dt)` desenha o próprio palco com
// estes helpers, sem tocar no canvas diretamente. Coordenadas de mundo:
// x = horizontal, y = altura (amplitude), z = profundidade.
//
//   const frame = scene.begin(dt);      // redimensiona, move a câmera, limpa
//   if (!frame) return;                 // { w, h, pal, strokeScale }
//   scene.line(p1, p2, cor, largura, tracejado);
//   scene.polyline(pontos, cor, largura, tracejado);
//   scene.polygon(pontos, preenchimento, contorno, largura);
//   scene.dot(p, raio, preenchimento, contorno);
//   scene.stem(base, topo, cor, largura, raio);   // haste de sinal discreto
//   scene.cross(p, tamanho, cor, largura);        // polo no plano complexo
//   scene.ring(p, raio, cor, largura);            // zero no plano complexo
//   scene.end();
//   scene.labels([{ slot, latex, x, y, z, visible }]);  // rótulos flutuantes
//   scene.livePill(latex);                              // leitura no rodapé do palco
// ============================================================================
const LABEL_SLOTS = ['lbl-tau', 'lbl-t', 'lbl-z', 'lbl-x1', 'lbl-x2', 'lbl-conv', 'lbl-b1', 'lbl-b2'];

export const scene = {
  begin(dt = 0.016) {
    if (!ctx3d || !stageCanvas) return null;
    const pal = getThemePalette();
    const w = canvasContainer.clientWidth || 384;
    const h = canvasContainer.clientHeight || 260;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (stageCanvas.width !== Math.floor(w * dpr) || stageCanvas.height !== Math.floor(h * dpr)) {
      stageCanvas.width = Math.floor(w * dpr);
      stageCanvas.height = Math.floor(h * dpr);
    }
    updateCameraFromOrbit(dt);
    ctx3d.save();
    ctx3d.scale(dpr, dpr);
    ctx3d.fillStyle = pal.bgCss;
    ctx3d.fillRect(0, 0, w, h);
    const strokeScale = strokeScaleFor();
    return { w, h, pal, strokeScale };
  },

  end() {
    ctx3d.globalAlpha = 1.0;
    ctx3d.restore();
  },

  set alpha(value) {
    ctx3d.globalAlpha = value;
  },

  line: (p1, p2, color, width = 1.5, dash = []) => draw3DLine(p1, p2, color, width, dash),
  polyline: (pts, color, width = 2.2, dash = []) => draw3DPolyline(pts, color, width, dash),
  polygon: (pts, fill, stroke = null, width = 1) => draw3DPolygon(pts, fill, stroke, width),
  areaUnder: (curvePts) => buildCurveAreaPolygon(curvePts),
  project: (p) => projectPoint3D(p.x, p.y, p.z),

  dot(p, radius, fill, stroke = null) {
    const pt = projectPoint3D(p.x, p.y, p.z);
    if (!pt) return;
    ctx3d.beginPath();
    ctx3d.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    ctx3d.fillStyle = fill;
    ctx3d.fill();
    if (stroke) {
      ctx3d.strokeStyle = stroke;
      ctx3d.lineWidth = 1.4;
      ctx3d.stroke();
    }
  },

  stem(base, top, color, width = 2, radius = 3.5) {
    draw3DLine(base, top, color, width);
    scene.dot(top, radius, color);
  },

  // Marcadores desenhados em pixels de tela, para manterem o tamanho em qualquer zoom.
  cross(p, size, color, width = 2.4) {
    const pt = projectPoint3D(p.x, p.y, p.z);
    if (!pt) return;
    ctx3d.beginPath();
    ctx3d.moveTo(pt.x - size, pt.y - size);
    ctx3d.lineTo(pt.x + size, pt.y + size);
    ctx3d.moveTo(pt.x + size, pt.y - size);
    ctx3d.lineTo(pt.x - size, pt.y + size);
    ctx3d.strokeStyle = color;
    ctx3d.lineWidth = width;
    ctx3d.lineCap = 'round';
    ctx3d.setLineDash([]);
    ctx3d.stroke();
  },

  ring(p, radius, color, width = 2.2) {
    const pt = projectPoint3D(p.x, p.y, p.z);
    if (!pt) return;
    ctx3d.beginPath();
    ctx3d.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    ctx3d.strokeStyle = color;
    ctx3d.lineWidth = width;
    ctx3d.setLineDash([]);
    ctx3d.stroke();
  },

  labels(items) {
    if (!layerOn('labels')) {
      hideAllFloatingLabels();
      return;
    }
    const bySlot = new Map(items.map((item) => [item.slot, item]));
    layoutFloatingLabels(LABEL_SLOTS.map((id) => {
      const item = bySlot.get(id);
      if (!item || item.visible === false) return { id, x: 0, y: 0, z: 0, visible: false };
      setLabelMath(id, item.latex, false);
      return { id, x: item.x, y: item.y, z: item.z, visible: true, priority: item.priority };
    }));
  },

  livePill(latex) {
    const livePill = document.getElementById('stage-live-pill');
    if (livePill && livePill.dataset.lastLatex !== latex) {
      livePill.dataset.lastLatex = latex;
      renderMath(livePill, latex, false);
    }
  }
};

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


function buildNotebookLinesConvolution(sig) {
  const isEn = state.lang === 'en';
  const fSym = sig.fixedSym;
  const mSym = sig.movingSym;
  const tNow = state.t;
  const tauNow = state.tauSweep;
  const degNow = Math.round((state.flipAngle / Math.PI) * 180);
  const yNow = sig.conv(tNow);

  const [fA, fB] = sig.supportFixed;
  const [mA, mB] = sig.supportMoving;
  const fAStr = Number.isFinite(fA) ? String(fA) : '-\\infty';
  const fBStr = Number.isFinite(fB) ? String(fB) : '+\\infty';
  const mAStr = Number.isFinite(mA) ? String(mA) : '-\\infty';
  const mBStr = Number.isFinite(mB) ? String(mB) : '+\\infty';
  const fLBr = Number.isFinite(fA) ? '[' : '(';
  const fRBr = Number.isFinite(fB) ? ']' : ')';
  const mLBr = Number.isFinite(mA) ? '[' : '(';
  const mRBr = Number.isFinite(mB) ? ']' : ')';

  if (state.step === 1) {
    const valF = sig.fnFixed(tauNow);
    const valM = sig.fnMoving(tauNow);
    return [
      {
        label: isEn ? '1.1 Convolution Integral:' : tx('1.1 Integral de Convolução:', '1.1 Integral de Convolución:'),
        latex: `y(t) = ${fSym}(t) \\ast ${mSym}(t) = \\int_{-\\infty}^{+\\infty} ${fSym}(\\tau)\\,${mSym}(t-\\tau)\\,d\\tau`
      },
      {
        label: isEn ? '1.2 Domain Transformation (t → τ):' : tx('1.2 Mudança de Domínio (t → τ):', '1.2 Cambio de Dominio (t → τ):'),
        latex: `${fSym}(\\tau) = ${exprToLatex(sig.exprFixed || sig.preset.exprX, '\\tau')}, \\quad \\tau \\in ${fLBr}${fAStr},\\, ${fBStr}${fRBr}`
      },
      {
        label: isEn ? '1.3 Moving Kernel in τ:' : tx('1.3 Segundo Sinal no Domínio τ:', '1.3 Segunda Señal en el Dominio τ:'),
        latex: `${mSym}(\\tau) = ${exprToLatex(sig.exprMoving || sig.preset.exprH, '\\tau')}, \\quad \\tau \\in ${mLBr}${mAStr},\\, ${mBStr}${mRBr}`
      },
      {
        label: isEn ? `1.4 Value at τ = ${tauNow.toFixed(2)}:` : tx(`1.4 Valor no Instante τ = ${tauNow.toFixed(2)}:`, `1.4 Valor en el Instante τ = ${tauNow.toFixed(2)}:`),
        latex: `${fSym}(${tauNow.toFixed(2)}) = ${valF.toFixed(3)}, \\quad ${mSym}(${tauNow.toFixed(2)}) = ${valM.toFixed(3)}`
      }
    ];
  }

  if (state.step === 2) {
    const negA = Number.isFinite(mB) ? String(-mB) : '-\\infty';
    const negB = Number.isFinite(mA) ? String(-mA) : '+\\infty';
    const opMA = Number.isFinite(mA) ? '\\le' : '<';
    const opMB = Number.isFinite(mB) ? '\\le' : '<';
    return [
      {
        label: isEn ? '2.1 Time Reflection:' : tx('2.1 Reflexão Temporal:', '2.1 Reflexión Temporal:'),
        latex: isEn
          ? `\\text{Keep } ${fSym}(\\tau) \\text{ fixed and mirror } ${mSym}(\\tau) \\to ${mSym}(-\\tau)`
          : tx(`\\text{Mantemos } ${fSym}(\\tau) \\text{ fixo e espelhamos } ${mSym}(\\tau) \\to ${mSym}(-\\tau)`, `\\text{Mantenemos } ${fSym}(\\tau) \\text{ fijo y reflejamos } ${mSym}(\\tau) \\to ${mSym}(-\\tau)`)
      },
      {
        label: isEn ? '2.2 Argument Inversion (τ → -τ):' : tx('2.2 Inversão de Sinal (τ → -τ):', '2.2 Inversión de Signo (τ → -τ):'),
        latex: `${mSym}(-\\tau) = ${exprToLatex(sig.exprMoving || sig.preset.exprH, '(-\\tau)')}`
      },
      {
        label: isEn ? '2.3 Domain Inversion:' : tx('2.3 Inversão do Suporte Temporal:', '2.3 Inversión del Soporte Temporal:'),
        latex: `${mAStr} ${opMA} -\\tau ${opMB} ${mBStr} \\iff ${negA} ${opMB} \\tau ${opMA} ${negB}`
      },
      {
        label: isEn ? '2.4 Rotation Phase:' : tx('2.4 Rotação de Reflexão:', '2.4 Rotación de Reflexión:'),
        latex: `\\theta = ${degNow}^\\circ \\; (${(state.flipAngle / Math.PI).toFixed(2)}\\pi\\text{ rad})`
      }
    ];
  }

  if (state.step === 3) {
    const bLeft = Number.isFinite(mB) ? (tNow - mB).toFixed(2) : '-\\infty';
    const bRight = Number.isFinite(mA) ? (tNow - mA).toFixed(2) : '+\\infty';
    const symLeft = Number.isFinite(mB) ? (mB === 0 ? 't' : `${-mB}+t`) : '-\\infty';
    const symRight = Number.isFinite(mA) ? (mA === 0 ? 't' : `${-mA}+t`) : '+\\infty';
    const opMA = Number.isFinite(mA) ? '\\le' : '<';
    const opMB = Number.isFinite(mB) ? '\\le' : '<';
    return [
      {
        label: isEn ? '3.1 Time Shift by t:' : tx('3.1 Translação Temporal por t:', '3.1 Traslación Temporal por t:'),
        latex: `${mSym}(-\\tau) \\to ${mSym}(t-\\tau) = ${exprToLatex(sig.exprMoving || sig.preset.exprH, '(t-\\tau)')}`
      },
      {
        label: isEn ? '3.2 Mobile Boundaries in τ:' : tx('3.2 Limites Móveis em Função de t:', '3.2 Límites Móviles en Función de t:'),
        latex: `${mAStr} ${opMA} t - \\tau ${opMB} ${mBStr} \\iff ${symLeft} ${opMB} \\tau ${opMA} ${symRight}`
      },
      {
        label: isEn ? `3.3 Numerical Edge Positions (t = ${tNow.toFixed(2)}):` : tx(`3.3 Posição dos Limites (t = ${tNow.toFixed(2)}):`, `3.3 Posición de los Límites (t = ${tNow.toFixed(2)}):`),
        latex: `\\tau_{\\text{inf}} = ${bLeft}, \\quad \\tau_{\\text{sup}} = ${bRight}`
      }
    ];
  }

  // Step 4 — Template Oficial UFPA (Prof. Agostinho Castro / MA2)
  const lowNum = Math.max(Number.isFinite(fA) ? fA : -Infinity, Number.isFinite(mB) ? tNow - mB : -Infinity);
  const highNum = Math.min(Number.isFinite(fB) ? fB : Infinity, Number.isFinite(mA) ? tNow - mA : Infinity);
  const hasOverlap = highNum > lowNum;

  const fmtLimit = (v) => (Number.isFinite(v) ? v.toFixed(2) : (v < 0 ? '-\\infty' : '+\\infty'));
  const lowStr = hasOverlap ? fmtLimit(lowNum) : '-';
  const highStr = hasOverlap ? fmtLimit(highNum) : '-';

  const activeRegion =
    (sig.regions || []).find((r) => r.test(tNow)) ||
    (sig.regions && sig.regions[0]) || { range: 't \\in \\mathbb{R}', latex: 'y(t) = (x\\ast h)(t)' };

  // Montagem da Expressão Final em Chaves Canônicas
  let piecewiseLatex = 'y(t) = \\begin{cases} ';
  if (sig.regions && sig.regions.length > 0) {
    piecewiseLatex += sig.regions
      .map((r) => {
        const body = (isEn && r.latexEn ? r.latexEn : r.latex).replace(/^y\(t\)\s*=\s*/, '');
        return `${body}, & ${r.range}`;
      })
      .join(' \\\\[4pt] ');
  } else {
    piecewiseLatex += `(x \\ast h)(t), & t \\in \\mathbb{R}`;
  }
  piecewiseLatex += ' \\end{cases}';

  // Teste de Fronteira Formal (Conferência Numérica de Continuidade)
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
  const tkStr = String(Math.round(sampleTk * 100) / 100);
  let boundaryProof;
  if (critPts.length === 0) {
    boundaryProof = isEn
      ? '\\text{Smooth support: } y(t) \\text{ has no finite transition boundaries.}'
      : tx('\\text{Suporte ilimitado: } y(t) \\text{ é suave em todo } \\mathbb{R}.', '\\text{Soporte ilimitado: } y(t) \\text{ es suave en todo } \\mathbb{R}.');
  } else if (maxJump < 0.06) {
    boundaryProof = isEn
      ? `y(${tkStr}^-) = ${yLeftSample.toFixed(3)} = y(${tkStr}^+) \\implies \\text{Continuous junctions } (\\Delta y \\approx 0).`
      : tx(`y(${tkStr}^-) = ${yLeftSample.toFixed(3)} = y(${tkStr}^+) \\implies \\text{Contínuo nas fronteiras } (\\Delta y \\approx 0).`, `y(${tkStr}^-) = ${yLeftSample.toFixed(3)} = y(${tkStr}^+) \\implies \\text{Continua en las fronteras } (\\Delta y \\approx 0).`);
  } else {
    boundaryProof = isEn
      ? `y(${tkStr}^-) = ${yLeftSample.toFixed(2)}, \\; y(${tkStr}^+) = ${yRightSample.toFixed(2)} \\implies \\text{Jump } \\Delta y = ${maxJump.toFixed(2)}`
      : `y(${tkStr}^-) = ${yLeftSample.toFixed(2)}, \\; y(${tkStr}^+) = ${yRightSample.toFixed(2)} \\implies \\text{Salto } \\Delta y = ${maxJump.toFixed(2)}`;
  }

  return [
    {
      label: isEn ? `4.1 Active Region at Current t = ${tNow.toFixed(2)}:` : tx(`4.1 Região Ativa para t = ${tNow.toFixed(2)}:`, `4.1 Región Activa para t = ${tNow.toFixed(2)}:`),
      latex: `\\text{${isEn ? 'Current Interval: ' : 'Intervalo: '}} ${activeRegion.range}`
    },
    {
      label: isEn ? '4.2 Product Integral in τ:' : tx('4.2 Integral do Produto em τ:', '4.2 Integral del Producto en τ:'),
      latex: hasOverlap
        ? `y(${tNow.toFixed(2)}) = \\int_{${lowStr}}^{${highStr}} ${fSym}(\\tau)\\,${mSym}(${tNow.toFixed(2)}-\\tau)\\,d\\tau = ${yNow.toFixed(4)}`
        : (isEn ? `\\text{Empty intersection } (\\emptyset) \\implies y(${tNow.toFixed(2)}) = 0` : tx(`\\text{Interseção vazia } (\\emptyset) \\implies y(${tNow.toFixed(2)}) = 0`, `\\text{Intersección vacía } (\\emptyset) \\implies y(${tNow.toFixed(2)}) = 0`))
    },
    {
      label: isEn ? '4.3 Boundary Continuity Check (UFPA Zero-Error Test):' : tx('4.3 Teste de Fronteira (Conferência de Erro Zero da UFPA):', '4.3 Prueba de Frontera (Comprobación de Error Cero de la UFPA):'),
      latex: boundaryProof
    },
    {
      label: isEn ? '4.4 Canonical Piecewise Solution y(t):' : tx('4.4 Expressão Sintetizada por Ramos (Conclusão):', '4.4 Expresión Sintetizada por Tramos (Conclusión):'),
      latex: piecewiseLatex
    }
  ];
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

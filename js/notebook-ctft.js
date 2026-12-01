// ============================================================================
// NOTEBOOK-CTFT.JS — Caderno da transformada de Fourier de tempo contínuo
// ============================================================================

import { state } from './state.js';
import { ctftModeNotebookLines } from './modules/ctft.js';
import { tx } from './lang.js';

export function buildNotebookLinesCTFT(calc) {
  if (!calc) return [];
  return [...ctftModeNotebookLines(state.lang === 'en'), ...buildNotebookLinesCTFTBase(calc.base || calc)];
}

function buildNotebookLinesCTFTBase(calc) {
  if (!calc) return [];
  const isEn = state.lang === 'en';
  const x0Val = calc.valX0 !== undefined ? calc.valX0 : calc.fnMag(0);

  // Sinal customizado que não decai: os números são de uma versão truncada.
  const truncNote = calc.isTruncated
    ? [{
        label: isEn ? '⚠ Truncated signal:' : tx('⚠ Sinal truncado:', '⚠ Señal truncada:'),
        latex: isEn
          ? '\\text{x(t) does not decay inside } |t| \\le 7 \\text{: energy and } X(\\omega) \\text{ refer to the truncated window.}'
          : tx('\\text{x(t) não decai em } |t| \\le 7 \\text{: a energia e } X(\\omega) \\text{ são da janela truncada.}', '\\text{x(t) no decae en } |t| \\le 7 \\text{: la energía y } X(\\omega) \\text{ son de la ventana truncada.}')
      }]
    : [];

  if (state.step === 1) {
    const lines = [
      {
        label: isEn ? '1.1 Continuous-Time Fourier Transform (CTFT) Definition:' : tx('1.1 Definição Canônica da Transformada de Fourier:', '1.1 Definición Canónica de la Transformada de Fourier:'),
        latex: 'X(\\omega) = \\mathcal{F}\\{x(t)\\} = \\int_{-\\infty}^{+\\infty} x(t) e^{-j\\omega t}\\,dt'
      },
      {
        label: calc.latexPeriodic
          ? (isEn ? '1.2 Base Pulse x(t) (one period):' : tx('1.2 Pulso-Base x(t) (um período):', '1.2 Pulso Base x(t) (un período):'))
          : (isEn ? '1.2 Time-Domain Signal x(t):' : tx('1.2 Sinal de Entrada no Domínio do Tempo x(t):', '1.2 Señal de Entrada en el Dominio del Tiempo x(t):')),
        latex: `x(t) = ${calc.latexTime}`
      },
      {
        label: isEn ? '1.3 Signal Energy in Time Domain (Rayleigh):' : tx('1.3 Energia Total no Domínio do Tempo (Rayleigh):', '1.3 Energía Total en el Dominio del Tiempo (Rayleigh):'),
        latex: `E_x = \\int_{-\\infty}^{+\\infty} |x(t)|^2\\,dt = ${calc.energyTime.toFixed(4)}\\text{ J}`
      }
    ];
    if (calc.latexPeriodic) {
      lines.push({
        label: isEn ? '1.4 Periodic Extension Drawn on Stage:' : tx('1.4 Extensão Periódica Desenhada no Palco:', '1.4 Extensión Periódica Dibujada en el Escenario:'),
        latex: `x_{T_0}(t) = ${calc.latexPeriodic}`
      });
    }
    return [...lines, ...truncNote];
  }

  if (state.step === 2) {
    return [
      {
        label: isEn ? '2.1 Integral Formulation:' : tx('2.1 Montagem da Integral da Transformada:', '2.1 Planteamiento de la Integral de la Transformada:'),
        latex: `X(\\omega) = \\int_{-\\infty}^{+\\infty} \\left[ ${calc.latexTime} \\right] e^{-j\\omega t}\\,dt`
      },
      {
        label: isEn ? '2.2 Analytical Transform Result:' : tx('2.2 Resolução Analítica Fechada:', '2.2 Resolución Analítica Cerrada:'),
        latex: `X(\\omega) = ${calc.latexCTFT}`
      },
      {
        label: isEn ? '2.3 DC Level / Net Area X(0):' : tx('2.3 Nível Médio Contínuo / Área Líquida X(0):', '2.3 Nivel Medio Continuo / Área Neta X(0):'),
        latex: `X(0) = \\int_{-\\infty}^{+\\infty} x(t)\\,dt = ${x0Val.toFixed(4)}`
      },
      ...truncNote
    ];
  }

  if (state.step === 3) {
    let propLatex;
    if (calc.presetKey === 'rect' || calc.presetKey === 'bridge') {
      propLatex = `\\omega_{\\text{${isEn ? 'null' : 'nulo'}}} = \\pm \\frac{2\\pi}{\\tau_0} = \\pm ${((2 * Math.PI) / calc.tau).toFixed(2)}\\text{ rad/s}`;
    } else if (calc.presetKey === 'tri') {
      propLatex = `\\omega_{\\text{${isEn ? 'null' : 'nulo'}}} = \\pm \\frac{2\\pi}{a} = \\pm ${((2 * Math.PI) / calc.tau).toFixed(2)}\\text{ rad/s}`;
    } else {
      propLatex = `|X(0)| = ${calc.fnMag(0).toFixed(2)}, \\quad |X(10)| = ${calc.fnMag(10).toFixed(4)}`;
    }
    return [
      {
        label: isEn ? '3.1 Continuous Magnitude Spectrum |X(ω)|:' : tx('3.1 Espectro Contínuo de Magnitude |X(ω)|:', '3.1 Espectro Continuo de Magnitud |X(ω)|:'),
        latex: `|X(\\omega)| = \\sqrt{\\operatorname{Re}\\{X\\}^2 + \\operatorname{Im}\\{X\\}^2}`
      },
      {
        label: isEn ? '3.2 Continuous Phase Spectrum ∠X(ω):' : tx('3.2 Espectro Contínuo de Fase ∠X(ω):', '3.2 Espectro Continuo de Fase ∠X(ω):'),
        latex: `\\angle X(\\omega) = \\operatorname{atan2}\\left(\\operatorname{Im}\\{X\\},\\, \\operatorname{Re}\\{X\\}\\right)`
      },
      {
        label: isEn ? '3.3 Spectral Properties & Nulls:' : tx('3.3 Largura de Faixa e Nulos Espectrais:', '3.3 Ancho de Banda y Nulos Espectrales:'),
        latex: propLatex
      }
    ];
  }

  // Step 4
  return [
    {
      label: isEn ? '4.1 Khutoryansky Bridge (T₀ → ∞ Limit):' : tx('4.1 Ponte Didática de Khutoryansky (T₀ → ∞):', '4.1 Puente Didáctico de Khutoryansky (T₀ → ∞):'),
      latex: `\\lim_{T_0 \\to \\infty} T_0 \\cdot D_n = X(\\omega), \\quad \\Delta\\omega = \\frac{2\\pi}{T_0} \\to 0`
    },
    {
      label: isEn ? `4.2 Discrete Harmonics Density at T₀ = ${calc.T0.toFixed(1)}s:` : tx(`4.2 Densidade Espectral Discreta em T₀ = ${calc.T0.toFixed(1)}s:`, `4.2 Densidad Espectral Discreta en T₀ = ${calc.T0.toFixed(1)}s:`),
      latex: `\\omega_0 = \\frac{2\\pi}{T_0} = ${calc.w0.toFixed(2)}\\text{ rad/s}, \\quad N_{\\text{${isEn ? 'lines' : tx('raias', 'líneas')}}} = ${calc.bridgeHarmonics.length}`
    },
    {
      label: isEn ? '4.3 Parseval-Rayleigh Energy Conservation:' : tx('4.3 Teorema de Conservação de Energia (Parseval / Rayleigh):', '4.3 Teorema de Conservación de la Energía (Parseval / Rayleigh):'),
      latex: `\\int_{-\\infty}^{+\\infty} |x(t)|^2 dt = \\frac{1}{2\\pi} \\int_{-\\infty}^{+\\infty} |X(\\omega)|^2 d\\omega \\approx ${calc.energyFreq.toFixed(4)}\\text{ J}`
    },
    {
      label: isEn ? '4.4 Fundamental CTFT Property for Exams:' : tx('4.4 Propriedade Operacional de Prova (Lathi):', '4.4 Propiedad Operacional de Examen (Lathi):'),
      latex: `\\mathcal{F}\\{x(t - t_0)\\} = X(\\omega) e^{-j\\omega t_0}, \\quad \\mathcal{F}\\{x(at)\\} = \\frac{1}{|a|} X\\left(\\frac{\\omega}{a}\\right)`
    }
  ];
}

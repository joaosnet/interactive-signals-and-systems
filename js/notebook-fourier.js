// ============================================================================
// NOTEBOOK-FOURIER.JS — Caderno da série de Fourier (linhas de cada passo)
// ============================================================================

import { state } from './state.js';
import { formatSymbolic } from './math-engine.js';
import { tx } from './lang.js';

export function buildNotebookLinesFourier(calc) {
  const isEn = state.lang === 'en';
  const tNow = state.t;
  const recVal = calc.reconstruct(tNow);
  const origVal = calc.fPeriodic(tNow);
  const T0Str = calc.T0.toFixed(2);
  const w0Str = calc.w0.toFixed(3);
  const a0Str = formatSymbolic(calc.a0);

  if (state.step === 1) {
    let repLatex = '';
    if (state.fourierForm === 'trig') {
      repLatex = 'f(t) = a_0 + \\sum_{n=1}^{\\infty} \\left[ a_n \\cos(n\\omega_0 t) + b_n \\sin(n\\omega_0 t) \\right]';
    } else if (state.fourierForm === 'exp') {
      repLatex = 'f(t) = \\sum_{n=-\\infty}^{\\infty} D_n e^{j n \\omega_0 t}, \\quad D_n = \\frac{1}{T_0} \\int_{0}^{T_0} f(t) e^{-j n \\omega_0 t} dt';
    } else {
      repLatex = 'f(t) = C_0 + \\sum_{n=1}^{\\infty} C_n \\cos(n\\omega_0 t + \\theta_n), \\quad C_0 = a_0';
    }

    return [
      {
        label: isEn ? '1.1 Fourier Series Representation:' : tx('1.1 Representação em Série de Fourier:', '1.1 Representación en Serie de Fourier:'),
        latex: repLatex
      },
      {
        label: isEn ? '1.2 Fundamental Period and Frequency:' : tx('1.2 Período e Frequência Fundamental:', '1.2 Período y Frecuencia Fundamental:'),
        latex: `T_0 = ${T0Str}\\text{ s}, \\quad \\omega_0 = \\frac{2\\pi}{T_0} = ${w0Str}\\text{ rad/s}, \\quad f_0 = ${(1.0 / calc.T0).toFixed(2)}\\text{ Hz}`
      },
      {
        label: isEn ? '1.3 DC Level (Average a₀):' : tx('1.3 Nível Médio Contínuo a₀:', '1.3 Nivel Medio Continuo a₀:'),
        latex: `a_0 = \\frac{1}{T_0} \\int_{0}^{T_0} f(t)\\,dt = ${a0Str}`
      }
    ];
  }

  if (state.step === 2) {
    let symLatex = '';
    let symExpl = '';
    if (calc.symmetryType === 'quarter_even') {
      symLatex = isEn
        ? 'f(-t)=f(t) \\text{ and } f(t - T_0/2)=-f(t) \\implies \\text{Quarter-Wave Even}'
        : tx('f(-t)=f(t) \\text{ e } f(t - T_0/2)=-f(t) \\implies \\text{Quarto de Onda Par}', 'f(-t)=f(t) \\text{ y } f(t - T_0/2)=-f(t) \\implies \\text{Cuarto de Onda Par}');
      symExpl = isEn
        ? '\\text{Only odd cosine harmonics: } b_n = 0, \\; a_n = 0 \\text{ for even } n.'
        : tx('\\text{Apenas cossenos ímpares: } b_n = 0, \\; a_n = 0 \\text{ para } n \\text{ par}.', '\\text{Solo cosenos impares: } b_n = 0, \\; a_n = 0 \\text{ para } n \\text{ par}.');
    } else if (calc.symmetryType === 'quarter_odd') {
      symLatex = isEn
        ? 'f(-t)=-f(t) \\text{ and } f(t - T_0/2)=-f(t) \\implies \\text{Quarter-Wave Odd}'
        : tx('f(-t)=-f(t) \\text{ e } f(t - T_0/2)=-f(t) \\implies \\text{Quarto de Onda Ímpar}', 'f(-t)=-f(t) \\text{ y } f(t - T_0/2)=-f(t) \\implies \\text{Cuarto de Onda Impar}');
      symExpl = isEn
        ? '\\text{Only odd sine harmonics: } a_0 = a_n = 0, \\; b_n = 0 \\text{ for even } n.'
        : tx('\\text{Apenas senos ímpares: } a_0 = a_n = 0, \\; b_n = 0 \\text{ para } n \\text{ par}.', '\\text{Solo senos impares: } a_0 = a_n = 0, \\; b_n = 0 \\text{ para } n \\text{ par}.');
    } else if (calc.symmetryType === 'half_wave') {
      symLatex = isEn
        ? 'f(t - T_0/2) = -f(t) \\implies \\text{Half-Wave Symmetry}'
        : tx('f(t - T_0/2) = -f(t) \\implies \\text{Simetria de Meia-Onda (Half-Wave)}', 'f(t - T_0/2) = -f(t) \\implies \\text{Simetría de Media Onda (Half-Wave)}');
      symExpl = isEn
        ? '\\text{All even harmonics vanish: } a_n = b_n = 0 \\text{ for } n = 2, 4, 6\\dots'
        : tx('\\text{Todas as harmônicas pares se anulam: } a_n = b_n = 0 \\text{ para } n \\text{ par}.', '\\text{Todos los armónicos pares se anulan: } a_n = b_n = 0 \\text{ para } n \\text{ par}.');
    } else if (calc.symmetryType === 'even') {
      symLatex = isEn
        ? 'f(-t) = f(t) \\implies \\text{Even Symmetry: } b_n = 0'
        : tx('f(-t) = f(t) \\implies \\text{Simetria Par: } b_n = 0', 'f(-t) = f(t) \\implies \\text{Simetría Par: } b_n = 0');
      symExpl = isEn
        ? '\\text{Only cosine harmonics are present: } b_n = 0.'
        : tx('\\text{Somente coeficientes em cosseno: } a_n \\text{ ativos, } b_n = 0.', '\\text{Solo coeficientes en coseno: } a_n \\text{ activos, } b_n = 0.');
    } else if (calc.symmetryType === 'odd') {
      symLatex = isEn
        ? 'f(-t) = -f(t) \\implies \\text{Odd Symmetry: } a_0 = 0, \\; a_n = 0'
        : tx('f(-t) = -f(t) \\implies \\text{Simetria Ímpar: } a_0 = 0, \\; a_n = 0', 'f(-t) = -f(t) \\implies \\text{Simetría Impar: } a_0 = 0, \\; a_n = 0');
      symExpl = isEn
        ? '\\text{DC level is zero; only sine harmonics } b_n \\text{ exist.}'
        : tx('\\text{Nível DC nulo; apenas harmônicas em seno } b_n \\text{ existem.}', '\\text{Nivel DC nulo; solo existen armónicos en seno } b_n \\text{.}');
    } else {
      symLatex = isEn
        ? 'f(-t) \\ne \\pm f(t) \\implies \\text{No Pure Symmetry}'
        : tx('f(-t) \\ne \\pm f(t) \\implies \\text{Sem Simetria Pura}', 'f(-t) \\ne \\pm f(t) \\implies \\text{Sin Simetría Pura}');
      symExpl = isEn
        ? '\\text{General waveform: both } a_n \\text{ and } b_n \\text{ active.}'
        : tx('\\text{Forma geral: ambos coeficientes } a_n \\text{ e } b_n \\text{ estão ativos.}', '\\text{Forma general: ambos coeficientes } a_n \\text{ y } b_n \\text{ están activos.}');
    }

    return [
      {
        label: isEn ? '2.1 Symmetry Classification:' : tx('2.1 Classificação de Simetria:', '2.1 Clasificación de Simetría:'),
        latex: symLatex
      },
      {
        label: isEn ? '2.2 Harmonic Vanishing:' : '2.2 Coeficientes Nulos:',
        latex: symExpl
      },
      {
        label: isEn ? '2.3 Dirichlet Conditions:' : tx('2.3 Condições de Dirichlet:', '2.3 Condiciones de Dirichlet:'),
        latex: isEn
          ? '\\int_0^{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{Abs. integrable in period})'
          : tx('\\int_0^{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{Absolutamente integrável no período})', '\\int_0^{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{Absolutamente integrable en el período})')
      }
    ];
  }

  if (state.step === 3) {
    const topH = calc.harmonics.slice(0, 4);
    let sampleRows = '';
    if (state.fourierForm === 'exp') {
      sampleRows = topH.map(h => `n=${h.n}: \\; |D_${h.n}|=${h.dnMagnitude.toFixed(3)}, \\; \\angle D_${h.n}=${(h.dnAngle/Math.PI).toFixed(2)}\\pi`).join(' \\\\ ');
    } else if (state.fourierForm === 'trig') {
      sampleRows = topH.map(h => `n=${h.n}: \\; a_${h.n}=${h.an.toFixed(3)}, \\; b_${h.n}=${h.bn.toFixed(3)}`).join(' \\\\ ');
    } else {
      sampleRows = topH.map(h => `n=${h.n}: \\; C_${h.n}=${h.cn.toFixed(3)}, \\; \\theta_${h.n}=${(h.theta/Math.PI).toFixed(2)}\\pi`).join(' \\\\ ');
    }

    return [
      {
        label: isEn ? '3.1 Harmonic Spectrum Sample:' : tx('3.1 Amostra do Espectro Harmônico:', '3.1 Muestra del Espectro Armónico:'),
        latex: `\\begin{aligned} ${sampleRows} \\end{aligned}`
      },
      {
        label: isEn ? '3.2 Form Conversions:' : tx('3.2 Relação entre Formas:', '3.2 Relación entre Formas:'),
        latex: 'C_n = \\sqrt{a_n^2 + b_n^2}, \\quad \\theta_n = \\operatorname{atan2}(-b_n, a_n), \\quad D_n = \\frac{a_n - j b_n}{2} = \\frac{C_n}{2}e^{j\\theta_n}'
      },
      {
        label: isEn ? '3.3 Parseval Power & Efficiency:' : tx('3.3 Potência e Eficiência de Parseval:', '3.3 Potencia y Eficiencia de Parseval:'),
        latex: `P_{\\text{total}} = ${calc.totalPower.toFixed(3)}\\text{ W}, \\; P_N = ${calc.harmonicPower.toFixed(3)}\\text{ W} \\implies \\eta = \\mathbf{${calc.efficiency.toFixed(1)}\\%}`
      }
    ];
  }

  // Step 4
  return [
    {
      label: isEn ? '4.1 Truncated Series S_N(t):' : tx('4.1 Série Truncada S_N(t):', '4.1 Serie Truncada S_N(t):'),
      latex: `S_N(t) = a_0 + \\sum_{n=1}^{${calc.harmonics.length}} C_n \\cos(n\\omega_0 t + \\theta_n)`
    },
    {
      label: isEn ? '4.2 Instantaneous Value at t:' : tx('4.2 Valor Instantâneo em t:', '4.2 Valor Instantáneo en t:'),
      latex: `t = ${tNow.toFixed(2)} \\implies S_{${calc.harmonics.length}}(${tNow.toFixed(2)}) = ${recVal.toFixed(4)}, \\quad f(${tNow.toFixed(2)}) = ${origVal.toFixed(4)}`
    },
    {
      label: isEn ? '4.3 Mean Squared Error (MSE):' : tx('4.3 Erro Médio Quadrático (MSE):', '4.3 Error Cuadrático Medio (MSE):'),
      latex: `\\text{MSE}_N = \\frac{1}{T_0}\\int_0^{T_0} |f(t) - S_N(t)|^2 dt \\approx ${calc.mse.toFixed(5)}`
    }
  ];
}

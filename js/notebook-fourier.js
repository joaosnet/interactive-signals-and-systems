// ============================================================================
// NOTEBOOK-FOURIER.JS — Caderno da série de Fourier
// ----------------------------------------------------------------------------
// Cada passo mostra a conta inteira, uma manipulação por linha, com os números
// do sinal atual (T₀, N, instante t):
//   1. período, frequência fundamental, nível médio e as fórmulas dos coeficientes;
//   2. testes de simetria com valores do sinal e o que cada simetria anula;
//   3. a₁, b₁, … calculados, conversão para Cₙ, θₙ e Dₙ, e Parseval termo a termo;
//   4. a síntese S_N(t) somada termo a termo no instante t e o erro.
// Linhas: { label, latex, note? } (note é um comentário em texto corrido).
// ============================================================================

import { state } from './state.js';
import { exprToLatex, formatSymbolic } from './math-engine.js';
import { FUNCTION_NAMES, functionsIn } from './catalog.js';
import { langKey, tx } from './lang.js';

const L = (pt, en, es) => (state.lang === 'en' ? en : tx(pt, es));

function f(v, d = 3) {
  if (!Number.isFinite(v)) return '0';
  const r = Number(v.toFixed(d));
  return (Object.is(r, -0) || r === 0 ? 0 : r).toFixed(d);
}

/** Soma com o sinal certo: "+ 0.5" ou "- 0.5". */
const signed = (v, d = 3) => (Number(f(v, d)) < 0 ? `- ${f(Math.abs(v), d)}` : `+ ${f(v, d)}`);

/** Número entre parênteses quando negativo, para não colar dois sinais (· −0.8). */
const paren = (v, d = 3) => (Number(f(v, d)) < 0 ? `(${f(v, d)})` : f(v, d));

/** Quantas harmônicas listar termo a termo (o resto vira "…"). */
const SHOW = 4;

export function buildNotebookLinesFourier(calc) {
  if (!calc) return [];
  if (state.step === 1) return stepSignal(calc);
  if (state.step === 2) return stepSymmetry(calc);
  if (state.step === 3) return stepHarmonics(calc);
  return stepSynthesis(calc);
}

// ---- Passo 1 ------------------------------------------------------------------
function stepSignal(calc) {
  const T0 = calc.T0;
  const lo = calc.tBase;
  const hi = calc.tBase + T0;
  let repLatex;
  if (state.fourierForm === 'trig') {
    repLatex = 'f(t) = a_0 + \\sum_{n=1}^{\\infty} \\left[ a_n \\cos(n\\omega_0 t) + b_n \\sin(n\\omega_0 t) \\right]';
  } else if (state.fourierForm === 'exp') {
    repLatex = 'f(t) = \\sum_{n=-\\infty}^{\\infty} D_n e^{j n \\omega_0 t}';
  } else {
    repLatex = 'f(t) = C_0 + \\sum_{n=1}^{\\infty} C_n \\cos(n\\omega_0 t + \\theta_n), \\quad C_0 = a_0';
  }
  const lang = langKey();
  const fnLines = functionsIn(state.fourierExpr).map((key) => ({
    label: `${FUNCTION_NAMES[key].symbol} — ${FUNCTION_NAMES[key].name[lang]}:`,
    latex: FUNCTION_NAMES[key].tex
  }));
  const area = calc.a0 * T0;
  return [
    {
      label: L('1.1 Representação em série de Fourier:', '1.1 Fourier series representation:', '1.1 Representación en serie de Fourier:'),
      latex: repLatex
    },
    {
      label: L('1.2 Um período do sinal:', '1.2 One period of the signal:', '1.2 Un período de la señal:'),
      latex: `f(t) = ${exprToLatex(state.fourierExpr, 't')}, \\quad ${f(lo, 2)} \\le t < ${f(hi, 2)}`,
      note: L('Fora deste intervalo o sinal se repete: f(t + T₀) = f(t).', 'Outside this interval the signal repeats: f(t + T₀) = f(t).', 'Fuera de este intervalo la señal se repite: f(t + T₀) = f(t).')
    },
    ...fnLines,
    {
      label: L('1.3 Período e frequência fundamental:', '1.3 Fundamental period and frequency:', '1.3 Período y frecuencia fundamental:'),
      latex: `\\omega_0 = \\frac{2\\pi}{T_0} = \\frac{2\\pi}{${f(T0, 2)}} = ${f(calc.w0)}\\text{ rad/s}, \\quad f_0 = \\frac{1}{T_0} = ${f(1 / T0)}\\text{ Hz}`
    },
    {
      label: L('1.4 Nível médio a₀ (área de um período ÷ T₀):', '1.4 Mean level a₀ (area of one period ÷ T₀):', '1.4 Nivel medio a₀ (área de un período ÷ T₀):'),
      latex: `a_0 = \\frac{1}{T_0}\\int_{${f(lo, 2)}}^{${f(hi, 2)}} f(t)\\,dt = \\frac{${f(area)}}{${f(T0, 2)}} = ${formatSymbolic(calc.a0)}`
    },
    {
      label: L('1.5 Fórmulas dos coeficientes:', '1.5 Coefficient formulas:', '1.5 Fórmulas de los coeficientes:'),
      latex: '\\begin{aligned} a_n &= \\frac{2}{T_0}\\int_{T_0} f(t)\\cos(n\\omega_0 t)\\,dt \\\\ b_n &= \\frac{2}{T_0}\\int_{T_0} f(t)\\sin(n\\omega_0 t)\\,dt \\\\ D_n &= \\frac{1}{T_0}\\int_{T_0} f(t)\\,e^{-jn\\omega_0 t}\\,dt \\end{aligned}'
    },
    {
      label: L('1.6 Por que funciona (ortogonalidade):', '1.6 Why it works (orthogonality):', '1.6 Por qué funciona (ortogonalidad):'),
      latex: '\\int_{T_0}\\cos(n\\omega_0 t)\\cos(m\\omega_0 t)\\,dt = \\begin{cases} T_0/2, & n = m \\\\ 0, & n \\ne m \\end{cases}',
      note: L(
        'Multiplicar f(t) por cos(nω₀t) e integrar num período "filtra" só a harmônica n: as outras integram a zero.',
        'Multiplying f(t) by cos(nω₀t) and integrating over one period "filters" only harmonic n: the others integrate to zero.',
        'Multiplicar f(t) por cos(nω₀t) e integrar en un período "filtra" solo el armónico n: los demás integran a cero.'
      )
    }
  ];
}

// ---- Passo 2 ------------------------------------------------------------------
function stepSymmetry(calc) {
  const T0 = calc.T0;
  const t1 = Number((T0 / 7).toFixed(2));
  const fp = calc.fPeriodic;
  const v = fp(t1);
  const vm = fp(-t1);
  const vh = fp(t1 + T0 / 2);
  const type = calc.symmetryType;
  const isEven = type === 'even' || type === 'quarter_even';
  const isOdd = type === 'odd' || type === 'quarter_odd';
  const isHalf = type === 'half_wave' || type.startsWith('quarter');

  const verdict = (ok) => (ok ? '\\checkmark' : '\\times');
  const lines = [
    {
      label: L(`2.1 Teste de paridade em t = ${f(t1, 2)}:`, `2.1 Parity test at t = ${f(t1, 2)}:`, `2.1 Prueba de paridad en t = ${f(t1, 2)}:`),
      latex: `f(${f(t1, 2)}) = ${f(v)}, \\quad f(${f(-t1, 2)}) = ${f(vm)}`
    },
    {
      label: L('2.2 Par? Ímpar?', '2.2 Even? Odd?', '2.2 ¿Par? ¿Impar?'),
      latex: `f(-t) = f(t)\\ ${verdict(isEven)} \\qquad f(-t) = -f(t)\\ ${verdict(isOdd)}`,
      note: L(
        'O teste completo compara 120 pontos do período; aqui aparece um deles.',
        'The full test compares 120 points of the period; one of them is shown here.',
        'La prueba completa compara 120 puntos del período; aquí aparece uno de ellos.'
      )
    },
    {
      label: L('2.3 Meia-onda: f(t + T₀/2) = −f(t)?', '2.3 Half-wave: f(t + T₀/2) = −f(t)?', '2.3 Media onda: ¿f(t + T₀/2) = −f(t)?'),
      latex: `f(${f(t1 + T0 / 2, 2)}) = ${f(vh)} \\;\\text{vs}\\; -f(${f(t1, 2)}) = ${f(-v)} \\quad ${verdict(isHalf)}`
    }
  ];

  if (isEven) {
    lines.push(
      {
        label: L('2.4 Par ⇒ bₙ = 0:', '2.4 Even ⇒ bₙ = 0:', '2.4 Par ⇒ bₙ = 0:'),
        latex: `b_n = \\frac{2}{T_0}\\int_{-T_0/2}^{T_0/2} \\underbrace{f(t)\\sin(n\\omega_0 t)}_{\\text{${L('par × ímpar = ímpar', 'even × odd = odd', 'par × impar = impar')}}}dt = 0`,
        note: L('Função ímpar integrada num intervalo simétrico dá zero: as áreas se cancelam.', 'An odd function integrated over a symmetric interval gives zero: the areas cancel.', 'Una función impar integrada en un intervalo simétrico da cero: las áreas se cancelan.')
      },
      {
        label: L('2.5 E aₙ só precisa de meio período:', '2.5 And aₙ only needs half a period:', '2.5 Y aₙ solo necesita medio período:'),
        latex: 'a_n = \\frac{4}{T_0}\\int_{0}^{T_0/2} f(t)\\cos(n\\omega_0 t)\\,dt'
      }
    );
  } else if (isOdd) {
    lines.push(
      {
        label: L('2.4 Ímpar ⇒ a₀ = aₙ = 0:', '2.4 Odd ⇒ a₀ = aₙ = 0:', '2.4 Impar ⇒ a₀ = aₙ = 0:'),
        latex: 'a_n = \\frac{2}{T_0}\\int_{-T_0/2}^{T_0/2} f(t)\\cos(n\\omega_0 t)\\,dt = 0',
        note: L('f(t)·cos(nω₀t) é ímpar × par = ímpar: integra a zero. Pelo mesmo motivo a₀ = 0.', 'f(t)·cos(nω₀t) is odd × even = odd: it integrates to zero. For the same reason a₀ = 0.', 'f(t)·cos(nω₀t) es impar × par = impar: integra a cero. Por lo mismo a₀ = 0.')
      },
      {
        label: L('2.5 E bₙ só precisa de meio período:', '2.5 And bₙ only needs half a period:', '2.5 Y bₙ solo necesita medio período:'),
        latex: 'b_n = \\frac{4}{T_0}\\int_{0}^{T_0/2} f(t)\\sin(n\\omega_0 t)\\,dt'
      }
    );
  } else {
    lines.push({
      label: L('2.4 Sem paridade:', '2.4 No parity:', '2.4 Sin paridad:'),
      latex: L('a_n \\text{ e } b_n \\text{ precisam do período inteiro}', 'a_n \\text{ and } b_n \\text{ need the whole period}', 'a_n \\text{ y } b_n \\text{ necesitan el período entero}')
    });
  }
  if (isHalf) {
    lines.push({
      label: L('2.6 Meia-onda ⇒ só harmônicas ímpares:', '2.6 Half-wave ⇒ only odd harmonics:', '2.6 Media onda ⇒ solo armónicos impares:'),
      latex: '\\int_{T_0} f(t)\\cos(n\\omega_0 t)dt = (1 - (-1)^n)\\int_{0}^{T_0/2} f(t)\\cos(n\\omega_0 t)dt',
      note: L('Para n par, (1 − (−1)ⁿ) = 0: aₙ = bₙ = 0. Para n ímpar o fator vale 2.', 'For even n, (1 − (−1)ⁿ) = 0: aₙ = bₙ = 0. For odd n the factor is 2.', 'Para n par, (1 − (−1)ⁿ) = 0: aₙ = bₙ = 0. Para n impar el factor vale 2.')
    });
  }
  lines.push({
    label: L('2.7 Condições de Dirichlet:', '2.7 Dirichlet conditions:', '2.7 Condiciones de Dirichlet:'),
    latex: L(
      '\\int_{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{absolutamente integrável no período})',
      '\\int_{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{absolutely integrable over the period})',
      '\\int_{T_0} |f(t)|\\,dt < \\infty \\quad (\\text{absolutamente integrable en el período})'
    ),
    note: L('Com finitos saltos e extremos por período, a série converge (nos saltos, para a média dos lados).', 'With finitely many jumps and extrema per period, the series converges (at jumps, to the average of both sides).', 'Con finitos saltos y extremos por período, la serie converge (en los saltos, al promedio de ambos lados).')
  });
  return lines;
}

// ---- Passo 3 ------------------------------------------------------------------
function stepHarmonics(calc) {
  const T0 = calc.T0;
  const lo = calc.tBase;
  const hi = calc.tBase + T0;
  const shown = calc.harmonics.slice(0, SHOW);
  const more = calc.harmonics.length > SHOW ? ' \\\\ &\\;\\vdots' : '';
  const lines = [];

  // n = 1 com a integral montada e os números
  const h1 = calc.harmonics[0];
  if (h1) {
    lines.push({
      label: L('3.1 Primeira harmônica (n = 1):', '3.1 First harmonic (n = 1):', '3.1 Primer armónico (n = 1):'),
      latex: `\\begin{aligned} a_1 &= \\frac{2}{${f(T0, 2)}}\\int_{${f(lo, 2)}}^{${f(hi, 2)}} f(t)\\cos(${f(calc.w0)}\\,t)\\,dt = ${f(h1.an)} \\\\ b_1 &= \\frac{2}{${f(T0, 2)}}\\int_{${f(lo, 2)}}^{${f(hi, 2)}} f(t)\\sin(${f(calc.w0)}\\,t)\\,dt = ${f(h1.bn)} \\end{aligned}`,
      note: L('Integrais feitas numericamente com 600 pontos por período.', 'Integrals computed numerically with 600 points per period.', 'Integrales calculadas numéricamente con 600 puntos por período.')
    });
  }

  lines.push({
    label: L('3.2 Coeficientes aₙ e bₙ:', '3.2 Coefficients aₙ and bₙ:', '3.2 Coeficientes aₙ y bₙ:'),
    latex: `\\begin{aligned} ${shown.map((h) => `a_${h.n} &= ${f(h.an)}, & b_${h.n} &= ${f(h.bn)}`).join(' \\\\ ')}${more} \\end{aligned}`
  });

  if (state.fourierForm === 'exp') {
    lines.push({
      label: L('3.3 Forma exponencial Dₙ = (aₙ − j bₙ)/2:', '3.3 Exponential form Dₙ = (aₙ − j bₙ)/2:', '3.3 Forma exponencial Dₙ = (aₙ − j bₙ)/2:'),
      latex: `\\begin{aligned} ${shown.map((h) => `D_${h.n} &= \\frac{${f(h.an)} ${Number(f(h.bn)) < 0 ? '+' : '-'} j\\,${f(Math.abs(h.bn))}}{2} = ${f(h.an / 2)} ${Number(f(-h.bn / 2)) < 0 ? '-' : '+'} j\\,${f(Math.abs(h.bn / 2))}`).join(' \\\\ ')}${more} \\end{aligned}`,
      note: L('D₋ₙ = Dₙ* (conjugado): sinal real tem espectro de módulo par e fase ímpar. D₀ = a₀.', 'D₋ₙ = Dₙ* (conjugate): a real signal has even magnitude and odd phase. D₀ = a₀.', 'D₋ₙ = Dₙ* (conjugado): señal real tiene módulo par y fase impar. D₀ = a₀.')
    });
  } else {
    lines.push(
      {
        label: L('3.3 Amplitude Cₙ = √(aₙ² + bₙ²):', '3.3 Amplitude Cₙ = √(aₙ² + bₙ²):', '3.3 Amplitud Cₙ = √(aₙ² + bₙ²):'),
        latex: `\\begin{aligned} ${shown.map((h) => `C_${h.n} &= \\sqrt{(${f(h.an)})^2 + (${f(h.bn)})^2} = ${f(h.cn)}`).join(' \\\\ ')}${more} \\end{aligned}`
      },
      {
        label: L('3.4 Fase θₙ = atan2(−bₙ, aₙ):', '3.4 Phase θₙ = atan2(−bₙ, aₙ):', '3.4 Fase θₙ = atan2(−bₙ, aₙ):'),
        latex: `\\begin{aligned} ${shown.map((h) => `\\theta_${h.n} &= \\operatorname{atan2}(${f(-h.bn)},\\,${f(h.an)}) = ${f(h.theta / Math.PI)}\\pi`).join(' \\\\ ')}${more} \\end{aligned}`,
        note: L('Vem de aₙcos x + bₙsen x = Cₙcos(x + θₙ): expandindo o cosseno, aₙ = Cₙcos θₙ e bₙ = −Cₙsen θₙ.', 'From aₙcos x + bₙsin x = Cₙcos(x + θₙ): expanding the cosine, aₙ = Cₙcos θₙ and bₙ = −Cₙsin θₙ.', 'De aₙcos x + bₙsen x = Cₙcos(x + θₙ): expandiendo el coseno, aₙ = Cₙcos θₙ y bₙ = −Cₙsen θₙ.')
      }
    );
  }

  // Parseval termo a termo
  const terms = calc.harmonics.slice(0, SHOW).map((h) => `\\tfrac{${f(h.cn)}^2}{2}`).join(' + ');
  lines.push(
    {
      label: L('3.5 Potência média (Parseval):', '3.5 Average power (Parseval):', '3.5 Potencia media (Parseval):'),
      latex: `P = \\frac{1}{T_0}\\int_{T_0} f^2(t)\\,dt = ${f(calc.totalPower)}\\text{ W}`
    },
    {
      label: L(`3.6 Potência nas ${calc.harmonics.length} harmônicas:`, `3.6 Power in the ${calc.harmonics.length} harmonics:`, `3.6 Potencia en los ${calc.harmonics.length} armónicos:`),
      latex: `\\begin{aligned} P_N &= a_0^2 + \\sum_{n=1}^{N}\\frac{C_n^2}{2} \\\\ &= ${f(calc.a0)}^2 + ${terms}${calc.harmonics.length > SHOW ? ' + \\cdots' : ''} \\\\ &= ${f(calc.harmonicPower)}\\text{ W} \\end{aligned}`
    },
    {
      label: L('3.7 Eficiência da aproximação:', '3.7 Approximation efficiency:', '3.7 Eficiencia de la aproximación:'),
      latex: `\\eta = \\frac{P_N}{P}\\times 100\\% = \\frac{${f(calc.harmonicPower)}}{${f(calc.totalPower)}}\\times 100\\% = \\mathbf{${calc.efficiency.toFixed(1)}\\%}`
    }
  );
  return lines;
}

// ---- Passo 4 ------------------------------------------------------------------
function stepSynthesis(calc) {
  const t = state.t;
  const N = calc.harmonics.length;
  const shown = calc.harmonics.slice(0, SHOW);
  const termVals = calc.harmonics.map((h) => h.cn * Math.cos(h.nw0 * t + h.theta));
  const rec = calc.reconstruct(t);
  const orig = calc.fPeriodic(t);
  return [
    {
      label: L('4.1 Série truncada em N termos:', '4.1 Series truncated at N terms:', '4.1 Serie truncada en N términos:'),
      latex: `S_N(t) = a_0 + \\sum_{n=1}^{${N}} C_n \\cos(n\\omega_0 t + \\theta_n)`
    },
    {
      label: L(`4.2 Cada termo em t = ${f(t, 2)}:`, `4.2 Each term at t = ${f(t, 2)}:`, `4.2 Cada término en t = ${f(t, 2)}:`),
      latex: `\\begin{aligned} ${shown.map((h, i) => `C_${h.n}\\cos(${f(h.nw0 * t, 2)} ${signed(h.theta, 2)}) &= ${f(h.cn)}\\cdot ${paren(Math.cos(h.nw0 * t + h.theta))} = ${f(termVals[i])}`).join(' \\\\ ')}${N > SHOW ? ' \\\\ &\\;\\vdots' : ''} \\end{aligned}`,
      note: L('O argumento de cada cosseno é nω₀t + θₙ, em radianos.', 'Each cosine argument is nω₀t + θₙ, in radians.', 'El argumento de cada coseno es nω₀t + θₙ, en radianes.')
    },
    {
      label: L('4.3 Somando:', '4.3 Adding up:', '4.3 Sumando:'),
      latex: `S_{${N}}(${f(t, 2)}) = ${f(calc.a0)} ${termVals.slice(0, SHOW).map((v) => signed(v)).join(' ')}${N > SHOW ? ' + \\cdots' : ''} = ${f(rec, 4)}`
    },
    {
      label: L('4.4 Comparando com o sinal:', '4.4 Comparing with the signal:', '4.4 Comparando con la señal:'),
      latex: `f(${f(t, 2)}) = ${f(orig, 4)} \\;\\Rightarrow\\; e(t) = f - S_N = ${f(orig - rec, 4)}`
    },
    {
      label: L('4.5 Erro médio quadrático:', '4.5 Mean squared error:', '4.5 Error cuadrático medio:'),
      latex: `\\begin{aligned} \\text{MSE}_N &= \\frac{1}{T_0}\\int_{T_0} |f - S_N|^2 dt = P - P_N \\\\ &= ${f(calc.totalPower)} - ${f(calc.harmonicPower)} \\approx ${f(calc.mse, 5)} \\end{aligned}`,
      note: L('Pela ortogonalidade, o erro é exatamente a potência das harmônicas que ficaram de fora.', 'By orthogonality, the error is exactly the power of the harmonics left out.', 'Por ortogonalidad, el error es exactamente la potencia de los armónicos que quedaron fuera.')
    },
    {
      label: L('4.6 Fenômeno de Gibbs:', '4.6 Gibbs phenomenon:', '4.6 Fenómeno de Gibbs:'),
      latex: L(
        '\\text{nos saltos, } S_N \\text{ ultrapassa em } \\approx 9\\% \\text{ do salto, para qualquer } N',
        '\\text{at jumps, } S_N \\text{ overshoots by } \\approx 9\\% \\text{ of the jump, for any } N',
        '\\text{en los saltos, } S_N \\text{ sobrepasa } \\approx 9\\% \\text{ del salto, para cualquier } N'
      ),
      note: L('Aumentar N estreita a oscilação, mas não diminui o pico.', 'Increasing N narrows the ripple but does not lower the peak.', 'Aumentar N estrecha la oscilación, pero no baja el pico.')
    }
  ];
}

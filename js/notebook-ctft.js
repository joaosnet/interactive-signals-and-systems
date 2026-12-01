// ============================================================================
// NOTEBOOK-CTFT.JS — Caderno da transformada de Fourier de tempo contínuo
// ----------------------------------------------------------------------------
// Cada passo mostra a dedução completa, uma manipulação por linha, e depois os
// números do momento (largura τ₀, decaimento a, frequência da sonda ω, T₀):
//   1. definição, Euler, partes real e imaginária, sinal, funções e energia;
//   2. o par notável deduzido da integral até a forma fechada;
//   3. módulo, fase, nulos e largura de faixa, com a conta na sonda;
//   4. a ponte série → transformada (T₀Dₙ = X(nω₀)) e Parseval.
// Linhas: { label, latex, note? } (note é um comentário em texto corrido).
// ============================================================================

import { state } from './state.js';
import { ctftModeNotebookLines } from './modules/ctft.js';
import { FUNCTION_NAMES, functionsIn } from './catalog.js';
import { langKey, tx } from './lang.js';

const W_SPAN = 16.0; // mesma faixa de ω do palco

/** Texto nos três idiomas. */
const L = (pt, en, es) => (state.lang === 'en' ? en : tx(pt, es));

/** Número com casas fixas e sem "-0". */
function f(v, d = 3) {
  if (!Number.isFinite(v)) return v > 0 ? '\\infty' : '-\\infty';
  const r = Number(v.toFixed(d));
  return (Object.is(r, -0) || r === 0 ? 0 : r).toFixed(d);
}

/** Número complexo a + jb em LaTeX. */
function cplx(re, im, d = 3) {
  const sign = im < 0 && Number(f(im, d)) !== 0 ? '-' : '+';
  return `${f(re, d)} ${sign} j\\,${f(Math.abs(im), d)}`;
}

/** ω da sonda (o mesmo desenhado no palco). */
function probeOmega() {
  return Math.max(-W_SPAN, Math.min(W_SPAN, state.t || 0));
}

/** X(ω) em partes real e imaginária, a partir do módulo e da fase do motor. */
function reImAt(calc, w) {
  const mag = calc.fnMag(w);
  const ph = typeof calc.fnPhase === 'function' ? calc.fnPhase(w) : 0;
  return { re: mag * Math.cos(ph), im: mag * Math.sin(ph), mag, ph };
}

/** Funções elementares do sinal, com nome completo e definição. */
function functionLines(calc) {
  const byPreset = {
    rect: ['rect'], bridge: ['rect'], tri: ['tri'], exp: ['exp', 'u'],
    bilateral_exp: ['exp'], gauss: ['exp'], sinc: ['sinc']
  };
  const keys = byPreset[calc.presetKey] || functionsIn(state.ctftExpr);
  const lang = langKey();
  return keys.map((key) => ({
    label: `${FUNCTION_NAMES[key].symbol} — ${FUNCTION_NAMES[key].name[lang]}:`,
    latex: FUNCTION_NAMES[key].tex
  }));
}

export function buildNotebookLinesCTFT(calc) {
  if (!calc) return [];
  return [...ctftModeNotebookLines(state.lang === 'en'), ...buildNotebookLinesCTFTBase(calc.base || calc)];
}

function buildNotebookLinesCTFTBase(calc) {
  if (!calc) return [];
  const x0Val = calc.valX0 !== undefined ? calc.valX0 : calc.fnMag(0);

  // Sinal customizado que não decai: os números são de uma versão truncada.
  const truncNote = calc.isTruncated
    ? [{
        label: L('⚠ Sinal truncado:', '⚠ Truncated signal:', '⚠ Señal truncada:'),
        latex: L(
          '\\text{x(t) não decai em } |t| \\le 7 \\text{: a energia e } X(\\omega) \\text{ são da janela truncada.}',
          '\\text{x(t) does not decay inside } |t| \\le 7 \\text{: energy and } X(\\omega) \\text{ refer to the truncated window.}',
          '\\text{x(t) no decae en } |t| \\le 7 \\text{: la energía y } X(\\omega) \\text{ son de la ventana truncada.}'
        )
      }]
    : [];

  if (state.step === 1) return [...stepDefinition(calc), ...truncNote];
  if (state.step === 2) return [...stepPair(calc, x0Val), ...truncNote];
  if (state.step === 3) return stepSpectrum(calc);
  return stepBridge(calc);
}

// ---- Passo 1: definição, Euler, sinal, funções e energia ---------------------
function stepDefinition(calc) {
  const w = probeOmega();
  const z = reImAt(calc, w);
  const lines = [
    {
      label: L('1.1 Definição da transformada de Fourier:', '1.1 Definition of the Fourier transform:', '1.1 Definición de la transformada de Fourier:'),
      latex: 'X(\\omega) = \\mathcal{F}\\{x(t)\\} = \\int_{-\\infty}^{+\\infty} x(t)\\, e^{-j\\omega t}\\,dt'
    },
    {
      label: L('1.2 Fórmula de Euler no núcleo:', '1.2 Euler\'s formula in the kernel:', '1.2 Fórmula de Euler en el núcleo:'),
      latex: 'e^{-j\\omega t} = \\cos(\\omega t) - j\\,\\sin(\\omega t)',
      note: L(
        'O núcleo é uma "régua" senoidal: o palco mostra o cosseno e o seno na frequência da sonda.',
        'The kernel is a sinusoidal "ruler": the stage shows the cosine and the sine at the probe frequency.',
        'El núcleo es una "regla" sinusoidal: el escenario muestra el coseno y el seno en la frecuencia de la sonda.'
      )
    },
    {
      label: L('1.3 Separando as partes real e imaginária:', '1.3 Splitting real and imaginary parts:', '1.3 Separando las partes real e imaginaria:'),
      latex: '\\begin{aligned} \\operatorname{Re}\\{X(\\omega)\\} &= \\int x(t)\\cos(\\omega t)\\,dt \\\\ \\operatorname{Im}\\{X(\\omega)\\} &= -\\int x(t)\\sin(\\omega t)\\,dt \\end{aligned}',
      note: L(
        'Cada integral é a área com sinal sob um produto: verde soma, vermelho subtrai.',
        'Each integral is the signed area under a product: green adds, red subtracts.',
        'Cada integral es el área con signo bajo un producto: verde suma, rojo resta.'
      )
    },
    {
      label: calc.latexPeriodic
        ? L('1.4 Pulso-base x(t) (um período):', '1.4 Base pulse x(t) (one period):', '1.4 Pulso base x(t) (un período):')
        : L('1.4 Sinal de entrada x(t):', '1.4 Input signal x(t):', '1.4 Señal de entrada x(t):'),
      latex: `x(t) = ${calc.latexTime}`
    },
    ...functionLines(calc),
    ...energyLines(calc),
    {
      label: L(`1.6 Sonda em ω = ${f(w, 2)} rad/s:`, `1.6 Probe at ω = ${f(w, 2)} rad/s:`, `1.6 Sonda en ω = ${f(w, 2)} rad/s:`),
      latex: `\\begin{aligned} \\operatorname{Re}\\{X(${f(w, 2)})\\} &= ${f(z.re)} \\\\ \\operatorname{Im}\\{X(${f(w, 2)})\\} &= ${f(z.im)} \\\\ X(${f(w, 2)}) &= ${cplx(z.re, z.im)} \\end{aligned}`,
      note: L(
        'São as duas áreas medidas no palco neste instante; o fasor no canto mostra o mesmo número complexo.',
        'These are the two areas measured on the stage right now; the phasor in the corner shows the same complex number.',
        'Son las dos áreas medidas en el escenario ahora; el fasor de la esquina muestra el mismo número complejo.'
      )
    }
  ];
  if (calc.latexPeriodic) {
    lines.push({
      label: L('1.7 Extensão periódica desenhada no palco:', '1.7 Periodic extension drawn on stage:', '1.7 Extensión periódica dibujada en el escenario:'),
      latex: `x_{T_0}(t) = ${calc.latexPeriodic}`
    });
  }
  return lines;
}

/** Energia E = ∫|x|²dt deduzida para cada par notável. */
function energyLines(calc) {
  const tau = calc.tau;
  const a = calc.a;
  const label = L('1.5 Energia do sinal:', '1.5 Signal energy:', '1.5 Energía de la señal:');
  const E = `${f(calc.energyTime, 4)}\\text{ J}`;
  switch (calc.presetKey) {
    case 'rect':
    case 'bridge':
      return [{ label, latex: `E_x = \\int_{-\\tau_0/2}^{\\tau_0/2} 1^2\\,dt = \\tau_0 = ${E}` }];
    case 'exp':
      return [{ label, latex: `\\begin{aligned} E_x &= \\int_0^{\\infty} e^{-2at}\\,dt = \\left[\\frac{e^{-2at}}{-2a}\\right]_0^{\\infty} \\\\ &= \\frac{1}{2a} = \\frac{1}{2\\cdot ${f(a, 2)}} = ${E} \\end{aligned}` }];
    case 'tri':
      return [{ label, latex: `\\begin{aligned} E_x &= 2\\int_0^{a}\\left(1-\\frac{t}{a}\\right)^2 dt \\\\ &= 2\\left[-\\frac{a}{3}\\left(1-\\frac{t}{a}\\right)^3\\right]_0^{a} = \\frac{2a}{3} = ${E} \\end{aligned}`, note: L(`Com a = ${f(tau, 2)}: 2·${f(tau, 2)}/3.`, `With a = ${f(tau, 2)}: 2·${f(tau, 2)}/3.`, `Con a = ${f(tau, 2)}: 2·${f(tau, 2)}/3.`) }];
    case 'bilateral_exp':
      return [{ label, latex: `\\begin{aligned} E_x &= 2\\int_0^{\\infty} e^{-2at}\\,dt = 2\\cdot\\frac{1}{2a} \\\\ &= \\frac{1}{a} = \\frac{1}{${f(a, 2)}} = ${E} \\end{aligned}`, note: L('O sinal é par: a integral em toda a reta é o dobro da de t > 0.', 'The signal is even: the integral over the whole line is twice the one over t > 0.', 'La señal es par: la integral en toda la recta es el doble de la de t > 0.') }];
    case 'gauss':
      return [{ label, latex: `\\begin{aligned} E_x &= \\int e^{-2\\pi t^2/\\tau^2}\\,dt = \\tau\\sqrt{\\tfrac{1}{2}} \\\\ &= \\frac{\\tau}{\\sqrt 2} = \\frac{${f(tau, 2)}}{\\sqrt 2} = ${E} \\end{aligned}`, note: L('Integral gaussiana: ∫e^(−πu²)du = 1, com u = √2·t/τ.', 'Gaussian integral: ∫e^(−πu²)du = 1, with u = √2·t/τ.', 'Integral gaussiana: ∫e^(−πu²)du = 1, con u = √2·t/τ.') }];
    case 'sinc':
      return [{ label, latex: `\\begin{aligned} E_x &= \\frac{1}{2\\pi}\\int_{-W}^{W}\\left(\\frac{\\pi}{W}\\right)^2 d\\omega \\\\ &= \\frac{1}{2\\pi}\\cdot 2W\\cdot\\frac{\\pi^2}{W^2} = \\frac{\\pi}{W} = ${E} \\end{aligned}`, note: L('Calculada pelo lado da frequência (Parseval): no tempo, a integral de sinc² é mais trabalhosa.', 'Computed on the frequency side (Parseval): in time, the integral of sinc² is harder.', 'Calculada del lado de la frecuencia (Parseval): en el tiempo, la integral de sinc² es más laboriosa.') }];
    default:
      return [{ label, latex: `E_x = \\int_{${f(calc.timeSupport[0], 1)}}^{${f(calc.timeSupport[1], 1)}} |x(t)|^2\\,dt \\approx ${E}`, note: L('Integral numérica no suporte do sinal.', 'Numerical integral over the signal support.', 'Integral numérica en el soporte de la señal.') }];
  }
}

// ---- Passo 2: o par notável, da integral à forma fechada --------------------
function stepPair(calc, x0Val) {
  const w = probeOmega();
  const z = reImAt(calc, w);
  const head = {
    label: L('2.1 Montagem da integral:', '2.1 Setting up the integral:', '2.1 Planteamiento de la integral:'),
    latex: `X(\\omega) = \\int_{-\\infty}^{+\\infty} \\left[ ${calc.latexTime} \\right] e^{-j\\omega t}\\,dt`
  };
  const tail = [
    {
      label: L('Resultado (par notável):', 'Result (transform pair):', 'Resultado (par notable):'),
      latex: `X(\\omega) = ${calc.latexCTFT}`
    },
    {
      label: L(`Valor na sonda ω = ${f(w, 2)}:`, `Value at the probe ω = ${f(w, 2)}:`, `Valor en la sonda ω = ${f(w, 2)}:`),
      latex: `X(${f(w, 2)}) = ${cplx(z.re, z.im)}`
    },
    {
      label: L('Nível médio / área líquida X(0):', 'Mean level / net area X(0):', 'Nivel medio / área neta X(0):'),
      latex: `X(0) = \\int_{-\\infty}^{+\\infty} x(t)\\,dt = ${f(x0Val, 4)}`,
      note: L('Com ω = 0 o núcleo vale 1: X(0) é só a área sob x(t).', 'With ω = 0 the kernel equals 1: X(0) is just the area under x(t).', 'Con ω = 0 el núcleo vale 1: X(0) es solo el área bajo x(t).')
    }
  ];
  return [head, ...pairDerivation(calc, w), ...tail];
}

function pairDerivation(calc, w) {
  const tau = calc.tau;
  const a = calc.a;
  const step = (n, pt, en, es) => `2.${n} ${L(pt, en, es)}`;
  switch (calc.presetKey) {
    case 'rect':
    case 'bridge': {
      const arg = (w * tau) / 2;
      return [
        { label: step(2, 'x(t) = 1 só em |t| < τ₀/2:', 'x(t) = 1 only for |t| < τ₀/2:', 'x(t) = 1 solo en |t| < τ₀/2:'), latex: 'X(\\omega) = \\int_{-\\tau_0/2}^{\\tau_0/2} e^{-j\\omega t}\\,dt', note: L('Fora do pulso o integrando é zero: os limites encolhem para o suporte.', 'Outside the pulse the integrand is zero: the limits shrink to the support.', 'Fuera del pulso el integrando es cero: los límites se reducen al soporte.') },
        { label: step(3, 'Primitiva da exponencial:', 'Antiderivative of the exponential:', 'Primitiva de la exponencial:'), latex: '= \\left[\\frac{e^{-j\\omega t}}{-j\\omega}\\right]_{-\\tau_0/2}^{\\tau_0/2}' },
        { label: step(4, 'Limites aplicados:', 'Limits applied:', 'Límites aplicados:'), latex: '= \\frac{e^{-j\\omega\\tau_0/2} - e^{j\\omega\\tau_0/2}}{-j\\omega} = \\frac{e^{j\\omega\\tau_0/2} - e^{-j\\omega\\tau_0/2}}{j\\omega}' },
        { label: step(5, 'Euler: e^(jθ) − e^(−jθ) = 2j sen θ:', 'Euler: e^(jθ) − e^(−jθ) = 2j sin θ:', 'Euler: e^(jθ) − e^(−jθ) = 2j sen θ:'), latex: '= \\frac{2j\\,\\sin(\\omega\\tau_0/2)}{j\\omega} = \\frac{2\\sin(\\omega\\tau_0/2)}{\\omega}' },
        { label: step(6, 'Multiplica e divide por τ₀/2:', 'Multiply and divide by τ₀/2:', 'Multiplica y divide por τ₀/2:'), latex: '= \\tau_0\\,\\frac{\\sin(\\omega\\tau_0/2)}{\\omega\\tau_0/2} = \\tau_0\\operatorname{sinc}\\left(\\frac{\\omega\\tau_0}{2}\\right)', note: L('Convenção Lathi: sinc(x) = sen(x)/x.', 'Lathi convention: sinc(x) = sin(x)/x.', 'Convención Lathi: sinc(x) = sen(x)/x.') },
        { label: step(7, `Com τ₀ = ${f(tau, 2)} e ω = ${f(w, 2)}:`, `With τ₀ = ${f(tau, 2)} and ω = ${f(w, 2)}:`, `Con τ₀ = ${f(tau, 2)} y ω = ${f(w, 2)}:`), latex: `\\frac{\\omega\\tau_0}{2} = ${f(arg)} \\;\\Rightarrow\\; X = ${f(tau, 2)}\\cdot\\frac{\\sin(${f(arg)})}{${f(arg)}} = ${f(Math.abs(arg) < 1e-9 ? tau : tau * Math.sin(arg) / arg)}` }
      ];
    }
    case 'exp': {
      const den = a * a + w * w;
      return [
        { label: step(2, 'u(t) corta t < 0:', 'u(t) removes t < 0:', 'u(t) elimina t < 0:'), latex: 'X(\\omega) = \\int_{0}^{\\infty} e^{-at}\\,e^{-j\\omega t}\\,dt' },
        { label: step(3, 'Juntando os expoentes:', 'Combining the exponents:', 'Juntando los exponentes:'), latex: '= \\int_{0}^{\\infty} e^{-(a+j\\omega)t}\\,dt', note: L('Mesma base: e^p · e^q = e^(p+q).', 'Same base: e^p · e^q = e^(p+q).', 'Misma base: e^p · e^q = e^(p+q).') },
        { label: step(4, 'Integrando:', 'Integrating:', 'Integrando:'), latex: '= \\left[\\frac{e^{-(a+j\\omega)t}}{-(a+j\\omega)}\\right]_0^{\\infty}' },
        { label: step(5, 'Limites (a > 0 ⇒ e^(−at) → 0):', 'Limits (a > 0 ⇒ e^(−at) → 0):', 'Límites (a > 0 ⇒ e^(−at) → 0):'), latex: '= 0 - \\frac{1}{-(a+j\\omega)} = \\frac{1}{a+j\\omega}', note: L('Se a ≤ 0 a exponencial não decai e a integral diverge: não existe a transformada.', 'If a ≤ 0 the exponential does not decay and the integral diverges: there is no transform.', 'Si a ≤ 0 la exponencial no decae y la integral diverge: no existe la transformada.') },
        { label: step(6, 'Racionalizando (× conjugado):', 'Rationalising (× conjugate):', 'Racionalizando (× conjugado):'), latex: '= \\frac{a - j\\omega}{(a+j\\omega)(a-j\\omega)} = \\frac{a}{a^2+\\omega^2} - j\\,\\frac{\\omega}{a^2+\\omega^2}' },
        { label: step(7, `Com a = ${f(a, 2)} e ω = ${f(w, 2)}:`, `With a = ${f(a, 2)} and ω = ${f(w, 2)}:`, `Con a = ${f(a, 2)} y ω = ${f(w, 2)}:`), latex: `a^2+\\omega^2 = ${f(den)} \\;\\Rightarrow\\; X = \\frac{${f(a, 2)}}{${f(den)}} - j\\,\\frac{${f(w, 2)}}{${f(den)}}` }
      ];
    }
    case 'tri': {
      const num = w === 0 ? null : 2 * (1 - Math.cos(w * tau)) / (tau * w * w);
      return [
        { label: step(2, 'x(t) é par ⇒ só o cosseno sobra:', 'x(t) is even ⇒ only the cosine survives:', 'x(t) es par ⇒ solo queda el coseno:'), latex: 'X(\\omega) = 2\\int_0^{a}\\left(1-\\frac{t}{a}\\right)\\cos(\\omega t)\\,dt', note: L('x(t)·sen(ωt) é ímpar e integra a zero; x(t)·cos(ωt) é par e vale o dobro da metade direita.', 'x(t)·sin(ωt) is odd and integrates to zero; x(t)·cos(ωt) is even and equals twice the right half.', 'x(t)·sen(ωt) es impar e integra a cero; x(t)·cos(ωt) es par y vale el doble de la mitad derecha.') },
        { label: step(3, 'Por partes: u = 1 − t/a, dv = cos ωt dt:', 'By parts: u = 1 − t/a, dv = cos ωt dt:', 'Por partes: u = 1 − t/a, dv = cos ωt dt:'), latex: '= 2\\left[\\left(1-\\frac{t}{a}\\right)\\frac{\\sin\\omega t}{\\omega}\\right]_0^{a} + \\frac{2}{a\\omega}\\int_0^{a}\\sin(\\omega t)\\,dt' },
        { label: step(4, 'O termo de fronteira se anula:', 'The boundary term vanishes:', 'El término de frontera se anula:'), latex: '= 0 + \\frac{2}{a\\omega}\\left[-\\frac{\\cos\\omega t}{\\omega}\\right]_0^{a} = \\frac{2\\,(1-\\cos\\omega a)}{a\\,\\omega^2}', note: L('Em t = a o fator (1 − t/a) zera; em t = 0 é o seno que zera.', 'At t = a the factor (1 − t/a) is zero; at t = 0 the sine is zero.', 'En t = a el factor (1 − t/a) es cero; en t = 0 lo es el seno.') },
        { label: step(5, 'Identidade 1 − cos θ = 2 sen²(θ/2):', 'Identity 1 − cos θ = 2 sin²(θ/2):', 'Identidad 1 − cos θ = 2 sen²(θ/2):'), latex: '= \\frac{4\\sin^2(\\omega a/2)}{a\\,\\omega^2} = a\\,\\frac{\\sin^2(\\omega a/2)}{(\\omega a/2)^2} = a\\operatorname{sinc}^2\\left(\\frac{\\omega a}{2}\\right)' },
        { label: step(6, `Com a = ${f(tau, 2)} e ω = ${f(w, 2)}:`, `With a = ${f(tau, 2)} and ω = ${f(w, 2)}:`, `Con a = ${f(tau, 2)} y ω = ${f(w, 2)}:`), latex: num === null ? `X(0) = a = ${f(tau)}` : `\\frac{2\\,(1-\\cos(${f(w * tau)}))}{${f(tau, 2)}\\cdot ${f(w * w)}} = ${f(num)}`, note: L('Outra leitura: tri = rect ∗ rect, e a convolução vira produto de dois sinc.', 'Another view: tri = rect ∗ rect, and the convolution becomes a product of two sincs.', 'Otra lectura: tri = rect ∗ rect, y la convolución se vuelve producto de dos sinc.') }
      ];
    }
    case 'bilateral_exp': {
      const den = a * a + w * w;
      return [
        { label: step(2, 'Separando |t| em dois lados:', 'Splitting |t| into two sides:', 'Separando |t| en dos lados:'), latex: 'X(\\omega) = \\int_{-\\infty}^{0} e^{at}e^{-j\\omega t}dt + \\int_{0}^{\\infty} e^{-at}e^{-j\\omega t}dt', note: L('|t| = −t para t < 0 e |t| = t para t > 0.', '|t| = −t for t < 0 and |t| = t for t > 0.', '|t| = −t para t < 0 y |t| = t para t > 0.') },
        { label: step(3, 'Cada lado é uma exponencial causal/anticausal:', 'Each side is a causal/anticausal exponential:', 'Cada lado es una exponencial causal/anticausal:'), latex: '= \\frac{1}{a - j\\omega} + \\frac{1}{a + j\\omega}' },
        { label: step(4, 'Denominador comum:', 'Common denominator:', 'Denominador común:'), latex: '= \\frac{(a + j\\omega) + (a - j\\omega)}{a^2 + \\omega^2} = \\frac{2a}{a^2+\\omega^2}', note: L('As partes imaginárias se cancelam: sinal real e par dá espectro real e par.', 'The imaginary parts cancel: a real even signal gives a real even spectrum.', 'Las partes imaginarias se cancelan: señal real y par da espectro real y par.') },
        { label: step(5, `Com a = ${f(a, 2)} e ω = ${f(w, 2)}:`, `With a = ${f(a, 2)} and ω = ${f(w, 2)}:`, `Con a = ${f(a, 2)} y ω = ${f(w, 2)}:`), latex: `X = \\frac{2\\cdot ${f(a, 2)}}{${f(a * a)} + ${f(w * w)}} = \\frac{${f(2 * a)}}{${f(den)}} = ${f(2 * a / den)}` }
      ];
    }
    case 'gauss': {
      return [
        { label: step(2, 'Juntando os expoentes:', 'Combining the exponents:', 'Juntando los exponentes:'), latex: 'X(\\omega) = \\int e^{-\\pi t^2/\\tau^2 - j\\omega t}\\,dt' },
        { label: step(3, 'Completando o quadrado:', 'Completing the square:', 'Completando el cuadrado:'), latex: '-\\frac{\\pi}{\\tau^2}t^2 - j\\omega t = -\\frac{\\pi}{\\tau^2}\\left(t + \\frac{j\\omega\\tau^2}{2\\pi}\\right)^2 - \\frac{\\omega^2\\tau^2}{4\\pi}' },
        { label: step(4, 'O termo sem t sai da integral:', 'The term without t leaves the integral:', 'El término sin t sale de la integral:'), latex: '= e^{-\\omega^2\\tau^2/4\\pi}\\int e^{-\\pi (t + c)^2/\\tau^2}\\,dt' },
        { label: step(5, 'Integral gaussiana (u = (t + c)/τ):', 'Gaussian integral (u = (t + c)/τ):', 'Integral gaussiana (u = (t + c)/τ):'), latex: '\\int e^{-\\pi u^2}\\tau\\,du = \\tau \\;\\Rightarrow\\; X(\\omega) = \\tau\\,e^{-(\\omega\\tau)^2/4\\pi}', note: L('A gaussiana é autodual: a transformada tem a mesma forma do sinal.', 'The Gaussian is self-dual: the transform has the same shape as the signal.', 'La gaussiana es autodual: la transformada tiene la misma forma que la señal.') },
        { label: step(6, `Com τ = ${f(tau, 2)} e ω = ${f(w, 2)}:`, `With τ = ${f(tau, 2)} and ω = ${f(w, 2)}:`, `Con τ = ${f(tau, 2)} y ω = ${f(w, 2)}:`), latex: `X = ${f(tau, 2)}\\,e^{-(${f(w * tau)})^2/4\\pi} = ${f(tau, 2)}\\,e^{-${f((w * tau) ** 2 / (4 * Math.PI))}} = ${f(calc.fnMag(w))}` }
      ];
    }
    case 'sinc': {
      const W = tau;
      return [
        { label: step(2, 'Par conhecido (pulso retangular):', 'Known pair (rectangular pulse):', 'Par conocido (pulso rectangular):'), latex: '\\operatorname{rect}\\left(\\frac{t}{\\tau}\\right) \\;\\longleftrightarrow\\; \\tau\\operatorname{sinc}\\left(\\frac{\\omega\\tau}{2}\\right)' },
        { label: step(3, 'Dualidade:', 'Duality:', 'Dualidad:'), latex: 'g(t) \\leftrightarrow G(\\omega) \\;\\Rightarrow\\; G(t) \\leftrightarrow 2\\pi\\, g(-\\omega)', note: L('Trocar os papéis de t e ω custa um fator 2π e um espelhamento.', 'Swapping the roles of t and ω costs a 2π factor and a mirror.', 'Intercambiar t y ω cuesta un factor 2π y un espejo.') },
        { label: step(4, 'Escolhendo τ = 2W:', 'Choosing τ = 2W:', 'Eligiendo τ = 2W:'), latex: '2W\\operatorname{sinc}(Wt) \\;\\longleftrightarrow\\; 2\\pi\\operatorname{rect}\\left(\\frac{-\\omega}{2W}\\right) = 2\\pi\\operatorname{rect}\\left(\\frac{\\omega}{2W}\\right)', note: L('rect é par: o espelhamento não muda nada.', 'rect is even: the mirror changes nothing.', 'rect es par: el espejo no cambia nada.') },
        { label: step(5, 'Dividindo por 2W:', 'Dividing by 2W:', 'Dividiendo por 2W:'), latex: '\\operatorname{sinc}(Wt) \\;\\longleftrightarrow\\; \\frac{\\pi}{W}\\operatorname{rect}\\left(\\frac{\\omega}{2W}\\right)' },
        { label: step(6, 'Conferindo pela inversa:', 'Checking with the inverse:', 'Comprobando con la inversa:'), latex: '\\frac{1}{2\\pi}\\int_{-W}^{W}\\frac{\\pi}{W}e^{j\\omega t}d\\omega = \\frac{1}{2W}\\cdot\\frac{2\\sin(Wt)}{t} = \\frac{\\sin(Wt)}{Wt}' },
        { label: step(7, `Com W = ${f(W, 2)} e ω = ${f(w, 2)}:`, `With W = ${f(W, 2)} and ω = ${f(w, 2)}:`, `Con W = ${f(W, 2)} y ω = ${f(w, 2)}:`), latex: `|\\omega| ${Math.abs(w) < W ? '<' : (Math.abs(w) > W ? '>' : '=')} W \\;\\Rightarrow\\; X = ${f(calc.fnMag(w))}` }
      ];
    }
    default: {
      // Sinal digitado: integral numérica (soma de Riemann) com os números do momento
      const [t0, t1] = calc.timeSupport;
      const N = 600;
      const dt = (t1 - t0) / N;
      return [
        { label: step(2, 'Só o suporte contribui:', 'Only the support contributes:', 'Solo contribuye el soporte:'), latex: `X(\\omega) = \\int_{${f(t0, 2)}}^{${f(t1, 2)}} x(t)\\,e^{-j\\omega t}\\,dt` },
        { label: step(3, 'Soma de Riemann com N amostras:', 'Riemann sum with N samples:', 'Suma de Riemann con N muestras:'), latex: `\\approx \\sum_{k=0}^{N-1} x(t_k)\\,e^{-j\\omega t_k}\\,\\Delta t,\\quad \\Delta t = \\frac{${f(t1 - t0, 2)}}{${N}} = ${f(dt, 4)}`, note: L('Sem forma fechada para uma expressão qualquer, a integral é feita numericamente.', 'With no closed form for an arbitrary expression, the integral is done numerically.', 'Sin forma cerrada para una expresión cualquiera, la integral se hace numéricamente.') },
        { label: step(4, 'Parte real e parte imaginária:', 'Real and imaginary parts:', 'Parte real y parte imaginaria:'), latex: `\\begin{aligned} \\operatorname{Re} &\\approx \\textstyle\\sum x(t_k)\\cos(\\omega t_k)\\Delta t = ${f(reImAt(calc, w).re)} \\\\ \\operatorname{Im} &\\approx -\\textstyle\\sum x(t_k)\\sin(\\omega t_k)\\Delta t = ${f(reImAt(calc, w).im)} \\end{aligned}` }
      ];
    }
  }
}

// ---- Passo 3: módulo, fase, nulos e largura de faixa ------------------------
function stepSpectrum(calc) {
  const w = probeOmega();
  const z = reImAt(calc, w);
  const quadrant = z.re >= 0
    ? L('Re ≥ 0: o ângulo é o próprio arco-tangente.', 'Re ≥ 0: the angle is the arctangent itself.', 'Re ≥ 0: el ángulo es el propio arcotangente.')
    : L('Re < 0: soma-se ±π ao arco-tangente (2º ou 3º quadrante).', 'Re < 0: add ±π to the arctangent (2nd or 3rd quadrant).', 'Re < 0: se suma ±π al arcotangente (2º o 3º cuadrante).');
  const lines = [
    {
      label: L('3.1 Módulo e fase de um complexo:', '3.1 Magnitude and phase of a complex number:', '3.1 Módulo y fase de un complejo:'),
      latex: '|X| = \\sqrt{\\operatorname{Re}^2 + \\operatorname{Im}^2}, \\quad \\angle X = \\operatorname{atan2}(\\operatorname{Im}, \\operatorname{Re})'
    },
    ...magnitudeForm(calc),
    {
      label: L(`3.3 Na sonda ω = ${f(w, 2)}:`, `3.3 At the probe ω = ${f(w, 2)}:`, `3.3 En la sonda ω = ${f(w, 2)}:`),
      latex: `\\begin{aligned} |X| &= \\sqrt{(${f(z.re)})^2 + (${f(z.im)})^2} = \\sqrt{${f(z.re * z.re + z.im * z.im, 4)}} = ${f(z.mag)} \\\\ \\angle X &= \\operatorname{atan2}(${f(z.im)},\\,${f(z.re)}) = ${f(z.ph)}\\text{ rad} \\end{aligned}`,
      note: quadrant
    },
    {
      label: L('3.4 Simetria de sinal real:', '3.4 Symmetry of a real signal:', '3.4 Simetría de señal real:'),
      latex: `x(t)\\in\\mathbb{R} \\Rightarrow X(-\\omega) = X^*(\\omega) \\Rightarrow |X| \\text{ ${L('par', 'even', 'par')}},\\ \\angle X \\text{ ${L('ímpar', 'odd', 'impar')}}`,
      note: L('Por isso o espectro é desenhado espelhado em torno de ω = 0.', 'That is why the spectrum is drawn mirrored around ω = 0.', 'Por eso el espectro se dibuja espejado alrededor de ω = 0.')
    },
    ...bandLines(calc)
  ];
  return lines;
}

function magnitudeForm(calc) {
  const label = L('3.2 Forma do espectro deste sinal:', '3.2 Spectrum shape of this signal:', '3.2 Forma del espectro de esta señal:');
  switch (calc.presetKey) {
    case 'rect':
    case 'bridge':
      return [{ label, latex: '|X| = \\tau_0\\left|\\operatorname{sinc}\\tfrac{\\omega\\tau_0}{2}\\right|,\\quad \\angle X \\in \\{0,\\ \\pi\\}', note: L('X(ω) é real: a fase só salta de 0 para π onde o sinc fica negativo.', 'X(ω) is real: the phase only jumps from 0 to π where the sinc turns negative.', 'X(ω) es real: la fase solo salta de 0 a π donde el sinc se vuelve negativo.') }];
    case 'exp':
      return [{ label, latex: '|X| = \\frac{1}{\\sqrt{a^2+\\omega^2}},\\quad \\angle X = -\\arctan\\frac{\\omega}{a}', note: L('Do resultado racionalizado: Re = a/(a²+ω²), Im = −ω/(a²+ω²).', 'From the rationalised result: Re = a/(a²+ω²), Im = −ω/(a²+ω²).', 'Del resultado racionalizado: Re = a/(a²+ω²), Im = −ω/(a²+ω²).') }];
    case 'tri':
      return [{ label, latex: '|X| = a\\operatorname{sinc}^2\\tfrac{\\omega a}{2} \\ge 0,\\quad \\angle X = 0', note: L('O quadrado nunca é negativo: a fase é sempre zero.', 'The square is never negative: the phase is always zero.', 'El cuadrado nunca es negativo: la fase es siempre cero.') }];
    case 'bilateral_exp':
      return [{ label, latex: '|X| = \\frac{2a}{a^2+\\omega^2},\\quad \\angle X = 0' }];
    case 'gauss':
      return [{ label, latex: '|X| = \\tau\\,e^{-(\\omega\\tau)^2/4\\pi},\\quad \\angle X = 0' }];
    case 'sinc':
      return [{ label, latex: '|X| = \\frac{\\pi}{W}\\ (|\\omega|<W),\\ 0\\ (|\\omega|>W),\\quad \\angle X = 0' }];
    default:
      return [{ label, latex: '|X(\\omega)| \\text{ e } \\angle X(\\omega) \\text{ ' + L('calculados numericamente', 'computed numerically', 'calculados numéricamente') + '}' }];
  }
}

function bandLines(calc) {
  const tau = calc.tau;
  const a = calc.a;
  const label = L('3.5 Nulos e largura de faixa:', '3.5 Nulls and bandwidth:', '3.5 Nulos y ancho de banda:');
  switch (calc.presetKey) {
    case 'rect':
    case 'bridge':
      return [
        { label, latex: `\\sin\\tfrac{\\omega\\tau_0}{2} = 0 \\Rightarrow \\omega_k = \\frac{2\\pi k}{\\tau_0},\\ k \\ne 0` },
        { label: L('3.6 Primeiro nulo e lóbulo principal:', '3.6 First null and main lobe:', '3.6 Primer nulo y lóbulo principal:'), latex: `\\omega_1 = \\frac{2\\pi}{${f(tau, 2)}} = ${f(2 * Math.PI / tau)}\\text{ rad/s},\\quad \\text{${L('largura', 'width', 'ancho')}} = \\frac{4\\pi}{\\tau_0} = ${f(4 * Math.PI / tau)}`, note: L('Pulso mais curto ⇒ lóbulo mais largo: tempo e frequência são inversos.', 'Shorter pulse ⇒ wider lobe: time and frequency are inverse.', 'Pulso más corto ⇒ lóbulo más ancho: tiempo y frecuencia son inversos.') }
      ];
    case 'tri':
      return [{ label, latex: `\\omega_k = \\frac{2\\pi k}{a},\\ k\\ne 0 \\;\\Rightarrow\\; \\omega_1 = \\frac{2\\pi}{${f(tau, 2)}} = ${f(2 * Math.PI / tau)}\\text{ rad/s}`, note: L('Os lóbulos laterais caem com 1/ω²: bem mais rápido que os do retângulo (1/ω).', 'Side lobes fall as 1/ω²: much faster than the rectangle\'s (1/ω).', 'Los lóbulos laterales caen con 1/ω²: mucho más rápido que los del rectángulo (1/ω).') }];
    case 'exp':
      return [{ label, latex: `|X(\\omega)|^2 = \\tfrac12|X(0)|^2 \\Rightarrow a^2+\\omega^2 = 2a^2 \\Rightarrow \\omega_{3\\,\\text{dB}} = a = ${f(a, 2)}\\text{ rad/s}`, note: L('Não há nulos: o espectro só decai, como um filtro passa-baixas de 1ª ordem.', 'There are no nulls: the spectrum only decays, like a 1st-order low-pass filter.', 'No hay nulos: el espectro solo decae, como un filtro pasa-bajos de 1er orden.') }];
    case 'bilateral_exp':
      return [{ label, latex: `|X(\\omega)| = \\tfrac12|X(0)| \\Rightarrow \\omega^2 = a^2 \\Rightarrow \\omega = a = ${f(a, 2)}\\text{ rad/s}` }];
    case 'gauss':
      return [{ label, latex: `|X| = \\tfrac{1}{e}|X(0)| \\Rightarrow \\frac{(\\omega\\tau)^2}{4\\pi} = 1 \\Rightarrow \\omega = \\frac{2\\sqrt{\\pi}}{\\tau} = ${f(2 * Math.sqrt(Math.PI) / tau)}`, note: L('Sem nulos e sem lóbulos laterais: a gaussiana é a mais "compacta" nos dois domínios.', 'No nulls and no side lobes: the Gaussian is the most "compact" in both domains.', 'Sin nulos y sin lóbulos laterales: la gaussiana es la más "compacta" en ambos dominios.') }];
    case 'sinc':
      return [{ label, latex: `X(\\omega) = 0 \\text{ ${L('para', 'for', 'para')} } |\\omega| > W = ${f(tau, 2)}\\text{ rad/s}`, note: L('Sinal de banda limitada: toda a energia está em |ω| < W.', 'Band-limited signal: all the energy lies in |ω| < W.', 'Señal de banda limitada: toda la energía está en |ω| < W.') }];
    default:
      return [];
  }
}

// ---- Passo 4: ponte série → transformada e Parseval -------------------------
function stepBridge(calc) {
  const T0 = calc.T0;
  const w0 = calc.w0;
  const sample = (calc.bridgeHarmonics || []).filter((bh) => bh.n >= 1).slice(0, 3);
  const sampleTex = sample.length
    ? `\\begin{aligned} ${sample.map((bh) => `n=${bh.n}: \\ \\omega_${bh.n} &= ${f(bh.wn)},\\ T_0D_${bh.n} = X(\\omega_${bh.n}) = ${f(bh.scaledDn)}`).join(' \\\\ ')} \\end{aligned}`
    : 'T_0 D_n = X(n\\omega_0)';
  return [
    {
      label: L('4.1 Extensão periódica do pulso:', '4.1 Periodic extension of the pulse:', '4.1 Extensión periódica del pulso:'),
      latex: 'x_{T_0}(t) = \\sum_{k=-\\infty}^{\\infty} x(t - kT_0)'
    },
    {
      label: L('4.2 Coeficientes da série:', '4.2 Series coefficients:', '4.2 Coeficientes de la serie:'),
      latex: 'D_n = \\frac{1}{T_0}\\int_{-T_0/2}^{T_0/2} x(t)\\,e^{-jn\\omega_0 t}\\,dt = \\frac{1}{T_0}X(n\\omega_0)',
      note: L('Num período cabe um pulso inteiro, então a integral é a própria X(ω) em ω = nω₀.', 'One period holds one whole pulse, so the integral is X(ω) itself at ω = nω₀.', 'En un período cabe un pulso entero, así que la integral es la propia X(ω) en ω = nω₀.')
    },
    {
      label: L(`4.3 Com T₀ = ${f(T0, 1)} s:`, `4.3 With T₀ = ${f(T0, 1)} s:`, `4.3 Con T₀ = ${f(T0, 1)} s:`),
      latex: `\\omega_0 = \\frac{2\\pi}{T_0} = \\frac{2\\pi}{${f(T0, 1)}} = ${f(w0)}\\text{ rad/s} = \\Delta\\omega`
    },
    {
      label: L('4.4 As raias T₀Dₙ amostram X(ω):', '4.4 The T₀Dₙ lines sample X(ω):', '4.4 Las líneas T₀Dₙ muestrean X(ω):'),
      latex: sampleTex
    },
    {
      label: L('4.5 Série vira integral quando T₀ → ∞:', '4.5 The series becomes an integral as T₀ → ∞:', '4.5 La serie se vuelve integral cuando T₀ → ∞:'),
      latex: '\\begin{aligned} x_{T_0}(t) &= \\sum_n D_n e^{jn\\omega_0 t} = \\frac{1}{2\\pi}\\sum_n X(n\\omega_0)e^{jn\\omega_0 t}\\,\\Delta\\omega \\\\ &\\xrightarrow{T_0\\to\\infty} \\frac{1}{2\\pi}\\int_{-\\infty}^{\\infty} X(\\omega)e^{j\\omega t}\\,d\\omega = x(t) \\end{aligned}',
      note: L('Usamos 1/T₀ = Δω/2π: a soma de retângulos de largura Δω vira a integral (soma de Riemann).', 'We used 1/T₀ = Δω/2π: the sum of rectangles of width Δω becomes the integral (Riemann sum).', 'Usamos 1/T₀ = Δω/2π: la suma de rectángulos de ancho Δω se vuelve la integral (suma de Riemann).')
    },
    {
      label: L('4.6 Parseval / Rayleigh (energia nos dois domínios):', '4.6 Parseval / Rayleigh (energy in both domains):', '4.6 Parseval / Rayleigh (energía en ambos dominios):'),
      latex: `\\int |x(t)|^2 dt = ${f(calc.energyTime, 4)} \\;\\approx\\; \\frac{1}{2\\pi}\\int |X(\\omega)|^2 d\\omega = ${f(calc.energyFreq, 4)}`
    },
    {
      label: L('4.7 Propriedades que mais caem em prova (Lathi):', '4.7 Properties that appear most in exams (Lathi):', '4.7 Propiedades que más aparecen en examen (Lathi):'),
      latex: '\\mathcal{F}\\{x(t - t_0)\\} = X(\\omega) e^{-j\\omega t_0}, \\quad \\mathcal{F}\\{x(at)\\} = \\frac{1}{|a|} X\\left(\\frac{\\omega}{a}\\right)'
    }
  ];
}

// ============================================================================
// CATALOG.JS — Nomes completos dos módulos e das funções elementares
// ----------------------------------------------------------------------------
// Fonte única dos nomes por extenso mostrados na interface: o seletor de
// módulos, o cabeçalho da folha do caderno, o dock do modo foco e os atalhos
// de função do editor de sinais. Siglas (CTFT, DTFT, DFT) aparecem sempre ao
// lado do nome completo, nunca no lugar dele.
// ============================================================================

import { langKey } from './lang.js';

/**
 * full  nome completo, nos três idiomas
 * abbr  sigla ou símbolo curto (o mesmo nos três idiomas)
 * tex   fórmula de definição, em LaTeX, mostrada inteira no seletor
 */
export const MODULE_NAMES = {
  convolution: {
    full: { pt: 'Convolução de Tempo Contínuo', en: 'Continuous-Time Convolution', es: 'Convolución de Tiempo Continuo' },
    abbr: 'x(t) ∗ h(t)',
    tex: 'y(t)=\\int_{-\\infty}^{\\infty} x(\\tau)\\,h(t-\\tau)\\,d\\tau'
  },
  dconv: {
    full: { pt: 'Convolução de Tempo Discreto', en: 'Discrete-Time Convolution', es: 'Convolución de Tiempo Discreto' },
    abbr: 'x[n] ∗ h[n]',
    tex: 'y[n]=\\sum_{k=-\\infty}^{\\infty} x[k]\\,h[n-k]'
  },
  fourier: {
    full: { pt: 'Série de Fourier', en: 'Fourier Series', es: 'Serie de Fourier' },
    abbr: 'Cₙ · Dₙ',
    tex: 'f(t)=\\sum_{n=-\\infty}^{\\infty} D_n\\,e^{jn\\omega_0 t}'
  },
  ctft: {
    full: { pt: 'Transformada de Fourier de Tempo Contínuo', en: 'Continuous-Time Fourier Transform', es: 'Transformada de Fourier de Tiempo Continuo' },
    abbr: 'CTFT',
    tex: 'X(\\omega)=\\int_{-\\infty}^{\\infty} x(t)\\,e^{-j\\omega t}\\,dt'
  },
  dtft: {
    full: { pt: 'Transformada de Fourier de Tempo Discreto', en: 'Discrete-Time Fourier Transform', es: 'Transformada de Fourier de Tiempo Discreto' },
    abbr: 'DTFT',
    tex: 'X(e^{j\\Omega})=\\sum_{n=-\\infty}^{\\infty} x[n]\\,e^{-j\\Omega n}'
  },
  dft: {
    full: {
      pt: 'Transformada Discreta de Fourier e Transformada Rápida de Fourier',
      en: 'Discrete Fourier Transform and Fast Fourier Transform',
      es: 'Transformada Discreta de Fourier y Transformada Rápida de Fourier'
    },
    abbr: 'DFT · FFT',
    tex: 'X[k]=\\sum_{n=0}^{N-1} x[n]\\,e^{-j2\\pi kn/N}'
  },
  laplace: {
    full: { pt: 'Transformada de Laplace', en: 'Laplace Transform', es: 'Transformada de Laplace' },
    abbr: 'ℒ',
    tex: 'X(s)=\\int_{-\\infty}^{\\infty} x(t)\\,e^{-st}\\,dt'
  },
  ztransform: {
    full: { pt: 'Transformada Z', en: 'Z-Transform', es: 'Transformada Z' },
    abbr: '𝒵',
    tex: 'X(z)=\\sum_{n=-\\infty}^{\\infty} x[n]\\,z^{-n}'
  }
};

/** Nome completo do módulo no idioma atual (ou o id, se o módulo não estiver no catálogo). */
export function moduleFullName(id) {
  const entry = MODULE_NAMES[id];
  return entry ? entry.full[langKey()] : id;
}

export function moduleAbbr(id) {
  return MODULE_NAMES[id]?.abbr || '';
}

export function moduleTex(id) {
  return MODULE_NAMES[id]?.tex || '';
}

/**
 * Funções elementares aceitas pelo editor de sinais, com nome por extenso e
 * definição (convenção Lathi/UFPA: u(0) = 1/2, sinc(x) = sen(x)/x).
 * `match` reconhece a função dentro de uma expressão digitada.
 */
export const FUNCTION_NAMES = {
  u: {
    symbol: 'u(t)',
    match: /(^|[^a-z])u\s*\(/i,
    name: { pt: 'degrau unitário (função de Heaviside)', en: 'unit step (Heaviside function)', es: 'escalón unitario (función de Heaviside)' },
    tex: 'u(t)=\\begin{cases}1, & t>0\\\\ \\tfrac12, & t=0\\\\ 0, & t<0\\end{cases}'
  },
  rect: {
    symbol: 'rect(t)',
    match: /rect\s*\(/i,
    name: { pt: 'pulso retangular unitário', en: 'unit rectangular pulse', es: 'pulso rectangular unitario' },
    tex: '\\operatorname{rect}(t)=\\begin{cases}1, & |t|<\\tfrac12\\\\ \\tfrac12, & |t|=\\tfrac12\\\\ 0, & |t|>\\tfrac12\\end{cases}'
  },
  tri: {
    symbol: 'tri(t)',
    match: /tri\s*\(/i,
    name: { pt: 'pulso triangular unitário', en: 'unit triangular pulse', es: 'pulso triangular unitario' },
    tex: '\\operatorname{tri}(t)=\\begin{cases}1-|t|, & |t|<1\\\\ 0, & |t|\\ge 1\\end{cases}'
  },
  sinc: {
    symbol: 'sinc(t)',
    match: /sinc\s*\(/i,
    name: { pt: 'seno cardinal', en: 'cardinal sine', es: 'seno cardinal' },
    tex: '\\operatorname{sinc}(t)=\\frac{\\sin t}{t},\\quad \\operatorname{sinc}(0)=1'
  },
  delta: {
    symbol: 'δ(t)',
    match: /(delta|δ)\s*\(/i,
    name: { pt: 'impulso unitário (delta de Dirac)', en: 'unit impulse (Dirac delta)', es: 'impulso unitario (delta de Dirac)' },
    tex: '\\delta(t)=0\\ (t\\ne 0),\\quad \\int_{-\\infty}^{\\infty}\\delta(t)\\,dt=1'
  },
  r: {
    symbol: 'r(t)',
    match: /(^|[^a-z])r\s*\(/i,
    name: { pt: 'rampa unitária', en: 'unit ramp', es: 'rampa unitaria' },
    tex: 'r(t)=t\\,u(t)'
  },
  exp: {
    symbol: 'e^(−t)',
    match: /(^|[^a-z])(e\s*\^|exp\s*\()/i,
    name: { pt: 'exponencial', en: 'exponential', es: 'exponencial' },
    tex: 'e^{-at},\\quad a>0 \\text{ decai}'
  },
  sin: {
    symbol: 'sin(t)',
    match: /(^|[^a-z])sin\s*\(/i,
    name: { pt: 'seno', en: 'sine', es: 'seno' },
    tex: '\\sin(\\omega t),\\ \\text{período } 2\\pi/\\omega'
  },
  cos: {
    symbol: 'cos(t)',
    match: /cos\s*\(/i,
    name: { pt: 'cosseno', en: 'cosine', es: 'coseno' },
    tex: '\\cos(\\omega t),\\ \\text{período } 2\\pi/\\omega'
  }
};

export function functionName(key) {
  const f = FUNCTION_NAMES[key];
  return f ? f.name[langKey()] : '';
}

/** Funções elementares que aparecem numa expressão em texto (ex.: "2*rect(t/2) + u(t-1)"). */
export function functionsIn(expr) {
  const s = String(expr || '');
  return Object.keys(FUNCTION_NAMES).filter((key) => FUNCTION_NAMES[key].match.test(s));
}

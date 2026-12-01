// ============================================================================
// UI/FUNCTION-CHIPS.JS — Nome completo nos atalhos de função do editor
// ----------------------------------------------------------------------------
// Cada atalho (u(t), rect(t), sinc(t)...) mostra o símbolo e, embaixo, o nome
// por extenso no idioma atual ("degrau unitário", "seno cardinal"...). O nome
// também vai para o title e o aria-label. Os nomes vêm de js/catalog.js.
// ============================================================================

import { FUNCTION_NAMES, functionName } from '../catalog.js';

// data-text do botão → chave do catálogo
const CHIP_KEYS = {
  'u(t)': 'u', 'rect(t)': 'rect', 'tri(t)': 'tri', 'sinc(t)': 'sinc', 'delta(t)': 'delta',
  'r(t)': 'r', 'e^(-t)': 'exp', 'sin(t)': 'sin', 'cos(t)': 'cos'
};

export function decorateFunctionChips() {
  document.querySelectorAll('.hud-fn-chip').forEach((chip) => {
    const key = CHIP_KEYS[chip.dataset.text];
    if (!key) return;
    const symbol = FUNCTION_NAMES[key].symbol;
    const name = functionName(key);
    let sym = chip.querySelector('.chip-sym');
    let full = chip.querySelector('.chip-name');
    if (!sym) {
      chip.textContent = '';
      sym = document.createElement('span');
      sym.className = 'chip-sym';
      full = document.createElement('span');
      full.className = 'chip-name';
      chip.append(sym, full);
      chip.classList.add('hud-fn-chip-named');
    }
    sym.textContent = symbol;
    full.textContent = name;
    chip.title = `${symbol}: ${name}`;
    chip.setAttribute('aria-label', `${symbol}: ${name}`);
  });
}

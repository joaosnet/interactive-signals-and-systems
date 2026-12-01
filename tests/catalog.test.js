import test from 'node:test';
import assert from 'node:assert/strict';

import { state } from '../js/state.js';
import { MODULE_NAMES, FUNCTION_NAMES, moduleFullName, functionsIn } from '../js/catalog.js';
import { MODULE_ORDER } from '../js/modules/module-order.js';

test('Catálogo: todo módulo tem nome completo nos três idiomas, sigla e fórmula', () => {
  for (const id of MODULE_ORDER) {
    const entry = MODULE_NAMES[id];
    assert.ok(entry, `módulo ${id} sem nome no catálogo`);
    for (const lang of ['pt', 'en', 'es']) assert.ok(entry.full[lang]?.length > 6, `${id} sem nome em ${lang}`);
    assert.ok(entry.abbr && entry.tex, `${id} sem sigla ou fórmula`);
  }
});

test('Catálogo: nomes completos seguem o idioma e não são só siglas', () => {
  state.lang = 'pt';
  assert.equal(moduleFullName('dtft'), 'Transformada de Fourier de Tempo Discreto');
  state.lang = 'en';
  assert.equal(moduleFullName('ctft'), 'Continuous-Time Fourier Transform');
  state.lang = 'es';
  assert.equal(moduleFullName('dft'), 'Transformada Discreta de Fourier y Transformada Rápida de Fourier');
  state.lang = 'pt';
  assert.equal(moduleFullName('inexistente'), 'inexistente');
});

test('Catálogo: reconhece as funções elementares numa expressão sem confundir nomes parecidos', () => {
  assert.deepEqual(functionsIn('2*rect(t/2) + u(t-1)').sort(), ['rect', 'u']);
  assert.deepEqual(functionsIn('sinc(2*t)'), ['sinc']);
  assert.deepEqual(functionsIn('tri(t)'), ['tri']);
  assert.deepEqual(functionsIn('e^(-t)*u(t)').sort(), ['exp', 'u']);
  assert.deepEqual(functionsIn('sin(pi*t) * (u(t) - u(t-1.0))').sort(), ['sin', 'u']);
  assert.deepEqual(functionsIn('r(t) - delta(t)').sort(), ['delta', 'r']);
  for (const [key, def] of Object.entries(FUNCTION_NAMES)) {
    for (const lang of ['pt', 'en', 'es']) assert.ok(def.name[lang], `${key} sem nome em ${lang}`);
  }
});

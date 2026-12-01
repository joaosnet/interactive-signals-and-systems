import test from 'node:test';
import assert from 'node:assert/strict';

import { state } from '../js/state.js';
import { GLOBAL_LAYERS, validateLayerDefs, registerLayers, layerOn, setLayer, layersForModule, getLayerDef } from '../js/layers.js';
import { registerModule } from '../js/modules/registry.js';

const label = (s) => ({ pt: s, en: s, es: s });

test('Camadas: as globais são válidas e não se repetem', () => {
  assert.deepEqual(validateLayerDefs(GLOBAL_LAYERS), []);
  assert.deepEqual(GLOBAL_LAYERS.map((d) => d.id).sort(), ['grid', 'labels', 'thickStroke']);
});

test('Camadas: a validação aponta id inválido, repetido, rótulo faltando e default não booleano', () => {
  const problems = validateLayerDefs([
    { id: '1bad', default: true, label: label('x') },
    { id: 'ok', default: true, label: label('x') },
    { id: 'ok', default: true, label: label('x') },
    { id: 'semEs', default: true, label: { pt: 'a', en: 'b' } },
    { id: 'semDefault', label: label('x') }
  ]);
  assert.ok(problems.some((p) => p.includes('id inválido')));
  assert.ok(problems.some((p) => p.includes('ok: id repetido')));
  assert.ok(problems.some((p) => p.includes('semEs: falta o rótulo em es')));
  assert.ok(problems.some((p) => p.includes('semDefault: default precisa ser booleano')));
});

test('Camadas: id de um módulo não pode ser reaproveitado por outro nem por global', () => {
  registerLayers('t-mod-a', [{ id: 'tLayerA', default: false, label: label('A') }]);
  assert.equal(getLayerDef('tLayerA').owner, 't-mod-a');
  assert.throws(() => registerLayers('t-mod-b', [{ id: 'tLayerA', default: true, label: label('B') }]), /já pertence/);
  assert.throws(() => registerLayers('t-mod-b', [{ id: 'grid', default: true, label: label('B') }]), /já pertence/);
});

test('Camadas: o padrão vale até o aluno escolher; a escolha fica em state.layers', () => {
  registerLayers('t-mod-c', [{ id: 'tLayerOffByDefault', default: false, label: label('C') }]);
  assert.equal(layerOn('tLayerOffByDefault'), false);
  assert.equal(layerOn('labels'), true);
  setLayer('tLayerOffByDefault', true, { persist: false });
  assert.equal(layerOn('tLayerOffByDefault'), true);
  assert.equal(state.layers.tLayerOffByDefault, true);
  setLayer('labels', false, { persist: false });
  assert.equal(layerOn('labels'), false);
  setLayer('labels', true, { persist: false });
});

test('Camadas: o registro de módulos registra as camadas e o popover lista as do módulo e as globais', () => {
  const mod = registerModule({ id: 't-layers-mod', hash: 't-layers-mod', layers: [{ id: 'tModLayer', default: true, label: label('M') }] });
  const { own, global } = layersForModule(mod);
  assert.deepEqual(own.map((d) => d.id), ['tModLayer']);
  assert.equal(global.length, GLOBAL_LAYERS.length);
  assert.throws(() => registerModule({ id: 't-layers-bad', hash: 'x', layers: [{ id: 'tModLayer', default: true, label: label('M') }] }), /já pertence/);
});

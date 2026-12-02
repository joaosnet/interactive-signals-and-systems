import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseNote, parseYaml, validateNote, noteToPreset, presetsByModule, regionPredicate, isBuiltinMirror, notesFromBundle
} from '../js/acervo-core.js';
import { compileSignalExpr, detectSupportAndRegions, makeConvolver } from '../js/math-engine.js';
import { BUILTIN_CONV_PRESETS, BUILTIN_FOURIER_PRESETS, BUILTIN_CTFT_PRESETS } from '../js/presets.js';
import { buildNotes } from '../scripts/presets-para-acervo.mjs';
import { isPublic, buildBundle } from '../scripts/acervo-sync.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ACERVO = path.join(ROOT, 'acervo.json');

const NOTA = `---
id: conv-ex8
tipo: exemplo        # exemplo | exercicio
modulo: convolucao
origem: "Notas de aula: p. 14, Exemplo 8"
status: revisado
publico: sim
x: e^(-t)*u(t)
h: u(t)-u(t-3)
resposta:
  - quando: 0 <= t <= 3
    y: 1 - e^(-t)
  - quando: t > 3
    y: e^(-(t-3)) - e^(-t)
tags: [MA2, exponencial, pulso]
---
**Passo 1.** Trocar t por τ.
`;

function loadPublishedNotes() {
  const bundle = JSON.parse(fs.readFileSync(ACERVO, 'utf8'));
  const notes = notesFromBundle(bundle);
  assert.equal(notes.length, bundle.notas.length, 'acervo.json tem entradas que não são notas válidas');
  return notes.map((n, i) => ({ ...n, entry: bundle.notas[i] }));
}

test('Acervo: lê propriedades com comentários, aspas com ":", listas inline e lista de mapas', () => {
  const { props, body } = parseNote(NOTA);
  assert.equal(props.id, 'conv-ex8');
  assert.equal(props.tipo, 'exemplo');
  assert.equal(props.origem, 'Notas de aula: p. 14, Exemplo 8');
  assert.deepEqual(props.tags, ['MA2', 'exponencial', 'pulso']);
  assert.deepEqual(props.resposta, [
    { quando: '0 <= t <= 3', y: '1 - e^(-t)' },
    { quando: 't > 3', y: 'e^(-(t-3)) - e^(-t)' }
  ]);
  assert.match(body, /^\*\*Passo 1\.\*\*/);
  assert.deepEqual(validateNote(props, 'convolucao/conv-ex8.md'), []);
});

test('Acervo: escalares, listas com "- " e nota sem propriedades', () => {
  assert.deepEqual(parseYaml('T0: 3\nN: 7\nok: true\nnada: null\nlista:\n  - a\n  - "b: c"'), {
    T0: 3, N: 7, ok: true, nada: null, lista: ['a', 'b: c']
  });
  assert.deepEqual(parseYaml('x: "e^(-t) # não é comentário"'), { x: 'e^(-t) # não é comentário' });
  assert.deepEqual(parseNote('só texto').props, {});
});

test('Acervo: validação aponta propriedade faltando, valor inválido e id diferente do arquivo', () => {
  const errors = validateNote({ id: 'a', tipo: 'outro', modulo: 'z', status: 'pronto' }, 'z/b.md');
  assert.ok(errors.some((e) => e.includes('"origem"')));
  assert.ok(errors.some((e) => e.includes('tipo inválido')));
  assert.ok(errors.some((e) => e.includes('status inválido')));
  assert.ok(errors.some((e) => e.includes('diferente do nome')));
});

test('Acervo: nota vira preset do módulo certo; sem entradas não vira preset', () => {
  const p = noteToPreset(parseNote(NOTA));
  assert.equal(p.module, 'convolution');
  assert.equal(p.id, 'acervo:conv-ex8');
  assert.equal(p.exprX, 'e^(-t)*u(t)');
  assert.equal(noteToPreset({ props: { id: 'f1', modulo: 'fourier', x: 'u(t)', T0: '2*pi' } }).T0.toFixed(4), (2 * Math.PI).toFixed(4));
  assert.equal(noteToPreset({ props: { id: 'f2', modulo: 'fourier', x: 'u(t)' } }), null);
  assert.equal(noteToPreset({ props: { id: 'l1', modulo: 'laplace', x: 'u(t)' } }), null);
  assert.equal(noteToPreset({ props: { id: 'c1', modulo: 'convolucao', x: 'u(t)' } }), null);
});

test('Acervo: notas que espelham exemplos embutidos não duplicam a galeria', () => {
  const mirror = { props: { id: 'sim-conv-ex8', modulo: 'convolucao', simulador: 'convolution/ex8', x: 'u(t)', h: 'u(t)' } };
  assert.ok(isBuiltinMirror(mirror.props));
  const own = parseNote(NOTA);
  const out = presetsByModule([mirror, own]);
  assert.deepEqual(out.convolution.map((p) => p.acervoId), ['conv-ex8']);
});

test('Acervo: regiões "quando" aceitam cadeias, \\le e infinito', () => {
  const ev = (s) => compileSignalExpr(s);
  const r = regionPredicate('0 \\le t \\le 3', ev);
  assert.equal(r(0), true);
  assert.equal(r(3.5), false);
  assert.equal(regionPredicate('t > 3', ev)(4), true);
  assert.equal(regionPredicate('-\\infty < t < 0', ev)(-2), true);
  assert.equal(regionPredicate('sem comparação', ev), null);
});

test('Acervo: só notas com "publico: sim" vão para o repo público', () => {
  assert.equal(isPublic({ publico: 'sim' }), true);
  assert.equal(isPublic({ publico: true }), true);
  assert.equal(isPublic({ publico: 'nao' }), false);
  assert.equal(isPublic({}), false);
});

test('Acervo: os 62 exemplos embutidos geram notas válidas e públicas', async () => {
  const notes = await buildNotes();
  assert.equal(notes.length, 62);
  const ids = new Set();
  for (const n of notes) {
    const { props } = parseNote(n.text);
    assert.deepEqual(validateNote(props, `${n.dir}/${n.id}.md`), [], n.id);
    assert.ok(isPublic(props), `${n.id} deveria ser pública`);
    assert.ok(!ids.has(n.id), `id repetido ${n.id}`);
    ids.add(n.id);
  }
});

test('Acervo publicado: acervo.json válido, sem erro e sem material privado', { skip: !fs.existsSync(ACERVO) }, () => {
  const notes = loadPublishedNotes();
  const ids = new Set();
  for (const n of notes) {
    assert.deepEqual(validateNote(n.props, n.path), [], n.path);
    assert.ok(isPublic(n.props), `${n.path} não é pública e não pode estar no repo`);
    assert.equal(n.entry.id, String(n.props.id), `${n.path}: índice desatualizado`);
    assert.ok(!ids.has(n.props.id), `id repetido ${n.props.id}`);
    ids.add(n.props.id);
  }
});

test('Acervo publicado: notas dos exemplos embutidos têm as mesmas entradas do código', { skip: !fs.existsSync(ACERVO) }, () => {
  const byId = new Map(loadPublishedNotes().map((n) => [n.props.id, n.props]));
  for (const [key, p] of Object.entries(BUILTIN_CONV_PRESETS)) {
    const n = byId.get(`sim-conv-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    assert.ok(n, `exemplo de convolução ${key} sem nota no acervo`);
    assert.equal(n.x, p.exprX, key);
    assert.equal(n.h, p.exprH, key);
  }
  for (const [key, p] of Object.entries(BUILTIN_FOURIER_PRESETS)) {
    const n = byId.get(`sim-fourier-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    assert.ok(n, `série ${key} sem nota no acervo`);
    assert.equal(n.x, p.expr, key);
    assert.equal(Number(n.T0), p.T0, key);
  }
  for (const [key, p] of Object.entries(BUILTIN_CTFT_PRESETS)) {
    const n = byId.get(`sim-ctft-${key.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    assert.ok(n, `CTFT ${key} sem nota no acervo`);
    assert.equal(n.x, p.expr, key);
  }
});

test('Acervo publicado: a resposta de cada convolução bate com a integral numérica', { skip: !fs.existsSync(ACERVO) }, () => {
  const notes = loadPublishedNotes().filter((n) => n.props.modulo === 'convolucao' && Array.isArray(n.props.resposta) && n.props.x && n.props.h);
  for (const n of notes) {
    const fnX = compileSignalExpr(String(n.props.x));
    const fnH = compileSignalExpr(String(n.props.h));
    const auto = detectSupportAndRegions(fnX, fnH, String(n.props.x), String(n.props.h), false);
    const conv = makeConvolver(fnX, fnH, auto.supportX, auto.supportH);
    for (const region of n.props.resposta) {
      const inside = regionPredicate(region.quando, compileSignalExpr);
      if (!inside || region.y === undefined) continue;
      const y = compileSignalExpr(String(region.y));
      for (let t = -6; t <= 12; t += 0.37) {
        if (!inside(t) || !inside(t - 0.05) || !inside(t + 0.05)) continue; // longe das bordas
        assert.ok(Math.abs(conv(t) - y(t)) < 2e-2, `${n.path}: em t=${t.toFixed(2)} a nota diz ${y(t)} e a integral dá ${conv(t)}`);
      }
    }
  }
});

function maxConvError(props) {
  const fnX = compileSignalExpr(String(props.x));
  const fnH = compileSignalExpr(String(props.h));
  const auto = detectSupportAndRegions(fnX, fnH, String(props.x), String(props.h), false);
  const conv = makeConvolver(fnX, fnH, auto.supportX, auto.supportH);
  let worst = 0;
  for (const region of props.resposta) {
    const inside = regionPredicate(region.quando, compileSignalExpr);
    const y = compileSignalExpr(String(region.y));
    for (let t = -6; t <= 12; t += 0.37) {
      if (inside(t) && inside(t - 0.05) && inside(t + 0.05)) worst = Math.max(worst, Math.abs(conv(t) - y(t)));
    }
  }
  return worst;
}

test('Acervo: a conferência numérica aceita a resposta certa e pega a errada', () => {
  const { props } = parseNote(NOTA);
  assert.ok(maxConvError(props) < 2e-2);
  const wrong = { ...props, resposta: [{ quando: '0 <= t <= 3', y: '1 - e^(-2*t)' }] };
  assert.ok(maxConvError(wrong) > 0.1);
});

test('Proposta: preset salvo vira nota válida, passa pelo Worker e volta como exemplo da comunidade', async () => {
  const { presetToNote, communityPresets, noteFromIssueBody } = await import('../js/acervo-core.js');
  const { buildIssue } = await import('../worker/src/index.js');
  const { buildProposalPayload, buildProposalUrl, PROPOSAL } = await import('../js/feedback-core.js');
  const preset = { exprX: 'u(t)-u(t-2)', exprH: 'e^(-t)*u(t)', shortTitle: 'Pulso @ruído #1' };
  const note = presetToNote(preset, 'convolution', { stamp: '20261201120000' });
  const { props } = parseNote(note);
  assert.deepEqual(validateNote(props, 'convolucao/prop-convolucao-20261201120000.md'), []);
  assert.equal(props.status, 'proposta-usuario');

  const issue = buildIssue(buildProposalPayload({ note, context: '- Módulo: convolution' }));
  assert.deepEqual(issue.labels, [PROPOSAL.label]);
  assert.match(issue.title, /^\[Acervo\] Pulso/);
  assert.equal(noteFromIssueBody(issue.body).trim(), note.trim());

  const got = communityPresets([{ number: 12, body: issue.body, html_url: 'https://github.com/x/y/issues/12' }]).convolution;
  assert.equal(got.length, 1);
  assert.equal(got[0].id, 'comunidade:12');
  assert.equal(got[0].exprX, preset.exprX);
  assert.equal(got[0].exprH, preset.exprH);
  assert.ok(got[0].isCommunity);

  const url = new URL(buildProposalUrl({ note, context: '' }));
  assert.equal(url.searchParams.get('template'), 'acervo.yml');
  assert.equal(url.searchParams.get('nota'), note);
});

test('Proposta: pull requests e issues sem nota são ignorados', async () => {
  const { communityPresets } = await import('../js/acervo-core.js');
  const out = communityPresets([{ number: 1, body: 'só texto' }, { number: 2, pull_request: {}, body: NOTA }, null]);
  assert.equal(out.convolution.length + out.fourier.length + out.ctft.length, 0);
});

test('Proposta aprovada: status vira revisado e o resto da nota fica igual', async () => {
  const { approveNoteText } = await import('../scripts/aprovar-proposta.mjs');
  const { presetToNote } = await import('../js/acervo-core.js');
  const note = presetToNote({ expr: 'rect(t)' }, 'ctft', { stamp: '1' });
  const approved = approveNoteText(note);
  assert.equal(parseNote(approved).props.status, 'revisado');
  assert.equal(approved.replace('status: revisado', ''), note.replace('status: proposta-usuario', ''));
});

test('Acervo: acervo.json guarda o texto completo e volta igual pelo leitor do site', () => {
  const bundle = buildBundle([
    { rel: 'convolucao/conv-ex8.md', text: NOTA.replace(/\n/g, '\r\n'), props: parseNote(NOTA).props }
  ]);
  assert.deepEqual(bundle.notas.map((n) => [n.path, n.id, n.modulo]), [['convolucao/conv-ex8.md', 'conv-ex8', 'convolucao']]);
  const [note] = notesFromBundle(JSON.parse(JSON.stringify(bundle)));
  assert.deepEqual(note.props, parseNote(NOTA).props);
  assert.equal(note.body, parseNote(NOTA).body);
  assert.deepEqual(notesFromBundle({ notas: [{ path: '../x.txt', texto: NOTA }, null, { path: 'a.md' }] }), []);
  assert.deepEqual(notesFromBundle(null), []);
});

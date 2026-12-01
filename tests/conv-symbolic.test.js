import test from 'node:test';
import assert from 'node:assert/strict';

import {
  analyzeConvolution, fitSignalPieces, regionAt, latexT, latexPiece, latexBiv, reflectPiece, evalT, fmtNum
} from '../js/conv-symbolic.js';
import { compileSignalExpr, detectSupportAndRegions, makeConvolver } from '../js/math-engine.js';
import { BUILTIN_CONV_PRESETS } from '../js/presets.js';

const customSignals = (ex, eh) => {
  const fnX = compileSignalExpr(ex);
  const fnH = compileSignalExpr(eh);
  const det = detectSupportAndRegions(fnX, fnH, ex, eh);
  return { fnX, fnH, conv: makeConvolver(fnX, fnH, det.supportX, det.supportH) };
};

test('Dedução simbólica: todo exemplo pronto, nas duas ordens, bate com a forma fechada do livro', () => {
  for (const [key, p] of Object.entries(BUILTIN_CONV_PRESETS)) {
    for (const commuted of [false, true]) {
      const [ff, fm, ef, em] = commuted ? [p.fnH, p.fnX, p.exprH, p.exprX] : [p.fnX, p.fnH, p.exprX, p.exprH];
      const an = analyzeConvolution(ff, fm, ef, em, p.conv);
      assert.ok(an, `${key}: análise`);
      assert.ok(an.allVerified, `${key} comutado=${commuted}: todas as regiões conferidas`);
      for (let t = -2.4; t <= 6; t += 0.137) {
        const r = regionAt(an, t);
        assert.ok(Math.abs(evalT(r.result, t) - p.conv(t)) < 1e-9, `${key} t=${t.toFixed(3)}`);
      }
    }
  }
});

test('Dedução simbólica: Exemplo #8 escreve 1 - e^{-t} e e^{-(t-3)} - e^{-t}', () => {
  const p = BUILTIN_CONV_PRESETS.ex8;
  const an = analyzeConvolution(p.fnX, p.fnH, p.exprX, p.exprH, p.conv);
  assert.deepEqual(an.regions.map((r) => r.range), ['t < 0', '0 \\le t < 3', 't \\ge 3']);
  assert.equal(an.regions[0].parts.length, 0);
  assert.equal(latexT(an.regions[1].result), '1 - e^{-t}');
  assert.equal(latexT(an.regions[2].result), 'e^{-(t-3)} - e^{-t}');
  assert.equal(latexT(an.regions[1].result, 1.3), '1 - e^{-1.3}');
  const part = an.regions[2].parts[0];
  assert.equal(latexBiv(part.F), '-e^{-\\tau}');
  assert.equal(latexBiv(part.F, '(t-3)'), '-e^{-(t-3)}');
});

test('Dedução simbólica: Exemplo #7 divide a integral onde x muda de fórmula', () => {
  const p = BUILTIN_CONV_PRESETS.ex7;
  const an = analyzeConvolution(p.fnX, p.fnH, p.exprX, p.exprH, p.conv);
  assert.equal(an.fixed.length, 2);
  const r = regionAt(an, 0.5);
  assert.equal(r.range, '0 \\le t < 1');
  assert.equal(r.parts.length, 2);
  assert.equal(latexT(r.result), '-\\frac{t^{2}}{2} + t + \\frac{1}{2}');
});

test('Trechos: tri, janela t², exponencial deslocada e reflexão', () => {
  const tri = compileSignalExpr('tri(t)');
  assert.deepEqual(fitSignalPieces(tri, 'tri(t)').map((q) => [q.a, q.b, q.poly]), [[-1, 0, [1, 1]], [0, 1, [1, -1]]]);
  const sq = compileSignalExpr('(t^2)*(u(t)-u(t-1))');
  assert.deepEqual(fitSignalPieces(sq, '(t^2)*(u(t)-u(t-1))').map((q) => q.poly), [[0, 0, 1]]);
  const shifted = compileSignalExpr('e^(-(t-3))*u(t-3)');
  const [piece] = fitSignalPieces(shifted, 'e^(-(t-3))*u(t-3)');
  assert.equal(latexPiece(piece), 'e^{-(\\tau-3)}');
  const lathi = BUILTIN_CONV_PRESETS.lathi25;
  const [h] = fitSignalPieces(lathi.fnH, lathi.exprH);
  assert.equal(latexPiece(h, '(t-\\tau)'), 'e^{-2(t-\\tau)}');
  const refl = reflectPiece(h);
  assert.equal(latexPiece(refl), 'e^{2\\tau}');
  assert.deepEqual([refl.a, refl.b], [-Infinity, 0]);
});

test('Sinais fora do formato (seno, impulso) e integrais divergentes ficam para a via numérica', () => {
  const s = customSignals('sin(pi*t)*u(t)', 'u(t)');
  assert.equal(analyzeConvolution(s.fnX, s.fnH, 'sin(pi*t)*u(t)', 'u(t)', s.conv), null);
  const d = customSignals('delta(t-1)', 'u(t)');
  assert.equal(analyzeConvolution(d.fnX, d.fnH, 'delta(t-1)', 'u(t)', d.conv), null);
  const div = customSignals('u(t)', 'u(-t)');
  const an = analyzeConvolution(div.fnX, div.fnH, 'u(t)', 'u(-t)', div.conv);
  assert.ok(an.regions.every((r) => !r.verified));
});

test('Sinal digitado: t·e^{-t} * janela usa integração por partes e confere com Simpson', () => {
  const s = customSignals('t*e^(-t)*u(t)', 'u(t)-u(t-2)');
  const an = analyzeConvolution(s.fnX, s.fnH, 't*e^(-t)*u(t)', 'u(t)-u(t-2)', s.conv);
  assert.ok(an.allVerified);
  assert.equal(latexT(regionAt(an, 1).result), '1 - \\left(t + 1\\right)e^{-t}');
  assert.equal(fmtNum(-0.004), '0');
});

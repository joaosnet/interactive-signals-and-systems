#!/usr/bin/env node
// ============================================================================
// PRESETS-PARA-ACERVO.MJS — Gera uma nota do Acervo para cada exemplo embutido
// ----------------------------------------------------------------------------
// Uso:  node scripts/presets-para-acervo.mjs <pasta Acervo de destino>
//
// Escreve <destino>/<modulo>/sim-<modulo>-<chave>.md para os exemplos dos oito
// módulos do simulador. Notas que já existem não são sobrescritas (o João pode
// ter editado no Obsidian); use --sobrescrever para regerar.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SITE = 'https://joaosnet.github.io/interactive-signals-and-systems/';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

// Aspas duplas sempre: expressões têm ":", "#", "[" e "\" que o YAML interpretaria.
const q = (v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

export function slug(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function noteText({ id, modulo, hash, key, title, idea, tags, extra = [], body = [] }) {
  const lines = [
    '---',
    `id: ${id}`,
    'tipo: exemplo',
    `modulo: ${modulo}`,
    `origem: ${q(`Simulador interativo, exemplo embutido "${key}"`)}`,
    'status: revisado',
    'publico: sim',
    `titulo: ${q(title)}`,
    `simulador: ${q(`${hash}/${key}`)}`,
    ...extra,
    `tags: [${['simulador', ...tags].join(', ')}]`,
    '---',
    '',
    `# ${title}`,
    ''
  ];
  if (idea) lines.push(idea, '');
  lines.push(...body);
  lines.push(`[Abrir no simulador](${SITE}#${hash})`, '');
  return lines.join('\n');
}

export async function buildNotes() {
  const { BUILTIN_CONV_PRESETS, BUILTIN_FOURIER_PRESETS, BUILTIN_CTFT_PRESETS } = await load('js/presets.js');
  const { DCONV_PRESETS } = await load('js/dconv-engine.js');
  const { DTFT_PRESETS } = await load('js/dtft-engine.js');
  const { DFT_PRESETS } = await load('js/dft-engine.js');
  const { LAPLACE_PRESETS } = await load('js/laplace-engine.js');
  const { Z_PRESETS } = await load('js/z-engine.js');
  const notes = [];

  for (const [key, p] of Object.entries(BUILTIN_CONV_PRESETS)) {
    const id = `sim-conv-${slug(key)}`;
    const extra = [`x: ${q(p.exprX)}`, `h: ${q(p.exprH)}`];
    const body = [];
    if (Array.isArray(p.regions) && p.regions.length) {
      extra.push('resposta_tex:');
      for (const r of p.regions) extra.push(`  - quando: ${q(r.range)}`, `    y: ${q(r.latex.replace(/^y\(t\)\s*=\s*/, ''))}`);
      body.push('**Conclusão.**', '', '$$', 'y(t)=\\begin{cases}');
      body.push(p.regions.map((r) => `${r.latex.replace(/^y\(t\)\s*=\s*/, '')}, & ${r.range}`).join(' \\\\\n'));
      body.push('\\end{cases}', '$$', '');
    }
    notes.push({ dir: 'convolucao', id, text: noteText({
      id, modulo: 'convolucao', hash: 'convolution', key, title: `${p.shortTitle}: ${p.subtitle}`,
      tags: ['convolucao'], extra, body
    }) });
  }

  for (const [key, p] of Object.entries(BUILTIN_FOURIER_PRESETS)) {
    const id = `sim-fourier-${slug(key)}`;
    notes.push({ dir: 'fourier', id, text: noteText({
      id, modulo: 'fourier', hash: 'fourier', key, title: p.title, idea: p.subtitle,
      tags: ['serie-de-fourier'], extra: [`x: ${q(p.expr)}`, `T0: ${p.T0}`, `N: ${p.N || 7}`]
    }) });
  }

  for (const [key, p] of Object.entries(BUILTIN_CTFT_PRESETS)) {
    const id = `sim-ctft-${slug(key)}`;
    const extra = [`x: ${q(p.expr)}`];
    if (p.latexCTFT) extra.push(`transformada_tex: ${q(p.latexCTFT)}`);
    notes.push({ dir: 'ctft', id, text: noteText({
      id, modulo: 'ctft', hash: 'ctft', key, title: p.title, idea: p.subtitle, tags: ['transformada-de-fourier'], extra
    }) });
  }

  const others = [
    ['dconv', 'dconv', DCONV_PRESETS, 'convolucao-discreta'],
    ['dtft', 'dtft', DTFT_PRESETS, 'dtft'],
    ['dft', 'dft', DFT_PRESETS, 'dft'],
    ['laplace', 'laplace', LAPLACE_PRESETS, 'laplace'],
    ['z', 'z', Z_PRESETS, 'transformada-z']
  ];
  for (const [modulo, hash, presets, tag] of others) {
    for (const [key, p] of Object.entries(presets)) {
      const id = `sim-${modulo}-${slug(key)}`;
      const extra = [];
      if (typeof p.x === 'string') extra.push(`x: ${q(p.x)}`);
      if (typeof p.h === 'string') extra.push(`h: ${q(p.h)}`);
      notes.push({ dir: modulo, id, text: noteText({
        id, modulo, hash, key, title: p.title, idea: p.idea ? `Ideia: ${p.idea}.` : '', tags: [tag], extra
      }) });
    }
  }
  return notes;
}

async function main() {
  const args = process.argv.slice(2);
  const dest = args.find((a) => !a.startsWith('--'));
  const overwrite = args.includes('--sobrescrever');
  if (!dest) {
    console.error('Uso: node scripts/presets-para-acervo.mjs <pasta Acervo> [--sobrescrever]');
    process.exit(2);
  }
  const notes = await buildNotes();
  let written = 0;
  let kept = 0;
  for (const n of notes) {
    const dir = path.join(dest, n.dir);
    const file = path.join(dir, `${n.id}.md`);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file) && !overwrite) { kept++; continue; }
    fs.writeFileSync(file, n.text, 'utf8');
    written++;
  }
  console.log(`${notes.length} exemplos embutidos: ${written} notas escritas, ${kept} já existiam e foram mantidas.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();

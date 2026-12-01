#!/usr/bin/env node
// ============================================================================
// ACERVO-SYNC.MJS — Copia as notas públicas do Acervo (vault) para acervo/
// ----------------------------------------------------------------------------
// Uso:  node scripts/acervo-sync.mjs "<caminho do Acervo no vault>"
//
// O repo do simulador é público, então só entram as notas com "publico: sim"
// nas propriedades. Material do professor (provas, gabaritos, listas) fica no
// vault. Escreve acervo/index.json com a lista de notas que o site carrega.
// Notas em acervo/ que não estão mais no vault (ou deixaram de ser públicas)
// são removidas da cópia.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseNote, validateNote } from '../js/acervo-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEST = path.join(ROOT, 'acervo');

export function isPublic(props) {
  const v = props.publico;
  return v === true || (typeof v === 'string' && ['sim', 'true', 'yes'].includes(v.trim().toLowerCase()));
}

function walk(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/** Lê as notas de uma pasta e devolve { publicas, ignoradas, erros }. */
export function collect(src) {
  const publicas = [];
  const erros = [];
  let ignoradas = 0;
  for (const rel of walk(src)) {
    if (!rel.includes('/')) continue; // README, Cobertura e outras notas da raiz não são itens
    const text = fs.readFileSync(path.join(src, rel), 'utf8');
    const { props } = parseNote(text);
    if (!isPublic(props)) { ignoradas++; continue; }
    const problems = validateNote(props, rel);
    if (problems.length) { erros.push(`${rel}: ${problems.join('; ')}`); continue; }
    publicas.push({ rel, text, props });
  }
  return { publicas, ignoradas, erros };
}

export function buildIndex(publicas) {
  return {
    gerado: 'scripts/acervo-sync.mjs',
    notas: publicas
      .map(({ rel, props }) => ({ path: rel, id: String(props.id), modulo: String(props.modulo), tipo: String(props.tipo), status: String(props.status) }))
      .sort((a, b) => a.path.localeCompare(b.path))
  };
}

function main() {
  const src = process.argv[2];
  if (!src || !fs.existsSync(src)) {
    console.error('Uso: node scripts/acervo-sync.mjs "<caminho do Acervo no vault>"');
    process.exit(2);
  }
  const { publicas, ignoradas, erros } = collect(src);
  if (erros.length) {
    console.error(`Notas públicas com erro (corrija no Obsidian):\n- ${erros.join('\n- ')}`);
    process.exit(1);
  }
  const keep = new Set(publicas.map((n) => n.rel));
  if (fs.existsSync(DEST)) {
    for (const rel of walk(DEST)) {
      if (rel.includes('/') && !keep.has(rel)) fs.rmSync(path.join(DEST, rel));
    }
  }
  for (const n of publicas) {
    const file = path.join(DEST, n.rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, n.text, 'utf8');
  }
  fs.writeFileSync(path.join(DEST, 'index.json'), `${JSON.stringify(buildIndex(publicas), null, 2)}\n`, 'utf8');
  console.log(`${publicas.length} notas públicas copiadas para acervo/; ${ignoradas} notas privadas ficaram só no vault.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();

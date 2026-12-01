#!/usr/bin/env node
// ============================================================================
// APROVAR-PROPOSTA.MJS — Leva uma proposta da comunidade para o Acervo
// ----------------------------------------------------------------------------
// Uso:  node scripts/aprovar-proposta.mjs <número da issue> "<caminho do Acervo>"
//
// Lê a issue (rótulo proposta-acervo), extrai a nota, marca "status: revisado"
// e grava em <Acervo>/<modulo>/<id>.md. Se o GitHub CLI (gh) estiver logado,
// comenta e fecha a issue. Depois rode scripts/acervo-sync.mjs para publicar.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { noteFromIssueBody, parseNote, validateNote, PROPOSTA_LABEL } from '../js/acervo-core.js';
import { REPO } from '../js/feedback-core.js';

/** Nota aprovada: status revisado; o resto como o autor mandou. */
export function approveNoteText(text) {
  return String(text).replace(/^status:\s*.*$/m, 'status: revisado');
}

async function fetchIssue(number) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues/${number}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'acervo-script' }
  });
  if (!res.ok) throw new Error(`issue #${number}: HTTP ${res.status}`);
  return res.json();
}

function closeWithGh(number, file) {
  try {
    execFileSync('gh', ['api', '-X', 'POST', `repos/${REPO}/issues/${number}/comments`, '-f',
      `body=Obrigado! A proposta entrou no Acervo como \`${file}\` e aparece no site na próxima publicação.`], { stdio: 'ignore' });
    execFileSync('gh', ['api', '-X', 'PATCH', `repos/${REPO}/issues/${number}`, '-f', 'state=closed', '-f', 'state_reason=completed'], { stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

async function main() {
  const [num, dest] = process.argv.slice(2);
  if (!/^\d+$/.test(num || '') || !dest || !fs.existsSync(dest)) {
    console.error('Uso: node scripts/aprovar-proposta.mjs <número da issue> "<caminho do Acervo>"');
    process.exit(2);
  }
  const issue = await fetchIssue(num);
  if (!(issue.labels || []).some((l) => (l.name || l) === PROPOSTA_LABEL)) {
    console.error(`A issue #${num} não tem o rótulo ${PROPOSTA_LABEL}.`);
    process.exit(1);
  }
  const text = noteFromIssueBody(issue.body);
  if (!text) {
    console.error(`A issue #${num} não traz uma nota (bloco com propriedades).`);
    process.exit(1);
  }
  const approved = approveNoteText(text);
  const { props } = parseNote(approved);
  const rel = `${props.modulo}/${props.id}.md`;
  const problems = validateNote(props, rel);
  if (problems.length) {
    console.error(`Nota da issue #${num} com problema: ${problems.join('; ')}`);
    process.exit(1);
  }
  const file = path.join(dest, rel);
  if (fs.existsSync(file)) {
    console.error(`Já existe ${rel} no Acervo; nada foi alterado.`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${approved.trimEnd()}\n`, 'utf8');
  console.log(`Gravado ${rel}.`);
  console.log(closeWithGh(num, rel) ? `Issue #${num} comentada e fechada.` : `Feche a issue #${num} no GitHub (gh não disponível).`);
  console.log('Agora rode: node scripts/acervo-sync.mjs "<caminho do Acervo>"');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();

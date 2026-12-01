// ============================================================================
// ACERVO.JS — Carrega as notas do Acervo publicadas junto com o site
// ----------------------------------------------------------------------------
// As notas ficam em acervo/ (cópia gerada por scripts/acervo-sync.mjs a partir
// do vault do Obsidian) e acervo/index.json lista os arquivos. O carregamento
// é assíncrono e tolerante a falhas: sem índice ou sem rede, as galerias
// continuam só com os exemplos embutidos.
// ============================================================================

import { state } from './state.js';
import { parseNote, presetsByModule, communityPresets, PROPOSTA_LABEL } from './acervo-core.js';
import { validateSignalExpression } from './math-engine.js';
import { REPO } from './feedback-core.js';

export const ACERVO_BASE = 'acervo/';

let loading = null;

async function fetchText(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/**
 * Lê acervo/index.json e as notas que ele lista, e guarda os presets em
 * state.acervoPresets. Chama onReady() quando termina (para redesenhar a galeria).
 */
export function loadAcervo(onReady) {
  if (loading) return loading;
  loading = (async () => {
    try {
      const index = JSON.parse(await fetchText(`${ACERVO_BASE}index.json`));
      const files = Array.isArray(index.notas) ? index.notas : [];
      const notes = await Promise.all(files.map(async (entry) => {
        const path = typeof entry === 'string' ? entry : entry.path;
        if (!path || !/\.md$/i.test(path) || path.includes('..')) return null;
        try {
          const { props, body } = parseNote(await fetchText(`${ACERVO_BASE}${path}`));
          return { path, props, body };
        } catch (e) {
          return null;
        }
      }));
      state.acervoPresets = presetsByModule(notes.filter(Boolean));
    } catch (e) {
      // Sem acervo publicado: nada muda na interface.
      state.acervoPresets = { convolution: [], fourier: [], ctft: [] };
    }
    if (typeof onReady === 'function') onReady();
    return state.acervoPresets;
  })();
  return loading;
}

/** Preset do acervo ("acervo:<id>") ou da comunidade ("comunidade:<issue>"), em qualquer módulo. */
export function findAcervoPreset(id) {
  for (const group of [state.acervoPresets, state.communityPresets]) {
    for (const list of Object.values(group || {})) {
      const found = (list || []).find((p) => p.id === id);
      if (found) return found;
    }
  }
  return null;
}

// Uma proposta só entra na galeria se todas as expressões passam no validador do editor.
function expressionsOk(p) {
  const exprs = p.module === 'convolution' ? [p.exprX, p.exprH] : [p.expr];
  return exprs.every((e) => validateSignalExpression(String(e || '')).valid);
}

let loadingCommunity = null;

/**
 * Propostas abertas no GitHub (issues com o rótulo proposta-acervo), lidas pela
 * API pública. Ficam em state.communityPresets com o selo "Da comunidade".
 */
export function loadCommunity(onReady) {
  if (loadingCommunity) return loadingCommunity;
  loadingCommunity = (async () => {
    try {
      const url = `https://api.github.com/repos/${REPO}/issues?state=open&per_page=50&labels=${encodeURIComponent(PROPOSTA_LABEL)}`;
      const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const all = communityPresets(await res.json());
      for (const key of Object.keys(all)) all[key] = all[key].filter(expressionsOk);
      state.communityPresets = all;
    } catch (e) {
      state.communityPresets = { convolution: [], fourier: [], ctft: [] };
    }
    if (typeof onReady === 'function') onReady();
    return state.communityPresets;
  })();
  return loadingCommunity;
}

/** Endereço da nota original publicada, para o link "Ver nota". */
export function acervoNoteUrl(preset) {
  return preset?.path ? `${ACERVO_BASE}${preset.path.split('/').map(encodeURIComponent).join('/')}` : '';
}

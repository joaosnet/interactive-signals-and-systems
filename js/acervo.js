// ============================================================================
// ACERVO.JS — Carrega as notas do Acervo publicadas junto com o site
// ----------------------------------------------------------------------------
// As notas públicas ficam num arquivo só, acervo.json (gerado por
// scripts/acervo-sync.mjs a partir do vault do Obsidian), com o texto completo
// de cada nota. O carregamento é assíncrono e tolerante a falhas: sem o arquivo
// ou sem rede, as galerias continuam só com os exemplos embutidos.
// ============================================================================

import { state } from './state.js';
import { notesFromBundle, presetsByModule, communityPresets, PROPOSTA_LABEL } from './acervo-core.js';
import { validateSignalExpression } from './math-engine.js';
import { REPO } from './feedback-core.js';

export const ACERVO_URL = 'acervo.json';

let loading = null;

/**
 * Lê acervo.json e guarda os presets em state.acervoPresets.
 * Chama onReady() quando termina (para redesenhar a galeria).
 */
export function loadAcervo(onReady) {
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(ACERVO_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${ACERVO_URL}: HTTP ${res.status}`);
      state.acervoPresets = presetsByModule(notesFromBundle(await res.json()));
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

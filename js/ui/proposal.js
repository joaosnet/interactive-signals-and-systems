// ============================================================================
// UI/PROPOSAL.JS — "Propor ao acervo": um preset salvo vira proposta no GitHub
// ----------------------------------------------------------------------------
// Com o Worker no ar (FEEDBACK_ENDPOINT), a proposta é enviada sem conta e o
// botão mostra o número da issue. Sem ele, abre o formulário de issue do
// GitHub já preenchido com a nota.
// ============================================================================

import { state } from '../state.js';
import { presetToNote } from '../acervo-core.js';
import { FEEDBACK_ENDPOINT, buildContext, buildProposalPayload, buildProposalUrl, sendAnonymous } from '../feedback-core.js';
import { loc, pick } from '../lang.js';

function context(moduleId) {
  return buildContext({
    moduleId,
    step: state.step,
    lang: state.lang,
    theme: state.theme,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    url: window.location.href.split('#')[0]
  });
}

/** Botão pequeno para os cards de presets salvos pela pessoa. */
export function proposeButtonHtml() {
  const label = pick({ pt: 'Propor ao acervo', en: 'Propose to the collection', es: 'Proponer al acervo' });
  return `<button type="button" class="propose-preset text-[9px] px-1 rounded hover:bg-sky-500/20 text-sky-400 font-bold" title="${label}" aria-label="${label}">↗</button>`;
}

export async function proposePreset(preset, moduleId, button) {
  const title = loc(preset, 'shortTitle') || loc(preset, 'title');
  const note = presetToNote(preset, moduleId, { title });
  if (!note) return;
  const ctx = context(moduleId);
  if (!FEEDBACK_ENDPOINT) {
    window.open(buildProposalUrl({ note, context: ctx }), '_blank', 'noopener');
    return;
  }
  if (button) {
    button.disabled = true;
    button.textContent = '…';
  }
  const result = await sendAnonymous(buildProposalPayload({ note, context: ctx }));
  if (!button) return;
  if (result.ok) {
    button.textContent = result.number ? `#${result.number}` : '✓';
    button.title = pick({ pt: 'Proposta enviada', en: 'Proposal sent', es: 'Propuesta enviada' });
  } else {
    // Sem o Worker (fora do ar, limite atingido): cai no formulário do GitHub.
    button.disabled = false;
    button.textContent = '↗';
    window.open(buildProposalUrl({ note, context: ctx }), '_blank', 'noopener');
  }
}

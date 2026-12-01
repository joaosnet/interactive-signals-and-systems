// ============================================================================
// UI/LAYERS-PANEL.JS — Popover "Camadas"
// ----------------------------------------------------------------------------
// Monta as caixas de seleção a partir das camadas declaradas (js/layers.js):
// primeiro as do módulo ativo, depois as comuns a todas as cenas. Remontado ao
// trocar de módulo ou de idioma.
// ============================================================================

import { activeModule } from '../modules/registry.js';
import { layersForModule, layerOn, setLayer } from '../layers.js';
import { updateScene3D } from '../stage-3d.js';
import { pick } from '../lang.js';

const TEXT = {
  own: { pt: 'Deste módulo', en: 'This module', es: 'De este módulo' },
  global: { pt: 'Todas as cenas', en: 'All scenes', es: 'Todas las escenas' },
  none: { pt: 'Este módulo não tem camadas próprias.', en: 'This module has no layers of its own.', es: 'Este módulo no tiene capas propias.' }
};

function groupTitle(text) {
  const el = document.createElement('div');
  el.className = 'layers-group-title text-[10px] font-semibold text-mut';
  el.textContent = text;
  return el;
}

function layerRow(def) {
  const label = document.createElement('label');
  label.className = 'layer-row flex items-start gap-2 cursor-pointer';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.id = `layer-cb-${def.id}`;
  cb.dataset.layer = def.id;
  cb.className = 'rounded accent-[var(--c-conv)] mt-0.5';
  cb.checked = layerOn(def.id);
  cb.addEventListener('change', () => {
    setLayer(def.id, cb.checked);
    updateScene3D();
  });
  const text = document.createElement('span');
  text.className = 'flex flex-col';
  const name = document.createElement('span');
  name.className = 'text-xs';
  name.textContent = pick(def.label);
  text.append(name);
  if (def.hint) {
    const hint = document.createElement('span');
    hint.className = 'text-[10px] text-mut leading-snug';
    hint.textContent = pick(def.hint);
    text.append(hint);
  }
  label.append(cb, text);
  return label;
}

export function renderLayersPopover() {
  const list = document.getElementById('layers-list');
  if (!list) return;
  const { own, global } = layersForModule(activeModule());
  const nodes = [groupTitle(pick(TEXT.own))];
  if (own.length) nodes.push(...own.map(layerRow));
  else {
    const empty = document.createElement('div');
    empty.className = 'text-[10px] text-mut';
    empty.textContent = pick(TEXT.none);
    nodes.push(empty);
  }
  const sep = document.createElement('div');
  sep.className = 'border-t border-[var(--border-subtle)]';
  nodes.push(sep, groupTitle(pick(TEXT.global)), ...global.map(layerRow));
  list.replaceChildren(...nodes);
}

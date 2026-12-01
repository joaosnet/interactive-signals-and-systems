// ============================================================================
// LAYERS.JS — Camadas visuais do palco
// ----------------------------------------------------------------------------
// Uma camada é uma parte da cena que o aluno pode ligar ou desligar no botão
// "Camadas" (ex.: a cascata 3D da convolução, a superfície |X(s)| de Laplace).
//
// Arquitetura:
//   - GLOBAL_LAYERS valem para todas as cenas (rótulos, grade, traço forte).
//   - Cada módulo declara as próprias em registerModule({ layers: [...] }).
//   - A cena consulta layerOn('id'); o popover é montado a partir de
//     layersForModule(mod), então uma camada nova aparece na interface só por
//     estar declarada.
//   - O estado fica em state.layers (mapa plano id → booleano), salvo no
//     localStorage. Ids de camada são únicos no app inteiro: um id repetido em
//     dois módulos seria a mesma chave, e desligar uma desligaria a outra.
//
// Formato de uma camada:
//   { id, default: true|false, label: { pt, en, es }, hint?: { pt, en, es } }
// ============================================================================

import { state, saveStatePreferences } from './state.js';

/** Camadas comuns a todas as cenas. */
export const GLOBAL_LAYERS = [
  {
    id: 'labels',
    default: true,
    label: { pt: 'Rótulos matemáticos flutuantes', en: 'Floating math labels', es: 'Etiquetas matemáticas flotantes' },
    hint: { pt: 'Nomes dos eixos e das curvas sobre o palco', en: 'Axis and curve names over the stage', es: 'Nombres de ejes y curvas sobre el escenario' }
  },
  {
    id: 'grid',
    default: true,
    label: { pt: 'Grade, eixos e paredes da caixa 3D', en: 'Grid, axes and 3D box walls', es: 'Cuadrícula, ejes y paredes de la caja 3D' }
  },
  {
    id: 'thickStroke',
    default: false,
    label: { pt: 'Traço reforçado para projetor', en: 'Reinforced stroke for projectors', es: 'Trazo reforzado para proyector' }
  }
];

const ID_RE = /^[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * Confere uma lista de camadas: ids válidos, sem repetição e com rótulo nos três
 * idiomas. Devolve a lista de problemas (vazia quando está tudo certo).
 */
export function validateLayerDefs(defs) {
  const problems = [];
  const seen = new Set();
  (defs || []).forEach((d, i) => {
    if (!d || typeof d.id !== 'string' || !ID_RE.test(d.id)) {
      problems.push(`camada ${i}: id inválido`);
      return;
    }
    if (seen.has(d.id)) problems.push(`camada ${d.id}: id repetido`);
    seen.add(d.id);
    ['pt', 'en', 'es'].forEach((lang) => {
      if (!d.label || typeof d.label[lang] !== 'string' || !d.label[lang].trim()) {
        problems.push(`camada ${d.id}: falta o rótulo em ${lang}`);
      }
    });
    if (typeof d.default !== 'boolean') problems.push(`camada ${d.id}: default precisa ser booleano`);
  });
  return problems;
}

// Índice de todas as camadas conhecidas (globais + as que os módulos registraram).
const known = new Map(GLOBAL_LAYERS.map((d) => [d.id, d]));

/**
 * Registra as camadas de um módulo. Chamado pelo registro de módulos.
 * Um id que já pertence a outro módulo (ou a uma camada global) é erro.
 */
export function registerLayers(moduleId, defs = []) {
  const problems = validateLayerDefs(defs);
  if (problems.length) throw new Error(`Camadas do módulo ${moduleId}: ${problems.join('; ')}`);
  defs.forEach((d) => {
    const prev = known.get(d.id);
    if (prev && prev.owner !== moduleId) {
      throw new Error(`Camada ${d.id} do módulo ${moduleId} já pertence a ${prev.owner || 'global'}`);
    }
    known.set(d.id, { ...d, owner: moduleId });
  });
}

export function getLayerDef(id) {
  return known.get(id) || null;
}

/** Camadas mostradas no popover para um módulo: as dele primeiro, depois as globais. */
export function layersForModule(mod) {
  return { own: [...(mod?.layers || [])], global: [...GLOBAL_LAYERS] };
}

/** A camada está ligada? Sem escolha salva, vale o padrão da declaração. */
export function layerOn(id) {
  const saved = state.layers ? state.layers[id] : undefined;
  if (typeof saved === 'boolean') return saved;
  const def = known.get(id);
  return def ? def.default : true;
}

export function setLayer(id, on, { persist = true } = {}) {
  if (!state.layers) state.layers = {};
  state.layers[id] = Boolean(on);
  if (persist) saveStatePreferences();
}

/** Fator de espessura dos traços: projetor ou camada "traço reforçado". */
export function strokeScaleFor() {
  return layerOn('thickStroke') || state.theme === 'projector' ? 1.55 : 1.0;
}

// ============================================================================
// ACERVO-CORE.JS — Leitura das notas do Acervo (Obsidian) sem DOM
// ----------------------------------------------------------------------------
// O Acervo é a fonte única de exemplos, exercícios e questões de prova. Cada
// item é uma nota .md com propriedades (frontmatter YAML) no topo. Este módulo
// lê o subconjunto de YAML que o Obsidian grava, valida as propriedades e
// converte as notas em presets dos módulos do simulador. É puro: roda no
// navegador e no Node (tests/acervo.test.js).
// ============================================================================

export const ACERVO_TIPOS = ['exemplo', 'exercicio', 'questao-prova', 'par', 'propriedade', 'template'];
export const ACERVO_STATUS = ['revisado', 'a-revisar', 'proposta-usuario'];
export const ACERVO_OBRIGATORIAS = ['id', 'tipo', 'modulo', 'origem', 'status'];

// Módulo do acervo → módulo do simulador que sabe abrir a nota.
export const ACERVO_PARA_SIMULADOR = {
  convolucao: 'convolution',
  fourier: 'fourier',
  ctft: 'ctft'
};

// ---- YAML (subconjunto usado nas propriedades do Obsidian) ----

function stripComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

function splitInlineList(inner) {
  const out = [];
  let cur = '';
  let quote = null;
  let depth = 0;
  for (const ch of inner) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '(' || ch === '[') {
      depth++;
      cur += ch;
    } else if (ch === ')' || ch === ']') {
      depth--;
      cur += ch;
    } else if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => parseScalar(s.trim()));
}

export function parseScalar(text) {
  const s = String(text).trim();
  if (s === '') return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const body = s.slice(1, -1);
    return s.startsWith('"') ? body.replace(/\\"/g, '"').replace(/\\\\/g, '\\') : body.replace(/''/g, "'");
  }
  if (s.startsWith('[') && s.endsWith(']')) return splitInlineList(s.slice(1, -1));
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  return s;
}

// Divide "chave: valor" respeitando valores que contêm ":" (ex.: "Notas de aula: p. 3").
function splitKey(line) {
  const m = /^([^\s:#][^:]*?):(\s+(.*))?$/.exec(line);
  if (!m) return null;
  return { key: m[1].trim(), rest: m[3] === undefined ? '' : m[3] };
}

function indentOf(line) {
  return line.length - line.trimStart().length;
}

/**
 * Lê um bloco YAML simples: mapas por indentação, listas com "- ", listas
 * inline [a, b], escalares com ou sem aspas e comentários "# ...".
 */
export function parseYaml(text) {
  const lines = String(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(stripComment)
    .filter((l) => l.trim() !== '');
  let i = 0;

  function parseBlock(indent) {
    if (i >= lines.length) return null;
    const first = lines[i];
    if (first.trimStart().startsWith('- ') || first.trim() === '-') return parseList(indentOf(first));
    return parseMap(indent);
  }

  function parseMap(indent) {
    const obj = {};
    while (i < lines.length) {
      const line = lines[i];
      const ind = indentOf(line);
      if (ind < indent) break;
      if (ind > indent) { i++; continue; }
      const kv = splitKey(line.trim());
      if (!kv) { i++; continue; }
      i++;
      if (kv.rest.trim() === '' || kv.rest.trim() === '|' || kv.rest.trim() === '>') {
        const literal = kv.rest.trim();
        if (literal === '|' || literal === '>') {
          const parts = [];
          while (i < lines.length && indentOf(lines[i]) > indent) parts.push(lines[i++].trim());
          obj[kv.key] = parts.join(literal === '|' ? '\n' : ' ');
        } else if (i < lines.length && indentOf(lines[i]) > indent) {
          obj[kv.key] = parseBlock(indentOf(lines[i]));
        } else if (i < lines.length && indentOf(lines[i]) === indent && lines[i].trimStart().startsWith('- ')) {
          obj[kv.key] = parseList(indent);
        } else {
          obj[kv.key] = null;
        }
      } else {
        obj[kv.key] = parseScalar(kv.rest);
      }
    }
    return obj;
  }

  function parseList(indent) {
    const arr = [];
    while (i < lines.length) {
      const line = lines[i];
      const ind = indentOf(line);
      const trimmed = line.trim();
      if (ind !== indent || !(trimmed.startsWith('- ') || trimmed === '-')) break;
      const rest = trimmed === '-' ? '' : trimmed.slice(2);
      i++;
      const kv = rest ? splitKey(rest) : null;
      if (kv && !/^["'[]/.test(rest)) {
        // item de lista que é um mapa: "- quando: ..." seguido de "  y: ..."
        const itemIndent = ind + 2;
        const item = {};
        if (kv.rest.trim() === '' && i < lines.length && indentOf(lines[i]) > itemIndent) {
          item[kv.key] = parseBlock(indentOf(lines[i]));
        } else {
          item[kv.key] = parseScalar(kv.rest);
        }
        if (i < lines.length && indentOf(lines[i]) >= itemIndent && !lines[i].trimStart().startsWith('- ')) {
          Object.assign(item, parseMap(indentOf(lines[i])));
        }
        arr.push(item);
      } else if (rest === '' && i < lines.length && indentOf(lines[i]) > indent) {
        arr.push(parseBlock(indentOf(lines[i])));
      } else {
        arr.push(parseScalar(rest));
      }
    }
    return arr;
  }

  const result = parseBlock(0);
  return result && typeof result === 'object' && !Array.isArray(result) ? result : {};
}

/** Separa as propriedades (entre as linhas "---") do corpo da nota. */
export function parseNote(text) {
  const src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec(src);
  if (!m) return { props: {}, body: src };
  return { props: parseYaml(m[1]), body: src.slice(m[0].length) };
}

/** Lista de problemas da nota (vazia quando está tudo certo). */
export function validateNote(props, path = '') {
  const errors = [];
  for (const key of ACERVO_OBRIGATORIAS) {
    if (props[key] === undefined || props[key] === null || props[key] === '') errors.push(`falta a propriedade "${key}"`);
  }
  if (props.tipo && !ACERVO_TIPOS.includes(props.tipo)) errors.push(`tipo inválido "${props.tipo}"`);
  if (props.status && !ACERVO_STATUS.includes(props.status)) errors.push(`status inválido "${props.status}"`);
  if (path && props.id) {
    const base = path.split('/').pop().replace(/\.md$/i, '');
    if (base !== String(props.id)) errors.push(`id "${props.id}" diferente do nome do arquivo "${base}"`);
  }
  return errors;
}

// ---- Notas → presets do simulador ----

function firstString(props, keys) {
  for (const k of keys) {
    const v = props[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
}

function noteTitle(props) {
  const t = firstString(props, ['titulo', 'title', 'aliases']);
  if (t) return t;
  if (Array.isArray(props.aliases) && props.aliases.length) return String(props.aliases[0]);
  return String(props.id || '');
}

function asNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(/\bpi\b/gi, String(Math.PI)).replace(/π/g, String(Math.PI));
  if (!/^[\d.+\-*/()\se]+$/.test(s)) return NaN;
  try {
    // eslint-disable-next-line no-new-func
    const n = Function(`"use strict"; return (${s});`)();
    return Number.isFinite(n) ? n : NaN;
  } catch (e) {
    return NaN;
  }
}

/**
 * Converte uma nota no preset do módulo do simulador que sabe abri-la.
 * Devolve null quando a nota não tem as entradas que o módulo precisa
 * (ex.: uma propriedade teórica, ou uma questão de Laplace).
 */
export function noteToPreset(note) {
  const props = note.props || note;
  const modulo = String(props.modulo || '');
  const simModule = ACERVO_PARA_SIMULADOR[modulo];
  if (!simModule) return null;
  const base = {
    id: `acervo:${props.id}`,
    acervoId: String(props.id),
    isAcervo: true,
    status: props.status || 'a-revisar',
    tipo: props.tipo || '',
    origem: String(props.origem || ''),
    title: noteTitle(props),
    shortTitle: noteTitle(props),
    subtitle: String(props.origem || ''),
    path: note.path || ''
  };

  if (simModule === 'convolution') {
    const x = firstString(props, ['x', 'exprX', 'x(t)']);
    const h = firstString(props, ['h', 'exprH', 'h(t)']);
    if (!x || !h) return null;
    return { ...base, module: simModule, exprX: x, exprH: h, resposta: props.resposta ?? null };
  }

  const expr = firstString(props, ['x', 'f', 'expr', 'x(t)', 'f(t)']);
  if (!expr) return null;

  if (simModule === 'fourier') {
    const T0 = asNumber(props.T0 ?? props.periodo ?? props.T);
    if (!Number.isFinite(T0) || T0 <= 0) return null;
    const N = Number.isInteger(props.N) && props.N > 0 ? props.N : 7;
    return { ...base, module: simModule, expr, T0, N };
  }

  return { ...base, module: simModule, expr };
}

/** Nota que espelha um exemplo embutido no código (a galeria já mostra o original). */
export function isBuiltinMirror(props) {
  return typeof props?.id === 'string' && props.id.startsWith('sim-') && Boolean(props.simulador);
}

/** Agrupa as notas válidas por módulo do simulador. */
export function presetsByModule(notes) {
  const out = { convolution: [], fourier: [], ctft: [] };
  for (const note of notes) {
    if (isBuiltinMirror(note.props || note)) continue;
    const p = noteToPreset(note);
    if (p) out[p.module].push(p);
  }
  for (const key of Object.keys(out)) {
    out[key].sort((a, b) => (a.status === b.status ? a.acervoId.localeCompare(b.acervoId) : a.status === 'revisado' ? -1 : 1));
  }
  return out;
}

// ---- Respostas por região ("quando: 0 <= t <= 3") ----

const OPS = { '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '<': (a, b) => a < b, '>': (a, b) => a > b };

/**
 * Converte "0 <= t <= 3", "t > 3" ou "-1 \\le t < 0" numa função t → booleano.
 * evalExpr(texto) deve devolver uma função de t (ex.: compileSignalExpr).
 * Devolve null quando o texto não é uma cadeia de comparações.
 */
export function regionPredicate(quando, evalExpr) {
  const norm = String(quando ?? '')
    .replace(/\\le(q)?\b/g, '<=').replace(/\\ge(q)?\b/g, '>=')
    .replace(/≤/g, '<=').replace(/≥/g, '>=')
    .replace(/\\lt\b/g, '<').replace(/\\gt\b/g, '>')
    .replace(/\\infty/g, 'Infinity').replace(/∞/g, 'Infinity');
  const parts = norm.split(/(<=|>=|<|>)/).map((s) => s.trim());
  if (parts.length < 3 || parts.length % 2 === 0 || parts.some((s) => s === '')) return null;
  const fns = [];
  for (let k = 0; k < parts.length; k += 2) {
    const txt = parts[k];
    if (/^[-+]?Infinity$/.test(txt)) {
      const v = txt.startsWith('-') ? -Infinity : Infinity;
      fns.push(() => v);
    } else {
      fns.push(evalExpr(txt));
    }
  }
  return (t) => {
    for (let k = 0; k + 1 < fns.length; k++) {
      if (!OPS[parts[2 * k + 1]](fns[k](t), fns[k + 1](t))) return false;
    }
    return true;
  };
}

// ---- Propostas de usuários (issues "proposta-acervo") ----

export const PROPOSTA_LABEL = 'proposta-acervo';
const SIM_PARA_ACERVO = { convolution: 'convolucao', fourier: 'fourier', ctft: 'ctft' };

const yq = (v) => `"${String(v ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;

/**
 * Nota do Acervo pronta para virar proposta, a partir de um preset salvo no
 * navegador. `stamp` deixa o id único (padrão: data e hora de agora).
 */
export function presetToNote(preset, simModule, { title = '', stamp = '' } = {}) {
  const modulo = SIM_PARA_ACERVO[simModule];
  if (!modulo || !preset) return '';
  const when = stamp || new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const id = `prop-${modulo}-${when}`;
  const name = String(title || preset.shortTitle || preset.title || 'Exemplo proposto').slice(0, 80);
  const lines = [
    '---',
    `id: ${id}`,
    'tipo: exemplo',
    `modulo: ${modulo}`,
    'origem: "Proposta de usuário pelo site"',
    'status: proposta-usuario',
    'publico: sim',
    `titulo: ${yq(name)}`
  ];
  if (simModule === 'convolution') lines.push(`x: ${yq(preset.exprX)}`, `h: ${yq(preset.exprH)}`);
  else if (simModule === 'fourier') lines.push(`x: ${yq(preset.expr)}`, `T0: ${Number(preset.T0)}`, `N: ${Number(preset.N) || 7}`);
  else lines.push(`x: ${yq(preset.expr)}`);
  lines.push('tags: [proposta]', '---', '', `# ${name}`, '', 'Descreva aqui o que este exemplo mostra.', '');
  return lines.join('\n');
}

/** Extrai a nota (bloco ```markdown com propriedades) do corpo de uma issue. */
export function noteFromIssueBody(body) {
  // O Worker neutraliza "<", "@" e "#número" no texto da issue; aqui voltam ao normal.
  const src = String(body ?? '').replace(/\r\n?/g, '\n').replace(/\u200b/g, '').replace(/&lt;/g, '<');
  const fence = /```(?:markdown|md)?\n(---\n[\s\S]*?\n---[\s\S]*?)\n```/.exec(src);
  if (fence) return fence[1];
  const bare = /(^|\n)(---\nid:[\s\S]*?\n---(\n[\s\S]*)?)$/.exec(src);
  return bare ? bare[2] : '';
}

/** Presets "Da comunidade" a partir das issues abertas com o rótulo de proposta. */
export function communityPresets(issues) {
  const out = { convolution: [], fourier: [], ctft: [] };
  for (const issue of Array.isArray(issues) ? issues : []) {
    if (!issue || issue.pull_request) continue;
    const text = noteFromIssueBody(issue.body);
    if (!text) continue;
    const note = parseNote(text);
    note.props.status = 'proposta-usuario';
    const p = noteToPreset(note);
    if (!p) continue;
    p.id = `comunidade:${issue.number}`;
    p.isCommunity = true;
    p.issueUrl = String(issue.html_url || '');
    p.subtitle = `#${issue.number}`;
    out[p.module].push(p);
  }
  return out;
}

/** Notas de acervo.json no formato { path, props, body }; entradas inválidas são ignoradas. */
export function notesFromBundle(bundle) {
  const list = Array.isArray(bundle?.notas) ? bundle.notas : [];
  return list.map((entry) => {
    if (!entry || typeof entry.texto !== 'string' || !/\.md$/i.test(entry.path || '')) return null;
    try {
      const { props, body } = parseNote(entry.texto);
      return { path: entry.path, props, body };
    } catch (e) {
      return null;
    }
  }).filter(Boolean);
}

# Arquitetura

O simulador é um site estático: HTML, CSS e módulos ES carregados direto pelo
navegador, sem etapa de build. Este documento descreve como o código se
organiza, o que cada parte pode importar e como estender o projeto sem
quebrar o resto.

## Visão geral em camadas

As setas indicam "importa". Uma camada só importa as de baixo; nada de baixo
conhece o que está em cima.

```text
┌─────────────────────────────────────────────────────────────────────┐
│ 6. Entrada        app.js  (laço de animação, inicialização)          │
├─────────────────────────────────────────────────────────────────────┤
│ 5. Interface      ui.js + ui/*  (seletor, passos, slider, popovers,  │
│                   editor de sinais, galerias, idioma, camadas)       │
├──────────────────────────────┬──────────────────────────────────────┤
│ 4a. Palco 3D                 │ 4b. Caderno                          │
│ stage-3d.js (câmera, projeção│ notebook.js (painel)                 │
│ e a API `scene`)             │ notebook-*.js (linhas por módulo)    │
│                              │ notebook-sheet.js (folha em foco)    │
├──────────────────────────────┴──────────────────────────────────────┤
│ 3. Módulos        modules/*.js  registrados em modules/registry.js   │
│                   (cena, caderno, galeria, slider, camadas)          │
├─────────────────────────────────────────────────────────────────────┤
│ 2. Motores        math-engine.js, *-engine.js, ctft-extras.js        │
│                   (matemática pura, sem DOM, testada no Node)        │
├─────────────────────────────────────────────────────────────────────┤
│ 1. Núcleo         state.js, lang.js, i18n*.js, catalog.js, layers.js │
└─────────────────────────────────────────────────────────────────────┘
```

| Camada | Arquivos | Regra |
| --- | --- | --- |
| 1. Núcleo | `state.js` (estado único e preferências salvas), `lang.js` (escolha de texto por idioma), `i18n.js`/`i18n-es.js` (rótulos da interface), `catalog.js` (nomes completos de módulos e funções), `layers.js` (camadas visuais) | Não toca no DOM ao ser importado. Pode ser usado pelos testes. |
| 2. Motores | `math-engine.js`, `laplace-engine.js`, `z-engine.js`, `pz-engine.js`, `dconv-engine.js`, `dtft-engine.js`, `dft-engine.js`, `ctft-extras.js` | Funções puras: entram números, saem números e LaTeX. Toda conta nova ganha teste em `tests/`. |
| 3. Módulos | `modules/*.js` | Cada módulo é um objeto passado a `registerModule`. Ninguém fora dele pergunta "qual módulo está ativo?" para ramificar: consulta o registro. |
| 4a. Palco | `stage-3d.js` | Projeção em perspectiva própria no Canvas 2D. Módulos novos desenham pela API `scene` (`line`, `polyline`, `polygon`, `stem`, `dot`, `labels`, `livePill`...). |
| 4b. Caderno | `notebook.js`, `notebook-fourier.js`, `notebook-ctft.js`, `notebook-sheet.js` | O módulo devolve linhas; o caderno só apresenta. |
| 5. Interface | `ui.js` e `ui/*.js` | Lê o registro para montar seletor, passos, slider, galerias e o popover de camadas. |
| 6. Entrada | `app.js` | Liga tudo e roda o laço `requestAnimationFrame`. |

## Contrato de um módulo

```js
registerModule({
  id: 'laplace',                 // único; vira state.activeModule
  hash: 'laplace',               // fragmento da URL (#laplace)
  i18n: { title, sub, stepPrefix, regionsTitle },   // chaves de i18n.js
  zenLabel: 'X(s)',              // rótulo curto do dock do modo foco
  controls: ['aux-slider-row'],  // ids do HTML visíveis só neste módulo
  layers: [ /* ver "Camadas visuais" */ ],
  mobileZoomOut: 1.2,            // recuo extra da câmera em telas estreitas
  cameraTarget: { x, y, z },
  hudTargets: [], defaultHudTarget: null,           // editor de sinal
  defaultSliderValue: 0, notebookEveryFrames: 6,
  slider() { return { titleKey, min, max, step, get, set, badge } },
  onEnter() {}, onStepEnter(step, restart) {}, tick(speed, ctx) {},
  renderScene(scene, dt) {},
  notebook: { lines(isEn), metric(isEn) | renderMetric(el, isEn), table(el, isEn) },
  renderGallery(container, isEn, refresh) {}
});
```

Além do registro, um módulo novo precisa de:

1. o id em `modules/module-order.js` (posição no seletor);
2. o nome completo, a sigla e a fórmula em `catalog.js` (o teste
   `tests/catalog.test.js` falha se faltar);
3. o `import` em `modules/index.js`;
4. o motor em `js/<nome>-engine.js` com testes em `tests/`.

### Nomes completos

A interface nunca mostra só a sigla. O seletor de módulos, o cabeçalho da folha
do caderno e o dock do modo foco usam `moduleFullName(id)` de `catalog.js`
("Transformada de Fourier de Tempo Discreto"), com a sigla (`DTFT`) ao lado e a
fórmula de definição inteira, sem reticências. Os atalhos de função do editor de
sinais mostram o símbolo e o nome por extenso ("u(t) — degrau unitário").

## Camadas visuais

Uma camada é uma parte da cena que o aluno liga ou desliga no botão
**Camadas** do palco (por exemplo, a superfície |X(s)| de Laplace ou o núcleo
x(t)·e^(−jωt) da CTFT).

```js
layers: [
  {
    id: 'ctftKernel',            // único no app inteiro: use o módulo como prefixo
    default: true,
    label: { pt: '…', en: '…', es: '…' },
    hint:  { pt: '…', en: '…', es: '…' }   // opcional, aparece embaixo do rótulo
  }
]
```

- `registerModule` valida e registra as camadas (`registerLayers` em
  `layers.js`); id repetido entre módulos é erro na hora de carregar.
- A cena pergunta `layerOn('ctftKernel')` antes de desenhar a parte.
- O popover (`ui/layers-panel.js`) é montado a partir das declarações: primeiro
  as do módulo ativo, depois as globais (`labels`, `grid`, `thickStroke`).
- A escolha do aluno fica em `state.layers` e é salva no `localStorage`; sem
  escolha, vale o `default` da declaração.

## Caderno

`notebook.lines(isEn)` devolve, para o passo atual, uma lista de linhas:

```js
{ label: '2.3 Juntando os expoentes:',            // título manuscrito
  latex: '= \\int_0^\\infty e^{-(a+j\\omega)t}\\,dt', // fórmula (KaTeX); pode ser ''
  note: 'Mesma base: e^p · e^q = e^(p+q).' }        // opcional: comentário em texto
```

Convenções:

- **Uma manipulação por linha.** A dedução vai da definição à forma fechada
  e termina com os números do momento (parâmetros e valor do slider).
- **`note` explica o porquê** da manipulação (Euler, integração por partes,
  simetria que anula um termo...). É texto corrido, sem LaTeX.
- **Fórmulas curtas.** No celular a folha tem cerca de 330 px; prefira várias
  linhas ou `\begin{aligned}` a uma fórmula muito larga.
- **Três idiomas** com `isEn ? 'inglês' : tx('português', 'espanhol')`.
- **Padrão Lathi/UFPA:** u(0) = 1/2 e sinc(x) = sen(x)/x.

A folha em foco (`notebook-sheet.js`) escreve cada linha com a caneta; trocar de
passo vira a página, mexer no slider só atualiza os números no lugar.

## Layout responsivo

- **Computador (≥ 768 px):** painel à esquerda, palco à direita. O painel rola
  como um bloco único; em telas com pelo menos 760 px de altura, os passos e o
  slider ficam presos no topo enquanto os cartões rolam.
- **Celular (< 768 px):** o palco fica em cima e o painel vira uma gaveta
  embaixo. A gaveta inteira rola junto (nada fica "meio fixo"); o seletor de
  módulos vira uma faixa horizontal com rolagem; os rótulos dos passos quebram
  em duas linhas em vez de cortar.
- **Telas baixas (≤ 520 px de altura, ex.: celular deitado):** dicas do palco
  somem e o painel fica mais estreito.

## Testes

- `npm test` roda os testes do Node (`tests/*.test.js`): motores matemáticos,
  registro de módulos, camadas, catálogo de nomes e i18n.
- As cenas e o caderno são conferidos no navegador: cada linha do caderno deve
  compilar no KaTeX para todos os exemplos e passos, e alternar cada camada não
  pode gerar erro.

## Acervo de exemplos

Os exemplos, exercícios e questões vêm de uma fonte única: o Acervo, uma pasta
de notas do Obsidian com propriedades no topo (`id`, `tipo`, `modulo`,
`origem`, `status`, entradas como `x`, `h`, `T0`, e `resposta`).

| Parte | Arquivo | Papel |
| --- | --- | --- |
| Núcleo | `js/acervo-core.js` | Lê o YAML das notas, valida e converte em presets de convolução, série e CTFT. Puro, testado no Node. |
| Carregamento | `js/acervo.js` | Busca `acervo.json` (um arquivo com todas as notas públicas) depois que a página abre; sem ele, nada muda. |
| Galerias | `js/ui/gallery.js` | Mostra as notas com o selo "Acervo" e "a revisar" quando a solução não é do professor. |
| Cópia | `scripts/acervo-sync.mjs` | Lê o vault e grava em `acervo.json` só as notas com `publico: sim`, com o texto completo de cada uma. |
| Espelho | `scripts/presets-para-acervo.mjs` | Cria no vault uma nota para cada exemplo embutido (`sim-*`). |

Notas `sim-*` não aparecem duas vezes na galeria: o exemplo embutido continua
vindo do código, e `tests/acervo.test.js` garante que nota e código têm as
mesmas entradas. Toda nota de convolução com `resposta` por região é conferida
contra a integral numérica.

### Propostas da comunidade

Quem salva um exemplo próprio vê o botão "↗ Propor ao acervo" no card. A nota
(`presetToNote` em `js/acervo-core.js`) vai ao GitHub como issue com o rótulo
`proposta-acervo`: pelo Worker (`worker/`, tipo `acervo`) quando
`FEEDBACK_ENDPOINT` está preenchido, ou pelo formulário
`.github/ISSUE_TEMPLATE/acervo.yml`. As issues abertas aparecem nas galerias
com o selo "Da comunidade" (`loadCommunity` em `js/acervo.js`, API pública do
GitHub, só expressões que passam no validador do editor). Para aceitar uma:

```powershell
node scripts/aprovar-proposta.mjs 12 "G:\Meu Drive\2026_obsidian\10_UFPA\Sinais e Sistemas\Acervo"
node scripts/acervo-sync.mjs "G:\Meu Drive\2026_obsidian\10_UFPA\Sinais e Sistemas\Acervo"
```

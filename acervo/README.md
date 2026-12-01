# Acervo publicado

Cópia **gerada** das notas públicas do Acervo de Sinais e Sistemas, que vive no
vault do Obsidian (`10_UFPA/Sinais e Sistemas/Acervo/`). Não edite aqui: edite
a nota no Obsidian e rode a sincronização.

- Só entram notas com `publico: sim` nas propriedades. Provas, gabaritos e
  listas do professor ficam fora deste repositório, que é público.
- `index.json` lista as notas que o site carrega (`js/acervo.js`).
- As notas `sim-*` espelham os exemplos embutidos no código; o teste
  `tests/acervo.test.js` falha se elas divergirem de `js/presets.js`.

```powershell
# no PC, a partir da raiz deste repositório
node scripts/presets-para-acervo.mjs "G:\Meu Drive\2026_obsidian\10_UFPA\Sinais e Sistemas\Acervo"
node scripts/acervo-sync.mjs "G:\Meu Drive\2026_obsidian\10_UFPA\Sinais e Sistemas\Acervo"
npm test
```

O primeiro comando só cria as notas dos exemplos embutidos que ainda não
existem no vault. O segundo copia as notas públicas para cá e refaz o índice.

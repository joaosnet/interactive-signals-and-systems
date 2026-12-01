---
id: sis-tpl-invariancia
tipo: template
modulo: sistemas
origem: "Caderno de Templates Formais - MA2.md, Template 2"
status: a-revisar
publico: sim
tags:
  - MA2
  - invariancia
  - slit
  - template
---

# Template 2 — Teste formal de invariância no tempo

> [!note] Template de resolução
> Estrutura extraída do [[Caderno de Templates Formais - MA2]] (Template 2) e da [[Folha A4 - MA2]]. É um roteiro de escrita, não uma questão: não tem `resposta`. Status `a-revisar` porque foi montado a partir das correções do professor, não copiado de um gabarito dele.

## Roteiro

**Passo 1 — Definição.** "Um sistema é invariante no tempo se um deslocamento $x(t-t_0)$ na entrada produz o deslocamento idêntico $y(t-t_0)$ na saída, para todo $t_0\in\mathbb{R}$."

**Passo 2 — Caminho 1 (saída deslocada).** $y(t-t_0)=\left.y(t)\right|_{t\leftarrow t-t_0}$ — trocar **todo** $t$ por $t-t_0$, inclusive coeficientes fora de $x$.

**Passo 3 — Caminho 2 (entrada deslocada).** $y_d(t)=\mathcal{T}\{x(t-t_0)\}$ — trocar só dentro de $x(\cdot)$; os coeficientes em $t$ do operador ficam.

**Passo 4 — Confronto.** $y(t-t_0)\equiv y_d(t)$ para todo $t$ e $t_0$ ⇒ invariante; caso contrário, indicar o termo divergente (ex.: $t\,x(t-t_0)\ne(t-t_0)\,x(t-t_0)$).

**Conclusão.** "O sistema é **INVARIANTE** (ou **VARIANTE**) no tempo." **SLIT** = linear + invariante.

---
id: sis-tpl-linearidade
tipo: template
modulo: sistemas
origem: "Caderno de Templates Formais - MA2.md, Template 1"
status: a-revisar
publico: sim
tags:
  - MA2
  - linearidade
  - slit
  - template
---

# Template 1 — Teste formal de linearidade

> [!note] Template de resolução
> Estrutura extraída do [[Caderno de Templates Formais - MA2]] (Template 1) e da [[Folha A4 - MA2]]. É um roteiro de escrita, não uma questão: não tem `resposta`. Status `a-revisar` porque foi montado a partir das correções do professor, não copiado de um gabarito dele.

## Roteiro

**Passo 1 — Definição (escrever por extenso).** "Um sistema $\mathcal{T}$ é linear se, e somente se, satisfaz o Princípio da Superposição: **homogeneidade** e **aditividade** para quaisquer entradas $x_1(t), x_2(t)$ e constante $a \in \mathbb{C}$."

**Passo 2 — Homogeneidade.** Seja $x_a(t)=a\,x(t)$. Calcular $y_a(t)=\mathcal{T}\{a\,x(t)\}$ aplicando a regra do sistema e comparar com $a\,y(t)=a\,\mathcal{T}\{x(t)\}$. Se diferirem, dar contraexemplo numérico simples ($a=-1$ ou $a=2$).

**Passo 3 — Aditividade.** Sejam $y_1=\mathcal{T}\{x_1\}$, $y_2=\mathcal{T}\{x_2\}$. Calcular $y_3(t)=\mathcal{T}\{x_1(t)+x_2(t)\}$ e verificar $y_3(t)\stackrel{?}{=}y_1(t)+y_2(t)$.

**Passo 4 — Atalhos válidos.** $\mathcal{T}\{0\}\ne0$ já refuta; $\mathcal{T}\{0\}=0$ sozinho **não** prova. Contraexemplos típicos: $x^2$, $|x|$, $+c$.

**Conclusão.** "Como o sistema satisfaz simultaneamente homogeneidade e aditividade para quaisquer entradas, o sistema é **LINEAR**." — ou — "Como $y_3(t)\ne y_1(t)+y_2(t)$ (ou $y_a(t)\ne a\,y(t)$), o sistema é **NÃO LINEAR**."

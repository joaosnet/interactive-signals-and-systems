---
id: sis-tpl-memoria-causal-bibo
tipo: template
modulo: sistemas
origem: "Caderno de Templates Formais - MA2.md, Template 3"
status: a-revisar
publico: sim
tags:
  - MA2
  - memoria
  - causalidade
  - bibo
  - template
---

# Template 3 — Memória, causalidade e estabilidade BIBO

> [!note] Template de resolução
> Estrutura extraída do [[Caderno de Templates Formais - MA2]] (Template 3) e da [[Folha A4 - MA2]]. É um roteiro de escrita, não uma questão: não tem `resposta`. Status `a-revisar` porque foi montado a partir das correções do professor, não copiado de um gabarito dele.

## Roteiro

**Passo 1 — Memória.** "Um sistema é sem memória (estático) se $y(t)$ depende exclusivamente de $x(t)$ no mesmo instante. Se depende de valores passados ou futuros, tem **MEMÓRIA**."

**Passo 2 — Causalidade.** "Um sistema é causal se $y(t_0)$ depende apenas de $x(t)$ com $t\le t_0$." Para refutar, mostrar um instante concreto que consulta o futuro (ex.: $x(2t)$ em $t=1$ consulta $x(2)$).

**Passo 3 — Estabilidade BIBO (SLIT).** Critério integral:
$$\int_{-\infty}^{\infty}|h(t)|\,dt<\infty \iff \text{BIBO estável}.$$

**Passo 4 — Tabela de referência.**

| Regra ($t\in\mathbb R$) | Lin | IVT | S/Mem | Caus |
| :--- | :---: | :---: | :---: | :---: |
| $x(t-d),\ d>0$ | Sim | Sim | Não | Sim |
| $t\,x(t)$ | Sim | Não | Sim | Sim |
| $x^2(t)$ | Não | Sim | Sim | Sim |
| $x(2t)$ | Sim | Não | Não | Não |
| $x(t)+c,\ c\ne0$ | Não | Sim | Sim | Sim |

**Conclusão.** Uma frase por propriedade, sempre com a justificativa ao lado.

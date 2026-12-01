---
id: conv-tpl-convolucao
tipo: template
modulo: convolucao
origem: "Caderno de Templates Formais - MA2.md, Template 4"
status: a-revisar
publico: sim
tags:
  - MA2
  - convolucao
  - template
---

# Template 4 — Integral de convolução contínua

> [!note] Template de resolução
> Estrutura extraída do [[Caderno de Templates Formais - MA2]] (Template 4) e da [[Folha A4 - MA2]]. É um roteiro de escrita, não uma questão: não tem `resposta`. Status `a-revisar` porque foi montado a partir das correções do professor, não copiado de um gabarito dele.

## Roteiro

**Passo 1 — Definição.**
$$y(t)=x(t)*h(t)=\int_{-\infty}^{\infty}x(\tau)\,h(t-\tau)\,d\tau$$

**Passo 2 — Inversão e deslocamento.** Esboçar $x(\tau)$ fixo; refletir $h(\tau)\to h(-\tau)$; deslocar para $h(t-\tau)$ (o ponto $c$ de $h$ vai para $t-c$).

**Passo 3 — Tabela de intervalos (obrigatória).**

| Intervalo de $t$ | Sobreposição | Limites | $y(t)$ |
| :---: | :--- | :---: | :---: |
| $t<t_1$ | nenhuma | — | $0$ |
| $t_1\le t<t_2$ | entrada parcial | $\int_{a(t)}^{b(t)}$ | $y_1(t)$ |
| $t_2\le t<t_3$ | total / platô | $\int_{c}^{d}$ | $y_2(t)$ |
| $t_3\le t<t_4$ | saída parcial | $\int_{e(t)}^{f}$ | $y_3(t)$ |
| $t\ge t_4$ | fim | — | $0$ |

**Passo 4 — Teste de fronteira.** $y_1(t_2)\stackrel{?}{=}y_2(t_2)$, $y_2(t_3)\stackrel{?}{=}y_3(t_3)$. Salto sem impulso ⇒ revisar a integração.

**Passo 5 — Regras de conferência.** Suporte: $x$ em $[a,b]$, $h$ em $[c,d]$ ⇒ $y$ em $[a+c,\,b+d]$. Deslocamento: $x(t-t_1)*h(t-t_2)=y(t-t_1-t_2)$.

**Conclusão.** Escrever $y(t)$ por trechos (chaves) e esboçar.

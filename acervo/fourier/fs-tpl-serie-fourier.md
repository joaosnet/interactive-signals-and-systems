---
id: fs-tpl-serie-fourier
tipo: template
modulo: fourier
origem: "Caderno de Templates Formais - MA2.md, Template 5"
status: a-revisar
publico: sim
tags:
  - MA2
  - serie-de-fourier
  - parseval
  - template
---

# Template 5 — Séries de Fourier (trigonométrica e exponencial)

> [!note] Template de resolução
> Estrutura extraída do [[Caderno de Templates Formais - MA2]] (Template 5) e da [[Folha A4 - MA2]]. É um roteiro de escrita, não uma questão: não tem `resposta`. Status `a-revisar` porque foi montado a partir das correções do professor, não copiado de um gabarito dele.

## Roteiro

**Passo 1 — Parâmetros.** Período $T_0$ e $\omega_0=2\pi/T_0$.

**Passo 2 — Filtro de simetrias (justificar por escrito).**
- Par ($x(-t)=x(t)$): $b_n=0$; $a_0=\frac{2}{T_0}\int_0^{T_0/2}x\,dt$; $a_n=\frac{4}{T_0}\int_0^{T_0/2}x\cos(n\omega_0t)\,dt$.
- Ímpar ($x(-t)=-x(t)$): $a_0=a_n=0$; $b_n=\frac{4}{T_0}\int_0^{T_0/2}x\sin(n\omega_0t)\,dt$.
- Meia-onda ($x(t\pm T_0/2)=-x(t)$): só harmônicos ímpares.

**Passo 3 — Coeficientes.** Calcular $a_0$, $a_n$, $b_n$ (ou direto $D_n=\frac1{T_0}\int_{T_0}x(t)e^{-jn\omega_0t}dt$).

**Passo 4 — Forma compacta e exponencial.** $C_0=a_0$, $C_n=\sqrt{a_n^2+b_n^2}$, $\theta_n=-\arctan(b_n/a_n)$ (atenção ao quadrante: se $a_n<0$, somar $\pi$). $D_0=a_0$, $D_n=\tfrac12(a_n-jb_n)$, $|D_n|=C_n/2$.

**Passo 5 — Parseval.**
$$P=\frac1{T_0}\int_{T_0}|x|^2dt=a_0^2+\tfrac12\sum(a_n^2+b_n^2)=\sum_{n=-\infty}^{\infty}|D_n|^2$$

**Conclusão.** Escrever a série pedida (trigonométrica, compacta ou exponencial) com os coeficientes em forma fechada e, se pedido, os espectros e a potência.

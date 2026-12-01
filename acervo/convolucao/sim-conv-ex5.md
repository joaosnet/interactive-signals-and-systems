---
id: sim-conv-ex5
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"ex5\""
status: revisado
publico: sim
titulo: "Exemplo #5: Pulso [-1,1] e Rampa t/3"
simulador: "convolution/ex5"
x: "u(t+1)-u(t-1)"
h: "(t/3)*(u(t)-u(t-3))"
resposta_tex:
  - quando: "t < -1"
    y: "0"
  - quando: "-1 \\le t < 1"
    y: "\\frac{(t+1)^2}{6}"
  - quando: "1 \\le t < 2"
    y: "\\frac{2t}{3}"
  - quando: "2 \\le t \\le 4"
    y: "\\frac{9 - (t-1)^2}{6}"
  - quando: "t > 4"
    y: "0"
tags: [simulador, convolucao]
---

# Exemplo #5: Pulso [-1,1] e Rampa t/3

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < -1 \\
\frac{(t+1)^2}{6}, & -1 \le t < 1 \\
\frac{2t}{3}, & 1 \le t < 2 \\
\frac{9 - (t-1)^2}{6}, & 2 \le t \le 4 \\
0, & t > 4
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

---
id: sim-conv-ex7
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"ex7\""
status: revisado
publico: sim
titulo: "Exemplo #7: Pulso Dipolo e Rampa t/2"
simulador: "convolution/ex7"
x: "2*(u(t+1)-u(t)) - 2*(u(t)-u(t-1))"
h: "(t/2)*(u(t)-u(t-2))"
resposta_tex:
  - quando: "t < -1"
    y: "0"
  - quando: "-1 \\le t < 0"
    y: "\\frac{(t+1)^2}{2}"
  - quando: "0 \\le t < 1"
    y: "-\\frac{t^2}{2} + t + \\frac{1}{2}"
  - quando: "1 \\le t < 2"
    y: "-\\frac{t^2}{2} - t + \\frac{5}{2}"
  - quando: "2 \\le t \\le 3"
    y: "\\frac{(t-1)^2}{2} - 2"
  - quando: "t > 3"
    y: "0"
tags: [simulador, convolucao]
---

# Exemplo #7: Pulso Dipolo e Rampa t/2

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < -1 \\
\frac{(t+1)^2}{2}, & -1 \le t < 0 \\
-\frac{t^2}{2} + t + \frac{1}{2}, & 0 \le t < 1 \\
-\frac{t^2}{2} - t + \frac{5}{2}, & 1 \le t < 2 \\
\frac{(t-1)^2}{2} - 2, & 2 \le t \le 3 \\
0, & t > 3
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

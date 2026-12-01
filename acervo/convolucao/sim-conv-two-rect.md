---
id: sim-conv-two-rect
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"two_rect\""
status: revisado
publico: sim
titulo: "Dois Pulsos (Prova): Dois Pulsos [0, 2] → Triângulo"
simulador: "convolution/two_rect"
x: "u(t)-u(t-2)"
h: "u(t)-u(t-2)"
resposta_tex:
  - quando: "t < 0"
    y: "0"
  - quando: "0 \\le t < 2"
    y: "t"
  - quando: "2 \\le t \\le 4"
    y: "4 - t"
  - quando: "t > 4"
    y: "0"
tags: [simulador, convolucao]
---

# Dois Pulsos (Prova): Dois Pulsos [0, 2] → Triângulo

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < 0 \\
t, & 0 \le t < 2 \\
4 - t, & 2 \le t \le 4 \\
0, & t > 4
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

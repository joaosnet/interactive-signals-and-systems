---
id: sim-conv-ex1
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"ex1\""
status: revisado
publico: sim
titulo: "Exemplo #1 / #2: Exponencial e Degrau u(t)"
simulador: "convolution/ex1"
x: "e^(-t)*u(t)"
h: "u(t)"
resposta_tex:
  - quando: "t < 0"
    y: "0"
  - quando: "t \\ge 0"
    y: "1 - e^{-t}"
tags: [simulador, convolucao]
---

# Exemplo #1 / #2: Exponencial e Degrau u(t)

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < 0 \\
1 - e^{-t}, & t \ge 0
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

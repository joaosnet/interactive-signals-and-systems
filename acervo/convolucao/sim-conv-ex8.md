---
id: sim-conv-ex8
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"ex8\""
status: revisado
publico: sim
titulo: "Exemplo #8: Exponencial e Pulso [0, 3]"
simulador: "convolution/ex8"
x: "e^(-t)*u(t)"
h: "u(t)-u(t-3)"
resposta_tex:
  - quando: "t < 0"
    y: "0"
  - quando: "0 \\le t \\le 3"
    y: "1 - e^{-t}"
  - quando: "t > 3"
    y: "e^{-(t-3)} - e^{-t}"
tags: [simulador, convolucao]
---

# Exemplo #8: Exponencial e Pulso [0, 3]

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < 0 \\
1 - e^{-t}, & 0 \le t \le 3 \\
e^{-(t-3)} - e^{-t}, & t > 3
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

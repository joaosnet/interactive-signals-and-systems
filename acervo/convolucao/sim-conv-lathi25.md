---
id: sim-conv-lathi25
tipo: exemplo
modulo: convolucao
origem: "Simulador interativo, exemplo embutido \"lathi25\""
status: revisado
publico: sim
titulo: "Lathi Ex. 2.5: Duas Exponenciais Causais"
simulador: "convolution/lathi25"
x: "e^(-t)*u(t)"
h: "e^(-2*t)*u(t)"
resposta_tex:
  - quando: "t < 0"
    y: "0"
  - quando: "t \\ge 0"
    y: "e^{-t} - e^{-2t}"
tags: [simulador, convolucao]
---

# Lathi Ex. 2.5: Duas Exponenciais Causais

**Conclusão.**

$$
y(t)=\begin{cases}
0, & t < 0 \\
e^{-t} - e^{-2t}, & t \ge 0
\end{cases}
$$

[Abrir no simulador](https://joaosnet.github.io/interactive-signals-and-systems/#convolution)

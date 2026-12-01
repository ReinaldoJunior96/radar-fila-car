# 004. Cores por função e mapa interativo no Radar

> Substituída pela [ADR 005](005-mapa-em-tela-cheia.md).

**Situação:** aceita, 23/11/2026

## Contexto

Quem testou o Radar relatou dois problemas:

- **Cores pouco legíveis.** O mapa usava tons de verde parecidos com o fundo, e as áreas de maior prioridade não se destacavam.
- **Mapa travado.** O zoom pelo scroll estava desligado, a vista pulava de volta ao município a cada filtro, e o mapa era pequeno para manipular.

## Decisão

**Cor por função, validada por medição.** Cada cor responde a uma pergunta. As paletas passaram no validador de contraste e daltonismo (protanopia e deuteranopia) da skill de visualização de dados.

| Uso | Tipo | Cores |
|---|---|---|
| Prioridade sugerida (mapa, barra do topo, selo da lista) | Ordinal, um só matiz, do claro ao escuro | `#fb923c` 0–24 · `#f2601b` 25–49 · `#d4320f` 50–74 · `#8f1d0a` 75–100 |
| Aguardando / 5+ anos × demais / menos de 5 anos (gráficos) | Duas categorias | `#ea580c` × `#0d9488` |
| Imóvel buscado ou destacado | Destaque, fora da rampa | `#0284c7`, tracejado |

As cores ficam em tokens CSS (`--rd-p1` a `--rd-p4`, `--rd-dado`, `--rd-parado`, `--rd-destaque`) e em `PRIORIDADES`, no `radar.js`.

**Faixas baixas recuam.** Quase todos os imóveis caem em 0–49. Por isso:

- as faixas baixas usam opacidade de 0,32 e 0,55, com contorno fino;
- as faixas altas usam 0,85 e 0,95, com contorno escuro;
- o fundo do mapa fica em tons de cinza, com filtro CSS, sem trocar o provedor de mapa e sem mudar a CSP;
- assim, o que pede atenção salta à vista.

**Mapa fluido.**

- **Zoom e arraste:** zoom pelo scroll ligado, com passo de 0,25 e inércia no arraste.
- **Desenho:** renderizador canvas com margem, para não abrir buracos ao arrastar.
- **Vista ao filtrar:** o mapa só se reposiciona quando muda o município ou a área. Trocar um filtro mantém a vista do analista.
- **Hover:** um único tooltip e um único destaque por camada, em vez de um tooltip por polígono. Isso mantém leve o mapa com até 8 mil limites.
- **Tamanho:** a coluna do mapa ficou cerca de 35% mais larga, e ele ocupa 62% da altura no celular. O botão **Expandir** abre em tela cheia; Esc fecha.

## Consequências

- O analista identifica de imediato as áreas de prioridade alta, sem depender só da cor: a legenda mostra as faixas, e o tooltip traz o número da prioridade.
- Nenhuma mudança na API, no banco ou nas chamadas ao SICAR. A mudança é só na interface (`web/radar.js` e `web/radar.css`).
- Uma cor nova no Radar precisa passar pelo mesmo validador antes de entrar nos tokens.

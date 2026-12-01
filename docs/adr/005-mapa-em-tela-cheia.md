# ADR 005: mapa em tela cheia, com fundo branco ou satélite

Situação: aceita. Substitui a disposição e as cores da [ADR 004](004-cores-e-mapa.md).

## Contexto

Quem testou a demonstração pediu o mapa no centro da tela, uma base cartográfica clara para o trabalho diário (limites e densidade de atributos) e a opção de ver o satélite para vegetação e área urbanizada. A tela anterior dividia o espaço entre filtros, indicadores, gráficos e um mapa de um terço da largura.

## Decisão

- **O mapa ocupa a tela.** Busca, camadas, filtros, gráfico e ficha do imóvel flutuam sobre ele. No celular, camadas e gráfico viram folhas na base da tela e a navegação vai para baixo.
- **Dois fundos, trocados na própria busca.** O padrão é o mapa branco (OpenStreetMap dessaturado). O satélite é o Sentinel-2 cloudless 2024 da EOX. A escolha fica no navegador de cada pessoa.
- **A cor tem um trabalho por vez.** Sem indício ligado, os limites vão do claro ao escuro pelo tempo na fila ou pela prioridade. Com indício ligado e presente no recorte, os demais limites ficam neutros e só o indício recebe cor. Com filtro, a cor do tempo continua, o contorno escurece (até 1.500 imóveis) e o indício vira contorno. No satélite, os limites são contorno, com preenchimento leve quando há filtro.
- **O município aberto se destaca.** Contorno forte e entorno esmaecido. Fora da fila usa `#74877d` nos limites, porque o cinza claro se confundia com o fundo.
- **O gráfico é a legenda.** O cartão que mostra a distribuição leva as mesmas cores do mapa.
- **No estado, uma medida por município**, sobre a malha municipal do IBGE, servida do próprio site (`web/malhas/{código da UF}.json`). Estado sem malha volta aos círculos.

## Cores

Verificadas com o validador do método dataviz, que mede luminosidade, contraste e distância para visão normal e com daltonismo. As transparências do mapa não entram nesse cálculo.

| Uso | Cores | Resultado |
|---|---|---|
| Rampa ordinal sobre branco | `#dd8a3f #c9661f #a9450f #82300a #561a06` | passa; extremo claro a 2,70:1 |
| Indícios sobre branco | `#d0387f #8f7500 #1f6fd0` | passa |
| Indícios sobre escuro | `#e0559a #b59a00 #2f8fe0` | passa |

Cinco matizes reprovaram na distância entre pares. Por isso APP a recompor e unidade de conservação usam traço (tracejado e pontilhado) no lugar da cor.

## Consequências

- `/api/radar/mapa` passa a enviar `tempo` (0 a 4, nulo fora da fila) e `camadas` por imóvel. Ligar uma camada não consulta a API.
- "Dentro de outro CAR" não entra na camada de sobreposição: em Itapecuru Mirim são 3.644 imóveis, quase todos lotes em área maior. Continua disponível nos filtros.
- O satélite depende de um serviço externo sem garantia de disponibilidade e licenciado para uso não comercial, com atribuição visível. O enquadramento de um uso oficial por órgão de governo não foi confirmado com a EOX; trocar o serviço é trocar a constante `FUNDOS` em `radar.js` e o `img-src` no Nginx.
- A CSP libera imagens de `tiles.maps.eox.at`, e o cabeçalho `Permissions-Policy` libera a geolocalização para o próprio site. O botão "Minha posição" só centraliza o mapa: a posição não é enviada à API.
- O mapa municipal abre até 12.000 limites. Recortes por área exibem até 8.000. Quando o recorte ultrapassa o teto, o mapa prioriza os imóveis com maior pontuação e indica como refinar a consulta.

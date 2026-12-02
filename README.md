<img src="web/marca.svg" width="64" height="64" alt="Marca do CAR em Recorte: um lote rural com a varredura de um radar" />

# Radar da Fila do CAR

[![Testes](https://github.com/ReinaldoJunior96/radar-fila-car/actions/workflows/testes.yml/badge.svg)](https://github.com/ReinaldoJunior96/radar-fila-car/actions/workflows/testes.yml)
[![Licença Apache-2.0](https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-245244)](LICENSE)

Mostra onde a análise do Cadastro Ambiental Rural está parada e dá acesso granular aos dados públicos do CAR sem sobrecarregar o SICAR.

Protótipo do **CAR em Recorte** para o [Desafio 3 do InovaCAR](https://desafios.enap.gov.br/desafios/inova-car/): acesso granular aos dados do CAR com alta performance.

![Radar da Fila do CAR com os dados do Maranhão](docs/img/radar.jpg)

## O problema

Os dados do CAR são públicos, mas estão espalhados em mapas, downloads, serviços técnicos e painéis agregados. Os painéis públicos consultados não oferecem uma lista navegável de imóveis com tempo de espera e motivos.

No Maranhão, em 18/11/2026:

- **378.352** cadastros aguardavam análise, 90,2% da base.
- **173.513** tinham sido criados há 5 anos ou mais.
- **29.473** tinham sido criados há 10 anos ou mais.
- **23.551** tinham APP a recompor nas camadas públicas.

## O que o sistema faz

| Área | O que entrega |
|---|---|
| **Radar** | Etapas da análise, tempo desde a criação, linha do tempo, mapa em tela cheia com fundo branco ou satélite, limites coloridos pelo tempo na fila ou pela prioridade, camadas de indícios, busca por código do CAR, município ou coordenada, clique no mapa, filtro pela área do mapa, ranking de municípios, lista priorizada e download em CSV, Shapefile, GeoPackage, KML e GeoJSON |
| **QGIS** | O download geográfico traz `abrir_no_qgis.qgs`: o recorte abre no QGIS já com as camadas, as cores e o filtro aplicado na plataforma, sem instalar nada |
| **Crédito** | Verificação de até 1.000 códigos CAR com pontos de atenção por nível e CSV |
| **Perfis** | 25 perfis com regra, fonte e peso públicos, incluindo sobreposição entre CARs e fiscalização do IBAMA, além de prioridade sugerida de 0 a 100 |
| **Padrões** | Agrupamento K-Means exploratório, com qualidade e estabilidade informadas |
| **Assistente** | Conversa em português que lembra a pergunta anterior, mostra os filtros entendidos e explica termos, sem modelo generativo |
| **Conhecer** | Guias, glossário, dicionário de dados, metodologia, limites, biblioteca técnica, legislação e links oficiais |
| **Consulta** | Imóvel, lote de até 1.000 códigos, filtros, mapa e download em CSV, Shapefile, KML, GeoPackage e GeoJSON sob demanda |
| **Integração** | API documentada, versão incorporável e origem de dados substituível |

> Os dados do CAR são declaratórios. Perfis e prioridade organizam a triagem e **não indicam regularidade ou irregularidade ambiental**.

<table>
  <tr>
    <td width="50%"><img src="docs/img/municipio.jpg" alt="Itapecuru Mirim com os limites coloridos pelo tempo na fila" /><br /><sub>Município aberto: cada limite pintado pelo tempo na fila</sub></td>
    <td width="50%"><img src="docs/img/indicios.jpg" alt="Camadas de embargo do IBAMA, território quilombola e sobreposição entre CARs ligadas" /><br /><sub>Indícios para verificar, ligados por camada</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/imovel.jpg" alt="Detalhe de um imóvel com prioridade, área, tempo na fila e perfis" /><br /><sub>Imóvel: prioridade sugerida, perfis e downloads</sub></td>
    <td width="50%"><img src="docs/img/baixar.jpg" alt="Menu de download com CSV, Shapefile, GeoPackage, KML e GeoJSON" /><br /><sub>Download só do recorte filtrado</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/fila.jpg" alt="Lista de imóveis ordenada pela prioridade sugerida" /><br /><sub>Lista de trabalho com os perfis de cada imóvel</sub></td>
    <td width="50%"><img src="docs/img/qgis.jpg" alt="Recorte baixado aberto no QGIS com embargos e sobreposições em destaque" /><br /><sub>O mesmo recorte aberto no QGIS pelo arquivo .qgs</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/credito.jpg" alt="Verificação de códigos CAR para crédito rural" /><br /><sub>Crédito: até 1.000 códigos em milissegundos</sub></td>
    <td width="50%"><img src="docs/img/assistente.jpg" alt="Assistente respondendo uma pergunta em português" /><br /><sub>Assistente: mostra os filtros que entendeu</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/consulta.jpg" alt="Consulta por código, município, filtros e área desenhada" /><br /><sub>Consulta sob demanda aos serviços públicos</sub></td>
    <td width="50%"><img src="docs/img/conhecimento.jpg" alt="Central de conhecimento com guias rápidos" /><br /><sub>Conhecer: guias, glossário, dicionário e legislação</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/img/celular.jpg" width="260" alt="Radar no celular, com a barra de áreas embaixo" /><br /><sub>No celular, as áreas ficam na barra de baixo</sub></p>

## Como o SICAR é preservado

As telas leem um índice local, com atributos e limites simplificados. Só a rotina de sincronização consulta os serviços públicos, e com limites.

```text
Serviços públicos do SICAR ──(rotina com orçamento)──> índice local ──> Radar, Assistente, API e embed
            ▲                                                        │
            └────────(Consulta e cadastro completo, sob demanda e com cache)
```

| Ação | Origem | Chamadas ao SICAR |
|---|---|---|
| Abrir e filtrar o Radar, usar o Assistente e a Central | Índice local | Nenhuma |
| Abrir a Consulta ou o cadastro completo de um imóvel | Serviços públicos, com cache | Sob demanda |
| Verificar imóveis para crédito | Índice local | Nenhuma para estados indexados |
| Atualizar o índice | Rotina controlada | Até 600 chamadas e 300 MB por dia, por padrão |

A rotina faz uma chamada por vez, espera 10 segundos entre elas, roda das 20:00 às 00:30, retoma de onde parou e pausa se a fonte recusar o acesso. Ela ignora datas alteradas em massa quando o conteúdo do cadastro não mudou.

## Resultados medidos

Maranhão, em 18/11/2026, em ambiente local:

| Item | Resultado |
|---|---|
| Imóveis indexados | 419.401, igual ao total oficial no momento da carga |
| Conferência com o SICAR | 200 imóveis sorteados, nenhuma divergência |
| Carga completa | 509 chamadas e 53,8 MB em 1h52, com 10 s entre chamadas |
| Atualização diária | 2 chamadas e 27 KB |
| Leitura do Radar | 300 requisições e nenhuma chamada ao SICAR |
| Resposta mediana | Resumo em 2,4 ms, fila com perfis em 22,7 ms e assistente em 196,7 ms |
| Crédito | 1.000 códigos em 31 ms, nenhuma chamada ao SICAR |
| Índice espacial | Itapecuru Mirim: 4.967 limites em 1 chamada e 581 KB; área do mapa em 12 ms no banco |
| Índice | 424 MB, com os índices do banco |
| Agrupamento | 7 grupos, silhueta de 0,33 e estabilidade de 0,74 |

Para repetir a medição: `python3 benchmarks/medir_camada.py`.

## Como rodar

Requer Docker com Compose.

```sh
git clone https://github.com/ReinaldoJunior96/radar-fila-car.git
cd radar-fila-car
cp .env.example .env
docker compose up --build -d
```

Depois carregue o índice. Comece por um município para testar:

```sh
docker compose run --rm sync python -m app.sync_indice --uf MA --municipio "Itapecuru Mirim" --retificacoes
```

E então o estado inteiro, o que levou 1h52 no Maranhão:

```sh
docker compose run --rm sync python -m app.sync_indice --uf MA --carga --indicadores --retificacoes
```

- Aplicação: <http://localhost:8080>
- Documentação da API: <http://localhost:8000/docs>
- Versão incorporável: <http://localhost:8080/embed/radar>

Para manter o índice atualizado automaticamente:

```sh
docker compose --profile sync up -d sync
```

## API

| Rota | Uso |
|---|---|
| `GET /api/radar/resumo?uf=MA` | Indicadores da UF ou do município |
| `GET /api/radar/fila` | Imóveis por perfil, condição, situação, tipo, tempo, área, grupo, movimento recente e área do mapa |
| `GET /api/radar/fila/export?formato=csv\|shp\|gpkg\|kml\|geojson` | Recorte filtrado: CSV até 50.000 imóveis; formatos geográficos até 20.000, em .zip com LEIAME |
| `GET /api/radar/fila/export/previa` | Tamanho do recorte e quantos imóveis têm limite |
| `GET /api/radar/ponto?coordenada=` | Imóveis que contêm um ponto (decimal, graus-minutos-segundos ou UTM com `leste`, `norte`, `fuso`) |
| `GET /api/radar/imovel/{codigo}/limite` | Limite do imóvel no índice, em GeoJSON |
| `GET /api/imoveis/{codigo}/download?formato=&camadas=` | Limite e camadas ambientais do imóvel (APP, Reserva Legal, servidão e demais); `camadas=limite` baixa só o limite |
| `GET /api/radar/municipios` | Indicadores por município |
| `GET /api/radar/movimentos` | Linha do tempo por etapa e mudanças registradas por dia |
| `GET /api/radar/imovel/{codigo}` | Histórico de um imóvel no índice |
| `GET /api/radar/mapa` | Limites em GeoJSON por município ou área do mapa |
| `POST /api/credito/verificacao` | Até 1.000 códigos para crédito rural, também em `.csv` |
| `GET /api/radar/grupos` | Padrões encontrados pelo agrupamento |
| `GET /api/perfis` | Regras, fontes e pesos dos perfis |
| `GET /api/assistente?q=...` | Pergunta em português |
| `GET /api/conhecimento` | Conteúdo da central |
| `GET /api/sincronizacao/status` | Situação e custo da sincronização |
| `GET /api/imoveis/{codigo}` | Cadastro, limite e camadas de um imóvel |
| `POST /api/consultas/lote` | Até 1.000 códigos em JSON |
| `GET /api/search` | Busca com filtros e geometrias |
| `GET /api/cache/metricas` | Chamadas feitas e evitadas pelo cache |

Exemplo:

```sh
curl "http://localhost:8000/api/radar/fila?uf=MA&perfis=fila_5_anos,app_recompor&por_pagina=5"
```

## Fontes de dados

| Fonte oficial | Uso |
|---|---|
| [WFS do SICAR](https://geoserver.car.gov.br/geoserver/sicar/wfs?service=WFS&request=GetCapabilities) | Cadastro e limite dos imóveis |
| WFS da [Consulta Pública do CAR](https://consulta.car.gov.br/) | Camadas ambientais, indicadores de sobreposição e retificações |
| API da Consulta Pública | Estados, municípios e data da última carga |
| Dados abertos do IBAMA ([endereços](api/app/fontes_externas.py)) | Termos de embargo (polígonos) e autos de infração (pontos), atualizados uma vez por semana, sem colunas de nome, CPF ou CNPJ |

O projeto não automatiza o portal, não contorna captcha e não usa downloads protegidos.

## Estrutura

```text
api/app/
  fonte.py           contrato FonteCar e acesso controlado aos serviços públicos
  sync_indice.py     carga, atualização diária, conferência e recarga
  indice.py          tabelas, gravação, resumos e fotografias diárias
  classificacao.py   perfis e prioridade sugerida
  agrupamento.py     K-Means exploratório
  radar.py           consultas do Radar, linha do tempo e mapa
  credito.py         verificação para crédito rural
  assistente.py      interpretação das perguntas
  sicar.py           consulta sob demanda com cache
  fontes_externas.py embargos e autos do IBAMA, com revalidação por ETag
  geo/               exportação em Shapefile, GeoPackage, KML e GeoJSON, projeto do QGIS e leitura de coordenadas
  rotas_radar.py     rotas do Radar
  main.py            API FastAPI
api/tests/           testes sem rede
web/                 interface, marca, Radar, Consulta, Crédito, Assistente, Conhecer e versão incorporável
docs/                arquitetura, metodologia, operação e integração
benchmarks/          medição de desempenho e de chamadas
```

## Testes

```sh
docker compose run --rm --no-deps -v "$PWD/api/tests:/app/tests:ro" -e PYTHONPATH=/app api \
  python -m unittest discover -s tests -t .
```

Os 71 testes cobrem perfis, hash de mudanças, assistente e conversa, crédito, histórico, índice espacial, proteção contra bloqueio, orçamento, paginação, retomada, conferência de remoções, atualização em massa, exportação em cada formato, projeto do QGIS, leitura de coordenadas e o descarte de dados pessoais do IBAMA.

## E o Brasil inteiro?

A demonstração usa o Maranhão, mas nada no código é específico de um estado: índice, rotas e telas recebem a UF. Mantida a proporção medida no Maranhão, e supondo cerca de 7 milhões de cadastros no país (cerca de 17 vezes o Maranhão):

| Item | Maranhão, medido | Brasil, estimado |
|---|---|---|
| Índice, limites e cruzamentos | ~0,7 GB | ~12 GB |
| Memória do banco em uso | 485 MB | Servidor de 8 GB de RAM |
| Carga inicial pelos serviços públicos | 509 chamadas e 54 MB | ~12 mil chamadas e ~2 GB, cerca de 3 semanas dentro do orçamento diário |
| Atualização diária | 2 chamadas | ~2 chamadas por estado |

As telas consultam um estado ou município por vez, com índices no banco, e o mapa só desenha limites ao abrir um município, por isso o peso no navegador não cresce com o país. Para o Brasil, faltam uma visão nacional com totais calculados uma vez por dia e a malha de municípios do país. Com acesso interno à base do SICAR, a carga inicial deixa de depender dos serviços públicos. Esses números são estimativas, ainda não testadas.

## Limites conhecidos

- O Radar mostra a última sincronização, não o dado do instante.
- O tempo de fila é aproximado pela data de criação, pois os dados públicos não trazem a entrada em cada etapa.
- Os perfis e pesos precisam de revisão por especialistas.
- O histórico de mudanças começa na primeira atualização diária, pois o SICAR público não informa a data das análises. O índice medido cobre o Maranhão.
- A escala nacional deve usar acesso interno autorizado pelo MGI.
- A integração ao portal oficial depende de decisão do governo.

## Documentação

- [Arquitetura](docs/arquitetura.md)
- [Metodologia](docs/metodologia.md)
- [Operação](docs/operacao.md)
- [Integração com o portal do CAR](docs/integracao-mgi.md)
- [Conformidade: LGPD, e-PING, segurança e acessibilidade](docs/conformidade.md)
- [Como cada item do Desafio 3 é atendido](docs/desafio3.md)
- [Como contribuir](CONTRIBUTING.md)
- [Segurança](SECURITY.md)

## Licença

Código aberto sob a [Apache-2.0](LICENSE). O [NOTICE](NOTICE) identifica o projeto e lista os componentes e as fontes de dados de terceiros, com as condições de cada um.

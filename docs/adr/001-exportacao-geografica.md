# 001. Exportação geográfica com GDAL e registro de formatos

**Situação:** aceita, 23/11/2026

## Contexto

Quem analisa imóvel precisa abrir o recorte filtrado no QGIS, no ArcGIS ou no Google Earth, em Shapefile, GeoPackage, KML e GeoJSON. Escrever cada formato à mão (cabeçalhos do DBF, projeção, KML) seria código frágil e difícil de manter.

## Decisão

- As fontes produzem **camadas** (nome e feições GeoJSON). O pacote `api/app/geo` apenas converte, sem saber de onde os dados vieram.
- A conversão usa o **GDAL** (`ogr2ogr`), que já estava na imagem da API. O GeoJSON é escrito direto. Os demais formatos passam por um GeoPackage intermediário, o que dá um único caminho para arquivos com várias camadas.
- Cada formato é **uma entrada** em `geo/formatos.py`, com driver e opções. Um formato novo não mexe nas rotas nem nas fontes.
- Os nomes de campo têm no máximo 10 caracteres (`geo/esquema.py`) e são os mesmos em todos os formatos.
- Todo arquivo vem em `.zip` com um `LEIAME.txt`: fonte, data dos dados, filtros, dicionário de campos e aviso de precisão.
- **Limites explícitos:**
  - até 20 mil imóveis por download geográfico;
  - 2 conversões simultâneas, com 429 para as excedentes;
  - 60 s por conversão;
  - pasta temporária apagada depois do envio.
  - As respostas saem com `Cache-Control: no-store`, para não ocupar o cache do Nginx.

## Consequências

- O recorte filtrado sai do índice local, **sem chamadas ao SICAR**. Itapecuru Mirim (4.967 imóveis) gera qualquer formato em menos de 1 s.
- **KML:** usamos o driver `KML` clássico. O `LIBKML` passou de 90 s para os mesmos 5 mil polígonos.
- **Precisão:** os limites do índice são simplificados em cerca de 2 m. Servem para triagem, não para medição oficial, e o LEIAME diz isso. O download por imóvel usa a geometria original da Consulta Pública.

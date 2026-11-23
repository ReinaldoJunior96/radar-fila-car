# 002. Fontes externas atrás de uma porta, com revalidação

**Situação:** aceita, 23/11/2026

## Contexto

Os testes com especialistas pediram cruzar os imóveis com embargos e autuações do IBAMA. São fontes diferentes do SICAR:

- **Embargos:** um CSV diário de cerca de 215 MB.
- **Autos de infração:** um serviço ArcGIS paginado.

Elas têm protocolo, ritmo de atualização e falhas próprios.

## Decisão

- **Porta e adaptadores.** `fontes_externas.py` define a porta `FonteExterna` (`versao`, `ler`), no mesmo desenho de `FonteCar`. `IbamaEmbargos` e `IbamaAutos` escondem o protocolo de cada origem.
- **Revalidação barata antes de baixar:**
  - nos embargos, o `ETag` do arquivo;
  - nos autos, o total e o maior sequencial, numa consulta de estatística.
  - Se a versão não mudou, a rotina não baixa de novo.
- **Leitura em fluxo**, linha a linha, filtrando a UF. O arquivo inteiro nunca fica em memória.
- **Contabilidade:** a execução é registrada em `sync_execucao` com chamadas, bytes e motivos de descarte. O orçamento de volume é separado do SICAR.
- **Falha isolada:** uma falha do IBAMA não pausa a sincronização do SICAR, e vice-versa.
- **Cruzamento espacial no banco** (`indice.calcular_ibama`), na mesma etapa que reclassifica os imóveis. Perfis que medem o mesmo fato por fontes diferentes não somam peso duas vezes (`classificacao.SUBSTITUI`).

## Consequências

- **Custo medido no Maranhão:** 57 s e 220 MB por semana, gerando 694 embargos com polígono e 6.798 autos com ponto. Nos municípios com limites, 492 imóveis cruzam com embargo e 299 com auto.
- **Fonte nova:** basta outro adaptador, por exemplo licenciamento estadual ou servidão ambiental, quando forem publicados.

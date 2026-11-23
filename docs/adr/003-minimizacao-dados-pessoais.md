# 003. Minimização dos dados pessoais das bases do IBAMA

**Situação:** aceita, 23/11/2026

## Contexto

Os arquivos abertos do IBAMA trazem nome, CPF ou CNPJ do autuado e do embargado, além de descrições em texto livre que podem citar pessoas. O Radar só precisa saber onde e quando houve embargo ou autuação.

## Decisão

- **Lista fechada de campos.** Os adaptadores devolvem só os campos de `CAMPOS_EMBARGO` e `CAMPOS_AUTO`. Nome, CPF, CNPJ e textos livres são descartados **na leitura** e nunca chegam ao banco.
- **Testes de garantia:** um teste confirma que nenhuma coluna de identificação existe nas tabelas, e outro que valores pessoais da entrada não aparecem na saída.
- **Linguagem da tela:** um auto de infração dentro do limite marca o **local** da autuação e **não identifica o autuado**.

## Consequências

- O cruzamento serve para triagem e não permite saber quem foi autuado. Quem precisar disso consulta o IBAMA, com a base legal adequada.
- Na integração com o governo, o vínculo entre pessoa e imóvel deve ficar dentro do órgão, como pela API Conecta SICAR CPF/CNPJ. Não deve ficar na camada pública. Ver [integração](../integracao-mgi.md).

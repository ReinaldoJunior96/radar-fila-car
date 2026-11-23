"""Atributos exportados e o LEIAME que acompanha cada arquivo.

Os nomes têm no máximo 10 caracteres para caberem no Shapefile sem truncamento, e são os
mesmos em todos os formatos: quem troca de formato não precisa remapear campos.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


@dataclass(frozen=True)
class Campo:
    nome: str
    descricao: str
    valor: Callable[[dict[str, Any]], Any]


CAMPOS_IMOVEL: tuple[Campo, ...] = (
    Campo("cod_car", "Código do imóvel no CAR", lambda i: i["codigo_car"]),
    Campo("municipio", "Município", lambda i: i["municipio"]),
    Campo("ibge", "Código IBGE do município", lambda i: i["ibge"]),
    Campo("uf", "Unidade federativa", lambda i: i["uf"]),
    Campo("situacao", "Situação do cadastro: AT, PE, SU ou CA", lambda i: i["situacao"]),
    Campo("tipo", "Tipo: IRU, AST ou PCT", lambda i: i["tipo"]),
    Campo("condicao", "Condição informada pelo SICAR", lambda i: i["condicao"]),
    Campo("etapa", "Etapa da análise, agrupada", lambda i: i["condicao_grupo"]),
    Campo("area_ha", "Área declarada, em hectares", lambda i: i["area_ha"]),
    Campo("mod_fisc", "Módulos fiscais", lambda i: i["modulos_fiscais"]),
    Campo("criado_em", "Data de inscrição no SICAR", lambda i: i["data_criacao"]),
    Campo("atualiz_em", "Data da última atualização no SICAR", lambda i: i["data_atualizacao"]),
    Campo("anos_fila", "Anos desde a inscrição", lambda i: i["anos_desde_criacao"]),
    Campo("retific", "Número de retificações", lambda i: i["retificacoes"]),
    Campo("prioridad", "Prioridade sugerida, de 0 a 100", lambda i: i["prioridade_sugerida"]),
    Campo("perfis", "Códigos dos perfis, separados por vírgula (ver Sobre os dados)",
          lambda i: ",".join(perfil["codigo"] for perfil in i["perfis"])),
)

FONTE = "Índice local do Radar da Fila do CAR, montado com dados públicos do SICAR"
AVISO_PRECISAO = (
    "Os limites foram simplificados com tolerância de cerca de 2 metros para o índice espacial. "
    "Servem para triagem e mapas; não servem para medição oficial nem substituem o SICAR."
)
AVISO_USO = (
    "Perfis e prioridade organizam a triagem. Não indicam que um imóvel está regular ou irregular."
)


def propriedades(item: dict[str, Any]) -> dict[str, Any]:
    return {campo.nome: campo.valor(item) for campo in CAMPOS_IMOVEL}


def leiame(
    titulo: str,
    camadas: dict[str, int],
    *,
    filtros: dict[str, Any] | None = None,
    fonte: str = FONTE,
    dados_ate: str | None = None,
    sem_limite: int = 0,
    campos: tuple[Campo, ...] = CAMPOS_IMOVEL,
    avisos: tuple[str, ...] = (AVISO_PRECISAO, AVISO_USO),
) -> str:
    linhas = [
        titulo,
        "=" * len(titulo),
        "",
        f"Gerado em: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        f"Fonte: {fonte}",
    ]
    if dados_ate:
        linhas.append(f"Dados do SICAR até: {dados_ate}")
    linhas.append("Sistema de referência: SIRGAS 2000 (EPSG:4674); KML em WGS 84, como o formato exige.")
    if filtros:
        linhas += ["", "Filtros aplicados:"]
        linhas += [f"  {chave}: {valor}" for chave, valor in filtros.items() if valor not in (None, "", [], False)]
    linhas += ["", "Camadas:"]
    linhas += [f"  {nome}: {total} feições" for nome, total in camadas.items()]
    if sem_limite:
        linhas += ["", f"{sem_limite} imóveis do recorte ficaram de fora porque o limite deles ainda não está no índice espacial."]
    if campos:
        largura = max(len(campo.nome) for campo in campos)
        linhas += ["", "Campos:"]
        linhas += [f"  {campo.nome.ljust(largura)}  {campo.descricao}" for campo in campos]
    linhas += ["", "Avisos:"]
    linhas += [f"  - {aviso}" for aviso in avisos]
    linhas += ["", "Dados públicos. Cite a fonte ao reutilizar.", ""]
    return "\n".join(linhas)

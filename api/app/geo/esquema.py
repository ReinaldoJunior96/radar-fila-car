"""Atributos exportados e o LEIAME que acompanha cada arquivo.

Os nomes têm no máximo 10 caracteres para caberem no Shapefile sem truncamento, e são os
mesmos em todos os formatos: quem troca de formato não precisa remapear campos.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any


@dataclass(frozen=True)
class Campo:
    nome: str
    descricao: str
    valor: Callable[[dict[str, Any]], Any]


def _anos(criado_em: str | None) -> float | None:
    """Truncado, nunca arredondado: 4,96 anos não pode virar 5 e entrar num filtro de 5 anos ou mais."""
    if not criado_em:
        return None
    return max(int((date.today() - date.fromisoformat(criado_em)).days / 365.25 * 100), 0) / 100


def _indicio(nome: str, descricao: str, perfil: str) -> Campo:
    """Uma coluna por indício, para filtrar e colorir no SIG sem procurar texto dentro de "perfis".

    Vazio em vez de "não": a ausência pode ser falta de verificação, e não um resultado negativo.
    """
    return Campo(nome, f"{descricao}: sim, ou vazio quando não encontrado ou não verificado",
                 lambda i: "sim" if any(p["codigo"] == perfil for p in i["perfis"]) else None)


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
    Campo("anos_fila", "Anos desde a inscrição", lambda i: _anos(i["data_criacao"])),
    Campo("retific", "Número de retificações", lambda i: i["retificacoes"]),
    Campo("prioridad", "Prioridade sugerida, de 0 a 100", lambda i: i["prioridade_sugerida"]),
    Campo("perfis", "Códigos dos perfis, separados por vírgula (ver Sobre os dados)",
          lambda i: ",".join(perfil["codigo"] for perfil in i["perfis"])),
    Campo("grupo", "Padrão encontrado (K-Means), número", lambda i: i["grupo"]),
    Campo("padrao", "Padrão encontrado (K-Means), nome", lambda i: i.get("padrao")),
    Campo("dt_analise", "Última conclusão de análise detectada", lambda i: i.get("analisado_em")),
    Campo("dt_mudou", "Última mudança de etapa ou de situação detectada", lambda i: i.get("mudou_em")),
    _indicio("emb_ibama", "Embargo do IBAMA no limite", "embargo_ibama"),
    _indicio("auto_ibama", "Auto de infração do IBAMA no limite", "auto_ibama"),
    _indicio("area_embar", "Sobreposição com área embargada, segundo o SICAR", "sobre_embargo"),
    _indicio("quilombo", "Sobreposição com território quilombola", "sobre_quilombo"),
    _indicio("indigena", "Sobreposição com terra indígena", "sobre_indigena"),
    _indicio("uc", "Sobreposição com unidade de conservação", "sobre_uc"),
    _indicio("uniao", "Sobreposição com terras da União", "sobre_uniao"),
    _indicio("app_recomp", "APP a recompor", "app_recompor"),
    _indicio("cobre_cars", "Cobre outros cadastros", "car_cobre_outros"),
    _indicio("mesma_area", "Mesma área de outro CAR", "car_duplicado"),
    _indicio("dentro_car", "Dentro de outro CAR", "car_dentro_de_outro"),
)

# Campos da Consulta, que lê o WFS ao vivo: só o que o SICAR publica, sem prioridade nem perfis.
CAMPOS_CONSULTA: tuple[Campo, ...] = (
    Campo("cod_car", "Código do imóvel no CAR", lambda p: p.get("cod_imovel")),
    Campo("municipio", "Município", lambda p: p.get("municipio")),
    Campo("uf", "Unidade federativa", lambda p: p.get("cod_estado")),
    Campo("situacao", "Situação do cadastro: AT, PE, SU ou CA", lambda p: p.get("ind_status")),
    Campo("tipo", "Tipo: IRU, AST ou PCT", lambda p: p.get("ind_tipo")),
    Campo("condicao", "Condição informada pelo SICAR", lambda p: p.get("des_condic")),
    Campo("area_ha", "Área declarada, em hectares", lambda p: p.get("num_area")),
    Campo("mod_fisc", "Módulos fiscais", lambda p: p.get("mod_fiscal")),
    Campo("criado_em", "Data de inscrição no SICAR", lambda p: p.get("data_criacao")),
    Campo("atualiz_em", "Data da última atualização no SICAR", lambda p: p.get("data_atualizacao")),
)

COMO_ABRIR = (
    "Descompacte o .zip e abra o arquivo abrir_no_qgis.qgs (Projeto > Abrir). Mantenha todos os arquivos na mesma pasta.",
    "Não precisa instalar nada. O arquivo traz só os imóveis do filtro escolhido na aplicação. No painel Camadas, ligue um",
    "indício e, dentro dele, marque ou desmarque o tempo na fila e a etapa. O número ao lado conta os imóveis.",
    "Para outra combinação, filtre na aplicação e baixe de novo, ou use o botão direito na camada, Filtrar.",
    "O KML não traz projeto: arraste o arquivo para a janela ou use Camada > Adicionar Camada > Adicionar Camada Vetorial.",
    "Os dados de cada imóvel ficam na tabela: clique na camada e tecle F6, ou use a ferramenta Identificar e clique no polígono.",
)
SEM_LIMITE_NO_INDICE = "o limite deles não está no índice espacial (ainda não carregado ou com coordenadas fora do Brasil)"
SEM_LIMITE_VALIDO = "o SICAR publica o limite deles vazio ou com coordenadas fora do Brasil"
FONTE = "Índice local do Radar da Fila do CAR, montado com dados públicos do SICAR"
AVISO_PRECISAO = (
    "Os limites foram simplificados com tolerância de cerca de 2 metros para o índice espacial. "
    "Servem para triagem e mapas; não servem para medição oficial nem substituem o SICAR."
)
AVISO_USO = (
    "Perfis e prioridade organizam a triagem. Não indicam que um imóvel está regular ou irregular."
)


def propriedades_consulta(wfs: dict[str, Any]) -> dict[str, Any]:
    return {campo.nome: campo.valor(wfs) for campo in CAMPOS_CONSULTA}


def ficha(item: dict[str, Any]) -> dict[str, Any]:
    """Resumo legível de um imóvel para o LEIAME."""
    return {
        "Município": f"{item['municipio']}, {item['uf']}", "Situação": item["situacao_rotulo"], "Condição": item["condicao"],
        "Área declarada (ha)": item["area_ha"], "Inscrito em": item["data_criacao"], "Anos desde a inscrição": item["anos_desde_criacao"],
        "Prioridade sugerida": item["prioridade_sugerida"], "Perfis": "; ".join(p["rotulo"] for p in item["perfis"]),
    }


def propriedades(item: dict[str, Any]) -> dict[str, Any]:
    return {campo.nome: campo.valor(item) for campo in CAMPOS_IMOVEL}


def leiame(
    titulo: str,
    camadas: dict[str, int],
    *,
    filtros: dict[str, Any] | None = None,
    fonte: str = FONTE,
    dados_ate: str | None = None,
    imovel: dict[str, Any] | None = None,
    sem_limite: int = 0,
    motivo_sem_limite: str = SEM_LIMITE_NO_INDICE,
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
    if imovel:
        linhas += ["", "Imóvel:"]
        linhas += [f"  {chave}: {valor}" for chave, valor in imovel.items() if valor not in (None, "")]
    if filtros:
        linhas += ["", "Filtros aplicados:"]
        linhas += [f"  {chave}: {valor}" for chave, valor in filtros.items() if valor not in (None, "", [], False)]
    linhas += ["", "Camadas:"]
    linhas += [f"  {nome}: {total} feições" for nome, total in camadas.items()]
    if sem_limite:
        linhas += ["", f"{sem_limite} imóveis do recorte ficaram de fora porque {motivo_sem_limite}."]
    if campos:
        largura = max(len(campo.nome) for campo in campos)
        linhas += ["", "Campos:"]
        linhas += [f"  {campo.nome.ljust(largura)}  {campo.descricao}" for campo in campos]
    linhas += ["", "Como abrir no QGIS:"]
    linhas += [f"  {linha}" for linha in COMO_ABRIR]
    linhas += ["", "Avisos:"]
    linhas += [f"  - {aviso}" for aviso in avisos]
    linhas += ["", "Dados públicos. Cite a fonte ao reutilizar.", ""]
    return "\n".join(linhas)

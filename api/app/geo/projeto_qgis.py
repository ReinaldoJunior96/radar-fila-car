"""Projeto do QGIS (.qgs) que acompanha o download: os filtros do Radar viram camadas e caixas de seleção.

O .qgs é XML. Cada camada aponta para o mesmo arquivo de dados, por caminho relativo, com um filtro próprio.
"""
from __future__ import annotations

import math
import uuid
import xml.etree.ElementTree as ET
from collections.abc import Callable
from typing import Any

from .esquema import CAMPOS_CONSULTA, CAMPOS_IMOVEL
from .formatos import Formato

NOME = "abrir_no_qgis.qgs"
FORMATOS_COM_PROJETO = {"shp", "gpkg", "geojson"}
RAMPA = ("#dd8a3f", "#c9661f", "#a9450f", "#82300a", "#561a06")
NEUTRO = "#b3bcb6"
# Só o código EPSG não basta: sem o WKT, o QGIS pode abrir o projeto sem sistema de coordenadas.
PROJ_3857 = "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs"
WKT_3857 = (
    'PROJCRS["WGS 84 / Pseudo-Mercator",BASEGEOGCRS["WGS 84",DATUM["World Geodetic System 1984",'
    'ELLIPSOID["WGS 84",6378137,298.257223563,LENGTHUNIT["metre",1]]],PRIMEM["Greenwich",0,ANGLEUNIT["degree",0.0174532925199433]],'
    'ID["EPSG",4326]],CONVERSION["Popular Visualisation Pseudo-Mercator",METHOD["Popular Visualisation Pseudo Mercator",ID["EPSG",1024]],'
    'PARAMETER["Latitude of natural origin",0,ANGLEUNIT["degree",0.0174532925199433],ID["EPSG",8801]],'
    'PARAMETER["Longitude of natural origin",0,ANGLEUNIT["degree",0.0174532925199433],ID["EPSG",8802]],'
    'PARAMETER["False easting",0,LENGTHUNIT["metre",1],ID["EPSG",8806]],PARAMETER["False northing",0,LENGTHUNIT["metre",1],ID["EPSG",8807]]],'
    'CS[Cartesian,2],AXIS["easting (X)",east,ORDER[1],LENGTHUNIT["metre",1]],AXIS["northing (Y)",north,ORDER[2],LENGTHUNIT["metre",1]],ID["EPSG",3857]]'
)
WKT_4674 = (
    'GEOGCRS["SIRGAS 2000",DATUM["Sistema de Referencia Geocentrico para las AmericaS 2000",ELLIPSOID["GRS 1980",6378137,298.257222101,'
    'LENGTHUNIT["metre",1]]],PRIMEM["Greenwich",0,ANGLEUNIT["degree",0.0174532925199433]],CS[ellipsoidal,2],'
    'AXIS["geodetic latitude (Lat)",north,ORDER[1],ANGLEUNIT["degree",0.0174532925199433]],'
    'AXIS["geodetic longitude (Lon)",east,ORDER[2],ANGLEUNIT["degree",0.0174532925199433]],ID["EPSG",4674]]'
)
DEFINICOES = {3857: (WKT_3857, PROJ_3857), 4674: (WKT_4674, "+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs")}

# (nome da coluna, perfil, rótulo, cor). As cores dos três primeiros são as do mapa da aplicação (ADR 005).
INDICIOS = (
    ("emb_ibama", "embargo_ibama", "Embargo do IBAMA", "#d0387f"),
    ("quilombo", "sobre_quilombo", "Território quilombola", "#8f7500"),
    ("cobre_cars", "car_cobre_outros", "Cobre outros cadastros", "#1f6fd0"),
    ("mesma_area", "car_duplicado", "Mesma área de outro CAR", "#1f6fd0"),
    ("dentro_car", "car_dentro_de_outro", "Dentro de outro CAR", "#6aa5e8"),
    ("indigena", "sobre_indigena", "Terra indígena", "#7a3fb0"),
    ("area_embar", "sobre_embargo", "Área embargada (SICAR)", "#a02560"),
    ("auto_ibama", "auto_ibama", "Auto de infração do IBAMA", "#e0559a"),
    ("uc", "sobre_uc", "Unidade de conservação", "#2c7a4b"),
    ("uniao", "sobre_uniao", "Terras da União", "#5d6b63"),
    ("app_recomp", "app_recompor", "APP a recompor", "#0f8f8f"),
)

Regra = tuple[str, str, str, Callable[[dict[str, Any]], bool]]


def _campo(nome: str, valor: str) -> Callable[[dict[str, Any]], bool]:
    return lambda p: p.get(nome) == valor


def _faixa(nome: str, minimo: float, maximo: float | None) -> Callable[[dict[str, Any]], bool]:
    return lambda p: p.get(nome) is not None and p[nome] >= minimo and (maximo is None or p[nome] < maximo)


def _sql_faixa(nome: str, minimo: float, maximo: float | None) -> str:
    return f'"{nome}" >= {minimo}' + (f' AND "{nome}" < {maximo}' if maximo is not None else "")


def _temas() -> dict[str, list[Regra]]:
    tempo: list[Regra] = []
    for (a, b, rotulo), cor in zip(((0, 1, "Menos de 1 ano"), (1, 3, "1 a 3 anos"), (3, 5, "3 a 5 anos"), (5, 10, "5 a 10 anos"), (10, None, "10 anos ou mais")), RAMPA):
        faixa = _faixa("anos_fila", a, b)
        tempo.append((rotulo, f"\"etapa\" = 'aguardando_analise' AND {_sql_faixa('anos_fila', a, b)}", cor,
                      lambda p, faixa=faixa: p.get("etapa") == "aguardando_analise" and faixa(p)))
    tempo.append(("Fora da fila de análise", "\"etapa\" <> 'aguardando_analise' OR \"etapa\" IS NULL OR \"anos_fila\" IS NULL", NEUTRO,
                  lambda p: p.get("etapa") != "aguardando_analise" or p.get("anos_fila") is None))
    prioridade = [(rotulo, _sql_faixa("prioridad", a, b), cor, _faixa("prioridad", a, b)) for a, b, rotulo, cor in
                  ((0, 25, "0 a 24", RAMPA[0]), (25, 50, "25 a 49", RAMPA[1]), (50, 75, "50 a 74", RAMPA[2]), (75, None, "75 a 100", RAMPA[4]))]
    tamanho = [(rotulo, _sql_faixa("area_ha", a, b), cor, _faixa("area_ha", a, b)) for a, b, rotulo, cor in
               ((0, 50, "Até 50 ha", RAMPA[0]), (50, 500, "50 a 500 ha", RAMPA[2]), (500, None, "500 ha ou mais", RAMPA[4]))]
    iguais = lambda campo, opcoes: [(rotulo, f"\"{campo}\" = '{valor}'", cor, _campo(campo, valor)) for valor, rotulo, cor in opcoes]
    return {
        "Tempo na fila": tempo,
        "Prioridade sugerida": prioridade,
        "Etapa da análise": iguais("etapa", (
            ("aguardando_analise", "Aguardando análise", "#c9661f"), ("em_analise", "Em análise", "#8f7500"),
            ("analisado_notificacao", "Aguardando resposta do produtor", "#1f6fd0"), ("analisado_regularizacao", "Aguardando regularização", "#7a3fb0"),
            ("analisado_conforme", "Em conformidade", "#2c7a4b"), ("cancelado", "Cancelado", NEUTRO))),
        "Situação do cadastro": iguais("situacao", (("AT", "Ativo", "#2c7a4b"), ("PE", "Pendente", "#c9661f"), ("SU", "Suspenso", "#d0387f"), ("CA", "Cancelado", NEUTRO))),
        "Tipo de imóvel": iguais("tipo", (("IRU", "Imóvel rural", "#c9661f"), ("AST", "Assentamento", "#1f6fd0"), ("PCT", "Povos e comunidades tradicionais", "#8f7500"))),
        "Tamanho": tamanho,
    }


def _cruzadas(itens: list[dict[str, Any]], temas: dict[str, list[Regra]]) -> list[tuple[Regra, list[Regra]]]:
    """Tempo na fila e, dentro de cada faixa, a etapa: duas caixas que se combinam com o indício da camada."""
    saida = []
    for tempo in temas["Tempo na fila"]:
        dentro = [p for p in itens if tempo[3](p)]
        etapas = [e for e in temas["Etapa da análise"] if any(e[3](p) for p in dentro)]
        if dentro:
            saida.append((tempo, etapas if len(etapas) > 1 else []))
    return saida


def _rgba(cor: str, alfa: int = 255) -> str:
    return ",".join(str(int(cor[i:i + 2], 16)) for i in (1, 3, 5)) + f",{alfa}"


def _simbolo(pai: ET.Element, nome: str, cor: str, *, contorno: str = "#ffffff", largura: float = 0.1, alfa: int = 235) -> None:
    simbolo = ET.SubElement(pai, "symbol", type="fill", name=nome, alpha="1", clip_to_extent="1", force_rhr="0")
    camada = ET.SubElement(simbolo, "layer", {"class": "SimpleFill", "enabled": "1", "locked": "0", "pass": "0"})
    opcoes = ET.SubElement(camada, "Option", type="Map")
    for chave, valor in (("color", _rgba(cor, alfa)), ("style", "solid"), ("outline_color", _rgba(contorno)), ("outline_style", "solid"),
                         ("outline_width", str(largura)), ("outline_width_unit", "MM"), ("joinstyle", "round")):
        ET.SubElement(opcoes, "Option", name=chave, type="QString", value=valor)


def _renderizador(camada: ET.Element, regras: list[Any] | None, cor: str) -> None:
    if regras is None:
        unico = ET.SubElement(camada, "renderer-v2", type="singleSymbol", symbollevels="0", forceraster="0", enableorderby="0")
        _simbolo(ET.SubElement(unico, "symbols"), "0", cor, contorno=cor, largura=0.5, alfa=95)
        return
    render = ET.SubElement(camada, "renderer-v2", type="RuleRenderer", symbollevels="0", forceraster="0", enableorderby="0")
    raiz = ET.SubElement(render, "rules", key=f"{{{uuid.uuid4()}}}")
    simbolos = ET.SubElement(render, "symbols")
    n = 0

    def incluir(pai: ET.Element, regra: Regra, cor_regra: str, filhas: list[Regra], contorno: dict[str, Any]) -> None:
        nonlocal n
        atributos = {"filter": regra[1], "label": regra[0], "key": f"{{{uuid.uuid4()}}}"}
        if not filhas:
            atributos["symbol"] = str(n)
            _simbolo(simbolos, str(n), cor_regra, **contorno)
            n += 1
        no = ET.SubElement(pai, "rule", atributos)
        for filha in filhas:
            incluir(no, filha, cor_regra, [], contorno)

    for item in regras:
        cruzada = isinstance(item[0], tuple)
        regra, filhas = item if cruzada else (item, [])
        incluir(raiz, regra, regra[2], filhas, {"contorno": cor, "largura": 0.5} if cruzada else {})


def _src(pai: ET.Element, epsg: int) -> None:
    ref = ET.SubElement(pai, "spatialrefsys", nativeFormat="Wkt")
    wkt, proj = DEFINICOES[epsg]
    ET.SubElement(ref, "wkt").text = wkt
    ET.SubElement(ref, "proj4").text = proj
    ET.SubElement(ref, "authid").text = f"EPSG:{epsg}"


def _extensao(camadas: dict[str, list[dict[str, Any]]]) -> tuple[float, float, float, float]:
    xs: list[float] = []
    ys: list[float] = []

    def percorrer(coordenadas: Any) -> None:
        if coordenadas and isinstance(coordenadas[0], (int, float)):
            xs.append(coordenadas[0])
            ys.append(coordenadas[1])
        else:
            for parte in coordenadas:
                percorrer(parte)

    for itens in camadas.values():
        for feicao in itens:
            geometria = feicao["geometry"]
            for parte in [geometria] if "coordinates" in geometria else geometria.get("geometries", []):
                percorrer(parte["coordinates"])
    mercator = lambda lat: 6378137 * math.log(math.tan(math.pi / 4 + math.radians(max(min(lat, 85), -85)) / 2))
    folga = max(max(xs) - min(xs), max(ys) - min(ys)) * 0.05
    return (6378137 * math.radians(min(xs) - folga), mercator(min(ys) - folga), 6378137 * math.radians(max(xs) + folga), mercator(max(ys) + folga))


def gerar(camadas: dict[str, list[dict[str, Any]]], formato: Formato, nome_base: str, titulo: str, ligados: set[str] = frozenset(), resumo: str = "") -> str:
    """XML do projeto. "ligados" são os perfis que já abrem visíveis; "resumo", os filtros aplicados na aplicação."""
    projeto = ET.Element("qgis", projectname=titulo, version="3.34.0-Prizren")
    ET.SubElement(projeto, "title").text = titulo
    _src(ET.SubElement(projeto, "projectCrs"), 3857)
    arvore = ET.SubElement(projeto, "layer-tree-group")
    tela = ET.SubElement(projeto, "mapcanvas", name="theMapCanvas", annotationsVisible="1")
    ET.SubElement(tela, "units").text = "meters"
    extensao = ET.SubElement(tela, "extent")
    for chave, valor in zip(("xmin", "ymin", "xmax", "ymax"), _extensao(camadas)):
        ET.SubElement(extensao, chave).text = repr(valor)
    _src(ET.SubElement(tela, "destinationsrs"), 3857)
    definicoes = ET.SubElement(projeto, "projectlayers")
    rotulos = {campo.nome: campo.descricao.split(":")[0].split(",")[0] for campo in (*CAMPOS_CONSULTA, *CAMPOS_IMOVEL)}

    def grupo(nome: str) -> ET.Element:
        return ET.SubElement(arvore, "layer-tree-group", name=nome, checked="Qt::Checked", expanded="1")

    def vetor(pai: ET.Element, camada: str, nome: str, *, filtro: str = "", regras: list[Regra] | None = None, cor: str = NEUTRO, visivel: bool = True) -> None:
        arquivo = f"./{nome_base}.gpkg|layername={camada}" if formato.codigo == "gpkg" else f"./{camada}.{formato.extensao}"
        fonte = arquivo + (f"|subset={filtro}" if filtro else "")
        ident = f"{camada}_{uuid.uuid4().hex}"
        no = ET.SubElement(pai, "layer-tree-layer", id=ident, name=nome, source=fonte, providerKey="ogr",
                           checked="Qt::Checked" if visivel else "Qt::Unchecked", expanded="1" if visivel else "0")
        # O QGIS conta as feições na hora, então a legenda acompanha o filtro.
        opcoes = ET.SubElement(ET.SubElement(no, "customproperties"), "Option", type="Map")
        ET.SubElement(opcoes, "Option", name="showFeatureCount", type="QString", value="1")
        definicao = ET.SubElement(definicoes, "maplayer", type="vector", geometry="Polygon", wkbType="MultiPolygon")
        ET.SubElement(definicao, "id").text = ident
        ET.SubElement(definicao, "datasource").text = fonte
        ET.SubElement(definicao, "layername").text = nome
        _src(ET.SubElement(definicao, "srs"), 4674)
        ET.SubElement(definicao, "provider", encoding="UTF-8").text = "ogr"
        nomes = ET.SubElement(definicao, "aliases")
        for i, campo in enumerate(camadas[camada][0]["properties"]):
            ET.SubElement(nomes, "alias", field=campo, index=str(i), name=rotulos.get(campo, campo))
        _renderizador(definicao, regras, cor)

    if "imoveis" in camadas:
        itens = camadas["imoveis"]
        temas_todos = _temas()
        if resumo:
            grupo(f"Filtro da plataforma: {resumo}").set("expanded", "0")
        indicios = grupo("Indícios para verificar")
        for coluna, perfil, rotulo, cor in INDICIOS:
            if any(f["properties"].get(coluna) == "sim" for f in itens):
                vetor(indicios, "imoveis", rotulo, filtro=f"\"{coluna}\" = 'sim'", regras=_cruzadas([f["properties"] for f in itens if f["properties"].get(coluna) == "sim"], temas_todos),
                      cor=cor, visivel=perfil in ligados)
        ha_indicio = any(no.get("checked") == "Qt::Checked" for no in indicios)
        temas = grupo("Todos os imóveis, por tema")
        temas.set("mutually-exclusive", "1")
        temas.set("mutually-exclusive-child", "-1" if ha_indicio else "0")
        for i, (nome, regras) in enumerate(temas_todos.items()):
            presentes = [regra for regra in regras if any(regra[3](f["properties"]) for f in itens)]
            if presentes:
                vetor(temas, "imoveis", nome, regras=presentes, visivel=i == 0 and not ha_indicio)
    else:
        cores = {"limite_imovel": "#14231e", "reserva_legal": "#2c7a4b", "apps": "#1f6fd0", "app_recompor": "#0f8f8f", "vegetacao_nativa": "#6f9c3d",
                 "area_consolidada": "#c9661f", "hidrografia": "#2f8fe0", "servidao_administrativa": "#7a3fb0"}
        grupo_imovel = grupo("Imóvel")
        for nome in camadas:
            vetor(grupo_imovel, nome, nome.replace("_", " ").capitalize(), cor=cores.get(nome, "#8f7500"))

    base = "base_openstreetmap"
    fonte = "type=xyz&url=https://tile.openstreetmap.org/%7Bz%7D/%7Bx%7D/%7By%7D.png&zmax=19&zmin=0"
    ET.SubElement(arvore, "layer-tree-layer", id=base, name="OpenStreetMap", source=fonte, providerKey="wms", checked="Qt::Checked", expanded="0")
    definicao = ET.SubElement(definicoes, "maplayer", type="raster")
    ET.SubElement(definicao, "id").text = base
    ET.SubElement(definicao, "datasource").text = fonte
    ET.SubElement(definicao, "layername").text = "OpenStreetMap"
    _src(ET.SubElement(definicao, "srs"), 3857)
    ET.SubElement(definicao, "provider").text = "wms"
    tubo = ET.SubElement(definicao, "pipe")
    ET.SubElement(tubo, "rasterrenderer", type="singlebandcolordata", band="1", opacity="1", alphaBand="-1")
    ET.SubElement(tubo, "huesaturation", saturation="-70", grayscaleMode="0", colorizeOn="0")
    propriedades = ET.SubElement(projeto, "properties")
    caminhos = ET.SubElement(propriedades, "Paths")
    ET.SubElement(caminhos, "Absolute", type="bool").text = "false"
    # Sem esta chave o QGIS ignora o projectCrs e abre o projeto sem sistema de coordenadas.
    ET.SubElement(ET.SubElement(propriedades, "SpatialRefSys"), "ProjectionsEnabled", type="int").text = "1"
    return '<!DOCTYPE qgis PUBLIC \'http://mrcc.com/qgis.dtd\' \'SYSTEM\'>\n' + ET.tostring(projeto, encoding="unicode")

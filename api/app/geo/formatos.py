"""Registro dos formatos de exportação. Um formato novo é uma entrada em FORMATOS."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Formato:
    codigo: str
    rotulo: str
    extensao: str
    driver: str | None  # driver do GDAL; None quando o GeoJSON é escrito direto
    opcoes: tuple[str, ...] = ()
    nomes_curtos: bool = False  # o formato limita o nome do campo a 10 caracteres
    descricao: str = ""


FORMATOS: dict[str, Formato] = {
    formato.codigo: formato
    for formato in (
        Formato("shp", "Shapefile", "shp", "ESRI Shapefile", ("-lco", "ENCODING=UTF-8"), nomes_curtos=True,
                descricao="Um conjunto .shp/.shx/.dbf/.prj/.cpg por camada. Abre no QGIS e no ArcGIS."),
        Formato("gpkg", "GeoPackage", "gpkg", "GPKG",
                descricao="Um arquivo só, com todas as camadas. Formato padrão do QGIS."),
        # O driver KML clássico; o LIBKML levou mais de 90 s para 5 mil polígonos (docs/adr/001).
        Formato("kml", "KML", "kml", "KML", ("-mapFieldType", "Date=String"),
                descricao="Abre no Google Earth. Cada camada vira uma pasta."),
        Formato("geojson", "GeoJSON", "geojson", None,
                descricao="Um arquivo por camada, para uso em sistemas web."),
    )
}


def formato(codigo: str) -> Formato:
    try:
        return FORMATOS[codigo]
    except KeyError:
        raise ValueError(f"Formato desconhecido: {codigo}. Use {', '.join(FORMATOS)}.") from None

"""Converte camadas GeoJSON para o formato pedido, usando o GDAL (ogr2ogr).

O GeoJSON é escrito direto; os demais formatos passam por um GeoPackage intermediário,
o que dá um único caminho para camadas múltiplas (o KML vira uma pasta por camada).
Cada exportação roda numa pasta temporária, com timeout e limite de execuções simultâneas.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import projeto_qgis
from .formatos import Formato

SRID = 4674
TIMEOUT_SEGUNDOS = int(os.environ.get("EXPORTACAO_TIMEOUT", "60"))
SIMULTANEAS = int(os.environ.get("EXPORTACAO_SIMULTANEAS", "2"))
_vagas = threading.BoundedSemaphore(SIMULTANEAS)


class ExportacaoOcupada(Exception):
    """Já há exportações demais em andamento; o cliente deve tentar em instantes."""


class ExportacaoFalhou(Exception):
    """O GDAL não conseguiu gerar o arquivo."""


@dataclass
class Arquivo:
    caminho: Path
    nome: str
    pasta: Path

    def limpar(self) -> None:
        shutil.rmtree(self.pasta, ignore_errors=True)


def nome_camada(texto: str) -> str:
    """Nome seguro para arquivo e camada: minúsculas, sem acento, só letras, números e _."""
    import unicodedata

    base = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", base).strip("_")[:64] or "camada"


def _colecao(features: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": f"urn:ogc:def:crs:EPSG::{SRID}"}},
        "features": features,
    }


def _ogr2ogr(*argumentos: str) -> None:
    try:
        subprocess.run(
            ["ogr2ogr", *argumentos], check=True, capture_output=True, text=True, timeout=TIMEOUT_SEGUNDOS,
        )
    except subprocess.TimeoutExpired as exc:
        raise ExportacaoFalhou("A conversão passou do tempo limite. Filtre um recorte menor.") from exc
    except subprocess.CalledProcessError as exc:
        raise ExportacaoFalhou(f"O GDAL recusou a conversão: {exc.stderr.strip()[-300:]}") from exc
    except FileNotFoundError as exc:
        raise ExportacaoFalhou("O GDAL (ogr2ogr) não está instalado neste servidor.") from exc


def exportar(camadas: dict[str, list[dict[str, Any]]], formato: Formato, nome_base: str, leiame: str, ligados: set[str] = frozenset(), resumo: str = "") -> Arquivo:
    """Gera um .zip com os dados no formato pedido e o LEIAME.txt."""
    camadas = {nome_camada(nome): itens for nome, itens in camadas.items() if itens}
    if not camadas:
        raise ValueError("Nenhuma feição com geometria para exportar.")
    if not _vagas.acquire(blocking=False):
        raise ExportacaoOcupada("Há exportações demais em andamento. Tente de novo em alguns segundos.")
    pasta = Path(tempfile.mkdtemp(prefix="exportacao_"))
    try:
        fontes = pasta / "fontes"
        saida = pasta / "saida"
        fontes.mkdir()
        saida.mkdir()
        geojsons: dict[str, Path] = {}
        for nome, itens in camadas.items():
            caminho = (saida if formato.driver is None else fontes) / f"{nome}.geojson"
            caminho.write_text(json.dumps(_colecao(itens), ensure_ascii=False), encoding="utf-8")
            geojsons[nome] = caminho
        if formato.driver is not None:
            _converter(geojsons, formato, fontes, saida, nome_base)
        (saida / "LEIAME.txt").write_text(leiame, encoding="utf-8")
        if formato.codigo in projeto_qgis.FORMATOS_COM_PROJETO:
            titulo = leiame.split("\n", 1)[0]
            (saida / projeto_qgis.NOME).write_text(projeto_qgis.gerar(camadas, formato, nome_base, titulo, ligados, resumo), encoding="utf-8")
        destino = pasta / f"{nome_base}_{formato.codigo}.zip"
        with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as pacote:
            for arquivo in sorted(saida.iterdir()):
                pacote.write(arquivo, arquivo.name)
        return Arquivo(destino, destino.name, pasta)
    except BaseException:
        shutil.rmtree(pasta, ignore_errors=True)
        raise
    finally:
        _vagas.release()


def _converter(geojsons: dict[str, Path], formato: Formato, fontes: Path, saida: Path, nome_base: str) -> None:
    if formato.codigo == "shp":
        for nome, origem in geojsons.items():
            _ogr2ogr("-f", formato.driver, str(saida / f"{nome}.shp"), str(origem),
                     "-nln", nome, "-a_srs", f"EPSG:{SRID}", *formato.opcoes)
        return
    pacote = (saida if formato.codigo == "gpkg" else fontes) / f"{nome_base}.gpkg"
    for indice, (nome, origem) in enumerate(geojsons.items()):
        extra = ("-update",) if indice else ()
        _ogr2ogr("-f", "GPKG", str(pacote), str(origem), "-nln", nome, "-a_srs", f"EPSG:{SRID}", *extra)
    if formato.codigo != "gpkg":
        _ogr2ogr("-f", formato.driver, str(saida / f"{nome_base}.{formato.extensao}"), str(pacote), *formato.opcoes)

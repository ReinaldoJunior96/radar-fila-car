"""Fontes externas ao SICAR: embargos e autos de infração do IBAMA (dados abertos).

Mesmo desenho de `FonteCar`: uma porta (`FonteExterna`) e adaptadores que escondem o
protocolo de cada origem. Duas regras valem para todos os adaptadores:

- Minimização: só os campos listados em CAMPOS_* saem do adaptador. Nome, CPF, CNPJ e
  textos livres das bases do IBAMA nunca chegam ao banco (docs/adr/003).
- Revalidação: `versao()` é uma consulta barata; se a versão não mudou, a rotina não baixa
  de novo (docs/adr/002).
"""
from __future__ import annotations

import csv
import io
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from collections.abc import Callable, Iterator
from datetime import date, datetime, timezone
from typing import IO, Any, Protocol

from .fonte import FonteBloqueada, FonteIndisponivel, OrcamentoEsgotado

USER_AGENT = "car-em-recorte-ibama/0.1 (prototipo InovaCAR; leitura semanal de dados abertos)"
TIMEOUT = 180
URL_EMBARGOS = (
    "https://stibamadadosabertosprd.blob.core.windows.net/dados-abertos/dados/"
    "TERMOS_DE_EMBARGO/TERMO_EMBARGO/termo_de_embargo.csv"
)
URL_AUTOS = (
    "https://pamgia.ibama.gov.br/server/rest/services/app_dadosabertos/"
    "adm_auto_infracao_p/FeatureServer/0/query"
)
PAGINA_AUTOS = 2000
MAX_PAGINAS_AUTOS = 100

# Únicos campos que deixam os adaptadores. Qualquer outro é descartado na leitura.
CAMPOS_EMBARGO = ("seq", "num_tad", "data", "uf", "ibge", "municipio", "area_ha", "tipo_area", "wkt")
CAMPOS_AUTO = ("seq", "numero", "serie", "data", "tipo", "situacao", "uf", "ibge", "municipio", "lon", "lat")

# Abre uma URL e devolve status, cabeçalhos e um fluxo de bytes.
Abrir = Callable[[str, str], tuple[int, dict[str, str], IO[bytes]]]


class FonteExterna(Protocol):
    nome: str
    chave: str
    chamadas: int
    bytes_recebidos: int
    descartes: Counter[str]

    def versao(self, uf: str) -> str: ...
    def ler(self, uf: str) -> Iterator[dict[str, Any]]: ...


def _abrir_http(url: str, metodo: str = "GET") -> tuple[int, dict[str, str], IO[bytes]]:
    pedido = urllib.request.Request(url, method=metodo, headers={"User-Agent": USER_AGENT})
    try:
        resposta = urllib.request.urlopen(pedido, timeout=TIMEOUT)
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers or {}), io.BytesIO(exc.read() or b"")
    except (OSError, TimeoutError) as exc:
        raise FonteIndisponivel(str(exc)) from exc
    return resposta.status, dict(resposta.headers), resposta


class _Contador(io.RawIOBase):
    """Conta os bytes lidos de um fluxo, para registrar o custo da execução."""

    def __init__(self, fluxo: IO[bytes], somar: Callable[[int], None]) -> None:
        self.fluxo, self.somar = fluxo, somar

    def readable(self) -> bool:
        return True

    def readinto(self, buffer: Any) -> int:
        dados = self.fluxo.read(len(buffer))
        self.somar(len(dados))
        buffer[: len(dados)] = dados
        return len(dados)


class _Base:
    nome = "base"

    def __init__(self, abrir: Abrir = _abrir_http, limite_bytes: int | None = None) -> None:
        self.abrir = abrir
        self.limite_bytes = limite_bytes
        self.chamadas = 0
        self.bytes_recebidos = 0
        self.descartes: Counter[str] = Counter()

    def _somar(self, n: int) -> None:
        self.bytes_recebidos += n
        if self.limite_bytes is not None and self.bytes_recebidos > self.limite_bytes:
            raise OrcamentoEsgotado(f"Limite de {self.limite_bytes / 1e6:.0f} MB atingido em {self.nome}.")

    def _chamar(self, url: str, metodo: str = "GET") -> tuple[dict[str, str], IO[bytes]]:
        self.chamadas += 1
        status, cabecalhos, fluxo = self.abrir(url, metodo)
        if status in {401, 403, 429}:
            raise FonteBloqueada(f"{self.nome} respondeu {status}.")
        if status >= 400:
            raise FonteIndisponivel(f"{self.nome} respondeu {status} em {url.split('?')[0]}.")
        return cabecalhos, io.BufferedReader(_Contador(fluxo, self._somar), buffer_size=1 << 16)

    def _json(self, url: str) -> dict[str, Any]:
        _, fluxo = self._chamar(url)
        dados = json.loads(fluxo.read())
        if "error" in dados:
            raise FonteIndisponivel(f"{self.nome}: {dados['error'].get('message', 'erro')}.")
        return dados


def _data(texto: str | None, hoje: date | None = None) -> date | None:
    """Data plausível ou None. O arquivo do IBAMA tem datas como o ano 2925."""
    if not texto:
        return None
    try:
        valor = datetime.strptime(texto[:10], "%Y-%m-%d").date()
    except ValueError:
        return None
    hoje = hoje or date.today()
    return valor if date(1980, 1, 1) <= valor <= hoje else None


def _decimal(texto: str | None) -> float | None:
    try:
        return float((texto or "").replace(".", "").replace(",", ".")) if texto else None
    except ValueError:
        return None


class IbamaEmbargos(_Base):
    """Termos de embargo vigentes, com polígono, lidos em fluxo do CSV diário (~215 MB)."""

    nome = "IBAMA: termos de embargo"
    chave = "embargos"

    def __init__(self, abrir: Abrir = _abrir_http, limite_bytes: int | None = None, url: str = URL_EMBARGOS) -> None:
        super().__init__(abrir, limite_bytes)
        self.url = url

    def versao(self, uf: str) -> str:
        cabecalhos, _ = self._chamar(self.url, "HEAD")
        normal = {chave.lower(): valor for chave, valor in cabecalhos.items()}
        return normal.get("etag") or normal.get("last-modified") or ""

    def ler(self, uf: str) -> Iterator[dict[str, Any]]:
        _, fluxo = self._chamar(self.url)
        csv.field_size_limit(min(sys.maxsize, 2**31 - 1))
        leitor = csv.DictReader(io.TextIOWrapper(fluxo, encoding="utf-8-sig", errors="replace", newline=""), delimiter=";")
        for linha in leitor:
            item = self.converter(linha, uf)
            if item:
                yield item

    def converter(self, linha: dict[str, str], uf: str) -> dict[str, Any] | None:
        if (linha.get("UF") or "").upper() != uf:
            return None
        if linha.get("SIT_CANCELADO") == "S":
            self.descartes["cancelado"] += 1
            return None
        if linha.get("SIT_DESEMBARGO") == "S":
            self.descartes["desembargado"] += 1
            return None
        wkt = (linha.get("GEOM_AREA_EMBARGADA") or "").strip()
        if not re.match(r"^(MULTI)?POLYGON\s*\(", wkt, re.IGNORECASE):
            self.descartes["sem_poligono"] += 1
            return None
        data = _data(linha.get("DAT_EMBARGO"))
        if not data:
            self.descartes["data_invalida"] += 1
        try:
            seq = int(linha["SEQ_TAD"])
        except (KeyError, ValueError):
            self.descartes["sem_identificador"] += 1
            return None
        codigo = re.sub(r"\D", "", linha.get("COD_MUNICIPIO") or "")[:7]
        ibge = int(codigo) if len(codigo) == 7 else None
        return {
            "seq": seq, "num_tad": linha.get("NUM_TAD") or None, "data": data, "uf": uf, "ibge": ibge,
            "municipio": linha.get("MUNICIPIO") or None, "area_ha": _decimal(linha.get("QTD_AREA_EMBARGADA")),
            "tipo_area": linha.get("TIPO_AREA") or None, "wkt": wkt,
        }


class IbamaAutos(_Base):
    """Autos de infração com ponto, no serviço ArcGIS de dados abertos do IBAMA."""

    nome = "IBAMA: autos de infração"
    chave = "autos"
    CAMPOS = "seq_auto_infracao,num_auto_infracao,ser_auto_infracao,dat_hora_auto_infracao,tipo_infracao,ds_sit_auto_aie,cod_municipio,municipio,uf"

    def __init__(self, abrir: Abrir = _abrir_http, limite_bytes: int | None = None, url: str = URL_AUTOS,
                 intervalo: float = 2.0, dormir: Callable[[float], None] = time.sleep) -> None:
        super().__init__(abrir, limite_bytes)
        self.url, self.intervalo, self.dormir = url, intervalo, dormir

    def _onde(self, uf: str) -> str:
        if not re.fullmatch(r"[A-Z]{2}", uf):
            raise ValueError("UF inválida.")
        return f"uf='{uf}' AND sit_cancelado='N'"

    def versao(self, uf: str) -> str:
        estatistica = json.dumps([
            {"statisticType": "count", "onStatisticField": "objectid", "outStatisticFieldName": "total"},
            {"statisticType": "max", "onStatisticField": "seq_auto_infracao", "outStatisticFieldName": "maior"},
        ])
        dados = self._json(f"{self.url}?" + urllib.parse.urlencode(
            {"where": self._onde(uf), "outStatistics": estatistica, "f": "json"}))
        atributos = (dados.get("features") or [{}])[0].get("attributes", {})
        return f"{atributos.get('total')}:{atributos.get('maior')}"

    def ler(self, uf: str) -> Iterator[dict[str, Any]]:
        for pagina in range(MAX_PAGINAS_AUTOS):
            if pagina:
                self.dormir(self.intervalo)
            dados = self._json(f"{self.url}?" + urllib.parse.urlencode({
                "where": self._onde(uf), "outFields": self.CAMPOS, "outSR": 4674, "f": "geojson",
                "orderByFields": "objectid", "resultOffset": pagina * PAGINA_AUTOS,
                "resultRecordCount": PAGINA_AUTOS,
            }))
            for feicao in dados.get("features", []):
                item = self.converter(feicao, uf)
                if item:
                    yield item
            if not (dados.get("exceededTransferLimit") or dados.get("properties", {}).get("exceededTransferLimit")):
                return
        raise FonteIndisponivel(f"{self.nome}: mais de {MAX_PAGINAS_AUTOS} páginas; leitura interrompida.")

    def converter(self, feicao: dict[str, Any], uf: str) -> dict[str, Any] | None:
        atributos = feicao.get("properties") or {}
        coordenadas = (feicao.get("geometry") or {}).get("coordinates")
        if not coordenadas or len(coordenadas) < 2:
            self.descartes["sem_ponto"] += 1
            return None
        instante = atributos.get("dat_hora_auto_infracao")
        data = datetime.fromtimestamp(instante / 1000, tz=timezone.utc).date() if isinstance(instante, (int, float)) else None
        data = data if data and date(1980, 1, 1) <= data <= date.today() else None
        if not data:
            self.descartes["data_invalida"] += 1
        if atributos.get("seq_auto_infracao") is None:
            self.descartes["sem_identificador"] += 1
            return None
        return {
            "seq": int(atributos["seq_auto_infracao"]), "numero": atributos.get("num_auto_infracao"),
            "serie": atributos.get("ser_auto_infracao"), "data": data, "tipo": atributos.get("tipo_infracao"),
            "situacao": atributos.get("ds_sit_auto_aie"), "uf": uf, "ibge": atributos.get("cod_municipio"),
            "municipio": atributos.get("municipio"), "lon": float(coordenadas[0]), "lat": float(coordenadas[1]),
        }

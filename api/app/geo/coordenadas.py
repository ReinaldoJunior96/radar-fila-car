"""Leitura de coordenadas digitadas: decimal, graus-minutos-segundos e UTM (SIRGAS 2000).

A conversão de UTM fica no PostGIS (ST_Transform); aqui só se escolhe o EPSG e se valida.
"""
from __future__ import annotations

import re

# Envelope do Brasil, com folga, para recusar coordenadas trocadas ou de outro lugar.
OESTE, SUL, LESTE, NORTE = -75.0, -34.5, -28.0, 6.0
GMS = re.compile(
    r"(?P<g>\d{1,3})\s*[°º:d ]\s*(?P<m>\d{1,2})\s*['’′: ]\s*(?P<s>\d{1,2}(?:[.,]\d+)?)?\s*(?:\"|”|″|'')?\s*(?P<h>[NSEWLO])",
    re.IGNORECASE,
)
NUMERO = re.compile(r"[-+]?\d+(?:[.,]\d+)?")


class CoordenadaInvalida(ValueError):
    pass


def _no_brasil(lon: float, lat: float) -> tuple[float, float]:
    if not (OESTE <= lon <= LESTE and SUL <= lat <= NORTE):
        raise CoordenadaInvalida("A coordenada fica fora do Brasil. Confira a ordem (latitude, longitude) e os sinais.")
    return lon, lat


def ler(texto: str) -> tuple[float, float]:
    """Devolve (longitude, latitude) em graus decimais.

    Aceita "-3.45, -44.31", "-3,45; -44,31" e "3°27'12\"S 44°18'36\"W". A ordem esperada é
    latitude e longitude; se a primeira só puder ser longitude, a ordem é invertida.
    """
    texto = (texto or "").strip()
    if not texto:
        raise CoordenadaInvalida("Informe uma coordenada.")
    partes = list(GMS.finditer(texto))
    if len(partes) == 2:
        valores: dict[str, float] = {}
        for parte in partes:
            graus = int(parte["g"]) + int(parte["m"]) / 60 + float((parte["s"] or "0").replace(",", ".")) / 3600
            hemisferio = parte["h"].upper()
            eixo = "lat" if hemisferio in "NS" else "lon"
            valores[eixo] = -graus if hemisferio in "SWO" else graus
        if set(valores) != {"lat", "lon"}:
            raise CoordenadaInvalida("Use uma latitude (N/S) e uma longitude (L/O ou E/W).")
        return _no_brasil(valores["lon"], valores["lat"])
    # Vírgula decimal só quando há outro separador entre os dois números.
    separado = re.split(r"\s*;\s*|\s+", texto) if ";" in texto or re.search(r"\d,\d+\s", texto) else re.split(r"\s*,\s*|\s+", texto)
    numeros = [float(valor.replace(",", ".")) for parte in separado for valor in NUMERO.findall(parte)]
    if len(numeros) != 2:
        raise CoordenadaInvalida("Não entendi a coordenada. Exemplos: -3.45, -44.31 ou 3°27'12\"S 44°18'36\"O.")
    primeiro, segundo = numeros
    lat, lon = (segundo, primeiro) if primeiro < SUL else (primeiro, segundo)
    return _no_brasil(lon, lat)


def epsg_utm(fuso: int, hemisferio: str) -> int:
    """EPSG do SIRGAS 2000 / UTM: 31978 a 31985 no sul (fusos 18 a 25), 31972 a 31976 no norte."""
    hemisferio = (hemisferio or "S").upper()[:1]
    if hemisferio == "S" and 18 <= fuso <= 25:
        return 31960 + fuso
    if hemisferio == "N" and 18 <= fuso <= 22:
        return 31954 + fuso
    raise CoordenadaInvalida("Fuso UTM fora do Brasil: use 18 a 25 no hemisfério sul ou 18 a 22 no norte.")


def validar_utm(leste: float, norte: float) -> None:
    if not (100_000 <= leste <= 900_000 and 0 <= norte <= 10_000_000):
        raise CoordenadaInvalida("UTM inválida: o leste (E) fica entre 100.000 e 900.000 m e o norte (N) até 10.000.000 m.")

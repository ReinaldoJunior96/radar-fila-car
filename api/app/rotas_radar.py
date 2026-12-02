"""Rotas do Radar, do assistente e da central de conhecimento."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

from . import assistente, credito, radar
from .geo import coordenadas, esquema, exportador, formatos
from .sicar import InvalidFilter

router = APIRouter(prefix="/api", tags=["Radar"])
CONHECIMENTO = Path(__file__).with_name("conhecimento.json")


def filtro_fila(
    uf: str = "MA",
    ibge: int | None = Query(None, ge=1),
    perfis: str | None = Query(None, description="Códigos separados por vírgula; o imóvel precisa ter todos."),
    algum_perfil: str | None = Query(None, description="Códigos separados por vírgula; basta o imóvel ter um deles."),
    condicao: str | None = None,
    status: str | None = None,
    tipo: str | None = None,
    prioridade_min: int | None = Query(None, ge=0, le=100),
    anos_min: float | None = Query(None, ge=0, le=100),
    area_min: float | None = Query(None, ge=0),
    area_max: float | None = Query(None, ge=0),
    grupo: int | None = Query(None, ge=0),
    com_sobreposicao: bool = False,
    analisado_desde: date | None = Query(None, description="Condição mudou para analisado a partir desta data"),
    alterado_desde: date | None = Query(None, description="Condição ou situação mudou a partir desta data"),
    atualizado_desde: date | None = Query(None, description="Data de atualização no SICAR a partir desta data"),
    oeste: float | None = None,
    sul: float | None = None,
    leste: float | None = None,
    norte: float | None = None,
    ordem: str = "prioridade",
) -> radar.FiltroFila:
    caixa = (oeste, sul, leste, norte)
    if any(v is not None for v in caixa) and not all(v is not None for v in caixa):
        raise InvalidFilter("Informe oeste, sul, leste e norte juntos.")
    return radar.FiltroFila(
        uf=uf, ibge=ibge, perfis=[item for item in (perfis or "").split(",") if item],
        algum_perfil=[item for item in (algum_perfil or "").split(",") if item],
        condicao=condicao or None, status=status or None, tipo=tipo or None,
        prioridade_min=prioridade_min, anos_min=anos_min, area_min=area_min, area_max=area_max,
        grupo=grupo, com_sobreposicao=com_sobreposicao, analisado_desde=analisado_desde,
        alterado_desde=alterado_desde, atualizado_desde=atualizado_desde,
        bbox=caixa if all(v is not None for v in caixa) else None, ordem=ordem,
    )


@router.get("/radar/estados", summary="Nomes das unidades federativas")
def estados() -> dict[str, Any]:
    return {"estados": radar.ESTADOS, "indexados": radar.estados_indexados()}


@router.get("/radar/resumo", summary="Indicadores da fila por UF ou município")
def resumo(uf: str = "MA", ibge: int | None = Query(None, ge=1)) -> dict[str, Any]:
    return radar.resumo(uf, ibge)


@router.get("/radar/recorte", summary="Indicadores do recorte filtrado (mesmos filtros da fila)")
def recorte(
    filtro: radar.FiltroFila = Depends(filtro_fila),
    municipios: int = Query(10, ge=1, le=300, description="Quantos municípios devolver no ranking"),
) -> dict[str, Any]:
    return radar.recorte(filtro, municipios)


@router.get("/radar/fila", summary="Imóveis filtrados por perfil, com os motivos")
def fila(
    filtro: radar.FiltroFila = Depends(filtro_fila),
    pagina: int = Query(1, ge=1, le=100000),
    por_pagina: int = Query(25, ge=1, le=100),
) -> dict[str, Any]:
    return radar.fila(filtro, pagina, por_pagina)


FORMATOS_EXPORTACAO = "^(csv|" + "|".join(formatos.FORMATOS) + ")$"


def resposta_arquivo(arquivo: exportador.Arquivo, registros: int) -> FileResponse:
    """Entrega o .zip e apaga a pasta temporária depois do envio."""
    return FileResponse(
        arquivo.caminho, media_type="application/zip", filename=arquivo.nome,
        headers={"X-Registros": str(registros), "Cache-Control": "no-store"},
        background=BackgroundTask(arquivo.limpar),
    )


def gerar_arquivo(camadas: dict[str, list[dict[str, Any]]], codigo: str, nome_base: str, leiame: str,
                 ligados: set[str] = frozenset(), resumo: str = "") -> exportador.Arquivo:
    try:
        return exportador.exportar(camadas, formatos.formato(codigo), nome_base, leiame, ligados, resumo)
    except exportador.ExportacaoOcupada as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "10"}) from exc
    except exportador.ExportacaoFalhou as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    except ValueError as exc:
        raise InvalidFilter(str(exc)) from exc


@router.get("/radar/fila/export", summary="Recorte filtrado em CSV, Shapefile, GeoPackage, KML ou GeoJSON")
def exportar(
    filtro: radar.FiltroFila = Depends(filtro_fila),
    formato: str = Query("csv", pattern=FORMATOS_EXPORTACAO, description="csv ou um formato geográfico (entregue em .zip)"),
    ligados: str | None = Query(None, description="Perfis que já abrem visíveis no projeto do QGIS, separados por vírgula."),
) -> Response:
    if formato == "csv":
        corpo, total = radar.exportar(filtro)
        return Response(
            "\ufeff" + corpo,
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="radar_car_{filtro.uf.lower()}.csv"',
                "X-Registros": str(total),
                "Cache-Control": "no-store",
            },
        )
    marcados = {item for item in (ligados or "").split(",") if item} | set(filtro.perfis) | set(filtro.algum_perfil)
    features, previa = radar.camadas_recorte(filtro)
    if not features:
        raise InvalidFilter("Nenhum imóvel deste recorte tem limite no índice espacial ainda.")
    nome = f"radar_car_{filtro.uf.lower()}" + (f"_{filtro.ibge}" if filtro.ibge else "")
    texto = esquema.leiame(
        "Radar da Fila do CAR: recorte filtrado", {"imoveis": len(features)},
        filtros={k: v for k, v in vars(filtro).items() if k != "ordem"},
        dados_ate=radar.dados_ate(filtro.uf), sem_limite=previa["total"] - previa["com_limite"],
    )
    return resposta_arquivo(gerar_arquivo({"imoveis": features}, formato, nome, texto, marcados, radar.resumo_filtro(filtro)), len(features))



@router.get("/radar/fila/export/previa", summary="Tamanho do recorte e quantos imóveis têm limite")
def previa_exportacao(filtro: radar.FiltroFila = Depends(filtro_fila)) -> dict[str, Any]:
    return {**radar.previa_exportacao(filtro), "formatos": [
        {"codigo": f.codigo, "rotulo": f.rotulo, "descricao": f.descricao} for f in formatos.FORMATOS.values()
    ]}


@router.get("/radar/ponto", summary="Imóveis do índice que contêm uma coordenada")
def ponto(
    coordenada: str | None = Query(None, description="Decimal ou graus-minutos-segundos, latitude e longitude"),
    leste: float | None = Query(None, description="UTM: coordenada E, em metros"),
    norte: float | None = Query(None, description="UTM: coordenada N, em metros"),
    fuso: int | None = Query(None, ge=18, le=25),
    hemisferio: str = Query("S", pattern="^[NSns]$"),
) -> dict[str, Any]:
    try:
        if leste is not None or norte is not None:
            if leste is None or norte is None or fuso is None:
                raise coordenadas.CoordenadaInvalida("Para UTM, informe E, N e o fuso.")
            coordenadas.validar_utm(leste, norte)
            epsg = coordenadas.epsg_utm(fuso, hemisferio)
            return radar.imoveis_no_ponto(
                "ST_Transform(ST_SetSRID(ST_MakePoint(%s, %s), %s), 4674)", [leste, norte, epsg]
            )
        lon, lat = coordenadas.ler(coordenada or "")
    except coordenadas.CoordenadaInvalida as exc:
        raise InvalidFilter(str(exc)) from exc
    return radar.imoveis_no_ponto("ST_SetSRID(ST_MakePoint(%s, %s), 4674)", [lon, lat])


@router.get("/radar/municipios", summary="Indicadores de todos os municípios indexados")
def municipios(uf: str = "MA") -> dict[str, Any]:
    return {"uf": uf.upper(), "municipios": radar.municipios(uf)}


@router.get("/radar/evolucao", summary="Fotografias diárias desde a primeira sincronização")
def evolucao(uf: str = "MA", ibge: int | None = Query(None, ge=1)) -> dict[str, Any]:
    return radar.evolucao(uf, ibge)


@router.get("/radar/movimentos", summary="Linha do tempo das etapas e das mudanças detectadas")
def movimentos(uf: str = "MA", ibge: int | None = Query(None, ge=1), dias: int = Query(90, ge=1, le=730)) -> dict[str, Any]:
    return radar.movimentos(uf, ibge, dias)


@router.get("/radar/imovel/{codigo}", summary="Dados do índice e histórico de um imóvel")
def imovel(codigo: str) -> dict[str, Any]:
    dados = radar.imovel(codigo.strip().upper())
    if not dados:
        raise HTTPException(status_code=404, detail="Imóvel fora do índice.")
    return dados


@router.get("/radar/imovel/{codigo}/limite", summary="Limite do imóvel no índice espacial, em GeoJSON")
def limite(codigo: str) -> dict[str, Any]:
    dados = radar.limite_imovel(codigo.strip().upper())
    if not dados:
        raise HTTPException(status_code=404, detail="O limite deste imóvel ainda não está no índice espacial.")
    return dados


@router.get("/radar/mapa", summary="Limites dos imóveis do recorte, em GeoJSON, do índice espacial")
def mapa(filtro: radar.FiltroFila = Depends(filtro_fila)) -> dict[str, Any]:
    return radar.mapa(filtro)


@router.get("/radar/grupos", summary="Padrões exploratórios encontrados por K-Means")
def grupos(uf: str = "MA") -> dict[str, Any]:
    return radar.grupos(uf)


@router.get("/perfis", summary="Regras, pesos e fontes dos perfis")
def perfis(uf: str | None = None, ibge: int | None = Query(None, ge=1)) -> dict[str, Any]:
    return radar.perfis(uf, ibge)


@router.get("/sincronizacao/status", summary="Situação e custo da sincronização")
def status(response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "no-store"
    return radar.status_sincronizacao()


@router.get("/assistente", summary="Responde perguntas em português usando o índice", tags=["Assistente"])
def perguntar(
    q: str = Query(..., min_length=2, max_length=300),
    uf: str = "MA",
    contexto: str | None = Query(None, max_length=2000, description="Filtros da resposta anterior, em JSON"),
) -> dict[str, Any]:
    anterior = None
    if contexto:
        try:
            anterior = json.loads(contexto)
        except ValueError as exc:
            raise InvalidFilter("Contexto inválido.") from exc
    return assistente.responder(q, uf, anterior if isinstance(anterior, dict) else None)


class PedidoCredito(BaseModel):
    codigos: list[str] = Field(..., min_length=1, max_length=credito.LIMITE)


@router.post("/credito/verificacao", summary="Pontos de atenção de até 1.000 imóveis", tags=["Crédito"])
def verificar(pedido: PedidoCredito) -> dict[str, Any]:
    return credito.verificar(pedido.codigos)


@router.post("/credito/verificacao.csv", summary="Mesma verificação em CSV", tags=["Crédito"])
def verificar_csv(pedido: PedidoCredito) -> Response:
    corpo, total = credito.csv_verificacao(credito.verificar(pedido.codigos))
    return Response(
        "\ufeff" + corpo,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="verificacao_credito_car.csv"', "X-Registros": str(total)},
    )


@router.get("/conhecimento", summary="Guias, glossário, metodologia e links oficiais", tags=["Conhecimento"])
def conhecimento() -> dict[str, Any]:
    return json.loads(CONHECIMENTO.read_text(encoding="utf-8"))

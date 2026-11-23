"""Testes das fontes do IBAMA: leitura, minimização de dados pessoais, revalidação e cruzamento."""
import io
import json
import os
import unittest
import uuid
from collections import Counter

import psycopg

from app import indice, sicar, sync_indice
from app.fontes_externas import CAMPOS_AUTO, CAMPOS_EMBARGO, IbamaAutos, IbamaEmbargos

CABECALHO = ["SEQ_TAD", "NUM_TAD", "SIT_CANCELADO", "SIT_DESEMBARGO", "DAT_EMBARGO", "NOME_EMBARGADO",
             "CPF_CNPJ_EMBARGADO", "DES_TAD", "COD_MUNICIPIO", "MUNICIPIO", "UF", "QTD_AREA_EMBARGADA",
             "TIPO_AREA", "GEOM_AREA_EMBARGADA"]
POLIGONO = "MULTIPOLYGON (((-44.3 -3.5, -44.2 -3.5, -44.2 -3.4, -44.3 -3.4, -44.3 -3.5)))"
PESSOAL = ("FULANO DE TAL", "12345678901")


def csv_embargos(*linhas):
    texto = io.StringIO()
    texto.write("﻿" + ";".join(f'"{c}"' for c in CABECALHO) + "\n")
    for linha in linhas:
        base = {"SEQ_TAD": "1", "NUM_TAD": "ABC", "SIT_CANCELADO": "N", "SIT_DESEMBARGO": "", "DAT_EMBARGO": "2024-05-01 10:00:00",
                "NOME_EMBARGADO": PESSOAL[0], "CPF_CNPJ_EMBARGADO": PESSOAL[1], "DES_TAD": f"Embargo de {PESSOAL[0]}",
                "COD_MUNICIPIO": "2105401", "MUNICIPIO": "Itapecuru Mirim", "UF": "MA", "QTD_AREA_EMBARGADA": "71,9987",
                "TIPO_AREA": "Desmatamento", "GEOM_AREA_EMBARGADA": POLIGONO, **linha}
        texto.write(";".join(f'"{base[c]}"' for c in CABECALHO) + "\n")
    return texto.getvalue().encode("utf-8")


class AbrirFalso:
    def __init__(self, respostas, cabecalhos=None):
        self.respostas, self.cabecalhos, self.urls = list(respostas), cabecalhos or {}, []

    def __call__(self, url, metodo="GET"):
        self.urls.append((metodo, url))
        if metodo == "HEAD":
            return 200, self.cabecalhos, io.BytesIO(b"")
        corpo = self.respostas.pop(0)
        return 200, self.cabecalhos, io.BytesIO(corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode())


class Embargos(unittest.TestCase):
    def test_filtra_e_descarta_dados_pessoais(self):
        corpo = csv_embargos(
            {}, {"SEQ_TAD": "2", "UF": "PA"}, {"SEQ_TAD": "3", "SIT_CANCELADO": "S"},
            {"SEQ_TAD": "4", "SIT_DESEMBARGO": "S"}, {"SEQ_TAD": "5", "GEOM_AREA_EMBARGADA": ""},
            {"SEQ_TAD": "6", "DAT_EMBARGO": "2925-09-25 15:10:00"},
        )
        fonte = IbamaEmbargos(abrir=AbrirFalso([corpo]))
        itens = list(fonte.ler("MA"))
        self.assertEqual([item["seq"] for item in itens], [1, 6])
        self.assertEqual(itens[0]["area_ha"], 71.9987)
        self.assertIsNone(itens[1]["data"])
        self.assertEqual(fonte.descartes, Counter(cancelado=1, desembargado=1, sem_poligono=1, data_invalida=1))
        for item in itens:
            self.assertEqual(tuple(item), CAMPOS_EMBARGO)
            self.assertFalse(any(p in str(item) for p in PESSOAL))
        self.assertEqual(fonte.bytes_recebidos, len(corpo))

    def test_versao_vem_do_etag(self):
        fonte = IbamaEmbargos(abrir=AbrirFalso([], {"ETag": '"0x8DD"'}))
        self.assertEqual(fonte.versao("MA"), '"0x8DD"')


class Autos(unittest.TestCase):
    def pagina(self, seqs, mais):
        return {"type": "FeatureCollection", "exceededTransferLimit": mais, "features": [
            {"type": "Feature", "geometry": None if seq < 0 else {"type": "Point", "coordinates": [-44.25, -3.45]},
             "properties": {"seq_auto_infracao": abs(seq), "num_auto_infracao": "9", "ser_auto_infracao": "E",
                            "dat_hora_auto_infracao": 1700000000000, "tipo_infracao": "Flora", "ds_sit_auto_aie": None,
                            "cod_municipio": 2105401, "municipio": "ITAPECURU MIRIM", "uf": "MA",
                            "num_pessoa_infrator": PESSOAL[1]}}
            for seq in seqs]}

    def test_pagina_ate_o_fim_e_pula_sem_ponto(self):
        abrir = AbrirFalso([self.pagina([1, -2], True), self.pagina([3], False)])
        fonte = IbamaAutos(abrir=abrir, intervalo=0, dormir=lambda _: None)
        itens = list(fonte.ler("MA"))
        self.assertEqual([item["seq"] for item in itens], [1, 3])
        self.assertEqual(len(abrir.urls), 2)
        self.assertIn("resultOffset=2000", abrir.urls[1][1])
        self.assertEqual(fonte.descartes["sem_ponto"], 1)
        self.assertEqual(tuple(itens[0]), CAMPOS_AUTO)
        self.assertNotIn(PESSOAL[1], str(itens))

    def test_uf_invalida_nao_vai_para_a_consulta(self):
        with self.assertRaises(ValueError):
            list(IbamaAutos(abrir=AbrirFalso([])).ler("MA' OR '1'='1"))


class FonteFixa:
    """Fonte externa simulada, com versão controlada pelo teste."""

    def __init__(self, chave, itens, versao="v1"):
        self.chave, self.nome, self.itens, self._versao = chave, f"teste {chave}", itens, versao
        self.chamadas = self.bytes_recebidos = self.leituras = 0
        self.descartes = Counter()

    def versao(self, uf):
        return self._versao

    def ler(self, uf):
        self.leituras += 1
        return iter(self.itens)


class Banco(unittest.TestCase):
    def setUp(self):
        self.esquema = f"teste_{uuid.uuid4().hex[:10]}"
        self.conn = psycopg.connect(sicar.DATABASE_URL)
        self.conn.execute(f"CREATE SCHEMA {self.esquema}")
        self.conn.execute(f"SET search_path TO {self.esquema}, public")
        self.conn.commit()
        indice.criar_esquema(self.conn)
        self.conn.commit()

    def tearDown(self):
        self.conn.rollback()
        self.conn.execute(f"DROP SCHEMA {self.esquema} CASCADE")
        self.conn.commit()
        self.conn.close()

    def embargo(self, seq, wkt=POLIGONO):
        return {"seq": seq, "num_tad": f"T{seq}", "data": None, "uf": "MA", "ibge": 2105401,
                "municipio": "Itapecuru Mirim", "area_ha": 1.0, "tipo_area": "Desmatamento", "wkt": wkt}

    def test_tabelas_nao_tem_colunas_de_pessoa(self):
        colunas = {linha[0] for linha in self.conn.execute(
            """SELECT column_name FROM information_schema.columns
               WHERE table_schema = %s AND table_name IN ('embargo_ibama', 'auto_infracao_ibama')""",
            (self.esquema,))}
        self.assertTrue(colunas)
        self.assertFalse({c for c in colunas if any(p in c for p in ("cpf", "cnpj", "nome", "pessoa", "infrator"))})

    def test_wkt_quebrado_nao_derruba_o_lote(self):
        resultado = indice.gravar_embargos(self.conn, "MA", [self.embargo(1), self.embargo(2, "MULTIPOLYGON (((-44 -3, x)))")])
        self.assertEqual(resultado, {"lidos": 2, "gravados": 1, "geometria_invalida": 1})

    def test_cruzamento_conta_embargo_e_auto_dentro_do_limite(self):
        self.conn.execute(
            """INSERT INTO indice_imovel (cod_imovel, uf, municipio, ibge, status, hash)
               VALUES ('DENTRO', 'MA', 'X', 1, 'AT', 'h'), ('LONGE', 'MA', 'X', 1, 'AT', 'h')""")
        self.conn.execute(
            """INSERT INTO geometria_imovel (cod_imovel, uf, ibge, geom) VALUES
               ('DENTRO', 'MA', 1, ST_Multi(ST_GeomFromText('POLYGON((-44.31 -3.51,-44.19 -3.51,-44.19 -3.39,-44.31 -3.39,-44.31 -3.51))', 4674))),
               ('LONGE', 'MA', 1, ST_Multi(ST_GeomFromText('POLYGON((-45 -5,-44.9 -5,-44.9 -4.9,-45 -4.9,-45 -5))', 4674)))""")
        indice.gravar_embargos(self.conn, "MA", [self.embargo(1)])
        indice.gravar_autos(self.conn, "MA", [{"seq": 1, "numero": "9", "serie": "E", "data": __import__("datetime").date.today(),
                                               "tipo": "Flora", "situacao": None, "uf": "MA", "ibge": 1, "municipio": "X",
                                               "lon": -44.25, "lat": -3.45}])
        self.assertEqual(indice.calcular_ibama(self.conn, "MA"), {"imoveis_com_embargo": 1, "imoveis_com_auto": 1})
        valores = dict(((c, (e, a)) for c, e, a in self.conn.execute(
            "SELECT cod_imovel, embargos_ibama, autos_ibama FROM indice_imovel")))
        self.assertEqual(valores, {"DENTRO": (1, 1), "LONGE": (0, 0)})

    def test_versao_igual_nao_baixa_de_novo(self):
        os.environ["SYNC_SEM_ESPERA"] = "1"
        embargos, autos = FonteFixa("embargos", [self.embargo(1)]), FonteFixa("autos", [])
        primeira = sync_indice.atualizar_ibama(self.conn, "MA", [embargos, autos])
        self.assertEqual([r["status"] for r in primeira], ["concluida", "concluida"])
        segunda = sync_indice.atualizar_ibama(self.conn, "MA", [embargos, autos])
        self.assertEqual([r["status"] for r in segunda], ["sem_mudanca", "sem_mudanca"])
        self.assertEqual(embargos.leituras, 1)
        self.assertIsNotNone(self.conn.execute("SELECT ibama_em FROM sync_estado").fetchone()[0])

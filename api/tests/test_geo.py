"""Testes da saída geográfica: formatos, esquema de campos, coordenadas e conversão com GDAL."""
import json
import shutil
import subprocess
import unittest
import xml.etree.ElementTree as ET
import zipfile
from datetime import date, timedelta

from app import radar
from app.geo import coordenadas, esquema, exportador, formatos, projeto_qgis

QUADRADO = {"type": "Polygon", "coordinates": [[[-44.3, -3.5], [-44.2, -3.5], [-44.2, -3.4], [-44.3, -3.4], [-44.3, -3.5]]]}


def item_radar():
    linha = {
        "cod_imovel": "MA-2105401-ABC", "municipio": "Itapecuru Mirim", "ibge": 2105401, "uf": "MA",
        "status": "AT", "tipo": "IRU", "condicao": "Aguardando análise", "condicao_grupo": "aguardando_analise",
        "area_ha": 12.5, "modulos": 0.3, "data_criacao": date(2015, 1, 1), "data_atualizacao": date(2026, 1, 1),
        "retificacoes": 0, "prioridade": 35, "grupo": 1, "perfis": ["sem_analise", "fila_5_anos"],
    }
    return radar._item(linha, date(2026, 11, 23))


class Formatos(unittest.TestCase):
    def test_registro_e_codigo_desconhecido(self):
        self.assertEqual(set(formatos.FORMATOS), {"shp", "gpkg", "kml", "geojson"})
        with self.assertRaises(ValueError):
            formatos.formato("dwg")

    def test_campos_cabem_no_shapefile_e_nao_repetem(self):
        for campos in (esquema.CAMPOS_IMOVEL, esquema.CAMPOS_CONSULTA):
            nomes = [campo.nome for campo in campos]
            self.assertTrue(all(len(nome) <= 10 for nome in nomes))
            self.assertEqual(len(nomes), len(set(nomes)))

    def test_propriedades_vem_do_item_do_radar(self):
        props = esquema.propriedades(item_radar())
        self.assertEqual(props["cod_car"], "MA-2105401-ABC")
        self.assertEqual(props["perfis"], "sem_analise,fila_5_anos")
        self.assertEqual(props["criado_em"], "2015-01-01")

    def test_anos_na_fila_nao_arredonda_para_cima(self):
        hoje = date.today()
        self.assertEqual(esquema._anos((hoje - timedelta(days=1826)).isoformat()), 4.99)
        self.assertGreaterEqual(esquema._anos((hoje - timedelta(days=1827)).isoformat()), 5)

    def test_indicio_vira_coluna_e_ausencia_fica_vazia(self):
        item = item_radar()
        item["perfis"] = radar.classificacao.motivos(["sem_analise", "sobre_embargo", "app_recompor"])
        props = esquema.propriedades(item)
        self.assertEqual((props["area_embar"], props["app_recomp"], props["emb_ibama"]), ("sim", "sim", None))

    def test_leiame_do_imovel_traz_ficha_e_como_abrir(self):
        texto = esquema.leiame("Imóvel", {"limite_imovel": 1}, imovel=esquema.ficha(item_radar()))
        self.assertIn("Prioridade sugerida: 35", texto)
        self.assertIn("Na fila há 5 anos ou mais", texto)
        self.assertIn("Adicionar Camada Vetorial", texto)

    def test_projeto_do_qgis_traz_filtros_e_liga_o_que_estava_marcado(self):
        item = item_radar()
        item["perfis"] = radar.classificacao.motivos(["sem_analise", "sobre_quilombo", "app_recompor"])
        feicao = {"type": "Feature", "geometry": QUADRADO, "properties": esquema.propriedades(item)}
        for codigo, fonte in (("shp", "./imoveis.shp"), ("gpkg", "./base.gpkg|layername=imoveis"), ("geojson", "./imoveis.geojson")):
            xml = projeto_qgis.gerar({"imoveis": [feicao]}, formatos.formato(codigo), "base", "Título & teste", {"sobre_quilombo"}, "Quilombola")
            camadas = {c.get("name"): c for c in ET.fromstring(xml).iter("layer-tree-layer")}
            self.assertEqual(camadas["Território quilombola"].get("source"), f"{fonte}|subset=\"quilombo\" = 'sim'")
            self.assertEqual(camadas["Território quilombola"].get("checked"), "Qt::Checked")
            self.assertEqual(camadas["APP a recompor"].get("checked"), "Qt::Unchecked")
            self.assertNotIn("Terra indígena", camadas)
            grupos = [g.get("name") for g in ET.fromstring(xml).iter("layer-tree-group")]
            self.assertIn("Filtro da plataforma: Quilombola", grupos)
            self.assertEqual(camadas["Tempo na fila"].get("checked"), "Qt::Unchecked")
            self.assertEqual(ET.fromstring(xml).findtext("properties/SpatialRefSys/ProjectionsEnabled"), "1")

    def test_camadas_do_projeto_trazem_o_sistema_de_coordenadas_completo(self):
        feicao = {"type": "Feature", "geometry": QUADRADO, "properties": esquema.propriedades(item_radar())}
        raiz = ET.fromstring(projeto_qgis.gerar({"imoveis": [feicao]}, formatos.formato("shp"), "base", "t"))
        self.assertTrue(all(ref.findtext("wkt") and ref.findtext("authid") for ref in raiz.iter("spatialrefsys")))

    def test_leiame_traz_aviso_filtros_e_faltantes(self):
        texto = esquema.leiame("Teste", {"imoveis": 3}, filtros={"ibge": 2105401, "perfis": []}, sem_limite=2)
        self.assertIn("2 metros", texto)
        self.assertIn("ibge: 2105401", texto)
        self.assertNotIn("perfis:", texto)
        self.assertIn("2 imóveis do recorte ficaram de fora", texto)

    def test_nome_de_camada_seguro(self):
        self.assertEqual(exportador.nome_camada("Reserva Legal / ARL"), "reserva_legal_arl")


class Coordenadas(unittest.TestCase):
    def test_decimal_com_ponto_virgula_e_ordem_invertida(self):
        for texto in ("-3.45, -44.31", "-3,45; -44,31", "-3,45 -44,31", "-44.31 -3.45"):
            lon, lat = coordenadas.ler(texto)
            self.assertAlmostEqual(lon, -44.31)
            self.assertAlmostEqual(lat, -3.45)

    def test_graus_minutos_segundos(self):
        lon, lat = coordenadas.ler("3°27'00\"S 44°18'36\"O")
        self.assertAlmostEqual(lat, -3.45, places=6)
        self.assertAlmostEqual(lon, -44.31, places=6)

    def test_fora_do_brasil_e_lixo(self):
        for texto in ("48.85, 2.35", "abc", "", "1 2 3"):
            with self.assertRaises(coordenadas.CoordenadaInvalida):
                coordenadas.ler(texto)

    def test_epsg_utm_sirgas(self):
        self.assertEqual(coordenadas.epsg_utm(23, "S"), 31983)
        self.assertEqual(coordenadas.epsg_utm(22, "N"), 31976)
        with self.assertRaises(coordenadas.CoordenadaInvalida):
            coordenadas.epsg_utm(30, "S")
        with self.assertRaises(coordenadas.CoordenadaInvalida):
            coordenadas.validar_utm(50, 9_600_000)


@unittest.skipUnless(shutil.which("ogr2ogr") and shutil.which("ogrinfo"), "GDAL não instalado")
class Conversao(unittest.TestCase):
    def setUp(self):
        props = esquema.propriedades(item_radar())
        props["municipio"] = "São Luís"  # acento precisa sobreviver em todos os formatos
        self.camadas = {"imoveis": [{"type": "Feature", "geometry": QUADRADO, "properties": props}],
                        "Reserva Legal": [{"type": "Feature", "geometry": QUADRADO, "properties": {"tema": "RL"}}]}

    def gerar(self, codigo):
        arquivo = exportador.exportar(self.camadas, formatos.formato(codigo), "teste", "LEIAME de teste")
        self.addCleanup(arquivo.limpar)
        pasta = arquivo.pasta / "conferencia"
        with zipfile.ZipFile(arquivo.caminho) as pacote:
            nomes = pacote.namelist()
            pacote.extractall(pasta)
        self.assertIn("LEIAME.txt", nomes)
        return pasta, nomes

    def info(self, caminho, *extra):
        return subprocess.run(["ogrinfo", "-ro", "-al", "-so", *extra, str(caminho)], capture_output=True, text=True, check=True).stdout

    def test_shapefile_tem_um_conjunto_por_camada_com_prj_e_cpg(self):
        pasta, nomes = self.gerar("shp")
        for parte in ("shp", "shx", "dbf", "prj", "cpg"):
            self.assertIn(f"imoveis.{parte}", nomes)
        self.assertIn("reserva_legal.shp", nomes)
        saida = subprocess.run(["ogrinfo", "-ro", "-al", str(pasta / "imoveis.shp")], capture_output=True, text=True, check=True).stdout
        self.assertIn("Feature Count: 1", saida)
        self.assertIn("São Luís", saida)
        self.assertIn("4674", self.info(pasta / "imoveis.shp"))

    def test_geopackage_guarda_as_duas_camadas(self):
        pasta, _ = self.gerar("gpkg")
        saida = subprocess.run(["ogrinfo", "-ro", "-q", str(pasta / "teste.gpkg")], capture_output=True, text=True, check=True).stdout
        self.assertIn("imoveis", saida)
        self.assertIn("reserva_legal", saida)

    def test_kml_e_geojson_abrem(self):
        pasta, _ = self.gerar("kml")
        self.assertIn("Feature Count: 1", self.info(pasta / "teste.kml"))
        pasta, nomes = self.gerar("geojson")
        self.assertIn("imoveis.geojson", nomes)
        dados = json.loads((pasta / "imoveis.geojson").read_text(encoding="utf-8"))
        self.assertEqual(dados["features"][0]["properties"]["municipio"], "São Luís")

    def test_sem_feicoes_e_recusado(self):
        with self.assertRaises(ValueError):
            exportador.exportar({"vazia": []}, formatos.formato("shp"), "teste", "")

    def test_limite_de_exportacoes_simultaneas(self):
        tomadas = [exportador._vagas.acquire(blocking=False) for _ in range(exportador.SIMULTANEAS)]
        try:
            with self.assertRaises(exportador.ExportacaoOcupada):
                exportador.exportar(self.camadas, formatos.formato("geojson"), "teste", "")
        finally:
            for tomada in tomadas:
                if tomada:
                    exportador._vagas.release()

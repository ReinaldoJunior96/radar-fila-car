/* Radar da Fila do CAR: mapa em tela cheia com painéis flutuantes; lê apenas o índice local. */
(() => {
  const raiz = document.getElementById("view-radar");
  if (!raiz) return;

  /* ---------- Formatação ---------- */
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const numero = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR"));
  const decimal = (v, casas = 1) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
  const pct = (parte, todo) => (todo ? (100 * parte) / todo : 0);
  const pctTexto = (parte, todo) => { const v = pct(parte, todo); return v > 0 && v < 0.1 ? "<0,1" : decimal(v); };
  const compacto = (v) => (v >= 1e6 ? `${decimal(v / 1e6, 1)} mi` : v >= 1e4 ? `${decimal(v / 1e3, 0)} mil` : numero(v));
  const hectares = (v) => (v >= 1e6 ? `${decimal(v / 1e6, 2)} milhões de ha` : v >= 1e3 ? `${decimal(v / 1e3, 1)} mil ha` : `${decimal(v, 0)} ha`);
  const dataBr = (v) => (v ? new Date(String(v).length === 10 ? `${v}T12:00:00` : v).toLocaleDateString("pt-BR") : "—");
  const dataHora = (v) => (v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
  const diasAtras = (dias) => new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
  const $ = (id) => raiz.querySelector(`#${id}`);

  /* ---------- Vocabulário ---------- */
  const ETAPAS = [
    ["aguardando_analise", "Aguardando análise", "Ainda não foi analisado pelo órgão estadual."],
    ["em_analise", "Em análise", "O órgão estadual está analisando."],
    ["analisado_notificacao", "Aguardando resposta do produtor", "Analisado; o produtor precisa responder a uma notificação."],
    ["analisado_regularizacao", "Aguardando regularização", "Analisado; precisa regularizar a situação ambiental."],
    ["analisado_conforme", "Em conformidade", "Analisado e em conformidade com o Código Florestal."],
    ["cancelado", "Cancelado", "Cadastro cancelado."],
    ["outro", "Outra condição", "Condição do SICAR fora das etapas acima."],
  ];
  const ETAPA = Object.fromEntries(ETAPAS.map(([v, t]) => [v, t]));
  const FAIXAS = [["ate_1", "Menos de 1 ano", "<1"], ["1_3", "1 a 3 anos", "1–3"], ["3_5", "3 a 5 anos", "3–5"], ["5_10", "5 a 10 anos", "5–10"], ["10_mais", "10 anos ou mais", "10+"]];
  // Rampa ordinal de um só matiz, do claro ao escuro, validada com o dataviz sobre fundo branco (ADR 005).
  const RAMPA = ["#dd8a3f", "#c9661f", "#a9450f", "#82300a", "#561a06"];
  const FORA_DA_FILA = "#b3bcb6";
  // Nos limites o cinza claro se confunde com o fundo do mapa; este tem contraste de 3:1 com o branco.
  const FORA_NO_LIMITE = "#74877d";
  const PRIORIDADES = [["0_24", "0–24", RAMPA[0]], ["25_49", "25–49", RAMPA[1]], ["50_74", "50–74", RAMPA[2]], ["75_100", "75–100", RAMPA[4]]];
  // Três matizes é o máximo que se distingue com daltonismo; as demais camadas usam traço no lugar da cor.
  const CAMADAS = {
    emb: { rotulo: "Embargo do IBAMA", perfil: "embargo_ibama", claro: "#d0387f", escuro: "#e0559a" },
    qui: { rotulo: "Território quilombola", perfil: "sobre_quilombo", claro: "#8f7500", escuro: "#b59a00" },
    car: { rotulo: "Sobreposição entre CARs", perfis: ["car_cobre_outros", "car_duplicado"], claro: "#1f6fd0", escuro: "#2f8fe0" },
    app: { rotulo: "APP a recompor", perfil: "app_recompor", escuro: "#e9efe4", traco: "7 5" },
    uc: { rotulo: "Unidade de conservação", perfil: "sobre_uc", escuro: "#e9efe4", traco: "2 5" },
  };
  const INDICIOS = ["emb", "qui", "car"];
  const CAMADA_DO_PERFIL = { embargo_ibama: "emb", sobre_quilombo: "qui", car_cobre_outros: "car", car_duplicado: "car" };
  const COR_DESTAQUE = "#1f6fd0";
  const SITUACOES = [["AT", "Ativo"], ["PE", "Pendente"], ["SU", "Suspenso"], ["CA", "Cancelado"]];
  const TIPOS = [["IRU", "Imóvel rural"], ["AST", "Assentamento"], ["PCT", "Povos e comunidades tradicionais"]];
  const TEMPOS = [[1, "1 ano ou mais"], [3, "3 anos ou mais"], [5, "5 anos ou mais"], [10, "10 anos ou mais"]];
  const TAMANHOS = [["0-50", "Até 50 ha", 0, 50], ["50-500", "50 a 500 ha", 50, 500], ["500-", "Acima de 500 ha", 500, null]];
  const MUDANCAS = [
    ["analisado_desde", "Concluíram análise nos últimos 30 dias", "Concluíram análise"],
    ["alterado_desde", "Mudaram de etapa nos últimos 30 dias", "Mudaram de etapa"],
    ["atualizado_desde", "Atualizados no SICAR nos últimos 30 dias", "Atualizados no SICAR"],
  ];
  const AMBIENTAIS = ["app_recompor", "sobre_embargo", "sobre_indigena", "sobre_uc", "sobre_quilombo", "sobre_uniao"];
  const FISCALIZACAO = ["embargo_ibama", "auto_ibama"];
  const FORMATOS_GEO = [["shp", "Shapefile"], ["gpkg", "GeoPackage"], ["kml", "KML"], ["geojson", "GeoJSON"]];
  const ENTRE_CARS = ["car_cobre_outros", "car_duplicado", "car_dentro_de_outro"];
  const OUTROS_PERFIS = ["retorno_revisao", "acima_15_modulos", "retificado_3x", "area_atipica"];
  const ATALHOS = [
    { id: "parados", titulo: "Parados há 5 anos ou mais", texto: "Cadastros sem análise criados há pelo menos 5 anos.", filtros: { perfis: ["fila_5_anos"] } },
    { id: "app", titulo: "Com área a recompor", texto: "Imóveis em camadas oficiais de APP a recompor.", filtros: { perfis: ["app_recompor"] } },
    { id: "mes", titulo: "Analisados no último mês", texto: "Concluíram a análise nos últimos 30 dias.", filtros: { analisado_desde: "30" } },
    { id: "embargo-ibama", titulo: "Com embargo do IBAMA", texto: "Limite com área em comum com embargo vigente do IBAMA.", filtros: { perfis: ["embargo_ibama"] } },
    { id: "cobre", titulo: "Cobrem outros cadastros", texto: "CARs cujo limite contém 3 ou mais outros CARs ativos.", filtros: { perfis: ["car_cobre_outros"] } },
    { id: "indigena", titulo: "Sobre terra indígena", texto: "Sobreposição oficial com terra indígena.", filtros: { perfis: ["sobre_indigena"] } },
    { id: "grandes", titulo: "Grandes imóveis na fila", texto: "Acima de 15 módulos fiscais e sem análise.", filtros: { perfis: ["sem_analise", "acima_15_modulos"] } },
    { id: "prioridade", titulo: "Maior prioridade sugerida", texto: "Prioridade de 75 a 100, pela soma dos perfis.", filtros: { prioridade_min: 75 } },
  ];
  const inteiroPct = (v) => `${Math.round(v)}%`;
  const METRICAS = {
    fila_5_pct: ["% há 5 anos ou mais", (m) => (m.total ? (100 * m.fila_5_anos) / m.total : null), inteiroPct],
    recorte: ["imóveis no recorte", (m) => m.total, numero],
    sem_analise: ["sem análise", (m) => m.sem_analise, numero],
    sem_analise_pct: ["% sem análise", (m) => m.sem_analise_pct, (v) => `${decimal(v)}%`],
    fila_5_anos: ["há 5 anos ou mais", (m) => m.fila_5_anos, numero],
    idade_mediana_anos: ["espera mediana", (m) => m.idade_mediana_anos, (v) => `${decimal(v)} anos`],
  };

  /* ---------- Estado ---------- */
  const s = {
    uf: "", ibge: null, f: {}, pagina: 1, ordem: "prioridade", recorte: null, mapa: null,
    metrica: null, gaveta: null,
    fundo: "carto", camadas: new Set(), todos: true, camadaUf: null, tema: "fila_5_pct", cor: "tempo", corUf: "fila_5_pct", foco: false, malhas: {}, malha: null, dadosMapa: null, classesUf: null, circulos: false, etapa: "aguardando_analise", iniciado: false, pendente: null,
    base: { estados: [], perfis: [], perfil: {}, municipios: [], municipio: {}, glossario: {}, grupos: [], qualidade: null, aviso_grupos: "", status: null },
  };
  try { if (localStorage.getItem("radar-fundo") === "sat") s.fundo = "sat"; } catch { /* sem armazenamento, abre no mapa branco */ }
  const abertas = new Set();
  let pedido = 0;

  async function api(caminho) {
    const resposta = await fetch(caminho);
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(typeof dados.detail === "string" ? dados.detail : "Não foi possível carregar os dados.");
    return dados;
  }

  /* Datas "_desde" ficam como número de dias (atalhos) ou como data ISO (assistente). */
  const desde = (v) => (/^\d+$/.test(String(v)) ? diasAtras(Number(v)) : v);

  function parametros(extra = {}) {
    const p = new URLSearchParams({ uf: s.uf });
    if (s.ibge) p.set("ibge", s.ibge);
    const f = s.f;
    if (f.perfis?.length) p.set("perfis", f.perfis.join(","));
    for (const chave of ["condicao", "status", "tipo", "anos_min", "prioridade_min", "grupo", "area_min", "area_max"]) {
      if (f[chave] !== undefined && f[chave] !== null && f[chave] !== "") p.set(chave, f[chave]);
    }
    for (const [chave] of MUDANCAS) if (f[chave]) p.set(chave, desde(f[chave]));
    if (f.bbox) ["oeste", "sul", "leste", "norte"].forEach((c, i) => p.set(c, f.bbox[i]));
    for (const [chave, valor] of Object.entries(extra)) p.set(chave, valor);
    return p.toString();
  }

  function definir(alteracao) {
    Object.assign(s.f, alteracao);
    for (const [chave, valor] of Object.entries(s.f)) {
      if (valor === undefined || valor === null || valor === "" || (Array.isArray(valor) && !valor.length)) delete s.f[chave];
    }
    s.pagina = 1;
  }
  function alternarPerfil(codigo) {
    const atuais = new Set(s.f.perfis || []);
    atuais.has(codigo) ? atuais.delete(codigo) : atuais.add(codigo);
    definir({ perfis: [...atuais] });
  }

  function chips() {
    const f = s.f;
    const lista = [];
    if (s.ibge) lista.push({ chave: "ibge", texto: s.base.municipio[s.ibge]?.municipio || "Município" });
    if (f.bbox) lista.push({ chave: "bbox", texto: "Área do mapa" });
    for (const codigo of f.perfis || []) lista.push({ chave: `perfil:${codigo}`, texto: s.base.perfil[codigo]?.rotulo || codigo });
    if (f.condicao) lista.push({ chave: "condicao", texto: ETAPA[f.condicao] || f.condicao });
    if (f.anos_min) lista.push({ chave: "anos_min", texto: `Criado há ${f.anos_min}+ anos` });
    if (f.status) lista.push({ chave: "status", texto: `Situação: ${SITUACOES.find(([v]) => v === f.status)?.[1] || f.status}` });
    if (f.tipo) lista.push({ chave: "tipo", texto: TIPOS.find(([v]) => v === f.tipo)?.[1] || f.tipo });
    if (f.tamanho) lista.push({ chave: "tamanho", texto: TAMANHOS.find(([v]) => v === f.tamanho)?.[1] });
    else if (f.area_min || f.area_max) lista.push({ chave: "tamanho", texto: `Área ${f.area_min ? `de ${numero(f.area_min)}` : ""} ${f.area_max ? `até ${numero(f.area_max)}` : "ou mais"} ha` });
    if (f.prioridade_min) lista.push({ chave: "prioridade_min", texto: `Prioridade ${f.prioridade_min}+` });
    for (const [chave, , curto] of MUDANCAS) if (f[chave]) lista.push({ chave, texto: /^\d+$/.test(String(f[chave])) ? `${curto} em ${f[chave]} dias` : `${curto} desde ${dataBr(f[chave])}` });
    if (f.grupo !== undefined) lista.push({ chave: "grupo", texto: `Padrão: ${s.base.grupos.find((g) => g.grupo === Number(f.grupo))?.rotulo || f.grupo}` });
    return lista;
  }
  function removerChip(chave) {
    if (chave === "ibge") s.ibge = null;
    else if (chave.startsWith("perfil:")) alternarPerfil(chave.slice(7));
    else if (chave === "tamanho") definir({ tamanho: undefined, area_min: undefined, area_max: undefined });
    else definir({ [chave]: undefined });
  }

  function facetas(r = {}) {
    const f = s.f;
    const ativos = new Set(f.perfis || []);
    const conta = (obj, k) => (obj ? obj[k] ?? 0 : null);
    const perfil = (codigo) => ({ rotulo: s.base.perfil[codigo]?.rotulo || codigo, ativo: ativos.has(codigo), contagem: conta(r.perfis, codigo), acao: { tipo: "perfil", v: codigo } });
    return [
      { id: "etapa", titulo: "Etapa da análise", opcoes: ETAPAS.filter(([v]) => v !== "outro" || r.condicoes?.outro).map(([v, t]) => ({ rotulo: t, ativo: f.condicao === v, contagem: conta(r.condicoes, v), acao: { tipo: "campo", k: "condicao", v } })) },
      { id: "tempo", titulo: "Tempo desde a criação", opcoes: TEMPOS.map(([v, t]) => ({ rotulo: t, ativo: Number(f.anos_min) === v, acao: { tipo: "campo", k: "anos_min", v } })) },
      { id: "ambiental", titulo: "Ambiental e sobreposições", multipla: true, opcoes: AMBIENTAIS.map(perfil) },
      { id: "ibama", titulo: "Fiscalização do IBAMA", multipla: true, opcoes: FISCALIZACAO.map(perfil) },
      { id: "entre-cars", titulo: "Sobreposição entre CARs", multipla: true, opcoes: ENTRE_CARS.map(perfil) },
      { id: "situacao", titulo: "Situação do cadastro", opcoes: SITUACOES.map(([v, t]) => ({ rotulo: t, ativo: f.status === v, contagem: conta(r.status, v), acao: { tipo: "campo", k: "status", v } })) },
      { id: "tipo", titulo: "Tipo de imóvel", opcoes: TIPOS.map(([v, t]) => ({ rotulo: t, ativo: f.tipo === v, acao: { tipo: "campo", k: "tipo", v } })) },
      { id: "tamanho", titulo: "Tamanho", opcoes: [...TAMANHOS.map(([v, t]) => ({ rotulo: t, ativo: f.tamanho === v, acao: { tipo: "tamanho", v } })), perfil("acima_15_modulos")] },
      { id: "prioridade", titulo: "Prioridade sugerida", opcoes: [25, 50, 75].map((v) => ({ rotulo: `${v} ou mais`, ativo: Number(f.prioridade_min) === v, acao: { tipo: "campo", k: "prioridade_min", v } })) },
      { id: "mudancas", titulo: "Mudanças recentes", opcoes: MUDANCAS.map(([k, t]) => ({ rotulo: t, ativo: Boolean(f[k]), acao: { tipo: "mudanca", k } })) },
      { id: "outros", titulo: "Outros perfis", multipla: true, opcoes: OUTROS_PERFIS.map(perfil) },
      ...(s.base.grupos.length ? [{ id: "padrao", titulo: "Padrão encontrado (K-Means)", opcoes: s.base.grupos.map((g) => ({ rotulo: g.rotulo, ativo: f.grupo !== undefined && Number(f.grupo) === g.grupo, contagem: g.total, acao: { tipo: "campo", k: "grupo", v: g.grupo } })) }] : []),
    ];
  }
  function aplicarOpcao(acao) {
    const f = s.f;
    if (acao.tipo === "perfil") alternarPerfil(acao.v);
    else if (acao.tipo === "campo") definir({ [acao.k]: String(f[acao.k]) === String(acao.v) ? undefined : acao.v });
    else if (acao.tipo === "tamanho") {
      const t = TAMANHOS.find(([v]) => v === acao.v);
      definir(f.tamanho === acao.v ? { tamanho: undefined, area_min: undefined, area_max: undefined } : { tamanho: acao.v, area_min: t[2] || undefined, area_max: t[3] ?? undefined });
    } else if (acao.tipo === "mudanca") {
      const ligado = Boolean(f[acao.k]);
      definir({ analisado_desde: undefined, alterado_desde: undefined, atualizado_desde: undefined, ...(ligado ? {} : { [acao.k]: "30" }) });
    }
  }
  const atalhoAtivo = () => ATALHOS.find((a) => JSON.stringify(Object.entries(a.filtros).sort()) === JSON.stringify(Object.entries(s.f).sort()))?.id || null;

  /* ---------- Estrutura ---------- */
  const tip = (...partes) => `data-tip="${esc(partes.filter((p) => p !== null && p !== undefined && p !== "").join("|"))}"`;
  const info = (termo) => `<button type="button" class="rd-info" data-termo="${esc(termo)}" aria-label="O que é ${esc(termo)}?">i</button>`;

  const ICONES = {
    busca: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', camadas: '<path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5"/>',
    mapa: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', sat: '<path d="M4 5h16v14H4z"/><path d="m4 16 5-5 4 4 3-3 4 4"/><circle cx="9" cy="9" r="1.4"/>',
    grafico: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', mais: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>',
    alvo: '<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', radar: '<circle cx="12" cy="12" r="9"/><path d="M12 12 18 6"/><circle cx="12" cy="12" r="4"/>',
    credito: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>', livro: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/>',
    lista: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', baixar: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>', sobe: '<path d="m6 15 6-6 6 6"/>',
  };
  const ic = (nome) => `<svg class="rd-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nome]}</svg>`;
  const INCORPORADO = document.body.classList.contains("embed");
  const navegacao = [["radar", "Radar", "radar"], ["consulta", "Consulta", "busca"], ["credito", "Crédito", "credito"], ["assistente", "Assistente", "chat"], ["conhecimento", "Conhecer", "livro"]]
    .map(([area, texto, icone]) => `<a href="#${area}"${area === "radar" ? ' aria-current="page"' : ""}>${ic(icone)}<span>${texto}</span></a>`).join("");

  raiz.innerHTML = `
    <div class="rd-app" id="rd-painel" data-folha="">
      <h1 class="sr-only">Radar da fila do CAR</h1>
      <div id="rd-mapa" class="rd-mapa" aria-label="Mapa dos imóveis"></div>
      ${INCORPORADO ? "" : `<nav class="rd-nav" aria-label="Áreas"><a class="rd-marca-app" href="/" aria-label="CAR em Recorte, início"><span class="brand-mark" aria-hidden="true"><span></span></span></a>${navegacao}</nav>`}

      <div class="rd-topo">
        <div class="rd-fl rd-barra">
          <form class="rd-coord" id="rd-coord" role="search">
            ${ic("busca")}
            <input id="rd-coord-texto" autocomplete="off" spellcheck="false" enterkeyhint="search" role="combobox" aria-expanded="false" aria-controls="rd-sugestoes" aria-autocomplete="list"
              aria-label="Buscar por código do CAR, município ou coordenada" placeholder="Código do CAR, município ou coordenada" title="Código: MA-2110500-5F44CD31… · Coordenada: -3.45, -44.31 · 3°27'S 44°18'O · UTM 23S 512345 9618765">
            <button type="button" class="rd-x" id="rd-busca-x" aria-label="Limpar busca" hidden>${ic("x")}</button>
          </form>
          <div class="rd-seg" role="group" aria-label="Fundo do mapa">
            <button type="button" data-fundo="carto">${ic("mapa")}Mapa</button><button type="button" data-fundo="sat">${ic("sat")}Satélite</button>
          </div>
          <div class="rd-sugestoes" id="rd-sugestoes" role="listbox" hidden></div>
        </div>
        <div class="rd-acoes">
          <button type="button" class="rd-fl rd-ac rd-so-cel" data-folha-abrir="camadas" aria-label="Camadas e filtros" aria-expanded="false">${ic("camadas")}<b class="rd-contador" id="rd-n-filtros" hidden></b></button>
          <button type="button" class="rd-fl rd-ac rd-so-cel" data-folha-abrir="grafico" aria-label="Gráfico e legenda" aria-expanded="false">${ic("grafico")}</button>
          <button type="button" class="rd-fl rd-ac" data-gaveta="imoveis" id="rd-ver" aria-label="Lista de imóveis" title="Lista de imóveis, mudanças e dados">${ic("lista")}<span>Lista</span></button>
          <div class="rd-baixar">
            <button type="button" class="rd-fl rd-ac" id="rd-baixar" aria-haspopup="menu" aria-expanded="false" aria-label="Baixar o recorte" title="Baixar o recorte em CSV, Shapefile, GeoPackage, KML ou GeoJSON">${ic("baixar")}<span>Baixar</span></button>
            <div class="rd-fl rd-menu" id="rd-menu-baixar" role="menu" hidden></div>
          </div>
          ${INCORPORADO ? "" : `<button type="button" class="rd-fl rd-ac rd-so-cel" id="rd-posicao" aria-label="Minha posição">${ic("alvo")}</button>`}
        </div>
      </div>
      <div class="rd-fl rd-zoom"><button type="button" data-zoom="1" aria-label="Aproximar">${ic("mais")}</button><button type="button" data-zoom="-1" aria-label="Afastar">${ic("menos")}</button></div>
      <div class="rd-avisos">
        <div id="rd-chips" class="rd-chips"></div>
        <p id="rd-erro" class="rd-erro" role="alert" hidden></p>
        <p id="rd-mapa-nota" class="rd-mapa-nota" hidden></p>
      </div>

      <div class="rd-direita">
        <section class="rd-fl rd-cam" aria-label="Camadas e filtros">
          <header class="rd-abas" role="tablist">
            <button type="button" role="tab" data-aba="camadas" aria-selected="true">Camadas</button>
            <button type="button" role="tab" data-aba="filtros" aria-selected="false" id="rd-abrir-trilho">Filtros</button>
            <button type="button" class="rd-x rd-so-cel" data-folha-abrir="" aria-label="Fechar">${ic("x")}</button>
          </header>
          <div class="rd-rolagem" data-aba-painel="camadas" id="rd-camadas"></div>
          <div class="rd-rolagem rd-filtros" data-aba-painel="filtros" hidden>
            <label class="rd-campo">Estado<select id="rd-uf"></select></label>
            <label class="rd-campo">Município<select id="rd-municipio"><option value="">Todo o estado</option></select></label>
            <div id="rd-grupos"></div>
            <div class="rd-trilho-pe">
              <button type="button" class="rd-botao-sec" id="rd-area">Filtrar área visível do mapa</button>
              <button type="button" class="rd-botao-sec" id="rd-limpar">Limpar filtros</button>
              <button type="button" class="rd-origem" id="rd-origem" data-gaveta="dados"></button>
            </div>
          </div>
        </section>
        <section class="rd-fl rd-graf" aria-label="Gráfico e legenda do mapa">
          <header class="rd-sel"><label><small id="rd-tema-papel">Cor do mapa</small><select id="rd-tema" aria-label="Gráfico"></select></label><span id="rd-tema-info"></span>
            <button type="button" class="rd-x rd-so-cel" data-folha-abrir="" aria-label="Fechar">${ic("x")}</button></header>
          <div id="rd-grafico"></div>
        </section>
      </div>

      <section class="rd-fl rd-insp" id="rd-insp" aria-live="polite">
        <button type="button" class="rd-x rd-insp-x" id="rd-achado-x" aria-label="Fechar">${ic("x")}</button>
        <div id="rd-achado" hidden></div>
        <div id="rd-resumo"></div>
      </section>
      <button type="button" class="rd-fl rd-reabrir" id="rd-reabrir" hidden>${ic("sobe")}<span></span></button>
    </div>

    <div class="rd-gaveta" id="rd-gaveta" role="dialog" aria-modal="true" aria-labelledby="rd-gaveta-titulo" hidden>
      <div class="rd-gaveta-cabeca">
        <div class="rd-alternar" role="tablist" aria-label="Painéis">
          <button type="button" role="tab" data-gaveta="imoveis">Imóveis</button>
          <button type="button" role="tab" data-gaveta="mudancas">Mudanças</button>
          <button type="button" role="tab" data-gaveta="dados">Sobre os dados</button>
        </div>
        <h2 id="rd-gaveta-titulo" class="sr-only">Detalhes do recorte</h2>
        <button type="button" class="rd-icone" id="rd-fechar" aria-label="Fechar">×</button>
      </div>
      <div class="rd-gaveta-corpo">
        <div data-painel="imoveis">
          <div class="rd-lista-topo"><p id="rd-lista-total" class="rd-nota"></p>
            <label class="rd-ordem">Ordenar<select id="rd-ordem"><option value="prioridade">Maior prioridade</option><option value="antiguidade">Mais antigos</option><option value="area">Maior área</option></select></label></div>
          <div id="rd-tabela"></div><div id="rd-paginas"></div><p class="rd-nota" id="rd-aviso"></p>
        </div>
        <div data-painel="mudancas">
          <div class="rd-lista-topo"><div><h3>Linha do tempo da fila</h3><p class="rd-nota" id="rd-historico-nota"></p></div>
            <label class="rd-ordem">Etapa<select id="rd-etapa">${ETAPAS.filter(([v]) => v !== "outro").map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label></div>
          <div id="rd-evolucao"></div>
          <h3 class="rd-sub">Mudanças registradas por dia</h3><div id="rd-movimentos"></div>
        </div>
        <div data-painel="dados">
          <div class="rd-lista-topo"><div><h3>Como estes dados chegam aqui</h3><p class="rd-nota">O Radar lê um índice local. Só a rotina abaixo consulta o SICAR, aos poucos e com limites.</p></div><span id="sync-ao-vivo" class="sync-ao-vivo" hidden>Atualizando</span></div>
          <div id="sync-kpis" class="sync-kpis"></div>
          <h3 class="sync-sub">Etapas da rotina</h3><ol id="sync-etapas" class="sync-etapas"></ol>
          <div class="sync-grade">
            <div><h3 class="sync-sub">Chamadas ao SICAR por dia</h3><div id="sync-dias"></div></div>
            <div><h3 class="sync-sub">Proteções</h3><ul id="sync-regras" class="sync-regras"></ul></div>
          </div>
          <h3 class="sync-sub">Últimas execuções</h3>
          <div class="radar-tabela sync-card"><table><thead><tr><th>Tarefa</th><th>Início</th><th class="num">Duração</th><th class="num">Chamadas</th><th class="num">Transferido</th><th class="num">Lidos</th><th class="num">Novos</th><th class="num">Alterados</th><th class="num">Removidos</th><th>Resultado</th></tr></thead><tbody id="sync-execucoes"></tbody></table></div>
          <h3 class="sync-sub">Como cada perfil é calculado</h3>
          <div class="radar-tabela"><table><thead><tr><th>Perfil</th><th>Regra</th><th>Fonte</th><th class="num">Peso</th></tr></thead><tbody id="rd-regras"></tbody></table></div>
          <h3 class="sync-sub">Padrões encontrados (K-Means)</h3><p class="rd-nota" id="rd-qualidade"></p>
        </div>
      </div>
    </div>
    <div class="rd-veu" id="rd-veu" hidden></div>
    <div class="rd-tip" id="rd-tip" role="tooltip" hidden></div>`;

  /* ---------- Filtros ---------- */
  function renderTrilho() {
    const ativo = atalhoAtivo();
    const r = s.recorte || {};
    const atalhos = `<details class="rd-grupo" data-id="atalhos" ${abertas.has("atalhos") ? "open" : ""}>
      <summary><span>Atalhos</span>${ativo ? '<b class="rd-contador">1</b>' : ""}</summary>
      <div class="rd-atalhos">${ATALHOS.map((a) => `<button type="button" class="rd-atalho${ativo === a.id ? " ativo" : ""}" data-atalho="${a.id}" aria-pressed="${ativo === a.id}" ${tip(a.titulo, a.texto)}>${esc(a.titulo)}</button>`).join("")}</div></details>`;
    $("rd-grupos").innerHTML = atalhos + facetas(r).map((g) => {
      const n = g.opcoes.filter((o) => o.ativo).length;
      return `<details class="rd-grupo" data-id="${g.id}" ${abertas.has(g.id) ? "open" : ""}>
        <summary><span>${esc(g.titulo)}</span>${n ? `<b class="rd-contador">${n}</b>` : ""}</summary>
        <div class="rd-opcoes">${g.opcoes.map((o) => `<button type="button" class="rd-opcao${o.ativo ? " ativa" : ""}${o.contagem === 0 && !o.ativo ? " zerada" : ""}" role="${g.multipla ? "checkbox" : "radio"}" aria-checked="${o.ativo}" data-acao='${esc(JSON.stringify(o.acao))}'>
          <span class="rd-marcador" aria-hidden="true"></span><span class="rd-opcao-rotulo">${esc(o.rotulo)}</span>${o.contagem !== null && o.contagem !== undefined ? `<span class="rd-opcao-n">${compacto(o.contagem)}</span>` : ""}</button>`).join("")}</div></details>`;
    }).join("");
  }

  function renderFaixa() {
    const lista = chips();
    const filtros = lista.filter((c) => c.chave !== "ibge");
    $("rd-chips").innerHTML = filtros.length
      ? `${filtros.map((c) => `<span class="rd-chip">${esc(c.texto)}<button type="button" data-chip="${esc(c.chave)}" aria-label="Remover ${esc(c.texto)}">${ic("x")}</button></span>`).join("")}${filtros.length > 1 ? '<button type="button" class="rd-chip rd-chip-limpar" data-limpar>Limpar</button>' : ""}`
      : "";
    $("rd-abrir-trilho").innerHTML = filtros.length ? `Filtros <b class="rd-contador">${filtros.length}</b>` : "Filtros";
    $("rd-n-filtros").hidden = !filtros.length;
    $("rd-n-filtros").textContent = filtros.length;
    $("rd-municipio").value = s.ibge || "";
    sincronizarBusca();
  }

  /* ---------- Resumo do território ---------- */
  const nomeUf = () => s.base.estados.find((e) => e.uf === s.uf)?.nome || s.uf;
  const filtrado = () => Object.keys(s.f).length > 0;

  function renderResumo(r) {
    const p = r.perfis || {};
    const m = s.ibge ? s.base.municipio[s.ibge] : null;
    const e = s.base.status?.estados.find((x) => x.uf === s.uf);
    const kpi = (valor, rotulo, dica) => `<div ${dica}><b>${valor}</b><span>${rotulo}</span></div>`;
    const territorio = m ? `${esc(m.municipio)}, ${esc(s.uf)}` : esc(nomeUf());
    $("rd-resumo").innerHTML = `<div class="rd-insp-topo"><h2>${territorio}</h2>
        <p>${filtrado() ? "Recorte filtrado" : m ? "Município" : `${numero(s.base.municipios.length)} municípios`}${e?.marca ? ` · <button type="button" class="rd-link" data-gaveta="dados">dados do SICAR até ${dataBr(e.marca)}</button>` : ""}</p></div>
      <div class="rd-ft">
        ${kpi(numero(r.total), "imóveis", tip("Imóveis no recorte", `${numero(r.total)} imóveis`, `${hectares(r.area_ha || 0)} declarados`, `${numero(r.municipios_no_recorte)} municípios`))}
        ${kpi(`${decimal(r.sem_analise_pct)}%`, "aguardando", tip("Aguardando análise", `${numero(r.sem_analise)} imóveis`, "Condição informada pelo SICAR"))}
        ${kpi(r.idade_mediana_anos !== null ? `${decimal(r.idade_mediana_anos)} anos` : "—", "espera mediana", tip("Espera mediana", "Tempo desde a criação, para quem aguarda análise", r.idade_p90_anos !== null ? `10% esperam ${decimal(r.idade_p90_anos)} anos ou mais` : "Nenhum aguardando análise"))}
        ${kpi(compacto(p.fila_5_anos || 0), "há 5+ anos", tip("Na fila há 5 anos ou mais", `${numero(p.fila_5_anos || 0)} imóveis`, `${numero(p.fila_10_anos || 0)} há 10 anos ou mais`))}
      </div>
      ${m ? '<div class="rd-ligadas" id="rd-ligadas"></div><button type="button" class="rd-link" data-voltar-uf>Ver todos os municípios</button>' : `<div class="rd-rk"><label class="rd-rk-topo"><span>Municípios por</span><select id="rd-metrica" aria-label="Medida do ranking de municípios">${Object.entries(METRICAS).map(([v, [t]]) => `<option value="${v}">${t}</option>`).join("")}</select></label><div id="rd-ranking"></div></div>`}`;
    $("rd-reabrir").querySelector("span").textContent = m ? m.municipio : nomeUf();
    renderRanking();
    renderLigadas();
  }

  /* Camadas ligadas no município: quantos imóveis são e um atalho para a lista deles. */
  function renderLigadas() {
    const alvo = $("rd-ligadas");
    if (!alvo) return;
    const ligadas = camadasLigadas().filter((c) => CAMADAS[c].perfil && !(s.f.perfis || []).includes(CAMADAS[c].perfil));
    alvo.innerHTML = ligadas.map((c) => {
      const n = s.recorte?.perfis?.[CAMADAS[c].perfil] || 0;
      return `<button type="button" data-listar="${CAMADAS[c].perfil}" ${n ? "" : "disabled"}><i style="--c:${CAMADAS[c].escuro}"></i><span>${CAMADAS[c].rotulo}</span><b>${numero(n)}</b><em>${n ? "Ver lista" : "nenhum"}</em></button>`;
    }).join("");
  }

  function renderRanking() {
    const r = s.recorte;
    const alvo = $("rd-ranking");
    if (!r || !alvo) return;
    const chave = s.metrica || (filtrado() ? "recorte" : "fila_5_pct");
    $("rd-metrica").value = chave;
    const [rotulo, valor, formato] = METRICAS[chave];
    const recorte = chave === "recorte";
    const fonte = recorte ? r.municipios.map((m) => ({ ...s.base.municipio[m.ibge], ...m })) : s.base.municipios;
    const lista = fonte.filter((m) => Number.isFinite(valor(m)) && (chave !== "fila_5_pct" || m.total >= 500)).sort((a, b) => valor(b) - valor(a)).slice(0, 5);
    alvo.innerHTML = (lista.map((m) => `<button type="button" data-rank="m:${m.ibge}" ${tip(m.municipio, `${rotulo}: ${formato(valor(m))}`, `No município: ${numero(s.base.municipio[m.ibge]?.sem_analise)} sem análise, ${numero(s.base.municipio[m.ibge]?.fila_5_anos)} há 5+ anos`, "Clique para abrir")}><span>${esc(m.municipio)}${recorte ? "" : `<em>${numero(m.total)} imóveis</em>`}</span><b>${formato(valor(m))}</b></button>`).join("") || '<p class="rd-vazio">Nada para mostrar neste recorte.</p>')
      + (!recorte && filtrado() ? '<p class="rd-nota">Medida sobre o município inteiro, sem os filtros.</p>' : "")
      + (chave === "fila_5_pct" ? '<p class="rd-nota rd-so-pc">Municípios com 500 imóveis ou mais.</p>' : "");
  }

  /* ---------- Gráfico, que também é a legenda do mapa ---------- */
  const TEMAS = { tempo: "Tempo na fila", prioridade: "Prioridade sugerida", etapa: "Etapa da análise", anos: "Cadastros por ano", perfis: "Perfis", padroes: "Padrões encontrados" };
  const TEMAS_UF = { fila_5_pct: "% na fila há 5 anos ou mais", recorte: "Imóveis no recorte", sem_analise_pct: "% aguardando análise", idade_mediana_anos: "Espera mediana" };
  const noEstado = () => !s.ibge && !s.f.bbox;
  // Camada ligada sem nenhum imóvel aqui não conta: senão o mapa perde a cor sem mostrar nada no lugar.
  const indicios = () => INDICIOS.filter((c) => s.camadas.has(c) && s.dadosMapa?.features.some((f) => f.properties.camadas?.includes(c)));
  // Com indício ligado, satélite ou imóvel em foco, a cor fica só para o que precisa saltar.
  const corLigada = () => noEstado() || (!s.circulos && s.fundo === "carto" && (!indicios().length || filtrado()) && !s.foco);
  const temasDoMapa = () => (noEstado() ? (filtrado() ? ["recorte"] : Object.keys(TEMAS_UF)) : ["tempo", "prioridade"]);

  function linhas(itens, maior = Math.max(1, ...itens.map((i) => i.n))) {
    return `<div class="rd-tp">${itens.map((i) => {
      const tag = i.attr ? "button" : "div";
      return `<${tag} ${i.attr ? 'type="button"' : ""} class="rd-hbarra${i.ativo ? " ativa" : ""}${i.cor ? "" : " sem-cor"}" ${i.attr || ""} ${i.tip || ""}>${i.cor ? `<s style="background:${i.cor}"></s>` : ""}<span>${esc(i.rotulo)}</span><strong>${i.valor ?? numero(i.n)}</strong>${i.semBarra ? "" : `<em><i style="width:${(100 * i.n) / maior}%"></i></em>`}</${tag}>`;
    }).join("")}</div>`;
  }

  function colunas(itens) {
    const maior = Math.max(1, ...itens.map((i) => i.total));
    return `<div class="rd-colunas">${itens.map((i) => `<div class="rd-col" ${i.tip}><div class="rd-col-area"><div class="rd-col-barra" style="height:${i.total ? Math.max(2, (100 * i.total) / maior) : 0}%">
        ${i.total - i.parado ? `<i class="rd-cor-demais" style="flex:${i.total - i.parado}"></i>` : ""}${i.parado ? `<i class="rd-cor-parado" style="flex:${i.parado}"></i>` : ""}</div></div><span>${esc(i.rotulo)}</span></div>`).join("")}</div>
      <p class="rd-leg"><i class="rd-cor-parado"></i>Aguardando análise <i class="rd-cor-demais"></i>Demais</p>`;
  }

  function classesUf() {
    const c = s.classesUf;
    if (!c) return [];
    const n = c.rotulos.length;
    const contagem = Array(n).fill(0);
    let nenhum = 0;
    for (const m of s.base.municipios) { const k = c.classe(m.ibge); k === null ? nenhum++ : contagem[k]++; }
    return [...c.rotulos.map((rotulo, i) => ({ rotulo, n: contagem[i], cor: c.cores[i], tip: tip(rotulo, `${numero(contagem[i])} municípios`) })),
      ...(nenhum ? [{ rotulo: "Nenhum no recorte", n: nenhum, cor: FORA_DA_FILA, semBarra: true }] : [])];
  }

  function renderGrafico() {
    const r = s.recorte;
    if (!r) return;
    const doMapa = temasDoMapa();
    const opcoes = [...doMapa, ...Object.keys(TEMAS).filter((t) => !doMapa.includes(t))];
    const camadaUf = noEstado() && s.camadaUf;
    if (!opcoes.includes(s.tema)) s.tema = noEstado() ? (doMapa.includes(s.corUf) ? s.corUf : doMapa[0]) : s.cor;
    if (camadaUf) { s.tema = doMapa.includes(s.tema) ? s.tema : doMapa[0]; }
    const tema = s.tema;
    const pinta = corLigada();
    const ehCor = pinta && (doMapa.includes(tema) || camadaUf);
    const rotulo = (t) => (camadaUf && t === tema ? CAMADAS[s.camadaUf].rotulo : TEMAS_UF[t] || TEMAS[t]);
    const lista = (ts) => ts.map((t) => `<option value="${t}"${t === tema ? " selected" : ""}>${rotulo(t)}</option>`).join("");
    $("rd-tema").innerHTML = `<optgroup label="Cor do mapa">${lista(doMapa)}</optgroup><optgroup label="Outros gráficos">${lista(opcoes.filter((t) => !doMapa.includes(t)))}</optgroup>`;
    $("rd-tema-papel").textContent = ehCor ? "Cor do mapa" : "Gráfico";
    $("rd-tema-info").innerHTML = tema === "etapa" ? info("Condição") : tema === "prioridade" ? info("Prioridade sugerida") : "";
    let html = "";
    if (noEstado() && (doMapa.includes(tema) || camadaUf)) html = `${linhas(classesUf())}<p class="rd-nota">${camadaUf ? "Imóveis por município; barras" : "Barras"}: número de municípios em cada faixa.</p>`;
    else if (tema === "tempo") {
      const pintaTempo = pinta && !noEstado() && s.cor === "tempo";
      html = linhas(FAIXAS.map(([k, t], i) => ({ rotulo: t, n: r.faixas_fila[k] || 0, cor: pintaTempo && RAMPA[i], tip: tip(t, `${numero(r.faixas_fila[k] || 0)} imóveis aguardando análise`, `${pctTexto(r.faixas_fila[k] || 0, r.sem_analise)}% dos que aguardam`) })))
        + (pintaTempo ? linhas([{ rotulo: "Fora da fila de análise", n: r.total - r.sem_analise, cor: FORA_NO_LIMITE, semBarra: true }]) : "");
    } else if (tema === "prioridade") {
      const pintaPrio = pinta && !noEstado() && s.cor === "prioridade";
      html = linhas(PRIORIDADES.map(([k, t, cor]) => ({ rotulo: t.replace("–", " a "), n: r.faixas_prioridade[k] || 0, cor: pintaPrio && cor, tip: tip(`Prioridade ${t}`, `${numero(r.faixas_prioridade[k] || 0)} imóveis`, `${pctTexto(r.faixas_prioridade[k] || 0, r.total)}% do recorte`) })));
    } else if (tema === "etapa") {
      html = linhas(ETAPAS.filter(([v]) => v !== "outro" || r.condicoes.outro).map(([v, t, d]) => ({ rotulo: t, n: r.condicoes[v] || 0, ativo: s.f.condicao === v, attr: `data-etapa="${v}"`, tip: tip(t, `${numero(r.condicoes[v] || 0)} imóveis · ${pctTexto(r.condicoes[v] || 0, r.total)}%`, d, "Clique para filtrar") })));
    } else if (tema === "anos") {
      const anos = r.coortes.filter((c) => c.total);
      html = anos.length ? colunas(anos.map((c) => ({ rotulo: String(c.ano).slice(2), total: c.total, parado: c.sem_analise || 0, tip: tip(`Criados em ${c.ano}`, `${numero(c.total)} cadastros`, `${numero(c.sem_analise || 0)} aguardando análise (${pctTexto(c.sem_analise || 0, c.total)}%)`) }))) : '<p class="rd-vazio">Sem datas de criação neste recorte.</p>';
    } else if (tema === "perfis") {
      const fora = new Set(["sem_analise", "em_analise", "analisado_conforme", "status_cancelado"]);
      const itens = Object.entries(r.perfis).filter(([k, n]) => !fora.has(k) && n).sort((a, b) => b[1] - a[1]).slice(0, 8);
      html = itens.length ? linhas(itens.map(([k, n]) => {
        const p = s.base.perfil[k] || {};
        return { rotulo: p.rotulo || k, n, ativo: (s.f.perfis || []).includes(k), attr: `data-rank="p:${k}"`, tip: tip(p.rotulo || k, `${numero(n)} imóveis · ${pctTexto(n, r.total)}%`, p.descricao, `Peso ${p.peso ?? "—"} na prioridade`, "Clique para somar ao filtro") };
      })) : '<p class="rd-vazio">Nada para mostrar neste recorte.</p>';
    } else if (tema === "padroes") {
      html = s.base.grupos.length ? linhas(s.base.grupos.map((g) => ({ rotulo: g.rotulo, n: g.total, ativo: s.f.grupo !== undefined && Number(s.f.grupo) === g.grupo, attr: `data-rank="g:${g.grupo}"`, tip: tip(g.rotulo, `${numero(g.total)} imóveis no estado`, `Área mediana ${decimal(g.area_mediana_ha)} ha · ${decimal(g.anos_medianos)} anos`, `${decimal(g.sem_analise_pct, 0)}% sem análise`, "Grupo do K-Means · clique para filtrar") }))) + '<p class="rd-nota">Contagem no estado inteiro.</p>' : '<p class="rd-vazio">Os padrões aparecem depois do processamento da base.</p>';
    }
    // Gráfico diferente da cor do mapa: a legenda continua à vista, resumida.
    if (pinta && !ehCor) html += miniLegenda();
    else if (pinta && !noEstado() && tema !== s.cor) html += miniLegenda();
    $("rd-grafico").innerHTML = html;
  }

  function miniLegenda() {
    if (noEstado()) {
      const c = s.classesUf;
      return c ? `<p class="rd-mini-leg"><span>Cor do mapa: ${esc(c.titulo)}</span>${c.rotulos.map((t, i) => `<em><s style="background:${c.cores[i]}"></s>${esc(t)}</em>`).join("")}</p>` : "";
    }
    const itens = s.cor === "tempo" ? [...FAIXAS.map(([, , curto], i) => [curto, RAMPA[i]]), ["fora da fila", FORA_NO_LIMITE]] : PRIORIDADES.map(([, t, cor]) => [t, cor]);
    return `<p class="rd-mini-leg"><span>Cor do mapa: ${s.cor === "tempo" ? "anos na fila" : "prioridade"}</span>${itens.map(([t, cor]) => `<em><s style="background:${cor}"></s>${t}</em>`).join("")}</p>`;
  }

  /* ---------- Camadas ---------- */
  function renderCamadas() {
    const r = s.recorte;
    if (!r) return;
    const uf = noEstado();
    const cor = (c) => CAMADAS[c].escuro;
    const linha = (c, rotulo, n, ligada, attr = `data-camada="${c}"`) => `<button type="button" class="rd-lin" role="switch" aria-checked="${ligada}" ${attr} ${n || ligada ? "" : "disabled"}><i class="${CAMADAS[c]?.traco ? `traco-${c}` : ""}" style="--c:${CAMADAS[c] ? cor(c) : "#e9efe4"}"></i><span>${rotulo}</span><b>${n === null ? "" : numero(n)}</b><em class="rd-sw"></em></button>`;
    if (uf) {
      const conta = (c) => r.perfis?.[CAMADAS[c].perfil] || 0;
      $("rd-camadas").innerHTML = `<h3>Indícios para verificar</h3>${["emb", "qui", "uc", "app"].map((c) => linha(c, CAMADAS[c].rotulo, conta(c), s.camadaUf === c, `data-camada-uf="${c}"`)).join("")}
        <p class="rd-nota">No estado, cada camada pinta os municípios pela quantidade de imóveis. Os limites aparecem ao abrir um município.</p>`;
      return;
    }
    const feicoes = s.dadosMapa?.features || [];
    const conta = (c) => feicoes.filter((f) => f.properties.camadas?.includes(c)).length;
    $("rd-camadas").innerHTML = feicoes.length
      ? `<h3>Indícios para verificar</h3>${INDICIOS.map((c) => linha(c, CAMADAS[c].rotulo, conta(c), s.camadas.has(c))).join("")}
        <h3>Base</h3>${linha("todos", "Todos os limites", feicoes.length, s.todos)}${["app", "uc"].map((c) => linha(c, CAMADAS[c].rotulo, conta(c), s.camadas.has(c))).join("")}`
      : `<h3>Indícios para verificar</h3>${["emb", "qui", "uc", "app"].map((c) => linha(c, CAMADAS[c].rotulo, r.perfis?.[CAMADAS[c].perfil] || 0, s.camadas.has(c))).join("")}
        <p class="rd-nota">Os limites deste recorte ainda não estão no índice espacial. As camadas valem para a contagem, a lista e o CSV.</p>`;
  }

  /* ---------- Mapa ---------- */
  const faixa = (p) => (p >= 75 ? 3 : p >= 50 ? 2 : p >= 25 ? 1 : 0);
  const escuroNoMapa = () => s.fundo === "sat";
  const FUNDOS = {
    carto: ["https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }],
    // Uso não comercial, com a atribuição pedida pela EOX. Trocar o satélite é trocar esta linha e o img-src do Nginx.
    sat: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg", { maxNativeZoom: 15, maxZoom: 18, attribution: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by <a href="https://maps.eox.at" target="_blank" rel="noopener">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2024)' }],
  };
  let pedidoMapa = 0;

  function criarMapa() {
    // Zoom pelo scroll com passo fino; renderizador canvas com folga para arrastar sem "buracos".
    s.mapa = L.map($("rd-mapa"), {
      renderer: L.canvas({ padding: 0.5, tolerance: 4 }), scrollWheelZoom: true, wheelPxPerZoomLevel: 90, zoomControl: false,
      wheelDebounceTime: 25, zoomSnap: 0.25, zoomDelta: 0.5, inertiaDeceleration: 2600,
    }).setView([-5, -45], 6);
    s.mapa.attributionControl.setPrefix(false);
    s.camada = L.layerGroup().addTo(s.mapa);
    s.mapa.on("zoomend", () => s.reestilizar?.());
    s.mapa.on("click", (e) => {
      if (noEstado() && s.mapa.getZoom() < 10) return;
      identificar(new URLSearchParams({ coordenada: `${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}` }), false);
    });
    aplicarFundo();
  }

  function aplicarFundo() {
    raiz.querySelectorAll("[data-fundo]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fundo === s.fundo)));
    if (!s.mapa) return;
    const [url, opcoes] = FUNDOS[s.fundo];
    s.ladrilhos?.remove();
    s.ladrilhos = L.tileLayer(url, { keepBuffer: 4, updateWhenZooming: false, ...opcoes }).addTo(s.mapa);
    $("rd-mapa").classList.toggle("sat", escuroNoMapa());
  }

  function trocarFundo(fundo) {
    s.fundo = fundo;
    try { localStorage.setItem("radar-fundo", fundo); } catch { /* sem armazenamento, vale só nesta visita */ }
    aplicarFundo();
    desenhar();
    if (s.destaqueFeature) pintarDestaque();
  }

  /* Espaço coberto pelos painéis, para o enquadramento não esconder o imóvel atrás deles. */
  function margens() {
    const mapa = $("rd-mapa").getBoundingClientRect();
    const visivel = (sel) => { const el = raiz.querySelector(sel); return el && el.offsetParent !== null ? el.getBoundingClientRect() : null; };
    const barra = visivel(".rd-barra"), dir = visivel(".rd-cam") || visivel(".rd-graf"), insp = visivel(".rd-insp"), nav = visivel(".rd-nav");
    const navLateral = nav && nav.height > nav.width;
    const esq = (navLateral ? nav.width : 0) + 24;
    const base = nav && !navLateral ? nav.height + 40 : 40;
    const lateral = mapa.width > 760 && mapa.height > 520 && dir;
    const inspAlto = insp && insp.height > mapa.height * 0.3 && mapa.width > 1000;
    if (mapa.height <= 520 && mapa.width > 520) return { paddingTopLeft: [insp ? insp.right - mapa.left + 14 : 14, 78], paddingBottomRight: [14, 24] };
    return {
      paddingTopLeft: [inspAlto ? insp.right - mapa.left + 20 : lateral ? esq + 20 : 14, (barra ? barra.bottom - mapa.top : 0) + (lateral ? 24 : 70)],
      paddingBottomRight: [lateral ? mapa.right - dir.left + 20 : 14, insp && !inspAlto ? Math.min(mapa.bottom - insp.top + 16, mapa.height * 0.55) : base],
    };
  }

  // Só enquadra o que cai no Brasil: um limite com metros no lugar de graus levava o mapa ao mundo inteiro.
  function enquadrar(limites, opcoes) {
    if (!limites.isValid() || limites.getSouth() < -34.5 || limites.getNorth() > 6 || limites.getWest() < -74.5 || limites.getEast() > -28) return false;
    s.mapa.fitBounds(limites, { ...margens(), animate: false, ...opcoes });
    return true;
  }

  // Um só tooltip e um só destaque por camada, em vez de um por polígono: milhares de limites ficam leves.
  function interativo(grupo, texto) {
    let ativo = null;
    grupo.bindTooltip((c) => texto(c.feature.properties), { sticky: true, direction: "top", offset: [0, -6] });
    grupo.on("mouseover", (e) => {
      if (ativo) grupo.resetStyle(ativo);
      ativo = e.layer;
      ativo.setStyle({ color: escuroNoMapa() ? "#fff" : "#14231e", weight: 2.5 });
      ativo.bringToFront();
    });
    grupo.on("mouseout", (e) => { grupo.resetStyle(e.layer); ativo = null; });
    return grupo;
  }

  async function carregarMalha() {
    const ibge = s.base.municipios[0]?.ibge;
    if (!ibge) return null;
    const uf = Math.floor(ibge / 1e5);
    s.malhas[uf] ??= fetch(`/malhas/${uf}.json`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    return s.malhas[uf];
  }

  async function renderMapa() {
    const r = s.recorte;
    if (!r || !window.L || raiz.offsetParent === null) return;
    if (!s.mapa) criarMapa();
    s.mapa.invalidateSize();
    const meu = ++pedidoMapa;
    // Só reenquadra quando muda o lugar (município ou área); trocar de filtro mantém a vista do analista.
    const lugar = `${s.uf}|${s.ibge || ""}|${s.f.bbox || ""}`;
    const reenquadrar = lugar !== s.lugarMapa;
    s.lugarMapa = lugar;
    s.malha = await carregarMalha();
    if (meu !== pedidoMapa) return;
    s.dadosMapa = null;
    s.circulos = false;
    $("rd-mapa").classList.remove("carregando");
    if (!noEstado()) {
      $("rd-mapa").classList.add("carregando");
      const dados = await api(`/api/radar/mapa?${parametros()}`).catch(() => ({ features: [], falhou: true }));
      if (meu !== pedidoMapa) return;
      $("rd-mapa").classList.remove("carregando");
      dados.features = dados.features.filter((f) => noBrasil(f.geometry?.coordinates || []));
      s.dadosMapa = dados;
      s.circulos = !dados.features.length;
    } else await prepararEstado(meu);
    if (meu !== pedidoMapa) return;
    const limites = desenhar();
    if (!reenquadrar || s.f.bbox) return;
    if (limites?.isValid()) enquadrar(limites);
    else if (s.base.municipio[s.ibge]?.lat) s.mapa.setView([s.base.municipio[s.ibge].lat, s.base.municipio[s.ibge].lon], 10, { animate: false });
  }

  /* Estado: uma medida por município, em até cinco faixas do claro para o escuro. */
  async function prepararEstado(meu) {
    let r = s.recorte;
    if (s.camadaUf) {
      const perfis = [...new Set([...(s.f.perfis || []), CAMADAS[s.camadaUf].perfil])].join(",");
      r = await api(`/api/radar/recorte?${parametros({ municipios: 300, perfis })}`).catch(() => null);
      if (meu !== pedidoMapa) return;
      if (!r) { s.camadaUf = null; r = s.recorte; }
    }
    const doRecorte = Object.fromEntries(r.municipios.map((m) => [m.ibge, m.total]));
    const chave = s.camadaUf || filtrado() ? "recorte" : s.corUf;
    const valor = chave === "recorte" ? (ibge) => doRecorte[ibge] || null : (ibge) => METRICAS[chave][1](s.base.municipio[ibge] || {});
    const valores = s.base.municipios.map((m) => valor(m.ibge)).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    const inteiro = chave === "recorte";
    const redondo = (v) => { if (!inteiro) return Math.round(v * 10) / 10; const e = Math.max(0, Math.floor(Math.log10(v || 1)) - 1); return Math.round(v / 10 ** e) * 10 ** e; };
    const cortes = chave === "fila_5_pct" ? [30, 40, 50, 60]
      : [...new Set([0.2, 0.4, 0.6, 0.8].map((q) => redondo(valores[Math.floor(q * (valores.length - 1))])))].filter((c) => c > (valores[0] ?? 0));
    const un = chave.endsWith("_pct") ? "%" : chave === "idade_mediana_anos" ? " anos" : "";
    const f = (v) => (inteiro ? numero(v) : decimal(v, Number.isInteger(v) ? 0 : 1));
    const rotulos = cortes.length ? [inteiro ? `Até ${f(cortes[0] - 1)}` : `Menos de ${f(cortes[0])}${un}`,
      ...cortes.slice(1).map((c, i) => { const fim = inteiro ? c - 1 : c; return fim === cortes[i] ? f(fim) : `${f(cortes[i])} a ${f(fim)}${un}`; }), `${f(cortes.at(-1))}${un} ou mais`] : [valores.length ? `${f(valores[0])}${un}` : "Sem dados"];
    s.classesUf = {
      titulo: s.camadaUf ? CAMADAS[s.camadaUf].rotulo : TEMAS_UF[chave], rotulos,
      cores: rotulos.map((_, i) => RAMPA[rotulos.length === 1 ? 2 : Math.round((i * 4) / (rotulos.length - 1))]),
      classe: (ibge) => { const v = valor(ibge); return Number.isFinite(v) ? cortes.filter((c) => v >= c).length : null; },
      texto: (ibge) => { const v = valor(ibge); return Number.isFinite(v) ? `${f(v)}${un || " imóveis"}` : "nenhum imóvel no recorte"; },
    };
  }

  function nota(texto) {
    $("rd-mapa-nota").textContent = texto;
    $("rd-mapa-nota").hidden = !texto;
  }

  /* Redesenha com o que já foi carregado: ligar camada ou trocar o fundo não consulta a API. */
  function desenhar() {
    if (!s.mapa || !s.recorte) return null;
    s.camada.clearLayers();
    const usaMunicipios = noEstado() || s.circulos;
    s.reestilizar = null;
    if (!usaMunicipios && !s.dadosMapa) return null;
    const limites = usaMunicipios ? desenharMunicipios() : desenharLimites();
    const dados = s.dadosMapa;
    const semLimite = Math.max(0, s.recorte.total - (dados?.features.length ?? 0));
    let aviso = "";
    if (dados?.falhou) aviso = "Falha ao carregar os limites. Tente abrir o recorte novamente.";
    else if (dados?.truncado) aviso = `Mostrando os ${numero(dados.limite)} limites de maior prioridade. Use filtros ou delimite uma área menor para explorar os demais.`;
    else if (dados && semLimite && !(s.circulos && s.foco)) {
      aviso = `${numero(dados.features.length)} de ${numero(s.recorte.total)} imóveis com limite disponível neste recorte.`;
    }
    nota(aviso);
    renderCamadas();
    renderGrafico();
    return limites;
  }

  function desenharMunicipios() {
    const c = s.circulos ? null : s.classesUf;
    const abrir = irPara;
    const dica = (ibge) => `<strong>${esc(s.base.municipio[ibge]?.municipio || "Município")}</strong><br>${c ? esc(c.texto(ibge)) : ""}`;
    const cor = (ibge) => { const k = c ? c.classe(ibge) : null; return k === null ? FORA_DA_FILA : c.cores[k]; };
    const estilo = (ibge) => ({ color: s.circulos ? (escuroNoMapa() ? "#fff" : "#14231e") : "#fff", weight: s.circulos ? 1.6 : 0.9, opacity: s.circulos && s.ibge !== ibge ? 0.4 : 1, fillColor: cor(ibge), fillOpacity: s.circulos ? (s.malha ? 0.04 : 0.5) : escuroNoMapa() ? 0.62 : 0.9 });
    if (s.malha) {
      const g = interativo(L.geoJSON(s.malha, { style: (f) => estilo(f.properties.ibge) }), (p) => dica(p.ibge)).addTo(s.camada);
      g.on("click", (e) => { L.DomEvent.stopPropagation(e); abrir(e.layer.feature.properties.ibge); });
      if (!s.ibge) return g.getBounds();
      const area = esmaecerEntorno();
      contornarMunicipio();
      return area;
    }
    // Sem malha para o estado: círculo proporcional aos imóveis do recorte.
    const lista = s.recorte.municipios.map((m) => ({ ...s.base.municipio[m.ibge], ...m })).filter((m) => typeof m.lat === "number");
    const maior = Math.max(1, ...lista.map((m) => m.total));
    for (const m of lista) {
      L.circleMarker([m.lat, m.lon], { ...estilo(m.ibge), radius: 4 + 16 * Math.sqrt(m.total / maior) }).bindTooltip(dica(m.ibge), { direction: "top" })
        .on("click", (e) => { L.DomEvent.stopPropagation(e); abrir(m.ibge); }).addTo(s.camada);
    }
    return lista.length && !s.ibge ? L.latLngBounds(lista.map((m) => [m.lat, m.lon])) : null;
  }

  /* Maior lado do limite, em graus; calculado uma vez por imóvel. */
  function tamanho(f) {
    if (f.lado === undefined) {
      const b = L.geoJSON(f).getBounds();
      f.lado = b.isValid() ? Math.max(b.getEast() - b.getWest(), b.getNorth() - b.getSouth()) : 0;
    }
    return f.lado;
  }

  function desenharLimites() {
    const sat = escuroNoMapa();
    const ligados = indicios();
    const colorir = corLigada();
    const dica = (p) => `<strong>${esc(p.codigo)}</strong><br>Prioridade ${p.prioridade} · ${esc(ETAPA[p.condicao] || "")}`;
    const contorno = esmaecerEntorno();
    // Com filtro, o que está na tela é o resultado: traço forte. Em recortes grandes ele afinaria demais os vizinhos.
    const forte = filtrado() && s.dadosMapa.features.length <= 1500;
    // Lote de poucos pixels: a borda branca cobriria o preenchimento e ele sumiria no fundo. A borda vira a própria cor.
    const pixels = (f) => (tamanho(f) * 256 * 2 ** s.mapa.getZoom()) / 360;
    const estilo = (f) => {
      const p = f.properties;
      if (colorir) {
        const cor = s.cor === "prioridade" ? PRIORIDADES[faixa(p.prioridade)][2] : p.tempo === null || p.tempo === undefined ? FORA_NO_LIMITE : RAMPA[p.tempo];
        const px = pixels(f);
        if (px < 14) return { color: forte && px >= 6 ? "#14231e" : cor, weight: px < 6 ? 3 : 1.4, opacity: 1, fillColor: cor, fillOpacity: 0.95 };
        return { color: forte ? "#14231e" : "#fff", weight: forte ? 1.6 : 0.5, opacity: 1, fillColor: cor, fillOpacity: 0.9 };
      }
      // Preenchimento invisível mantém o clique e a dica dentro do limite.
      const minimo = pixels(f) < 6 ? 1.5 : 0;
      return sat ? { color: "#ffe9a8", weight: Math.max(minimo, forte ? 2.4 : 0.8), opacity: ligados.length && !forte ? 0.5 : 1, fillColor: "#ffe9a8", fillOpacity: forte ? 0.3 : 0.01 }
        : { color: "#4f5f56", weight: Math.max(minimo, 0.9), opacity: 0.85, fillColor: "#b9c4bc", fillOpacity: 0.5 };
    };
    // Grandes por baixo: um imóvel que cobre outros não esconde os lotes dentro dele.
    s.dadosMapa.features.sort((a, b) => tamanho(b) - tamanho(a));
    const base = L.geoJSON(s.dadosMapa, { style: estilo });
    s.reestilizar = () => { if (s.mapa.hasLayer(base)) base.setStyle(estilo); };
    if (forte && s.todos) L.geoJSON(s.dadosMapa, { interactive: false, style: { color: sat ? "#10150e" : "#fff", weight: 5, opacity: 0.9, fill: false } }).addTo(s.camada);
    if (s.todos) interativo(base, dica).addTo(s.camada);

    const de = (c) => s.dadosMapa.features.filter((f) => f.properties.camadas?.includes(c));
    // Um imóvel com mais de um indício recebe a cor do mais grave entre os ligados.
    const dominante = (f) => INDICIOS.find((c) => ligados.includes(c) && f.properties.camadas?.includes(c));
    const comIndicio = s.dadosMapa.features.filter(dominante).sort((a, b) => INDICIOS.indexOf(dominante(b)) - INDICIOS.indexOf(dominante(a)));
    if (comIndicio.length) {
      const col = { type: "FeatureCollection", features: comIndicio };
      L.geoJSON(col, { interactive: false, style: { color: sat ? "#10150e" : "#fff", weight: 4.5, opacity: 0.9, fill: false } }).addTo(s.camada);
      interativo(L.geoJSON(col, { style: (f) => { const cor = CAMADAS[dominante(f)][sat ? "escuro" : "claro"]; return { color: cor, weight: colorir ? 3 : 2.2, opacity: 1, fillColor: cor, fillOpacity: colorir ? 0.01 : 0.34 }; } }),
        (p) => `${dica(p)}<br>${p.camadas.filter((c) => INDICIOS.includes(c)).map((c) => esc(CAMADAS[c].rotulo)).join(" · ")}`).addTo(s.camada);
    }
    for (const c of ["app", "uc"]) {
      if (!s.camadas.has(c)) continue;
      const col = { type: "FeatureCollection", features: de(c) };
      L.geoJSON(col, { interactive: false, style: { color: sat ? "#10150e" : "#fff", weight: 4.5, opacity: 0.85, fill: false } }).addTo(s.camada);
      L.geoJSON(col, { interactive: false, style: { color: sat ? "#fff" : "#14231e", weight: 2, opacity: 1, fill: false, dashArray: CAMADAS[c].traco } }).addTo(s.camada);
    }
    contornarMunicipio();
    s.destaque?.bringToFront?.();
    if (s.destaqueFeature) pintarDestaque();
    return contorno || base.getBounds();
  }

  /* Município aberto: o entorno fica por baixo dos imóveis e o contorno, por cima. */
  const municipioAberto = () => s.ibge && s.malha?.features.find((f) => f.properties.ibge === s.ibge);

  function esmaecerEntorno() {
    const alvo = municipioAberto();
    if (!alvo) return null;
    const sat = escuroNoMapa();
    const { type, coordinates } = alvo.geometry;
    const aneis = (type === "Polygon" ? [coordinates] : coordinates).map((p) => p[0].map(([x, y]) => [y, x]));
    L.polygon([[[-85, -180], [-85, 180], [85, 180], [85, -180]], ...aneis], { interactive: false, stroke: false, fillColor: sat ? "#0b120e" : "#14231e", fillOpacity: sat ? 0.45 : 0.16 }).addTo(s.camada);
    return L.geoJSON(alvo).getBounds();
  }

  function contornarMunicipio() {
    const alvo = municipioAberto();
    if (!alvo) return;
    const sat = escuroNoMapa();
    L.geoJSON(alvo, { interactive: false, style: { color: sat ? "#10150e" : "#fff", weight: 7, opacity: 0.9, fill: false } }).addTo(s.camada);
    L.geoJSON(alvo, { interactive: false, style: { color: sat ? "#fff" : "#14231e", weight: 3, opacity: 1, fill: false } }).addTo(s.camada);
  }

  function alternarCamada(c) {
    if (c === "todos") s.todos = !s.todos;
    else s.camadas.has(c) ? s.camadas.delete(c) : s.camadas.add(c);
    renderLigadas();
    desenhar();
  }

  /* ---------- Gaveta: imóveis ---------- */
  const EVENTOS = { novo: "Entrou no SICAR", removido: "Saiu do SICAR", condicao: "Mudou de etapa", situacao: "Mudou de situação", cadastro: "Dados do cadastro alterados" };
  const podeConsultar = () => typeof openPropertyDetails === "function";

  function tabela(fila) {
    if (!fila.itens.length) return '<p class="rd-vazio">Nenhum imóvel neste recorte. Tente remover um filtro.</p>';
    return `<div class="radar-tabela rd-tabela"><table><thead><tr>
        <th class="num">Prioridade</th><th>Código CAR</th><th>Município</th><th>Etapa</th><th class="num">Área (ha)</th><th class="num">Anos</th><th>Perfis</th></tr></thead><tbody>
      ${fila.itens.map((i) => `
        <tr class="rd-linha" data-codigo="${esc(i.codigo_car)}" tabindex="0" aria-expanded="false">
          <td class="num"><span class="rd-prio" style="--p:${i.prioridade_sugerida}">${i.prioridade_sugerida}</span></td>
          <td class="codigo">${esc(i.codigo_car)}</td><td>${esc(i.municipio)}</td><td>${esc(ETAPA[i.condicao_grupo] || i.condicao || "—")}</td>
          <td class="num">${decimal(i.area_ha, 1)}</td><td class="num">${decimal(i.anos_desde_criacao)}</td>
          <td><span class="rd-perfis-mini">${i.perfis.slice(0, 2).map((p) => `<em>${esc(p.rotulo)}</em>`).join("")}${i.perfis.length > 2 ? `<em>+${i.perfis.length - 2}</em>` : ""}</span></td>
        </tr>
        <tr class="rd-detalhe" hidden><td colspan="7"><div class="rd-detalhe-grade">
          <div><h4>Por que tem prioridade ${i.prioridade_sugerida}</h4><ul class="rd-motivos">${i.perfis.map((p) => `<li><b>+${p.peso}</b><span><strong>${esc(p.rotulo)}</strong> ${esc(p.motivo)} <small>Fonte: ${esc(p.fonte)}</small></span></li>`).join("") || "<li><span>Nenhum perfil com peso.</span></li>"}</ul></div>
          <div><h4>Cadastro</h4><dl>
            <dt>Situação</dt><dd>${esc(i.situacao_rotulo)}</dd><dt>Condição no SICAR</dt><dd>${esc(i.condicao || "—")}</dd>
            <dt>Criado em</dt><dd>${dataBr(i.data_criacao)}</dd><dt>Atualizado em</dt><dd>${dataBr(i.data_atualizacao)}</dd>
            <dt>Módulos fiscais</dt><dd>${decimal(i.modulos_fiscais, 2)}</dd><dt>Retificações</dt><dd>${i.retificacoes === null ? "—" : numero(i.retificacoes)}</dd></dl>
            <div class="linha-cadastro" data-linha="${esc(i.codigo_car)}"></div>
            <div class="rd-acoes-imovel">
              <button type="button" class="rd-botao-sec" data-ver-mapa="${esc(i.codigo_car)}">Ver no mapa</button>
              ${podeConsultar() ? `<button type="button" class="rd-botao-sec" data-cadastro="${esc(i.codigo_car)}">Ver cadastro e camadas no SICAR</button>` : ""}
            </div>
            <div class="rd-baixar-imovel">
              <select data-formato-imovel aria-label="Formato das camadas">${FORMATOS_GEO.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select>
              <button type="button" class="rd-botao-sec" data-baixar-imovel="${esc(i.codigo_car)}" data-camadas="limite">Baixar limite</button>
              <button type="button" class="rd-botao-sec" data-baixar-imovel="${esc(i.codigo_car)}">Baixar limite, RL e APP</button>
              <small>A segunda opção busca as camadas na Consulta Pública do SICAR; pode levar alguns segundos.</small>
            </div></div>
        </div></td></tr>`).join("")}</tbody></table></div>`;
  }

  function blocoIbama(ib) {
    if (!ib || !ib.calculado || (!ib.embargos.length && !ib.autos.length)) return "";
    const embargos = ib.embargos.map((e) => `<tr><td>Embargo ${esc(e.num_tad || "")}</td><td>${dataBr(e.data)}</td><td>${esc(e.tipo_area || "—")}</td><td class="num">${decimal(e.area_comum_ha, 1)} ha em comum</td></tr>`);
    const autos = ib.autos.map((a) => `<tr><td>Auto ${esc(a.numero || "")}${a.serie ? `-${esc(a.serie)}` : ""}</td><td>${dataBr(a.data)}</td><td>${esc(a.tipo || "—")}</td><td class="num">${esc(a.situacao || "")}</td></tr>`);
    return `<h4 class="rd-entre-h">Fiscalização do IBAMA no limite</h4><table class="rd-entre-cars"><tbody>${[...embargos, ...autos].join("")}</tbody></table><p class="rd-nota">Dados abertos do IBAMA. O ponto de um auto marca o local da autuação e não identifica o autuado.</p>`;
  }

  function blocoEntreCars(sc) {
    if (!sc) return "";
    if (!sc.calculada) return `<h4 class="rd-entre-h">Outros CARs na mesma área</h4><p class="rd-nota">Ainda não verificado: os limites deste município não foram carregados.</p>`;
    if (!sc.total) return `<h4 class="rd-entre-h">Outros CARs na mesma área</h4><p class="rd-nota">Nenhum CAR ativo cobre 10% ou mais deste limite, nem é coberto por ele nessa proporção.</p>`;
    const linhas = sc.itens.slice(0, 8).map((o) => `<tr><td><code>${esc(o.codigo)}</code><small>${esc(o.tipo || "")} · ${esc(o.status || "")}</small></td><td class="num">${decimal(o.area_ha, 1)} ha</td><td class="num">${decimal(o.pct_deste, 0)}%</td><td class="num">${decimal(o.pct_do_outro, 0)}%</td></tr>`).join("");
    return `<h4 class="rd-entre-h">Outros CARs na mesma área</h4><table class="rd-entre-cars"><thead><tr><th>CAR</th><th class="num">Área em comum</th><th class="num">% deste</th><th class="num">% do outro</th></tr></thead><tbody>${linhas}</tbody></table>${sc.total > 8 ? `<p class="rd-nota">Mostrando 8 de ${numero(sc.total)} CARs sobrepostos.</p>` : ""}<p class="rd-nota">Cruzamento dos limites declarados. Sobreposição pede verificação; não prova irregularidade nem diz quem tem a posse.</p>`;
  }

  async function carregarLinhaCadastro(alvo) {
    if (!alvo || alvo.dataset.carregado) return;
    alvo.dataset.carregado = "1";
    try {
      const d = await api(`/api/radar/imovel/${encodeURIComponent(alvo.dataset.linha)}`);
      const rotulo = (v) => d.condicoes_rotulos[v] || v || "—";
      const passos = [
        [d.data_criacao, "Inscrito no SICAR"],
        ...(d.no_indice_desde ? [[d.no_indice_desde, `No índice, com condição: ${esc(d.condicao || "—")}`]] : []),
        ...d.historico.map((h) => [h.dia, `${EVENTOS[h.evento] || h.evento}${h.evento === "condicao" ? `: ${esc(rotulo(h.condicao_anterior))} → ${esc(rotulo(h.condicao_nova))}` : h.evento === "situacao" ? `: ${esc(h.status_anterior)} → ${esc(h.status_novo)}` : ""}`]),
      ];
      alvo.innerHTML = `<h4>Linha do tempo do cadastro</h4><ol class="linha-eventos">${passos.map(([dia, texto]) => `<li><time>${dataBr(dia)}</time><span>${texto}</span></li>`).join("")}</ol>${d.area_limite_ha ? `<p class="rd-nota">Área do limite no índice espacial: ${decimal(d.area_limite_ha, 2)} ha.</p>` : ""}${blocoIbama(d.ibama)}${blocoEntreCars(d.sobreposicao_car)}`;
    } catch {
      alvo.textContent = "";
    }
  }

  async function renderTabela() {
    const alvo = $("rd-tabela");
    alvo.classList.add("rd-carregando");
    try {
      const fila = await api(`/api/radar/fila?${parametros({ pagina: s.pagina, por_pagina: 25, ordem: s.ordem })}`);
      $("rd-lista-total").textContent = `${numero(fila.total)} imóveis · clique numa linha para ver os motivos e o histórico`;
      alvo.innerHTML = tabela(fila);
      $("rd-paginas").innerHTML = fila.paginas > 1 ? `<nav class="rd-paginacao" aria-label="Páginas"><button type="button" class="rd-botao-sec" data-pagina="${fila.pagina - 1}" ${fila.pagina <= 1 ? "disabled" : ""}>Anterior</button>
        <span>Página ${numero(fila.pagina)} de ${numero(fila.paginas)}</span><button type="button" class="rd-botao-sec" data-pagina="${fila.pagina + 1}" ${fila.pagina >= fila.paginas ? "disabled" : ""}>Próxima</button></nav>` : "";
    } catch (erro) {
      alvo.innerHTML = `<p class="rd-erro">${esc(erro.message)}</p>`;
    } finally {
      alvo.classList.remove("rd-carregando");
    }
  }

  /* ---------- Gaveta: mudanças ---------- */
  async function renderMudancas() {
    const dados = await api(`/api/radar/movimentos?uf=${s.uf}${s.ibge ? `&ibge=${s.ibge}` : ""}`).catch(() => null);
    if (!dados) { $("rd-evolucao").innerHTML = '<p class="rd-vazio">Não foi possível carregar o histórico.</p>'; return; }
    const onde = s.ibge ? s.base.municipio[s.ibge]?.municipio : "todo o estado";
    $("rd-historico-nota").textContent = `${dados.historico_desde ? `Mudanças registradas desde ${dataBr(dados.historico_desde)}` : "As mudanças passam a ser registradas na primeira atualização diária"} · ${onde}, sem os demais filtros.`;
    const nomeEtapa = ETAPA[s.etapa] || s.etapa;
    const serie = dados.etapas.map((x) => ({ dia: x.dia, valor: x.condicoes[s.etapa] || 0 }));
    if (serie.length < 2) {
      const dia = serie[0];
      $("rd-evolucao").innerHTML = `<p class="rd-destaque">${dia ? numero(dia.valor) : "—"}</p><p class="rd-nota">${esc(nomeEtapa)} em ${dia ? dataBr(dia.dia) : "—"}. A linha aparece a partir do segundo dia de sincronização.</p>`;
    } else {
      const L_ = 600, A = 160, m = 12;
      const valores = serie.map((x) => x.valor);
      const min = Math.min(...valores), faixa = Math.max(...valores) - min || 1;
      const pts = serie.map((x, i) => [m + (i * (L_ - 2 * m)) / (serie.length - 1), A - m - ((x.valor - min) * (A - 2 * m)) / faixa, x]);
      $("rd-evolucao").innerHTML = `<svg viewBox="0 0 ${L_} ${A}" class="rd-linha-svg" role="img" aria-label="Evolução da etapa ${esc(nomeEtapa)}"><polyline points="${pts.map((p) => `${p[0]},${p[1]}`).join(" ")}"/>${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" ${tip(dataBr(p[2].dia), `${numero(p[2].valor)} · ${nomeEtapa}`)}/>`).join("")}</svg>
        <p class="rd-nota">${dataBr(serie[0].dia)}: ${numero(serie[0].valor)} · ${dataBr(serie.at(-1).dia)}: ${numero(serie.at(-1).valor)}</p>`;
    }
    const cols = ["novo", "em_analise", "analisado", "aguardando_analise", "cancelado", "removido", "outro"];
    $("rd-movimentos").innerHTML = dados.movimentos.length
      ? `<div class="radar-tabela"><table><thead><tr><th>Dia</th>${cols.map((c) => `<th class="num">${esc(dados.rotulos[c])}</th>`).join("")}</tr></thead><tbody>${[...dados.movimentos].reverse().map((x) => `<tr><td>${dataBr(x.dia)}</td>${cols.map((c) => `<td class="num">${numero(x[c] || 0)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
      : '<p class="rd-nota">Nenhuma mudança registrada ainda neste território.</p>';
  }

  /* ---------- Gaveta: sobre os dados ---------- */
  const TAREFAS_ROTULO = { geometrias: "Limites dos imóveis", carga: "Carga", indicadores: "Indicadores", diario: "Atualização diária", conferencia: "Conferência", retificacoes: "Retificações" };
  const SITUACAO_SYNC = {
    em_dia: ["✓", "Em dia"], pendente: ["•", "Pendente"], em_andamento: ["↻", "Em andamento"],
    concluida: ["✓", "Concluída"], orcamento_esgotado: ["⏸", "Continua amanhã"], bloqueada: ["■", "Pausada pela fonte"], falhou: ["!", "Falhou"],
  };
  const mb = (bytes) => ((bytes || 0) < 1e6 ? `${numero(Math.round((bytes || 0) / 1e3))} KB` : `${decimal(bytes / 1e6)} MB`);
  const duracao = (inicio, fim) => {
    if (!inicio || !fim) return "—";
    const seg = Math.max(0, (new Date(fim) - new Date(inicio)) / 1000);
    return seg < 60 ? `${Math.round(seg)} s` : seg < 3600 ? `${Math.round(seg / 60)} min` : `${Math.floor(seg / 3600)} h ${Math.round((seg % 3600) / 60)} min`;
  };
  const selo = (codigo) => { const [icone, texto] = SITUACAO_SYNC[codigo] || ["•", codigo]; return `<span class="selo selo-${codigo}"><span aria-hidden="true">${icone}</span>${texto}</span>`; };
  const medidor = (valor, total) => `<span class="medidor"><i style="width:${Math.min(100, total ? (100 * valor) / total : 0)}%"></i></span>`;
  let relogioSync = null;

  function renderOrigem() {
    const status = s.base.status;
    const e = status?.estados.find((x) => x.uf === s.uf);
    if (!e) return;
    const parcial = e.municipios && e.municipios_indexados < e.municipios;
    $("rd-origem").innerHTML = `<span class="rd-ponto${status.execucoes.some((x) => x.ativa) ? " ativo" : ""}"></span><span><strong>Dados do SICAR até ${dataBr(e.marca)}</strong>
      <small>Índice de ${dataHora(e.resumo_em)}${parcial ? ` · ${numero(e.municipios_indexados)} de ${numero(e.municipios)} municípios` : ""} · esta tela não chama o SICAR</small></span>`;
  }

  function renderSync() {
    const status = s.base.status;
    const e = status?.estados.find((x) => x.uf === s.uf) || status?.estados[0];
    if (!e) return;
    const ativa = status.execucoes.some((x) => x.ativa);
    $("sync-ao-vivo").hidden = !ativa;
    const kpi = (rotulo, valor, detalhe, barra = "") => `<div class="radar-kpi"><span>${rotulo}</span><strong>${valor}</strong>${barra}<small>${detalhe}</small></div>`;
    $("sync-kpis").innerHTML = [
      kpi("Municípios carregados", `${numero(e.municipios_indexados)} de ${numero(e.municipios)}`, `${numero(e.imoveis)} imóveis no índice`, medidor(e.municipios_indexados, e.municipios)),
      kpi("Chamadas hoje", `${numero(status.hoje.chamadas)} de ${numero(status.hoje.orcamento)}`, `${mb(status.hoje.bytes)} transferidos hoje`, medidor(status.hoje.chamadas, status.hoje.orcamento)),
      kpi("Desde o início", `${numero(status.totais.chamadas)} chamadas`, `${mb(status.totais.bytes)} em ${numero(status.totais.execucoes)} execuções`),
      kpi("Imóveis com limite válido", `${numero(e.geometrias)} de ${numero(e.imoveis)}`,
        `${numero(Math.max(0, e.imoveis - e.geometrias))} sem limite disponível · carga inicial em ${numero(e.municipios_geometria)} de ${numero(e.municipios)} municípios`,
        medidor(e.geometrias, e.imoveis)),
      kpi("Dados do SICAR até", dataBr(e.marca), e.ultimo_diario ? `Última atualização diária em ${dataBr(e.ultimo_diario)}` : "Aguardando a primeira atualização diária"),
    ].join("");
    $("sync-etapas").innerHTML = e.tarefas.map((t) => `<li class="etapa etapa-${t.situacao}">
      <div class="etapa-topo"><strong>${esc(t.rotulo)}</strong>${selo(t.situacao)}</div>
      <span>${t.frequencia_dias ? (t.frequencia_dias === 1 ? "Todo dia" : `A cada ${t.frequencia_dias} dias`) : "Uma vez"}</span>
      <span>Última: ${dataBr(t.ultima)}${t.proxima ? ` · Próxima: ${dataBr(t.proxima)}` : ""}</span></li>`).join("")
      + `<li class="etapa"><div class="etapa-topo"><strong>Recarga gradual</strong>${selo(e.recarga_feitos >= e.municipios ? "em_dia" : "pendente")}</div><span>Todo mês, por município</span><span>${e.municipios ? `${numero(e.recarga_feitos)} de ${numero(e.municipios)} municípios renovados neste mês` : ""}</span></li>`;
    const dias = status.por_dia;
    const maximo = Math.max(1, status.hoje.orcamento, ...dias.map((d) => d.chamadas));
    $("sync-dias").innerHTML = dias.length ? `<div class="sync-dias">${dias.map((d) => `<div class="sync-dia" ${tip(dataBr(d.dia), `${numero(d.chamadas)} chamadas`, mb(d.bytes))}><b>${numero(d.chamadas)}</b><div class="sync-dia-trilho"><i style="height:${Math.max(2, (100 * d.chamadas) / maximo)}%"></i></div><span>${dataBr(d.dia).slice(0, 5)}</span></div>`).join("")}</div><p class="rd-nota">A linha tracejada marca o orçamento de ${numero(status.hoje.orcamento)} chamadas por dia.</p>` : '<p class="rd-nota">Nenhuma execução nos últimos 14 dias.</p>';
    const regras = status.regras;
    $("sync-regras").innerHTML = [
      "Uma chamada por vez", `${numero(regras.intervalo_segundos)} segundos entre chamadas`, `Janela das ${regras.janela}`,
      `Até ${numero(regras.orcamento_diario)} chamadas por dia`, "Retoma do último município concluído", "Pausa automática se a fonte recusar acesso",
      `Até ${numero(regras.orcamento_mb_diario)} MB por dia`, "Limites dos imóveis em tarefa própria, de menor prioridade",
    ].map((t) => `<li><span aria-hidden="true">✓</span>${t}</li>`).join("");
    $("sync-execucoes").innerHTML = status.execucoes.map((x) => `<tr>
      <td>${esc(TAREFAS_ROTULO[x.tipo] || x.tipo)}${x.detalhe && x.detalhe !== x.tipo ? `<small class="sync-detalhe">${esc(x.detalhe)}</small>` : ""}</td>
      <td>${dataHora(x.iniciado_em)}</td><td class="num">${x.ativa ? "—" : duracao(x.iniciado_em, x.terminado_em)}</td>
      <td class="num">${numero(x.chamadas)}</td><td class="num">${mb(x.bytes)}</td><td class="num">${numero(x.registros)}</td>
      <td class="num">${numero(x.novos)}</td><td class="num">${numero(x.alterados)}</td><td class="num">${numero(x.removidos)}</td>
      <td>${selo(x.ativa ? "em_andamento" : x.status)}</td></tr>`).join("");
    $("rd-regras").innerHTML = s.base.perfis.map((p) => `<tr><td>${esc(p.rotulo)}</td><td>${esc(p.descricao)}</td><td>${esc(p.fonte)}</td><td class="num">${p.peso}</td></tr>`).join("");
    const q = s.base.qualidade;
    $("rd-qualidade").textContent = q ? `${s.base.aviso_grupos} Silhueta ${decimal(q.silhueta, 2)}; estabilidade entre execuções (ARI) ${decimal(q.estabilidade_ari, 2)}.` : "Os padrões aparecem depois do processamento da base.";
    clearTimeout(relogioSync);
    if (ativa) relogioSync = setTimeout(atualizarSync, 30000);
  }

  async function atualizarSync() {
    try {
      s.base.status = await api("/api/sincronizacao/status");
      renderOrigem();
      if (s.gaveta === "dados") renderSync();
    } catch { /* mantém o último estado exibido */ }
  }

  function abrirGaveta(qual) {
    s.gaveta = qual;
    $("rd-gaveta").hidden = !qual;
    $("rd-veu").hidden = !qual;
    if (!qual) return;
    raiz.querySelectorAll("#rd-gaveta [data-gaveta]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.gaveta === qual)));
    raiz.querySelectorAll("[data-painel]").forEach((p) => { p.hidden = p.dataset.painel !== qual; });
    if (qual === "imoveis") { renderTabela(); $("rd-aviso").textContent = s.recorte?.aviso || ""; }
    if (qual === "mudancas") renderMudancas();
    if (qual === "dados") renderSync();
    $("rd-fechar").focus();
  }

  /* ---------- Ciclo ---------- */
  async function atualizar() {
    const meu = ++pedido;
    // A camada escolhida no estado continua ligada ao abrir um município.
    if (!noEstado() && s.camadaUf) { s.camadas.add(s.camadaUf); s.camadaUf = null; }
    renderFaixa();
    renderTrilho();
    $("rd-painel").classList.add("rd-carregando");
    $("rd-erro").hidden = true;
    try {
      const r = await api(`/api/radar/recorte?${parametros({ municipios: 300 })}`);
      if (meu !== pedido) return;
      s.recorte = r;
      renderTrilho();
      renderResumo(r);
      renderCamadas();
      if (!noEstado()) renderGrafico();
      $("rd-ver").title = `Ver ${numero(r.total)} imóveis, mudanças e dados`;
      $("rd-baixar").disabled = !r.total;
      s.mapaPronto = renderMapa();
      if (s.gaveta === "imoveis") { s.pagina = 1; renderTabela(); }
      if (s.gaveta === "mudancas") renderMudancas();
    } catch (erro) {
      $("rd-erro").textContent = erro.message;
      $("rd-erro").hidden = false;
    } finally {
      if (meu === pedido) $("rd-painel").classList.remove("rd-carregando");
    }
  }

  async function carregarUf() {
    const [municipios, grupos] = await Promise.all([api(`/api/radar/municipios?uf=${s.uf}`), api(`/api/radar/grupos?uf=${s.uf}`).catch(() => ({ grupos: [] }))]);
    s.base.municipios = municipios.municipios;
    s.base.municipio = Object.fromEntries(municipios.municipios.map((m) => [m.ibge, m]));
    s.base.grupos = grupos.grupos || [];
    s.base.qualidade = grupos.qualidade || null;
    s.base.aviso_grupos = grupos.aviso || "";
    $("rd-municipio").innerHTML = `<option value="">Todo o estado</option>${[...s.base.municipios].sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR")).map((m) => `<option value="${m.ibge}">${esc(m.municipio)}</option>`).join("")}`;
    renderOrigem();
    await atualizar();
  }

  /* ---------- Dica flutuante e glossário ---------- */
  function ligarDica() {
    const caixa = $("rd-tip");
    let atual = null;
    const mostrar = (alvo, x, y) => {
      if (alvo !== atual) {
        atual = alvo;
        const [titulo, ...linhas] = alvo.dataset.tip.split("|");
        caixa.innerHTML = `<strong>${esc(titulo)}</strong>${linhas.map((l) => `<span>${esc(l)}</span>`).join("")}`;
        caixa.hidden = false;
      }
      const w = caixa.offsetWidth, h = caixa.offsetHeight;
      caixa.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - w - 8))}px`;
      caixa.style.top = `${y + 16 + h > innerHeight ? y - h - 10 : y + 16}px`;
    };
    raiz.addEventListener("mousemove", (e) => {
      const alvo = e.target.closest("[data-tip]");
      if (alvo) mostrar(alvo, e.clientX, e.clientY);
      else if (atual) { atual = null; caixa.hidden = true; }
    });
    raiz.addEventListener("mouseleave", () => { atual = null; caixa.hidden = true; });
    raiz.addEventListener("focusin", (e) => {
      const alvo = e.target.closest("[data-tip]");
      if (alvo) { const b = alvo.getBoundingClientRect(); mostrar(alvo, b.left, b.bottom); }
    });
    raiz.addEventListener("focusout", () => { atual = null; caixa.hidden = true; });
  }

  let caixaInfo = null;
  function mostrarInfo(botao) {
    caixaInfo?.remove();
    const termo = botao.dataset.termo;
    caixaInfo = document.createElement("div");
    caixaInfo.className = "rd-info-caixa";
    caixaInfo.setAttribute("role", "tooltip");
    caixaInfo.innerHTML = `<strong>${esc(termo)}</strong><p>${esc(s.base.glossario[termo.toLowerCase()] || "Definição na aba Conhecimento.")}</p>`;
    document.body.append(caixaInfo);
    const b = botao.getBoundingClientRect();
    const largura = Math.min(300, innerWidth - 24);
    caixaInfo.style.width = `${largura}px`;
    caixaInfo.style.left = `${Math.max(12, Math.min(b.left - 12, innerWidth - largura - 12))}px`;
    caixaInfo.style.top = `${b.bottom + 8}px`;
  }
  document.addEventListener("click", (e) => { if (caixaInfo && !e.target.closest(".rd-info")) { caixaInfo.remove(); caixaInfo = null; } });

  function mostrarErroTopo(mensagem) {
    $("rd-erro").textContent = mensagem;
    $("rd-erro").hidden = !mensagem;
  }

  async function baixarArquivo(url, botao, nomePadrao) {
    const rotulo = botao.querySelector("span") || botao;
    const texto = rotulo.textContent;
    botao.disabled = true;
    botao.setAttribute("aria-busy", "true");
    rotulo.textContent = "Gerando…";
    mostrarErroTopo("");
    try {
      const resposta = await fetch(url);
      if (!resposta.ok) throw new Error((await resposta.json().catch(() => ({}))).detail || "Não foi possível gerar o arquivo.");
      const nome = /filename="?([^";]+)"?/.exec(resposta.headers.get("Content-Disposition") || "")?.[1] || nomePadrao;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await resposta.blob());
      link.download = nome;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (erro) {
      mostrarErroTopo(erro.message);
    } finally {
      botao.disabled = false;
      botao.removeAttribute("aria-busy");
      rotulo.textContent = texto;
    }
  }

  /* Camadas ligadas no mapa: podem restringir o download e sempre abrem ligadas no projeto do QGIS. */
  const camadasLigadas = () => (noEstado() ? [s.camadaUf].filter(Boolean) : Object.keys(CAMADAS).filter((c) => s.camadas.has(c)));
  // Camada sem imóvel no recorte não entra no download: ela esvaziaria o arquivo.
  const ligadasComImovel = () => camadasLigadas().filter((c) => (CAMADAS[c].perfis || [CAMADAS[c].perfil]).some((p) => s.recorte?.perfis?.[p]));
  const perfisLigados = () => ligadasComImovel().flatMap((c) => CAMADAS[c].perfis || [CAMADAS[c].perfil]);
  const extraDownload = () => ({ ...(s.soLigadas && perfisLigados().length ? { algum_perfil: perfisLigados().join(",") } : {}) });

  async function abrirMenuBaixar(forcarFechar = false) {
    const menu = $("rd-menu-baixar");
    const abrir = !forcarFechar && menu.hidden;
    menu.hidden = !abrir;
    $("rd-baixar").setAttribute("aria-expanded", String(abrir));
    if (!abrir) return;
    s.soLigadas = true;
    await renderMenuBaixar();
  }

  async function renderMenuBaixar() {
    const menu = $("rd-menu-baixar");
    menu.innerHTML = '<p class="rd-nota">Calculando o recorte…</p>';
    try {
      const p = await api(`/api/radar/fila/export/previa?${parametros(extraDownload())}`);
      const chave = (atributo, ligada, texto) => `<button type="button" class="rd-menu-so" role="switch" aria-checked="${ligada}" ${atributo}><span>${esc(texto)}</span><em class="rd-sw"></em></button>`;
      const motivoGeo = !p.com_limite ? "Nenhum imóvel deste recorte tem limite carregado ainda."
        : p.com_limite > p.limite_geo ? `Até ${numero(p.limite_geo)} imóveis com limite; escolha um município ou mais filtros.` : "";
      const motivoCsv = p.total > p.limite_csv ? `Até ${numero(p.limite_csv)} imóveis; filtre o recorte.` : "";
      const opcao = (codigo, rotulo, descricao, motivo) => `<button type="button" role="menuitem" data-baixar="${codigo}" ${motivo ? "disabled" : ""} title="${esc(motivo || descricao)}"><strong>${rotulo}</strong><small>${esc(motivo || descricao)}</small></button>`;
      menu.innerHTML = `
        <p class="rd-menu-titulo">${numero(p.total)} imóveis no recorte · ${numero(p.com_limite)} com limite</p>
        ${ligadasComImovel().length ? chave("data-so-ligadas", Boolean(s.soLigadas), `Só imóveis com: ${ligadasComImovel().map((c) => CAMADAS[c].rotulo).join(" ou ")}`) : ""}
        ${opcao("csv", "CSV", "Planilha com os atributos, sem geometria.", motivoCsv)}
        ${p.formatos.map((f) => opcao(f.codigo, f.rotulo, f.descricao, motivoGeo)).join("")}
        <p class="rd-nota">Arquivos geográficos vêm em .zip. No QGIS, abra o abrir_no_qgis.qgs: vem com o filtro que você aplicou e os indícios em camadas, sem instalar nada. Limites simplificados (~2 m): não servem para medição oficial.</p>`;
    } catch (erro) {
      menu.innerHTML = `<p class="rd-nota">${esc(erro.message)}</p>`;
    }
  }

  const noBrasil = (c) => typeof c[0] === "number" ? c[0] >= -74.5 && c[0] <= -28 && c[1] >= -34.5 && c[1] <= 6 : c.every(noBrasil);

  /* ---------- Mapa: destaque, coordenada e identificação ---------- */
  function pintarDestaque() {
    s.destaque?.remove();
    const sat = escuroNoMapa();
    s.destaque = L.layerGroup([
      L.geoJSON(s.destaqueFeature, { interactive: false, style: { color: sat ? "#10150e" : "#fff", weight: 7, opacity: 0.85, fill: false } }),
      L.geoJSON(s.destaqueFeature, { interactive: false, style: { color: sat ? "#fff" : "#14231e", weight: 3.5, opacity: 1, fill: Boolean(s.foco), fillColor: sat ? "#fff" : COR_DESTAQUE, fillOpacity: sat ? 0.06 : 0.14 } }),
    ]).addTo(s.mapa);
  }

  function destacar(feature, aproximar) {
    if (!s.mapa) return;
    s.marcador?.remove();
    s.destaqueFeature = feature;
    pintarDestaque();
    if (aproximar) enquadrar(L.geoJSON(feature).getBounds(), { maxZoom: 15 });
  }

  function apagarDestaque() {
    s.destaque?.remove();
    s.marcador?.remove();
    s.destaque = s.destaqueFeature = null;
  }

  /* ---------- Busca por código do CAR ---------- */
  function lerCodigoCar(texto) {
    // O recibo do CAR traz o código com pontos (MA-2110500-5F44.CD31…); o SICAR publica sem.
    return /[A-Z]{2}-\d{7}-[A-F0-9]{32}/.exec(texto.toUpperCase().replace(/[.\s]/g, ""))?.[0] || null;
  }

  function mostrarAchado(html) {
    $("rd-achado").innerHTML = html;
    $("rd-achado").hidden = !html;
    $("rd-resumo").hidden = Boolean(html);
    if (html) { inspetor(true); folha(""); }
    sincronizarBusca();
  }

  function inspetor(aberto) {
    $("rd-insp").hidden = !aberto;
    $("rd-reabrir").hidden = aberto;
  }

  function fecharAchado() {
    pedidoCodigo++;
    apagarDestaque();
    s.codigo = null;
    const tinhaFoco = s.foco;
    s.foco = false;
    mostrarAchado("");
    if (tinhaFoco) desenhar();
  }

  function cartaoImovel(d, aviso, temLimite) {
    const codigo = esc(d.codigo_car);
    const naFila = d.condicao_grupo === "aguardando_analise";
    const kpi = (valor, rotulo) => `<div><b>${valor}</b><span>${rotulo}</span></div>`;
    const tempo = d.anos_desde_criacao === null || d.anos_desde_criacao === undefined ? "" : kpi(`${decimal(d.anos_desde_criacao)} anos`, naFila ? "na fila" : "de cadastro");
    const fora = new Set(["sem_analise", "fila_5_anos", "em_analise", "analisado_conforme"]);
    const tags = (d.perfis || []).filter((p) => !fora.has(p.codigo)).sort((a, b) => Boolean(CAMADA_DO_PERFIL[b.codigo]) - Boolean(CAMADA_DO_PERFIL[a.codigo]))
      .map((p) => { const c = CAMADA_DO_PERFIL[p.codigo]; return `<span ${c ? `style="--c:${CAMADAS[c].escuro}"` : ""} ${tip(p.rotulo, p.motivo, `Fonte: ${p.fonte}`, `Peso ${p.peso} na prioridade`)}>${esc(p.rotulo)}</span>`; }).join("");
    return `<div class="rd-insp-topo"><h2>Imóvel em ${[d.municipio, d.uf].filter(Boolean).map(esc).join(", ")}</h2><p class="rd-codigo">${codigo}</p><p>${esc(ETAPA[d.condicao_grupo] || d.condicao || "")}</p></div>
      <div class="rd-ft">${d.prioridade_sugerida === undefined ? "" : kpi(d.prioridade_sugerida, "prioridade")}${d.area_ha === null || d.area_ha === undefined ? "" : kpi(`${decimal(d.area_ha, d.area_ha >= 100 ? 0 : 1)} ha`, "área declarada")}${tempo}${kpi(esc(d.situacao_rotulo || "—"), "situação")}</div>
      ${tags ? `<div class="rd-tags">${tags}</div>` : ""}
      ${aviso ? `<p class="rd-achado-aviso">${esc(aviso)}</p>` : ""}
      <div class="rd-baixar-imovel">
        ${podeConsultar() ? `<button type="button" class="rd-botao" data-cadastro="${codigo}">Abrir cadastro</button>` : ""}
        ${temLimite ? `<button type="button" class="${podeConsultar() ? "rd-botao-sec" : "rd-botao"}" data-baixar-imovel="${codigo}" data-camadas="limite">Baixar limite</button>
        <button type="button" class="rd-botao-sec" data-baixar-imovel="${codigo}" title="Limite, Reserva Legal e APP, buscados na Consulta Pública">Baixar camadas</button>
        <select data-formato-imovel aria-label="Formato do arquivo">${FORMATOS_GEO.map(([v, r]) => `<option value="${v}">${r}</option>`).join("")}</select>` : ""}
      </div>`;
  }

  const LIMITE_RUIM = "O SICAR publica este limite com coordenadas fora do Brasil, então ele não pode ser desenhado.";
  let pedidoCodigo = 0;

  /* Clique no mapa e lista mantêm os filtros; a busca por código abre o município sem filtro que esconda o imóvel. */
  async function buscarCodigo(codigo, { filtros = false, aproximar = true } = {}) {
    const meu = ++pedidoCodigo;
    s.codigo = codigo;
    mostrarErroTopo("");
    mostrarAchado(`<p class="rd-buscando">Buscando <span class="rd-codigo">${esc(codigo)}</span>…</p>`);
    const url = encodeURIComponent(codigo);
    try {
      let dados = await api(`/api/radar/imovel/${url}`).catch(() => null);
      let feature = dados ? await api(`/api/radar/imovel/${url}/limite`).catch(() => null) : null;
      if (meu !== pedidoCodigo) return;
      let aviso = "";
      if (!feature) {
        // Fora do índice local, ou sem limite nele: consulta este imóvel no SICAR.
        mostrarAchado(`<p class="rd-buscando">Consultando <span class="rd-codigo">${esc(codigo)}</span> no SICAR…</p>`);
        const d = await api(`/api/imoveis/${url}`);
        if (meu !== pedidoCodigo) return;
        feature = d.limites.find((f) => f.geometry) || null;
        if (!dados) {
          dados = { codigo_car: d.codigo_car, municipio: d.municipio, uf: d.uf, condicao: d.condicao, situacao_rotulo: d.situacao_descricao, area_ha: d.area_declarada_ha };
          aviso = "Imóvel fora do índice do Radar; dados consultados agora no SICAR.";
        }
      }
      const mudaFiltro = !filtros && Object.keys(s.f).length;
      const mudaLugar = dados.ibge && dados.uf === s.uf && s.ibge !== dados.ibge;
      s.foco = !filtros;
      if (dados.ibge && dados.uf === s.uf && (mudaFiltro || mudaLugar)) {
        s.ibge = dados.ibge;
        if (!filtros) s.f = {};
        s.pagina = 1;
        await atualizar();
        await s.mapaPronto;
        if (meu !== pedidoCodigo) return;
      } else if (s.foco) desenhar();
      const desenhavel = feature && noBrasil(feature.geometry.coordinates);
      if (!desenhavel) {
        apagarDestaque();
        aviso = feature ? LIMITE_RUIM : "O SICAR não publica o limite deste imóvel.";
      }
      mostrarAchado(cartaoImovel(dados, aviso, desenhavel));
      if (desenhavel) destacar(feature, aproximar);
    } catch (erro) {
      if (meu === pedidoCodigo) mostrarAchado(`<p class="rd-achado-aviso">${esc(erro.message)}</p>`);
    }
  }

  function verNoMapa(codigo) {
    abrirGaveta(null);
    return buscarCodigo(codigo, { filtros: true });
  }

  function parametrosCoordenada(texto) {
    const utm = /^\s*utm\s*(\d{2})\s*([ns])?\s+([\d.,]+)\s+([\d.,]+)\s*$/i.exec(texto);
    if (!utm) return new URLSearchParams({ coordenada: texto });
    const metros = (v) => v.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
    return new URLSearchParams({ fuso: utm[1], hemisferio: (utm[2] || "S").toUpperCase(), leste: metros(utm[3]), norte: metros(utm[4]) });
  }

  async function identificar(parametrosPonto, mover = true) {
    if (!s.mapa) return;
    const meu = ++pedidoCodigo;
    try {
      const d = await api(`/api/radar/ponto?${parametrosPonto}`);
      if (meu !== pedidoCodigo) return;
      const lugar = [d.ponto.lat, d.ponto.lon];
      const marcar = () => { s.marcador?.remove(); s.marcador = L.circleMarker(lugar, { radius: 7, color: "#fff", weight: 2.5, fillColor: COR_DESTAQUE, fillOpacity: 1, interactive: false }).addTo(s.mapa); };
      if (mover) s.mapa.setView(lugar, Math.max(s.mapa.getZoom(), 13), { animate: false });
      if (!mover && d.imoveis.length === 1) return void buscarCodigo(d.imoveis[0].codigo_car, { filtros: true, aproximar: false });
      apagarDestaque();
      marcar();
      s.codigo = null;
      if (!mover && !d.imoveis.length) return mostrarAchado(`<div class="rd-insp-topo"><h2>Nenhum imóvel neste ponto</h2><p>${decimal(lugar[0], 5)}, ${decimal(lugar[1], 5)}</p></div>${semLimites(d)}`);
      mostrarAchado(`<div class="rd-insp-topo"><h2>${d.imoveis.length ? `${numero(d.imoveis.length)} ${d.imoveis.length === 1 ? "imóvel" : "imóveis"} neste ponto` : "Nenhum imóvel neste ponto"}</h2><p>${decimal(lugar[0], 5)}, ${decimal(lugar[1], 5)}</p></div>
        ${d.imoveis.length ? `<ul class="rd-ponto-lista">${d.imoveis.slice(0, 8).map((i) => `<li><span class="rd-codigo">${esc(i.codigo_car)}</span><small>${esc(ETAPA[i.condicao_grupo] || i.condicao || "")} · prioridade ${i.prioridade_sugerida} · ${decimal(i.area_ha, 1)} ha</small><button type="button" class="rd-botao-sec" data-ver-mapa="${esc(i.codigo_car)}">Ver limite</button></li>`).join("")}</ul>` : semLimites(d)}`);
    } catch (erro) {
      if (meu === pedidoCodigo) mostrarErroTopo(erro.message);
    }
  }
  const semLimites = (d) => `<p class="rd-nota">${d.municipio_proximo && !d.municipio_proximo.tem_limites ? `Os limites de ${esc(d.municipio_proximo.nome)} ainda não foram carregados.` : "Nenhum limite do índice contém este ponto."}</p>`;

  /* ---------- Busca: código, município ou coordenada ---------- */
  const semAcento = (v) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

  function sincronizarBusca() {
    const campo = $("rd-coord-texto");
    const municipio = s.ibge ? s.base.municipio[s.ibge]?.municipio : "";
    if (document.activeElement !== campo) campo.value = s.codigo || (municipio ? `${municipio}, ${s.uf}` : "");
    $("rd-busca-x").hidden = !campo.value;
  }

  function sugestoes(texto) {
    const q = semAcento(texto.replace(/,\s*[a-z]{2}$/i, ""));
    if (q.length < 2 || /\d/.test(q)) return [];
    return s.base.municipios.map((m) => [semAcento(m.municipio).indexOf(q), m]).filter(([p]) => p >= 0).sort((a, b) => a[0] - b[0] || a[1].municipio.localeCompare(b[1].municipio, "pt-BR")).slice(0, 6).map(([, m]) => m);
  }

  function mostrarSugestoes(lista) {
    $("rd-sugestoes").innerHTML = lista.map((m) => `<button type="button" role="option" data-municipio="${m.ibge}"><span>${esc(m.municipio)}</span><small>${numero(m.total)} imóveis</small></button>`).join("");
    $("rd-sugestoes").hidden = !lista.length;
    $("rd-coord-texto").setAttribute("aria-expanded", String(Boolean(lista.length)));
  }

  function irPara(ibge) {
    mostrarSugestoes([]);
    $("rd-coord-texto").blur();
    fecharAchado();
    s.ibge = ibge;
    // Abrir um município é pedir as informações dele, mesmo que o painel estivesse recolhido.
    if (ibge) inspetor(true);
    definir({ bbox: undefined });
    return atualizar();
  }

  function minhaPosicao() {
    if (!navigator.geolocation) return mostrarErroTopo("Este navegador não informa a posição.");
    // A posição fica no aparelho: só centraliza o mapa, sem consultar a API.
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const lugar = [coords.latitude, coords.longitude];
      s.marcador?.remove();
      s.marcador = L.circleMarker(lugar, { radius: 8, color: "#fff", weight: 3, fillColor: COR_DESTAQUE, fillOpacity: 1, interactive: false }).addTo(s.mapa);
      s.mapa.setView(lugar, 14, { animate: false });
    }, () => mostrarErroTopo("Não foi possível obter a sua posição. Confira a permissão do navegador."), { enableHighAccuracy: true, timeout: 10000 });
  }

  /* Celular: camadas e gráfico abrem como folha na base da tela. */
  function folha(qual) {
    const app = raiz.querySelector(".rd-app");
    app.dataset.folha = app.dataset.folha === qual ? "" : qual;
    raiz.querySelectorAll(".rd-acoes [data-folha-abrir]").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.folhaAbrir === app.dataset.folha)));
  }

  function aba(qual) {
    raiz.querySelectorAll("[data-aba]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.aba === qual)));
    raiz.querySelectorAll("[data-aba-painel]").forEach((p) => { p.hidden = p.dataset.abaPainel !== qual; });
  }

  /* ---------- Eventos ---------- */
  raiz.addEventListener("click", (e) => {
    const alvo = e.target;
    const el = (seletor) => alvo.closest(seletor);
    if (el(".rd-info")) { e.stopPropagation(); return mostrarInfo(el(".rd-info")); }
    if (el("[data-acao]")) { aplicarOpcao(JSON.parse(el("[data-acao]").dataset.acao)); return atualizar(); }
    if (el("[data-atalho]")) {
      const id = el("[data-atalho]").dataset.atalho;
      s.f = atalhoAtivo() === id ? {} : structuredClone(ATALHOS.find((a) => a.id === id).filtros);
      s.pagina = 1;
      return atualizar();
    }
    if (el("[data-chip]")) { removerChip(el("[data-chip]").dataset.chip); return atualizar(); }
    if (el("[data-limpar]") || alvo.id === "rd-limpar") { s.f = {}; s.pagina = 1; return atualizar(); }
    if (el("[data-etapa]")) { aplicarOpcao({ tipo: "campo", k: "condicao", v: el("[data-etapa]").dataset.etapa }); return atualizar(); }
    if (el("[data-rank]")) {
      const [tipo, valor] = el("[data-rank]").dataset.rank.split(":");
      if (tipo === "m") s.ibge = Number(valor);
      if (tipo === "p") alternarPerfil(valor);
      if (tipo === "g") aplicarOpcao({ tipo: "campo", k: "grupo", v: Number(valor) });
      return atualizar();
    }
    if (el("[data-voltar-uf]")) { s.ibge = null; return atualizar(); }
    if (el("[data-fundo]")) return trocarFundo(el("[data-fundo]").dataset.fundo);
    if (el("[data-camada]")) { const c = el("[data-camada]").dataset.camada; alternarCamada(c); return $("rd-camadas").querySelector(`[data-camada="${c}"]`)?.focus({ preventScroll: true }); }
    if (el("[data-camada-uf]")) {
      const c = el("[data-camada-uf]").dataset.camadaUf;
      s.camadaUf = s.camadaUf === c ? null : c;
      s.tema = null;
      return void renderMapa();
    }
    if (el("[data-aba]")) return aba(el("[data-aba]").dataset.aba);
    if (el("[data-folha-abrir]")) return folha(el("[data-folha-abrir]").dataset.folhaAbrir);
    if (el("[data-zoom]")) return s.mapa?.setZoom(s.mapa.getZoom() + Number(el("[data-zoom]").dataset.zoom));
    if (el("[data-municipio]")) return irPara(Number(el("[data-municipio]").dataset.municipio));
    if (el("#rd-busca-x")) { const campo = $("rd-coord-texto"); campo.value = ""; mostrarSugestoes([]); if (s.codigo || !$("rd-achado").hidden) { fecharAchado(); return campo.focus(); } return irPara(null); }
    if (el("#rd-posicao")) return minhaPosicao();
    if (el("[data-listar]")) { alternarPerfil(el("[data-listar]").dataset.listar); s.pagina = 1; void atualizar(); return abrirGaveta("imoveis"); }
    if (el("#rd-reabrir")) return inspetor(true);
    if (alvo.id === "rd-area" && s.mapa) {
      const b = s.mapa.getBounds();
      const fixo = (v) => Number(v.toFixed(5));
      definir({ bbox: [fixo(b.getWest()), fixo(b.getSouth()), fixo(b.getEast()), fixo(b.getNorth())] });
      return atualizar();
    }
    if (el("#rd-achado-x")) return $("rd-achado").hidden ? inspetor(false) : fecharAchado();
    if (el("#rd-baixar")) return abrirMenuBaixar();
    if (el("[data-so-ligadas]")) { s.soLigadas = !s.soLigadas; return void renderMenuBaixar(); }
    if (el("[data-baixar]")) {
      const formato = el("[data-baixar]").dataset.baixar;
      abrirMenuBaixar(true);
      return baixarArquivo(`/api/radar/fila/export?${parametros({ ordem: s.ordem, ...extraDownload(), ...(perfisLigados().length ? { ligados: perfisLigados().join(",") } : {}) })}&formato=${formato}`, $("rd-baixar"), `radar_car.${formato === "csv" ? "csv" : "zip"}`);
    }
    if (el("[data-ver-mapa]")) return verNoMapa(el("[data-ver-mapa]").dataset.verMapa);
    if (el("[data-baixar-imovel]")) {
      const botao = el("[data-baixar-imovel]");
      const formato = botao.parentElement.querySelector("[data-formato-imovel]").value;
      const camadas = botao.dataset.camadas || "todas";
      return baixarArquivo(`/api/imoveis/${encodeURIComponent(botao.dataset.baixarImovel)}/download?formato=${formato}&camadas=${camadas}`, botao, "imovel.zip");
    }
    if (el("[data-gaveta]")) return abrirGaveta(el("[data-gaveta]").dataset.gaveta);
    if (alvo.id === "rd-fechar" || alvo.id === "rd-veu") return abrirGaveta(null);
    if (el("[data-pagina]")) { s.pagina = Number(el("[data-pagina]").dataset.pagina); return renderTabela(); }
    if (el("[data-cadastro]")) return openPropertyDetails(el("[data-cadastro]").dataset.cadastro);
    const linha = el("tr.rd-linha");
    if (linha) {
      const detalhe = linha.nextElementSibling;
      detalhe.hidden = !detalhe.hidden;
      linha.setAttribute("aria-expanded", String(!detalhe.hidden));
      if (!detalhe.hidden) carregarLinhaCadastro(detalhe.querySelector("[data-linha]"));
      return;
    }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".rd-barra")) mostrarSugestoes([]); if (e.target.isConnected && !e.target.closest(".rd-baixar")) { const m = $("rd-menu-baixar"); if (m && !m.hidden) abrirMenuBaixar(true); } });
  $("rd-coord").addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = $("rd-coord-texto").value.trim();
    const codigo = lerCodigoCar(texto);
    if (codigo) return void buscarCodigo(codigo);
    if (/^[a-z]{2}-?\d{7}/i.test(texto)) return mostrarErroTopo("Código do CAR incompleto. Cole o código inteiro, como MA-2110500-5F44CD31E1B24DB6B24D2512656B2971.");
    const [municipio] = sugestoes(texto);
    if (municipio) return void irPara(municipio.ibge);
    if (texto && !/\d/.test(texto)) return mostrarErroTopo(`Município não encontrado em ${nomeUf()}. A busca também aceita código do CAR e coordenada.`);
    if (texto) { mostrarErroTopo(""); $("rd-coord-texto").blur(); identificar(parametrosCoordenada(texto)); }
  });
  $("rd-coord-texto").addEventListener("input", (e) => { $("rd-busca-x").hidden = !e.target.value; mostrarErroTopo(""); mostrarSugestoes(sugestoes(e.target.value)); });
  $("rd-coord-texto").addEventListener("focus", (e) => e.target.select());
  $("rd-coord-texto").addEventListener("blur", () => setTimeout(sincronizarBusca, 150));
  raiz.querySelector(".rd-barra").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const itens = [...$("rd-sugestoes").querySelectorAll("button")];
    if (!itens.length) return;
    e.preventDefault();
    const i = itens.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
    (itens[i] || $("rd-coord-texto")).focus();
  });
  raiz.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("tr.rd-linha")) { e.preventDefault(); e.target.click(); }
    if (e.key === "Escape") { if (s.gaveta) abrirGaveta(null); else if (!$("rd-menu-baixar").hidden) abrirMenuBaixar(true); else if (!$("rd-sugestoes").hidden) mostrarSugestoes([]); else if (raiz.querySelector(".rd-app").dataset.folha) folha(""); else if (!$("rd-achado").hidden) fecharAchado(); caixaInfo?.remove(); caixaInfo = null; }
  });
  $("rd-grupos").addEventListener("toggle", (e) => {
    const d = e.target;
    if (d.open) abertas.add(d.dataset.id); else abertas.delete(d.dataset.id);
  }, true);
  $("rd-uf").addEventListener("change", (e) => { s.uf = e.target.value; s.ibge = null; s.f = {}; s.camadaUf = null; fecharAchado(); carregarUf().catch(mostrarErro); });
  $("rd-municipio").addEventListener("change", (e) => irPara(Number(e.target.value) || null));
  raiz.addEventListener("change", (e) => { if (e.target.id === "rd-metrica") { s.metrica = e.target.value; renderRanking(); } });
  $("rd-tema").addEventListener("change", (e) => {
    s.tema = e.target.value;
    if (noEstado() && temasDoMapa().includes(s.tema)) { s.camadaUf = null; if (!filtrado()) s.corUf = s.tema; return void renderMapa(); }
    if (!noEstado() && temasDoMapa().includes(s.tema)) { s.cor = s.tema; return void desenhar(); }
    renderGrafico();
  });
  $("rd-ordem").addEventListener("change", (e) => { s.ordem = e.target.value; s.pagina = 1; renderTabela(); });
  $("rd-etapa").addEventListener("change", (e) => { s.etapa = e.target.value; renderMudancas(); });
  ligarDica();
  aplicarFundo();

  function mostrarErro(erro) {
    $("rd-erro").textContent = erro.message || "Não foi possível carregar o Radar.";
    $("rd-erro").hidden = false;
  }

  async function iniciar() {
    document.fonts?.ready.then(() => s.mapa?.invalidateSize({ pan: false }));
    const [status, perfis, estados, conhecimento] = await Promise.all([
      api("/api/sincronizacao/status"), api("/api/perfis"), api("/api/radar/estados"), api("/api/conhecimento").catch(() => ({ glossario: [] })),
    ]);
    const b = s.base;
    b.status = status;
    b.perfis = perfis.perfis;
    b.perfil = Object.fromEntries(perfis.perfis.map((p) => [p.codigo, p]));
    b.estados = estados.estados;
    b.glossario = Object.fromEntries((conhecimento.glossario || []).map((g) => [g.termo.toLowerCase(), g.definicao]));
    b.glossario["prioridade"] = b.glossario["prioridade sugerida"];
    const prontos = status.estados.filter((e) => e.resumo_em);
    if (!prontos.length) {
      mostrarErro(new Error("O índice ainda não foi carregado. Execute a sincronização; consulte docs/operacao.md."));
      return;
    }
    $("rd-uf").innerHTML = prontos.map((e) => `<option value="${e.uf}">${esc(b.estados.find((x) => x.uf === e.uf)?.nome ?? e.uf)}</option>`).join("");
    s.uf = prontos[0].uf;
    s.iniciado = true;
    if (s.pendente) { s.ibge = s.pendente.ibge; s.f = s.pendente.f; s.pendente = null; }
    await carregarUf();
  }

  /* Usado pela navegação e pelo assistente. */
  window.Radar = {
    uf: () => s.uf || "MA",
    visivel: () => { if (s.iniciado) { renderMapa(); atualizarSync(); } },
    aplicar(filtros) {
      const { ibge, ...resto } = filtros;
      if (!s.iniciado) { s.pendente = { ibge: ibge || null, f: resto }; return; }
      fecharAchado();
      s.ibge = ibge || null;
      s.f = resto;
      s.pagina = 1;
      atualizar();
    },
  };
  iniciar().catch(mostrarErro);
})();

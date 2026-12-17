const STORAGE = {
  INFINITO: "detran_v3_infinito",
  FLASHCARDS: "detran_v3_flashcards",
  ERRADAS: "detran_v3_erradas",
  FAVORITAS: "detran_v3_favoritas",
  STATS: "detran_v3_stats",
  CAT_STATS: "detran_v3_cat_stats",
  HISTORY: "detran_v3_history",
  THEME: "detran_v3_theme",
};

const SIMULADO_DURACAO_SEG = 40 * 60;
const SIMULADO_QTD = 30;

let bancoCompleto = [];
let modoAtual = null;
let questaoAtualObj = null;

// Sessão de Quiz / Simulado
let filaQuiz = [];
let indiceQuiz = 0;
let respostasQuiz = [];
let marcadasRevisao = new Set();
let timerInterval = null;
let segundosRestantes = SIMULADO_DURACAO_SEG;
let inicioSessaoMs = 0;

// Resultado atual (para filtros no gabarito)
let ultimoResultadoItens = [];
let filtroRevisaoAtual = "erradas";

// Modo Infinito
let filaInfinito = [];
let acertosSessaoInf = 0;
let totalSessaoInf = 0;

// Flashcards
let filaFlashcards = [];
let cardVirado = false;

// ==========================================
// UTILITÁRIOS DE DADOS & DOM
// ==========================================
function $(id) {
  return document.getElementById(id);
}

function embaralhar(lista) {
  const arr = [...lista];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch {
    return new Set();
  }
}

function saveSet(key, setObj) {
  localStorage.setItem(key, JSON.stringify([...setObj]));
}

function getJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setJSON(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

function formatarDuracao(segundos) {
  const s = Math.max(0, Math.round(segundos));
  const min = Math.floor(s / 60);
  const seg = s % 60;
  return `${min}m ${String(seg).padStart(2, "0")}s`;
}

function formatarDataCurta(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

// ==========================================
// TEMA (CLARO / ESCURO)
// ==========================================
function aplicarTema(tema) {
  const isDark = tema === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  $("icon-theme-dark").classList.toggle("hidden", isDark);
  $("icon-theme-light").classList.toggle("hidden", !isDark);
  $("label-theme").textContent = isDark ? "Claro" : "Escuro";
  localStorage.setItem(STORAGE.THEME, isDark ? "dark" : "light");
}

function inicializarTema() {
  const salvo = localStorage.getItem(STORAGE.THEME);
  aplicarTema(salvo === "dark" ? "dark" : "light");
}

function alternarTema() {
  const atual = document.documentElement.getAttribute("data-theme");
  aplicarTema(atual === "dark" ? "light" : "dark");
}

// ==========================================
// MODAL & TOAST
// ==========================================
let modalResolve = null;

function abrirModal({
  title,
  message,
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  showCancel = true,
  danger = false,
}) {
  return new Promise((resolve) => {
    modalResolve = resolve;
    $("modal-title").textContent = title;
    $("modal-message").textContent = message;

    const btnConfirm = $("modal-confirm");
    const btnCancel = $("modal-cancel");

    btnConfirm.textContent = confirmText;
    btnConfirm.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
    btnCancel.textContent = cancelText;
    btnCancel.classList.toggle("hidden", !showCancel);

    $("app-modal").classList.remove("hidden");
    btnConfirm.focus();
  });
}

function fecharModal(resultado) {
  $("app-modal").classList.add("hidden");
  if (modalResolve) {
    const fn = modalResolve;
    modalResolve = null;
    fn(resultado);
  }
}

function mostrarAviso(title, message) {
  return abrirModal({
    title,
    message,
    confirmText: "Entendi",
    showCancel: false,
  });
}

function mostrarToast(texto) {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = texto;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 2600);
}

// ==========================================
// ESTATÍSTICAS GLOBAIS & POR MATÉRIA
// ==========================================
function registrarRespostaGlobal(questao, acertou) {
  const stats = getJSON(STORAGE.STATS, { respondidas: 0, acertos: 0 });
  stats.respondidas += 1;
  if (acertou) stats.acertos += 1;
  setJSON(STORAGE.STATS, stats);

  const cat = questao.categoria || "Geral";
  const catStats = getJSON(STORAGE.CAT_STATS, {});
  if (!catStats[cat]) catStats[cat] = { respondidas: 0, acertos: 0 };
  catStats[cat].respondidas += 1;
  if (acertou) catStats[cat].acertos += 1;
  setJSON(STORAGE.CAT_STATS, catStats);

  const erradas = getSet(STORAGE.ERRADAS);
  if (acertou) {
    erradas.delete(questao.id);
  } else {
    erradas.add(questao.id);
  }
  saveSet(STORAGE.ERRADAS, erradas);
}

function salvarHistoricoSimulado(entry) {
  const hist = getJSON(STORAGE.HISTORY, []);
  hist.unshift(entry);
  setJSON(STORAGE.HISTORY, hist.slice(0, 8));
}

// ==========================================
// CARREGAMENTO DO BANCO
// ==========================================
async function carregarBanco() {
  try {
    const res = await fetch("./data/questoes.json");
    if (!res.ok) throw new Error("HTTP");
    const dados = await res.json();
    inicializarSistema(dados);
  } catch {
    $("status-banco").textContent = "Aguardando arquivo questoes.json";
    $("manual-upload").classList.remove("hidden");
  }
}

function inicializarSistema(dados) {
  if (!Array.isArray(dados) || dados.length === 0) {
    mostrarAviso("Arquivo inválido", "O arquivo selecionado não contém questões válidas.");
    return;
  }
  bancoCompleto = dados;
  const comPlacas = dados.filter((q) => q.imagem).length;

  $("status-banco").textContent =
    `${dados.length.toLocaleString("pt-BR")} questões · ${comPlacas} placas ilustradas`;
  $("manual-upload").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  $("btn-reset-geral").classList.remove("hidden");

  popularFiltros();
  atualizarContadores();
}

function popularFiltros() {
  const select = $("filtro-categoria");
  const categorias = [...new Set(bancoCompleto.map((q) => q.categoria).filter(Boolean))];
  const qtdPlacas = bancoCompleto.filter((q) => q.imagem).length;

  select.innerHTML = "";

  const optAll = document.createElement("option");
  optAll.value = "TODAS";
  optAll.textContent = `Todas as Matérias (${bancoCompleto.length})`;
  select.appendChild(optAll);

  if (qtdPlacas > 0) {
    const optPlaca = document.createElement("option");
    optPlaca.value = "COM_PLACA";
    optPlaca.textContent = `Somente Questões com Placas (${qtdPlacas})`;
    select.appendChild(optPlaca);
  }

  categorias.forEach((cat) => {
    const qtd = bancoCompleto.filter((q) => q.categoria === cat).length;
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = `${cat} (${qtd})`;
    select.appendChild(opt);
  });
}

function obterBancoFiltrado() {
  const cat = $("filtro-categoria").value;
  const dif = $("filtro-dificuldade").value;

  return bancoCompleto.filter((q) => {
    const okCat =
      cat === "TODAS" ||
      (cat === "COM_PLACA" && Boolean(q.imagem)) ||
      q.categoria === cat;
    const okDif = dif === "TODAS" || q.dificuldade === dif;
    return okCat && okDif;
  });
}

function limparFiltros() {
  $("filtro-categoria").value = "TODAS";
  $("filtro-dificuldade").value = "TODAS";
  atualizarContadores();
}

function atualizarContadores() {
  const filtradas = obterBancoFiltrado();
  const cat = $("filtro-categoria").value;
  const dif = $("filtro-dificuldade").value;
  const filtrado = cat !== "TODAS" || dif !== "TODAS";

  $("filtro-contagem").textContent =
    `${filtradas.length} ${filtradas.length === 1 ? "questão" : "questões"} no recorte`;
  $("btn-limpar-filtros").classList.toggle("hidden", !filtrado);

  const feitosInf = getSet(STORAGE.INFINITO);
  const dominadosFc = getSet(STORAGE.FLASHCARDS);
  const erradas = getSet(STORAGE.ERRADAS);
  const favoritas = getSet(STORAGE.FAVORITAS);
  const stats = getJSON(STORAGE.STATS, { respondidas: 0, acertos: 0 });

  const taxa = stats.respondidas > 0 ? Math.round((stats.acertos / stats.respondidas) * 100) : 0;
  $("stat-respondidas").textContent = stats.respondidas;
  $("stat-acerto").textContent = `${taxa}%`;
  $("stat-erradas").textContent = erradas.size;
  $("stat-dominados").textContent = dominadosFc.size;

  $("badge-erros").textContent = erradas.size;
  $("badge-favoritas").textContent = favoritas.size;

  const totalFiltro = filtradas.length;
  const feitosFiltro = filtradas.filter((q) => feitosInf.has(q.id)).length;
  const domFiltro = filtradas.filter((q) => dominadosFc.has(q.id)).length;

  const pctInf = totalFiltro > 0 ? Math.round((feitosFiltro / totalFiltro) * 100) : 0;
  const pctFc = totalFiltro > 0 ? Math.round((domFiltro / totalFiltro) * 100) : 0;

  $("infinito-pct").textContent = `${pctInf}%`;
  $("infinito-bar").style.width = `${pctInf}%`;
  $("infinito-status").textContent = `${feitosFiltro} de ${totalFiltro} respondidas no filtro atual`;
  $("btn-start-infinito").textContent = feitosFiltro > 0 ? "Continuar" : "Começar";

  $("flashcard-pct").textContent = `${pctFc}%`;
  $("flashcard-bar").style.width = `${pctFc}%`;
  $("flashcard-status").textContent = `${domFiltro} de ${totalFiltro} dominados no filtro atual`;

  renderizarDesempenhoPorMateria();
  renderizarHistoricoSimulados();
}

function renderizarDesempenhoPorMateria() {
  const container = $("category-breakdown");
  const catStats = getJSON(STORAGE.CAT_STATS, {});
  const categorias = [...new Set(bancoCompleto.map((q) => q.categoria).filter(Boolean))];
  const comDados = categorias.filter((c) => catStats[c] && catStats[c].respondidas > 0);

  container.innerHTML = "";
  if (comDados.length === 0) {
    const p = document.createElement("p");
    p.className = "muted small";
    p.textContent = "Responda questões para acompanhar seu aproveitamento por módulo.";
    container.appendChild(p);
    return;
  }

  categorias.forEach((cat) => {
    const reg = catStats[cat];
    if (!reg || reg.respondidas === 0) return;
    const pct = Math.round((reg.acertos / reg.respondidas) * 100);

    const row = document.createElement("div");
    row.className = "cat-row";

    const head = document.createElement("div");
    head.className = "cat-row-head";

    const name = document.createElement("span");
    name.className = "cat-name";
    name.textContent = cat;
    name.title = cat;

    const val = document.createElement("span");
    val.className = "cat-pct";
    val.textContent = `${pct}% (${reg.acertos}/${reg.respondidas})`;

    head.append(name, val);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = `progress-fill ${pct >= 67 ? "progress-fill-success" : ""}`;
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    row.append(head, track);
    container.appendChild(row);
  });
}

function renderizarHistoricoSimulados() {
  const container = $("simulado-history");
  const hist = getJSON(STORAGE.HISTORY, []);
  $("history-count").textContent = hist.length > 0 ? `${hist.length} recentes` : "";

  container.innerHTML = "";
  if (hist.length === 0) {
    const p = document.createElement("p");
    p.className = "muted small";
    p.textContent = "Você ainda não concluiu nenhum simulado completo.";
    container.appendChild(p);
    return;
  }

  hist.slice(0, 5).forEach((item) => {
    const row = document.createElement("div");
    row.className = "history-item";

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const score = document.createElement("span");
    score.className = "history-score";
    score.textContent = `${item.acertos}/${item.total} (${item.pct}%)`;

    const date = document.createElement("span");
    date.className = "history-date";
    date.textContent = `${formatarDataCurta(item.date)} · ${formatarDuracao(item.duracaoSeg)}`;

    meta.append(score, date);

    const tag = document.createElement("span");
    tag.className = `status-tag ${item.aprovado ? "status-pass" : "status-fail"}`;
    tag.textContent = item.aprovado ? "Aprovado" : "Reprovado";

    row.append(meta, tag);
    container.appendChild(row);
  });
}

// ==========================================
// IMAGENS & FAVORITOS
// ==========================================
function configurarImagem(boxId, imgId, codeId, q) {
  const box = $(boxId);
  const img = $(imgId);
  const code = $(codeId);

  if (q && q.imagem) {
    img.src = q.imagem;
    img.onerror = () => box.classList.add("hidden");
    box.classList.remove("hidden");

    if (q.codigo_placa && code) {
      code.textContent = `Placa ${q.codigo_placa}`;
      code.classList.remove("hidden");
    } else if (code) {
      code.classList.add("hidden");
    }
  } else {
    box.classList.add("hidden");
    if (code) code.classList.add("hidden");
  }
}

function atualizarBotaoFavorita() {
  if (!questaoAtualObj) return;
  const favs = getSet(STORAGE.FAVORITAS);
  const ativa = favs.has(questaoAtualObj.id);

  const pairs = [
    ["btn-favoritar", "btn-favoritar-text"],
    ["btn-fc-favoritar", "btn-fc-favoritar-text"],
  ];

  pairs.forEach(([btnId, textId]) => {
    const btn = $(btnId);
    const txt = $(textId);
    if (!btn || !txt) return;
    btn.classList.toggle("btn-favorited", ativa);
    txt.textContent = ativa ? "Salva" : "Salvar";
  });
}

function alternarFavorita() {
  if (!questaoAtualObj) return;
  const favs = getSet(STORAGE.FAVORITAS);
  let adicionada = false;
  if (favs.has(questaoAtualObj.id)) {
    favs.delete(questaoAtualObj.id);
  } else {
    favs.add(questaoAtualObj.id);
    adicionada = true;
  }
  saveSet(STORAGE.FAVORITAS, favs);
  atualizarBotaoFavorita();
  mostrarToast(adicionada ? "Questão salva nos favoritos." : "Questão removida dos favoritos.");
}

// ==========================================
// MODO 1: SIMULADO COMPLETO (30 QUESTÕES)
// ==========================================
function iniciarSimulado() {
  const base = obterBancoFiltrado();
  if (base.length === 0) {
    mostrarAviso("Filtro sem questões", "Nenhuma questão encontrada para a combinação de filtros selecionada.");
    return;
  }

  modoAtual = "simulado";
  filaQuiz = embaralhar(base).slice(0, Math.min(SIMULADO_QTD, base.length));
  respostasQuiz = new Array(filaQuiz.length).fill(null);
  marcadasRevisao = new Set();
  indiceQuiz = 0;
  inicioSessaoMs = Date.now();

  clearInterval(timerInterval);
  segundosRestantes = SIMULADO_DURACAO_SEG;

  $("quiz-modo-label").textContent = "Simulado Completo";
  $("quiz-workspace").classList.add("has-sidebar");
  $("quiz-sidebar").classList.remove("hidden");
  $("btn-marcar-revisao").classList.remove("hidden");
  $("quiz-session-score").classList.add("hidden");
  $("quiz-timer").classList.remove("hidden");
  atualizarTimer();

  timerInterval = setInterval(() => {
    segundosRestantes--;
    atualizarTimer();
    if (segundosRestantes <= 0) {
      clearInterval(timerInterval);
      mostrarToast("Tempo encerrado! Prova finalizada.");
      finalizarQuiz();
    }
  }, 1000);

  mostrarTela("screen-quiz");
  renderizarQuestaoQuiz();
}

function atualizarTimer() {
  const min = String(Math.floor(segundosRestantes / 60)).padStart(2, "0");
  const seg = String(segundosRestantes % 60).padStart(2, "0");
  $("quiz-timer-text").textContent = `${min}:${seg}`;

  const pill = $("quiz-timer");
  pill.classList.remove("timer-warning", "timer-critical");
  if (segundosRestantes <= 120) {
    pill.classList.add("timer-critical");
  } else if (segundosRestantes <= 300) {
    pill.classList.add("timer-warning");
  }
}

function alternarMarcacaoRevisao() {
  if (modoAtual !== "simulado") return;
  if (marcadasRevisao.has(indiceQuiz)) {
    marcadasRevisao.delete(indiceQuiz);
  } else {
    marcadasRevisao.add(indiceQuiz);
  }
  atualizarBotaoRevisao();
  renderizarMapaSimulado();
}

function atualizarBotaoRevisao() {
  const btn = $("btn-marcar-revisao");
  const marcada = marcadasRevisao.has(indiceQuiz);
  btn.classList.toggle("btn-flagged", marcada);
  btn.querySelector("span").textContent = marcada ? "Marcada" : "Revisar";
}

// ==========================================
// MODO 4: PRÁTICA (RÁPIDO / ERROS / FAVORITAS)
// ==========================================
function iniciarTreinoRapido() {
  const base = obterBancoFiltrado();
  if (base.length === 0) {
    mostrarAviso("Filtro sem questões", "Nenhuma questão encontrada para este filtro.");
    return;
  }
  iniciarSessaoPratica(
    embaralhar(base).slice(0, Math.min(10, base.length)),
    "Treino Rápido (10 Questões)"
  );
}

function iniciarCadernoErros() {
  const erradasIds = getSet(STORAGE.ERRADAS);
  const lista = bancoCompleto.filter((q) => erradasIds.has(q.id));
  if (lista.length === 0) {
    mostrarAviso("Caderno de erros vazio", "Você não possui questões pendentes no caderno de erros.");
    return;
  }
  iniciarSessaoPratica(embaralhar(lista), "Caderno de Erros");
}

function iniciarFavoritas() {
  const favIds = getSet(STORAGE.FAVORITAS);
  const lista = bancoCompleto.filter((q) => favIds.has(q.id));
  if (lista.length === 0) {
    mostrarAviso("Nenhuma questão salva", "Marque questões com 'Salvar' durante os treinos para revisá-las aqui.");
    return;
  }
  iniciarSessaoPratica(embaralhar(lista), "Questões Salvas");
}

function iniciarSessaoPratica(lista, label = "Treino Prático") {
  modoAtual = "pratica";
  filaQuiz = lista;
  respostasQuiz = new Array(filaQuiz.length).fill(null);
  marcadasRevisao = new Set();
  indiceQuiz = 0;
  inicioSessaoMs = Date.now();

  clearInterval(timerInterval);
  $("quiz-modo-label").textContent = label;
  $("quiz-timer").classList.add("hidden");
  $("quiz-sidebar").classList.add("hidden");
  $("quiz-workspace").classList.remove("has-sidebar");
  $("btn-marcar-revisao").classList.add("hidden");
  $("quiz-session-score").classList.add("hidden");

  mostrarTela("screen-quiz");
  renderizarQuestaoQuiz();
}

// ==========================================
// RENDERIZAÇÃO DE QUIZ / SIMULADO
// ==========================================
function renderizarMapaSimulado() {
  const mapa = $("quiz-mapa");
  if (modoAtual !== "simulado") return;

  mapa.innerHTML = "";
  const respondidasCount = respostasQuiz.filter((r) => r !== null).length;
  $("sheet-counter").textContent = `${respondidasCount}/${filaQuiz.length} respondidas`;

  filaQuiz.forEach((_, idx) => {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "q-pill";
    if (respostasQuiz[idx] !== null) pill.classList.add("answered");
    if (marcadasRevisao.has(idx)) pill.classList.add("flagged");
    if (idx === indiceQuiz) pill.classList.add("current");
    pill.textContent = idx + 1;
    pill.setAttribute("aria-label", `Ir para questão ${idx + 1}`);
    pill.onclick = () => {
      indiceQuiz = idx;
      renderizarQuestaoQuiz();
    };
    mapa.appendChild(pill);
  });
}

function renderizarQuestaoQuiz() {
  const q = filaQuiz[indiceQuiz];
  questaoAtualObj = q;

  const pctProgresso = Math.round(((indiceQuiz + 1) / filaQuiz.length) * 100);
  $("quiz-progresso").textContent = `Questão ${indiceQuiz + 1} de ${filaQuiz.length}`;
  $("quiz-progress-bar").style.width = `${pctProgresso}%`;
  $("quiz-categoria").textContent = q.categoria || "Geral";
  $("quiz-dificuldade").textContent = q.dificuldade || "Padrão";
  $("quiz-enunciado").textContent = q.enunciado;

  atualizarBotaoFavorita();
  if (modoAtual === "simulado") {
    atualizarBotaoRevisao();
    renderizarMapaSimulado();
  }
  configurarImagem("quiz-imagem-box", "quiz-imagem", "quiz-codigo-placa", q);

  const fb = $("quiz-feedback");
  fb.classList.add("hidden");
  fb.classList.remove("feedback-correct", "feedback-wrong");

  const respostaSalva = respostasQuiz[indiceQuiz];
  const container = $("quiz-alternativas");
  container.innerHTML = "";

  ["A", "B", "C", "D"].forEach((letra) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-btn";
    btn.dataset.letra = letra;

    const key = document.createElement("span");
    key.className = "option-key";
    key.textContent = letra;

    const text = document.createElement("span");
    text.className = "option-text";
    text.textContent = q.alternativas[letra];

    btn.append(key, text);

    if (modoAtual === "simulado") {
      if (respostaSalva === letra) btn.classList.add("selected");
      btn.onclick = () => selecionarOpcaoSimulado(letra);
    } else {
      if (respostaSalva !== null) {
        btn.disabled = true;
        if (letra === q.correta) btn.classList.add("correct");
        else if (letra === respostaSalva) btn.classList.add("wrong");
      } else {
        btn.onclick = () => responderPratica(letra);
      }
    }
    container.appendChild(btn);
  });

  if (modoAtual === "pratica" && respostaSalva !== null) {
    exibirFeedbackImediato(q, respostaSalva);
  }

  const btnAnt = $("btn-anterior");
  const btnProx = $("btn-proxima");

  if (modoAtual === "simulado") {
    btnAnt.classList.toggle("hidden", indiceQuiz === 0);
    btnProx.classList.remove("hidden");
    btnProx.textContent = indiceQuiz === filaQuiz.length - 1 ? "Entregar Prova" : "Próxima";
  } else {
    btnAnt.classList.add("hidden");
    btnProx.classList.toggle("hidden", respostaSalva === null);
    btnProx.textContent = indiceQuiz === filaQuiz.length - 1 ? "Ver Resultado" : "Próxima";
  }
}

function selecionarOpcaoSimulado(letra) {
  respostasQuiz[indiceQuiz] = letra;
  renderizarQuestaoQuiz();
}

function responderPratica(letra) {
  const q = filaQuiz[indiceQuiz];
  respostasQuiz[indiceQuiz] = letra;
  registrarRespostaGlobal(q, letra === q.correta);
  renderizarQuestaoQuiz();
}

function exibirFeedbackImediato(q, escolhida) {
  const acertou = escolhida === q.correta;
  const fb = $("quiz-feedback");
  fb.innerHTML = "";
  fb.classList.remove("feedback-correct", "feedback-wrong", "hidden");
  fb.classList.add(acertou ? "feedback-correct" : "feedback-wrong");

  const title = document.createElement("div");
  title.className = `feedback-title ${acertou ? "text-success" : "text-danger"}`;
  title.textContent = acertou
    ? "Resposta correta"
    : `Resposta incorreta — alternativa correta: ${q.correta}`;
  fb.appendChild(title);

  if (q.comentario) {
    const p = document.createElement("p");
    p.className = "feedback-comment";
    p.textContent = q.comentario;
    fb.appendChild(p);
  }
}

function questaoAnterior() {
  if (modoAtual === "simulado" && indiceQuiz > 0) {
    indiceQuiz--;
    renderizarQuestaoQuiz();
  }
}

async function solicitarEntregaSimulado() {
  const naoRespondidas = respostasQuiz.filter((r) => r === null).length;
  const marcadas = marcadasRevisao.size;

  const partes = [];
  if (naoRespondidas > 0) {
    partes.push(`${naoRespondidas} questão(ões) sem resposta`);
  }
  if (marcadas > 0) {
    partes.push(`${marcadas} marcada(s) para revisão`);
  }

  const msg =
    partes.length > 0
      ? `Você ainda possui ${partes.join(" e ")}. Deseja entregar a prova mesmo assim?`
      : "Todas as questões foram respondidas. Deseja finalizar e corrigir a prova agora?";

  const ok = await abrirModal({
    title: "Entregar Simulado",
    message: msg,
    confirmText: "Finalizar e corrigir",
    cancelText: "Continuar prova",
  });
  if (ok) finalizarQuiz();
}

function proximaQuestao() {
  if (modoAtual === "infinito") {
    renderizarQuestaoInfinito();
    return;
  }

  if (indiceQuiz < filaQuiz.length - 1) {
    indiceQuiz++;
    renderizarQuestaoQuiz();
  } else if (modoAtual === "simulado") {
    solicitarEntregaSimulado();
  } else {
    finalizarQuiz();
  }
}

function finalizarQuiz() {
  clearInterval(timerInterval);
  const total = filaQuiz.length;
  const duracaoSeg = Math.max(1, Math.round((Date.now() - inicioSessaoMs) / 1000));
  let acertos = 0;

  const porCategoria = {};

  ultimoResultadoItens = filaQuiz.map((q, i) => {
    const escolhida = respostasQuiz[i];
    const ok = escolhida === q.correta;
    if (ok) acertos++;

    if (modoAtual === "simulado" && escolhida !== null) {
      registrarRespostaGlobal(q, ok);
    }

    const cat = q.categoria || "Geral";
    if (!porCategoria[cat]) porCategoria[cat] = { acertos: 0, total: 0 };
    porCategoria[cat].total += 1;
    if (ok) porCategoria[cat].acertos += 1;

    return { questao: q, escolhida, acertou: ok, numero: i + 1 };
  });

  const pctNum = (acertos / total) * 100;
  const pctTexto = pctNum.toFixed(1).replace(".", ",");
  const corte = total === SIMULADO_QTD ? 20 : Math.ceil(total * 0.667);
  const aprovado = acertos >= corte;

  if (modoAtual === "simulado") {
    salvarHistoricoSimulado({
      date: new Date().toISOString(),
      total,
      acertos,
      pct: Math.round(pctNum),
      duracaoSeg,
      aprovado,
    });
  }

  // Banner de resultado
  const iconBox = $("result-icon");
  iconBox.className = `result-status-icon ${aprovado ? "pass" : "fail"}`;
  iconBox.innerHTML = aprovado
    ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 6L9 17l-5-5"/></svg>'
    : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

  $("result-subtitle").textContent =
    modoAtual === "simulado" ? "Boletim do Simulado Completo" : "Resumo da Sessão de Treino";
  $("result-titulo").textContent = aprovado ? "Aprovado" : "Reprovado";
  $("result-titulo").className = aprovado ? "text-success" : "text-danger";

  $("result-resumo").textContent = aprovado
    ? `Você atingiu a pontuação mínima exigida com ${acertos} acertos em ${total} questões.`
    : `Você acertou ${acertos} de ${total} questões. O mínimo para aprovação é de ${corte} acertos.`;

  $("res-acertos").textContent = `${acertos}/${total}`;
  $("res-pct").textContent = `${pctTexto}%`;
  $("res-corte").textContent = `${corte} (66,7%)`;
  $("res-tempo").textContent = formatarDuracao(duracaoSeg);

  // Breakdown por categoria
  const catContainer = $("result-categories");
  catContainer.innerHTML = "";
  Object.entries(porCategoria).forEach(([cat, stats]) => {
    const pctCat = Math.round((stats.acertos / stats.total) * 100);
    const row = document.createElement("div");
    row.className = "cat-row";

    const head = document.createElement("div");
    head.className = "cat-row-head";
    const name = document.createElement("span");
    name.className = "cat-name";
    name.textContent = cat;
    const val = document.createElement("span");
    val.className = "cat-pct";
    val.textContent = `${stats.acertos}/${stats.total} (${pctCat}%)`;
    head.append(name, val);

    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = `progress-fill ${pctCat >= 67 ? "progress-fill-success" : ""}`;
    fill.style.width = `${pctCat}%`;
    track.appendChild(fill);

    row.append(head, track);
    catContainer.appendChild(row);
  });

  const qtdErradas = ultimoResultadoItens.filter((i) => !i.acertou).length;
  const qtdAcertadas = total - qtdErradas;

  $("btn-refazer-erradas").classList.toggle("hidden", qtdErradas === 0);
  $("btn-res-novo").classList.toggle("hidden", modoAtual !== "simulado");

  $("tab-rev-erradas").textContent = `Erradas (${qtdErradas})`;
  $("tab-rev-todas").textContent = `Todas (${total})`;
  $("tab-rev-acertadas").textContent = `Acertadas (${qtdAcertadas})`;

  filtrarRevisaoResultado(qtdErradas > 0 ? "erradas" : "todas");
  mostrarTela("screen-result");
}

function filtrarRevisaoResultado(filtro) {
  filtroRevisaoAtual = filtro;
  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.filter === filtro);
  });

  const rev = $("result-revisao");
  rev.innerHTML = "";

  const lista = ultimoResultadoItens.filter((item) => {
    if (filtro === "erradas") return !item.acertou;
    if (filtro === "acertadas") return item.acertou;
    return true;
  });

  if (lista.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent =
      filtro === "erradas"
        ? "Nenhuma questão errada nesta sessão. Excelente desempenho."
        : "Nenhuma questão encontrada neste filtro.";
    rev.appendChild(p);
    return;
  }

  lista.forEach(({ questao, escolhida, acertou, numero }) => {
    const card = document.createElement("article");
    card.className = "review-item";

    const head = document.createElement("div");
    head.className = "review-item-head";

    const numTag = document.createElement("span");
    numTag.className = "meta-chip";
    numTag.textContent = `Questão ${numero} · ${questao.categoria || "Geral"}`;

    const status = document.createElement("span");
    status.className = `status-tag ${acertou ? "status-pass" : "status-fail"}`;
    status.textContent = acertou ? "Correta" : escolhida ? "Incorreta" : "Em branco";

    head.append(numTag, status);
    card.appendChild(head);

    if (questao.imagem) {
      const signBox = document.createElement("div");
      signBox.className = "sign-frame";
      const img = document.createElement("img");
      img.src = questao.imagem;
      img.alt = "Sinalização de trânsito";
      signBox.appendChild(img);
      card.appendChild(signBox);
    }

    const title = document.createElement("p");
    title.className = "review-item-title";
    title.textContent = questao.enunciado;
    card.appendChild(title);

    const answers = document.createElement("div");
    answers.className = "review-answers";

    if (!acertou) {
      const pSua = document.createElement("span");
      pSua.className = "text-danger";
      pSua.textContent = escolhida
        ? `Sua resposta: ${escolhida}) ${questao.alternativas[escolhida]}`
        : "Sua resposta: Deixada em branco";
      answers.appendChild(pSua);
    }

    const pCerta = document.createElement("span");
    pCerta.className = "text-success";
    pCerta.textContent = `Correta: ${questao.correta}) ${questao.alternativas[questao.correta]}`;
    answers.appendChild(pCerta);

    card.appendChild(answers);

    if (questao.comentario) {
      const comm = document.createElement("p");
      comm.className = "review-commentary";
      comm.textContent = questao.comentario;
      card.appendChild(comm);
    }

    rev.appendChild(card);
  });
}

function refazerErradasSessao() {
  const erradas = ultimoResultadoItens.filter((i) => !i.acertou).map((i) => i.questao);
  if (erradas.length > 0) {
    iniciarSessaoPratica(embaralhar(erradas), "Revisão de Erradas");
  }
}

// ==========================================
// MODO 2: INFINITO (SEM REPETIÇÃO)
// ==========================================
function iniciarInfinito() {
  const base = obterBancoFiltrado();
  if (base.length === 0) {
    mostrarAviso("Filtro sem questões", "Nenhuma questão encontrada para este filtro.");
    return;
  }

  const feitos = getSet(STORAGE.INFINITO);
  const pendentes = base.filter((q) => !feitos.has(q.id));

  if (pendentes.length === 0) {
    mostrarAviso(
      "Módulo concluído",
      "Você já respondeu 100% das questões deste filtro sem repetições. Clique em 'Zerar' para recomeçar."
    );
    return;
  }

  modoAtual = "infinito";
  filaInfinito = embaralhar(pendentes);
  acertosSessaoInf = 0;
  totalSessaoInf = 0;

  clearInterval(timerInterval);
  $("quiz-modo-label").textContent = "Banco Completo (Sem Repetição)";
  $("quiz-timer").classList.add("hidden");
  $("quiz-sidebar").classList.add("hidden");
  $("quiz-workspace").classList.remove("has-sidebar");
  $("btn-marcar-revisao").classList.add("hidden");
  $("btn-anterior").classList.add("hidden");
  $("quiz-session-score").classList.remove("hidden");

  mostrarTela("screen-quiz");
  renderizarQuestaoInfinito();
}

async function renderizarQuestaoInfinito() {
  if (filaInfinito.length === 0) {
    await mostrarAviso(
      "Banco concluído",
      "Parabéns! Você respondeu todas as questões disponíveis neste filtro sem repetições."
    );
    voltarInicio(true);
    return;
  }

  const q = filaInfinito.pop();
  questaoAtualObj = q;

  $("quiz-progresso").textContent = `Restam ${filaInfinito.length + 1} questões`;
  $("quiz-progress-bar").style.width = "100%";
  $("quiz-session-score").textContent = `Sessão: ${acertosSessaoInf}/${totalSessaoInf}`;
  $("quiz-categoria").textContent = q.categoria || "Geral";
  $("quiz-dificuldade").textContent = q.dificuldade || "Padrão";
  $("quiz-enunciado").textContent = q.enunciado;

  atualizarBotaoFavorita();
  configurarImagem("quiz-imagem-box", "quiz-imagem", "quiz-codigo-placa", q);

  const fb = $("quiz-feedback");
  fb.classList.add("hidden");
  $("btn-proxima").classList.add("hidden");

  const container = $("quiz-alternativas");
  container.innerHTML = "";

  ["A", "B", "C", "D"].forEach((letra) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-btn";
    btn.dataset.letra = letra;

    const key = document.createElement("span");
    key.className = "option-key";
    key.textContent = letra;

    const text = document.createElement("span");
    text.className = "option-text";
    text.textContent = q.alternativas[letra];

    btn.append(key, text);
    btn.onclick = () => responderInfinito(letra);
    container.appendChild(btn);
  });
}

function responderInfinito(letra) {
  const q = questaoAtualObj;
  const acertou = letra === q.correta;

  const feitos = getSet(STORAGE.INFINITO);
  feitos.add(q.id);
  saveSet(STORAGE.INFINITO, feitos);
  registrarRespostaGlobal(q, acertou);

  totalSessaoInf++;
  if (acertou) acertosSessaoInf++;
  $("quiz-session-score").textContent = `Sessão: ${acertosSessaoInf}/${totalSessaoInf}`;

  document.querySelectorAll("#quiz-alternativas .option-btn").forEach((b) => {
    b.disabled = true;
    const l = b.dataset.letra;
    if (l === q.correta) b.classList.add("correct");
    else if (l === letra && !acertou) b.classList.add("wrong");
  });

  exibirFeedbackImediato(q, letra);
  const btnProx = $("btn-proxima");
  btnProx.textContent = "Próxima Questão";
  btnProx.classList.remove("hidden");
}

async function resetarInfinito() {
  const ok = await abrirModal({
    title: "Zerar progresso do Modo Infinito",
    message: "Todas as questões voltarão a ficar disponíveis na fila do Modo Infinito. Suas estatísticas gerais serão mantidas.",
    confirmText: "Zerar progresso",
    danger: true,
  });
  if (!ok) return;
  localStorage.removeItem(STORAGE.INFINITO);
  atualizarContadores();
  mostrarToast("Progresso do Modo Infinito zerado.");
}

// ==========================================
// MODO 3: FLASHCARDS
// ==========================================
function iniciarFlashcards() {
  const base = obterBancoFiltrado();
  if (base.length === 0) {
    mostrarAviso("Filtro sem cards", "Nenhuma questão encontrada para este filtro.");
    return;
  }

  const dominados = getSet(STORAGE.FLASHCARDS);
  const pendentes = base.filter((q) => !dominados.has(q.id));

  if (pendentes.length === 0) {
    mostrarAviso(
      "Cards concluídos",
      "Todos os flashcards deste filtro já foram marcados como dominados. Clique em 'Resetar' para estudar novamente."
    );
    return;
  }

  modoAtual = "flashcard";
  filaFlashcards = embaralhar(pendentes);
  mostrarTela("screen-flashcard");
  renderizarFlashcard();
}

async function renderizarFlashcard() {
  if (filaFlashcards.length === 0) {
    await mostrarAviso("Sessão concluída", "Você dominou todos os flashcards desta fila.");
    voltarInicio(true);
    return;
  }

  const card = filaFlashcards[0];
  questaoAtualObj = card;
  cardVirado = false;

  $("fc-progresso").textContent = `Restam ${filaFlashcards.length} cards`;
  $("fc-categoria").textContent = card.categoria || "Geral";
  $("fc-dificuldade").textContent = card.dificuldade || "Padrão";
  $("fc-enunciado").textContent = card.enunciado;
  configurarImagem("fc-imagem-box", "fc-imagem", "fc-codigo-placa", card);
  atualizarBotaoFavorita();

  $("fc-resposta").textContent = `${card.correta}) ${card.alternativas[card.correta]}`;
  $("fc-comentario").textContent = card.comentario || "";

  $("fc-verso").classList.add("hidden");
  $("fc-controles").classList.add("hidden");
  $("fc-flip-hint").classList.remove("hidden");
}

function virarFlashcard() {
  if (cardVirado) return;
  cardVirado = true;
  $("fc-verso").classList.remove("hidden");
  $("fc-controles").classList.remove("hidden");
  $("fc-flip-hint").classList.add("hidden");
}

function avaliarFlashcard(dominado) {
  const atual = filaFlashcards.shift();
  if (dominado) {
    const dom = getSet(STORAGE.FLASHCARDS);
    dom.add(atual.id);
    saveSet(STORAGE.FLASHCARDS, dom);
  } else {
    filaFlashcards.splice(Math.min(filaFlashcards.length, 3), 0, atual);
  }
  renderizarFlashcard();
}

async function resetarFlashcards() {
  const ok = await abrirModal({
    title: "Resetar Flashcards",
    message: "Deseja desmarcar todos os cards dominados para revisá-los novamente?",
    confirmText: "Resetar cards",
    danger: true,
  });
  if (!ok) return;
  localStorage.removeItem(STORAGE.FLASHCARDS);
  atualizarContadores();
  mostrarToast("Flashcards resetados.");
}

// ==========================================
// NAVEGAÇÃO & RESET GERAL
// ==========================================
async function resetarTudo() {
  const ok = await abrirModal({
    title: "Limpar todos os dados",
    message: "Isso apagará permanentemente suas estatísticas, histórico de simulados, caderno de erros, favoritas e progresso de flashcards.",
    confirmText: "Apagar tudo",
    danger: true,
  });
  if (!ok) return;

  [
    STORAGE.INFINITO,
    STORAGE.FLASHCARDS,
    STORAGE.ERRADAS,
    STORAGE.FAVORITAS,
    STORAGE.STATS,
    STORAGE.CAT_STATS,
    STORAGE.HISTORY,
  ].forEach((k) => localStorage.removeItem(k));

  atualizarContadores();
  mostrarToast("Todos os dados de estudo foram apagados.");
}

function mostrarTela(id) {
  ["screen-home", "screen-quiz", "screen-flashcard", "screen-result"].forEach((t) => {
    $(t).classList.add("hidden");
  });
  $(id).classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function voltarInicio(forcar = false) {
  if (!forcar && modoAtual === "simulado" && respostasQuiz.some((r) => r !== null)) {
    const ok = await abrirModal({
      title: "Sair do Simulado",
      message: "O simulado em andamento será encerrado e as respostas desta tentativa não serão contabilizadas.",
      confirmText: "Sair da prova",
      cancelText: "Continuar",
      danger: true,
    });
    if (!ok) return;
  }

  clearInterval(timerInterval);
  modoAtual = null;
  questaoAtualObj = null;
  atualizarContadores();
  mostrarTela("screen-home");
}

// ==========================================
// EVENTOS & ATALHOS
// ==========================================
function registrarEventos() {
  $("btn-theme").addEventListener("click", alternarTema);
  $("btn-brand-home").addEventListener("click", () => {
    if (modoAtual) voltarInicio();
  });
  $("btn-reset-geral").addEventListener("click", resetarTudo);

  $("json-file-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        inicializarSistema(JSON.parse(ev.target.result));
      } catch {
        mostrarAviso("Erro ao ler arquivo", "Verifique se o arquivo selecionado é um JSON válido.");
      }
    };
    reader.readAsText(file);
  });

  $("filtro-categoria").addEventListener("change", atualizarContadores);
  $("filtro-dificuldade").addEventListener("change", atualizarContadores);
  $("btn-limpar-filtros").addEventListener("click", limparFiltros);

  $("btn-start-simulado").addEventListener("click", iniciarSimulado);
  $("btn-start-infinito").addEventListener("click", iniciarInfinito);
  $("btn-reset-infinito").addEventListener("click", resetarInfinito);
  $("btn-start-flashcards").addEventListener("click", iniciarFlashcards);
  $("btn-reset-flashcards").addEventListener("click", resetarFlashcards);
  $("btn-start-rapido").addEventListener("click", iniciarTreinoRapido);
  $("btn-start-erros").addEventListener("click", iniciarCadernoErros);
  $("btn-start-favoritas").addEventListener("click", iniciarFavoritas);

  $("btn-voltar-quiz").addEventListener("click", () => voltarInicio());
  $("btn-voltar-fc").addEventListener("click", () => voltarInicio());
  $("btn-favoritar").addEventListener("click", alternarFavorita);
  $("btn-fc-favoritar").addEventListener("click", alternarFavorita);
  $("btn-marcar-revisao").addEventListener("click", alternarMarcacaoRevisao);
  $("btn-anterior").addEventListener("click", questaoAnterior);
  $("btn-proxima").addEventListener("click", proximaQuestao);
  $("btn-entregar-prova").addEventListener("click", solicitarEntregaSimulado);

  $("flashcard-box").addEventListener("click", virarFlashcard);
  $("btn-fc-revisar").addEventListener("click", () => avaliarFlashcard(false));
  $("btn-fc-dominado").addEventListener("click", () => avaliarFlashcard(true));

  $("btn-res-menu").addEventListener("click", () => voltarInicio(true));
  $("btn-refazer-erradas").addEventListener("click", refazerErradasSessao);
  $("btn-res-novo").addEventListener("click", iniciarSimulado);

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => filtrarRevisaoResultado(btn.dataset.filter));
  });

  $("modal-cancel").addEventListener("click", () => fecharModal(false));
  $("modal-confirm").addEventListener("click", () => fecharModal(true));
  $("app-modal").addEventListener("click", (e) => {
    if (e.target === $("app-modal")) fecharModal(false);
  });

  document.addEventListener("keydown", (e) => {
    if (!$("app-modal").classList.contains("hidden")) {
      if (e.key === "Escape") fecharModal(false);
      return;
    }

    const tag = document.activeElement?.tagName;
    if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;

    const tecla = e.key.toUpperCase();

    if (["simulado", "pratica", "infinito"].includes(modoAtual)) {
      const mapaNum = { "1": "A", "2": "B", "3": "C", "4": "D" };
      const letra = mapaNum[e.key] || (["A", "B", "C", "D"].includes(tecla) ? tecla : null);

      if (letra) {
        const btn = document.querySelector(`#quiz-alternativas .option-btn[data-letra="${letra}"]:not(:disabled)`);
        if (btn) btn.click();
      } else if (e.key === "Enter") {
        const btnProx = $("btn-proxima");
        if (!btnProx.classList.contains("hidden")) {
          e.preventDefault();
          btnProx.click();
        }
      } else if (modoAtual === "simulado" && e.key === "ArrowLeft") {
        questaoAnterior();
      } else if (modoAtual === "simulado" && e.key === "ArrowRight") {
        if (indiceQuiz < filaQuiz.length - 1) proximaQuestao();
      } else if (modoAtual === "simulado" && tecla === "R") {
        alternarMarcacaoRevisao();
      }
    } else if (modoAtual === "flashcard") {
      if (e.code === "Space") {
        e.preventDefault();
        virarFlashcard();
      } else if (cardVirado && e.key === "1") {
        avaliarFlashcard(false);
      } else if (cardVirado && e.key === "2") {
        avaliarFlashcard(true);
      }
    }
  });
}

inicializarTema();
registrarEventos();
carregarBanco();

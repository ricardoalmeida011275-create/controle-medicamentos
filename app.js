/* Controle de Medicamentos Top — tela do app.
   Regras da agenda: agenda.js · Avisos do aparelho: plataforma.js · Servidor: nuvem.js */
"use strict";
var A = window.Agenda;
var VERSAO = "1.2.0";
var LS_KEY = "controle-medicamentos-teste-v1";
var WHATS_TESTADOR = "5511961950268";

var pad = A.pad, dateKey = A.dateKey, addDaysKey = A.addDaysKey, doseDateTime = A.doseDateTime, recordKey = A.recordKey;
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function todayKey() { return dateKey(new Date()); }
function yesterdayKey() { return addDaysKey(todayKey(), -1); }
function fmtDateLong(dk) {
  var s = A.keyToDate(dk).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fmtDateShort(dk) { var p = dk.split("-"); return pad(+p[2]) + "/" + pad(+p[1]) + "/" + p[0]; }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function jsArg(s) { return "'" + String(s).replace(/[^A-Za-z0-9_:\-|]/g, "") + "'"; }
var qtyPerDose = A.qtyPerDose;
function fmtQty(n) {
  if (!isFinite(n)) return "0";
  var r = Math.round(n * 100) / 100;
  if (r === Math.floor(r)) return String(Math.floor(r));
  return String(r).replace(".", ",");
}

/* Formas/unidades do remédio */
var FORMAS = {
  comprimido: { label: "Comprimido", doseUnit: "comprimido", stockUnit: "comprimidos", doseEx: "1", stockLabel: "Quantos comprimidos você tem agora? (estoque)", stockEx: "Ex.: 30 — caixa com 30 comprimidos" },
  capsula: { label: "Cápsula", doseUnit: "cápsula", stockUnit: "cápsulas", doseEx: "1", stockLabel: "Quantas cápsulas você tem agora? (estoque)", stockEx: "Ex.: 30 — caixa com 30 cápsulas" },
  liquido: { label: "Líquido (ml)", doseUnit: "ml", stockUnit: "ml", doseEx: "10", stockLabel: "Quantos ml você tem agora? (estoque)", stockEx: "Ex.: 120 — frasco com 120 ml" },
  gotas: { label: "Gotas", doseUnit: "gotas", stockUnit: "gotas", doseEx: "20", stockLabel: "Quantas gotas você tem agora? (estoque)", stockEx: "Ex.: 500 — total de gotas do frasco" },
  xarope: { label: "Xarope", doseUnit: "ml", stockUnit: "ml", doseEx: "10", stockLabel: "Quantos ml de xarope você tem agora? (estoque)", stockEx: "Ex.: 120 — frasco com 120 ml" },
  injecao: { label: "Injeção", doseUnit: "injeção", stockUnit: "injeções", doseEx: "1", stockLabel: "Quantas injeções (ampolas) você tem agora? (estoque)", stockEx: "Ex.: 5 — caixa com 5 ampolas" },
  pomada: { label: "Pomada / creme", doseUnit: "aplicação", stockUnit: "aplicações", doseEx: "1", stockLabel: "Quantas aplicações você tem agora? (estoque)", stockEx: "Ex.: 30 — ou troque a unidade da dose para gramas (g)" },
  spray: { label: "Spray", doseUnit: "jatos", stockUnit: "jatos", doseEx: "2", stockLabel: "Quantos jatos você tem agora? (estoque)", stockEx: "Ex.: 200 — total de jatos do frasco" },
  sache: { label: "Sachê", doseUnit: "sachê", stockUnit: "sachês", doseEx: "1", stockLabel: "Quantos sachês você tem agora? (estoque)", stockEx: "Ex.: 20 — caixa com 20 sachês" },
  outro: { label: "Outro", doseUnit: "dose", stockUnit: "doses", doseEx: "1", stockLabel: "Quanto você tem agora? (estoque, na mesma unidade da dose)", stockEx: "Ex.: 30 — na mesma unidade da dose" }
};
function formaOf(med) {
  if (med.forma && FORMAS[med.forma]) return med.forma;
  var d = (med.dose || "").toLowerCase();
  if (d.indexOf("ml") >= 0) return "liquido";
  if (d.indexOf("gota") >= 0) return "gotas";
  if (d.indexOf("cápsula") >= 0 || d.indexOf("capsula") >= 0) return "capsula";
  if (d.indexOf("inje") >= 0) return "injecao";
  if (d.indexOf("sach") >= 0) return "sache";
  if (d.indexOf("jato") >= 0 || d.indexOf("spray") >= 0) return "spray";
  if (d.indexOf("aplica") >= 0) return "pomada";
  return "comprimido";
}
function doseUnitOf(med) {
  if (med.doseUnit) return med.doseUnit;
  var rest = (med.dose || "").replace(/^\s*\d+(?:[.,]\d+)?\s*/, "").trim();
  return rest || FORMAS[formaOf(med)].doseUnit;
}
function stockUnitOf(med) {
  if (med.stockUnit) return med.stockUnit;
  var f = FORMAS[formaOf(med)];
  return doseUnitOf(med) === f.doseUnit ? f.stockUnit : doseUnitOf(med);
}
function formaLabel(med) { return FORMAS[formaOf(med)].label; }

/* ---------------- Estado ---------------- */
function emptyState() {
  return { people: [], activePersonId: null, meds: [], records: {}, alarmOn: false, familyPhone: "", theme: null };
}
function validState(s) { return s && Array.isArray(s.people) && Array.isArray(s.meds); }
function loadState() {
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) {
      var s = JSON.parse(raw);
      if (validState(s)) { s.records = s.records || {}; return s; }
    }
  } catch (e) { /* começa do zero */ }
  return emptyState();
}
var state = loadState();
function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* armazenamento cheio */ }
  syncMarcadas();
  agendarSincronizacao();
}
// Conta ao service worker quais doses recentes já foram marcadas (para não avisar de novo).
function syncMarcadas() {
  if (!window.Fila) return;
  var desde = yesterdayKey(), m = {};
  for (var k in state.records) if (k.split("|")[2] >= desde) m[k] = state.records[k].status;
  Fila.guardarConfig("marcadas", m).catch(function () {});
}
var syncTimer = null;
function agendarSincronizacao() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function () { Nuvem.sincronizar(state).catch(function () {}); }, 1500);
}
function activePerson() {
  for (var i = 0; i < state.people.length; i++) if (state.people[i].id === state.activePersonId) return state.people[i];
  return state.people[0] || null;
}
function personById(id) {
  for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return state.people[i];
  return null;
}
function medById(id) {
  for (var i = 0; i < state.meds.length; i++) if (state.meds[i].id === id) return state.meds[i];
  return null;
}
function medsOf(personId) { return A.medsOf(state, personId); }
function getRecord(personId, medId, dk, time) { return state.records[recordKey(personId, medId, dk, time)] || null; }

/* ---------------- Tema ---------------- */
var rootEl = document.documentElement;
function applyTheme() {
  // Sem escolha salva, abre no tema escuro (preto e dourado), o padrão dos apps Top.
  var dark = state.theme ? state.theme === "dark" : true;
  if (dark) rootEl.setAttribute("data-theme", "dark"); else rootEl.removeAttribute("data-theme");
  document.getElementById("themeIconSun").style.display = dark ? "none" : "";
  document.getElementById("themeIconMoon").style.display = dark ? "" : "none";
}
document.getElementById("themeBtn").addEventListener("click", function () {
  state.theme = rootEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
  save(); applyTheme();
});

/* ---------------- Toast ---------------- */
var toastTimer = null;
function toast(msg) {
  var t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2800);
}

/* ---------------- Navegação ---------------- */
var VIEWS = ["hoje", "agenda", "remedios", "historico", "familia", "sobre", "avisos", "menu"];
// Telas que ficam dentro do Menu: deixam o botão "Menu" aceso na barra de baixo.
var TAB_DE = { historico: "menu", sobre: "menu", avisos: "menu" };
var currentView = "hoje";
var tabs = document.querySelectorAll(".tab");
tabs.forEach(function (tab) {
  tab.addEventListener("click", function () { showView(tab.getAttribute("data-view")); });
});
function showView(name) {
  if (VIEWS.indexOf(name) < 0) name = "hoje";
  currentView = name;
  var aba = TAB_DE[name] || name;
  tabs.forEach(function (t) {
    var on = t.getAttribute("data-view") === aba;
    t.classList.toggle("active", on);
    if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  VIEWS.forEach(function (v) { document.getElementById("view-" + v).classList.toggle("active", v === name); });
  render();
  window.scrollTo(0, 0);
}
function irParaAlarme() {
  if (currentView !== "menu") showView("menu");
  var el = document.getElementById("alarmCard");
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------------- Pessoa ativa ---------------- */
var personSelect = document.getElementById("personSelect");
personSelect.addEventListener("change", function () { state.activePersonId = personSelect.value; save(); render(); });
function renderPersonBar() {
  var bar = document.getElementById("personBar");
  if (!state.people.length) { bar.hidden = true; return; }
  bar.hidden = false;
  var p = activePerson();
  personSelect.innerHTML = state.people.map(function (x) {
    return '<option value="' + esc(x.id) + '"' + (p && x.id === p.id ? " selected" : "") + ">" + esc(x.name) + "</option>";
  }).join("");
}

/* ---------------- HOJE ---------------- */
function nextDose(personId) {
  var now = new Date();
  var doses = A.dosesOn(state, personId, todayKey());
  for (var i = 0; i < doses.length; i++) if (!doses[i].rec && doses[i].dt >= now) return doses[i];
  // Próximos dias (respeita "dia sim, dia não" e dias da semana).
  for (var d = 1; d <= 8; d++) {
    var dk = addDaysKey(todayKey(), d);
    var list = A.dosesOn(state, personId, dk);
    if (list.length) { list[0].future = d; return list[0]; }
  }
  return null;
}
function fmtDuration(ms) {
  var min = Math.round(ms / 60000);
  if (min < 1) return "agora";
  if (min < 60) return "em " + min + " min";
  var h = Math.floor(min / 60), m = min % 60;
  return "em " + h + "h" + (m ? " " + pad(m) + "min" : "");
}
function fmtLateWords(ms) {
  var min = Math.floor(ms / 60000);
  var h = Math.floor(min / 60), m = min % 60, parts = [];
  if (h > 0) parts.push(h + (h === 1 ? " hora" : " horas"));
  if (m > 0 || h === 0) parts.push(m + (m === 1 ? " minuto" : " minutos"));
  return parts.join(" e ");
}
function fmtLate(ms) {
  var min = Math.floor(ms / 60000);
  if (min < 60) return min + " min de atraso";
  var h = Math.floor(min / 60), m = min % 60;
  return h + "h" + (m ? " " + pad(m) + "min" : "") + " de atraso";
}
function doseButtons(personId, medId, time, dk) {
  var args = jsArg(medId) + "," + jsArg(time) + ",";
  var tail = "," + jsArg(dk) + "," + jsArg(personId);
  return '<div class="dose-actions">' +
    '<button class="btn btn-green btn-giant" type="button" onclick="markDose(' + args + "'taken'" + tail + ')">Tomei</button>' +
    '<button class="btn btn-outline btn-giant" type="button" onclick="markDose(' + args + "'skipped'" + tail + ')">Pulei</button></div>';
}

var ICO_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
var ICO_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
var ICO_BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 20a2 2 0 0 1-3.4 0"/></svg>';
var ICO_ALERT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18h.01"/></svg>';
function homeRow(cls, ico, title, sub, onclick) {
  return '<button class="home-row' + (cls ? " " + cls : "") + '" type="button" onclick="' + onclick + '"><span class="ico">' + ico + "</span>" +
    '<span class="grow"><strong>' + title + "</strong>" + (sub ? '<span class="sub">' + sub + "</span>" : "") + "</span>" +
    '<span class="seta" aria-hidden="true">›</span></button>';
}

/* Tela inicial: só o que importa agora — o próximo remédio, o horário e o botão grande "Tomei".
   O resto (lista do dia, doses de ontem) fica na aba Agenda. */
function renderHome() {
  var box = document.getElementById("todayContent");
  var p = activePerson();
  if (!p) {
    box.innerHTML = '<div class="card empty"><h3>Bem-vindo!</h3>' +
      "<p>Para começar, cadastre a primeira pessoa na aba <strong>Família</strong> — pode ser você, sua mãe, seu pai, quem for tomar os remédios.</p>" +
      '<button class="btn btn-green btn-block btn-giant" type="button" onclick="showView(\'familia\')">Cadastrar pessoa</button></div>';
    return;
  }
  if (!medsOf(p.id).length) {
    box.innerHTML = '<div class="card empty"><h3>Nenhum remédio cadastrado para ' + esc(p.name) + "</h3>" +
      "<p>Cadastre o primeiro remédio na aba <strong>Remédios</strong>, com os horários e o estoque.</p>" +
      '<button class="btn btn-green btn-block btn-giant" type="button" onclick="showView(\'remedios\')">Cadastrar remédio</button></div>';
    return;
  }
  var now = new Date();
  var tk = todayKey();
  var doses = A.dosesOn(state, p.id, tk);
  var pend = doses.filter(function (d) { return !d.rec; });
  var late = pend.filter(function (d) { return d.dt < now; });
  var nd = nextDose(p.id);
  // A dose da vez: a atrasada mais antiga; se não houver, a próxima.
  var foco = late.length ? late[0] : nd;
  var html = "";
  if (foco) {
    var isLate = late.length && foco === late[0];
    var quando = foco.future === 1 ? "Amanhã" : foco.future ? fmtDateShort(foco.dk) : "Hoje";
    var label = isLate ? "Remédio atrasado de " + esc(p.name) : "Próximo remédio de " + esc(p.name);
    var when = isLate ? "⚠ " + fmtLate(now - foco.dt)
      : foco.future ? quando + " às " + foco.time
      : (function (t) { return t === "agora" ? "É agora" : "Faltam " + t.replace(/^em /, ""); })(fmtDuration(foco.dt - now));
    html += '<div class="home-hero' + (isLate ? " late" : "") + '">' +
      '<p class="hero-label">' + label + "</p>" +
      '<div class="hero-time">' + foco.time + "</div>" +
      '<p class="hero-med">' + esc(foco.med.name) + "</p>" +
      '<p class="hero-dose">' + esc(foco.med.dose) + "</p>" +
      '<span class="hero-when">' + when + "</span>";
    if (!foco.future) {
      var args = jsArg(foco.med.id) + "," + jsArg(foco.time) + ",";
      var tail = "," + jsArg(tk) + "," + jsArg(p.id);
      html += '<button class="btn btn-tomei" type="button" onclick="markDose(' + args + "'taken'" + tail + ')">' + ICO_CHECK + "Tomei</button>" +
        '<button class="btn btn-pulei" type="button" onclick="markDose(' + args + "'skipped'" + tail + ')">Pulei esta dose</button>';
    } else {
      html += '<p class="hero-dose" style="margin-top:14px">' + (doses.length ? "✓ Todas as doses de hoje já foram marcadas." : "Hoje não tem dose.") + "</p>";
    }
    html += "</div>";
  } else {
    html += '<div class="home-hero done"><p class="hero-label">' + esc(p.name) + '</p><div class="hero-time">Tudo certo</div>' +
      '<p class="hero-dose">Nenhuma dose marcada para os próximos dias.</p></div>';
  }

  if (late.length > 1) {
    html += homeRow("warn", ICO_ALERT, (late.length - 1) + (late.length === 2 ? " outra dose atrasada" : " outras doses atrasadas"), "Toque para ver e marcar", "showView('agenda')");
  }
  var forgotten = A.dosesOn(state, p.id, yesterdayKey()).filter(function (d) { return !d.rec; });
  if (forgotten.length) {
    html += homeRow("alert", ICO_ALERT, "Doses de ontem sem registro", forgotten.length + (forgotten.length === 1 ? " dose para marcar" : " doses para marcar"), "showView('agenda')");
  }
  if (doses.length) {
    var feitas = doses.length - pend.length;
    html += '<button class="home-row" type="button" onclick="showView(\'agenda\')"><span class="ico">' + ICO_CAL + "</span>" +
      '<span class="grow"><strong>Hoje: ' + feitas + " de " + doses.length + (doses.length === 1 ? " dose" : " doses") + "</strong>" +
      '<span class="progress" aria-hidden="true"><i style="width:' + Math.round(feitas / doses.length * 100) + '%"></i></span></span>' +
      '<span class="seta" aria-hidden="true">›</span></button>';
  }
  if (!state.alarmOn) {
    html += homeRow("alert", ICO_BELL, "Alarme desligado", "Toque para ligar o aviso na hora do remédio", "irParaAlarme()");
  }
  box.innerHTML = html;
}

/* Aba Agenda: todas as doses de hoje e as de ontem sem registro. */
function renderAgenda() {
  var box = document.getElementById("agendaContent");
  var p = activePerson();
  if (!p) {
    box.innerHTML = '<div class="card empty"><p>Cadastre uma pessoa na aba <strong>Família</strong> para ver a agenda.</p>' +
      '<button class="btn btn-green btn-block btn-giant" type="button" onclick="showView(\'familia\')">Cadastrar pessoa</button></div>';
    return;
  }
  if (!medsOf(p.id).length) {
    box.innerHTML = '<div class="card empty"><p>Nenhum remédio cadastrado para ' + esc(p.name) + ".</p>" +
      '<button class="btn btn-green btn-block btn-giant" type="button" onclick="showView(\'remedios\')">Cadastrar remédio</button></div>';
    return;
  }
  var now = new Date();
  var tk = todayKey();
  var doses = A.dosesOn(state, p.id, tk);
  var nd = nextDose(p.id);
  var html = "";
  if (nd && nd.future) {
    var quando = nd.future === 1 ? "amanhã" : fmtDateShort(nd.dk);
    html += '<div class="card next-box"><p class="muted" style="margin:0 0 4px">Próxima dose de ' + esc(p.name) + "</p>" +
      '<p class="big" style="margin:0">' + esc(nd.med.name) + " — " + nd.time + " (" + quando + ")</p>" +
      '<p class="count" style="margin:4px 0 0">' + esc(nd.med.dose) + "</p></div>";
  }
  // Doses de ontem que ficaram sem registro.
  var yk = yesterdayKey();
  var forgotten = A.dosesOn(state, p.id, yk).filter(function (d) { return !d.rec; });
  if (forgotten.length) {
    html += '<div class="card yesterday-card"><h3>Doses de ontem sem registro</h3>' +
      '<p class="muted small" style="margin:0 0 6px">Se lembrar o que aconteceu, marque aqui. Isso deixa o histórico e o estoque certinhos.</p>';
    forgotten.forEach(function (d) {
      html += '<hr class="divider"><div class="dose-head"><span class="dose-time">' + d.time + '</span><span class="dose-name">' + esc(d.med.name) + "</span></div>" +
        '<p class="dose-detail">Ontem · ' + esc(d.med.dose) + "</p>" + doseButtons(p.id, d.med.id, d.time, yk);
    });
    html += "</div>";
  }

  html += "<h3 style='margin:6px 0 10px'>Doses de hoje · " + esc(p.name) + "</h3>";
  doses.forEach(function (d) {
    var lateMs = now - d.dt;
    var isNext = nd && !nd.future && nd.med.id === d.med.id && nd.time === d.time;
    var cls = "card dose-card" + (d.rec ? " done" : "") + (!d.rec && lateMs > 0 ? " late" : "") + (isNext ? " next" : "");
    html += '<div class="' + cls + '">';
    html += '<div class="dose-head"><span class="dose-time">' + d.time + '</span><span class="dose-name">' + esc(d.med.name) + "</span>";
    if (d.rec) html += '<span class="chip ' + (d.rec.status === "taken" ? "taken" : "skipped") + '">' + (d.rec.status === "taken" ? "Tomada" : "Pulada") + "</span>";
    else if (lateMs > 0) html += '<span class="chip late">Atrasada</span>';
    else if (isNext) html += '<span class="chip next">Próxima</span>';
    html += "</div>";
    html += '<p class="dose-detail">' + esc(d.med.dose) + "</p>";
    if (!d.rec && lateMs > 0) html += '<p class="late-text">' + fmtLate(lateMs) + "</p>";
    if (!d.rec) html += doseButtons(p.id, d.med.id, d.time, tk);
    else html += '<div class="dose-actions"><button class="btn btn-outline" type="button" onclick="undoDose(' + jsArg(d.med.id) + "," + jsArg(d.time) + "," + jsArg(tk) + "," + jsArg(p.id) + ')">Desfazer</button></div>';
    html += "</div>";
  });
  if (!doses.length) {
    html += '<div class="card"><p class="muted" style="margin:0">Nenhuma dose de ' + esc(p.name) + ' para hoje (fim do tratamento, ainda não começou, ou hoje não é dia de tomar). Veja na aba <strong>Remédios</strong>.</p></div>';
  }
  box.innerHTML = html;
}

function renderToday() {
  renderHome();
  renderAgenda();
}

function markDose(medId, time, status, dk, personId) {
  var p = personId ? personById(personId) : activePerson();
  if (!p) return;
  dk = dk || todayKey();
  var key = recordKey(p.id, medId, dk, time);
  state.records[key] = { status: status, at: Date.now() };
  save(); render();
  Plataforma.fecharAvisos("dose:" + key + ":hora");
  Plataforma.fecharAvisos("dose:" + key + ":pre");
  Nuvem.confirmar(key, status).catch(function () {});
  toast(status === "taken" ? "Dose marcada como tomada." : "Dose marcada como pulada.");
}
function undoDose(medId, time, dk, personId) {
  var p = personId ? personById(personId) : activePerson();
  if (!p) return;
  delete state.records[recordKey(p.id, medId, dk || todayKey(), time)];
  save(); render();
  toast("Registro desfeito.");
}

/* ---------------- REMÉDIOS ---------------- */
var editingMedId = null;
var manualTimes = [];
var weekDays = [];
var confirmDeleteMedId = null, confirmDeletePersonId = null, stockEditId = null;

function schedMode() {
  var r = document.querySelector('input[name="schedMode"]:checked');
  return r ? r.value : "interval";
}
function freqMode() {
  var r = document.querySelector('input[name="freqMode"]:checked');
  return r ? r.value : "todos";
}
function updateScheduleUI() {
  var mode = schedMode();
  document.getElementById("intervalBox").hidden = mode !== "interval";
  document.getElementById("manualBox").hidden = mode !== "manual";
  updateIntervalPreview(); renderManualChips();
}
function updateIntervalPreview() {
  var h = +document.getElementById("intervalHours").value;
  var first = document.getElementById("firstTime").value || "06:00";
  var times = A.genIntervalTimes(first, h);
  document.getElementById("intervalPreview").textContent =
    "Horários: " + times.join(" · ") + " (" + times.length + "x ao dia). No primeiro dia, só entram os horários a partir das " + first + ".";
}
function renderManualChips() {
  document.getElementById("manualChips").innerHTML = manualTimes.map(function (t, i) {
    return '<span class="time-chip">' + t + '<button type="button" aria-label="Remover horário ' + t + '" onclick="removeManualTime(' + i + ')">×</button></span>';
  }).join("");
}
function removeManualTime(i) { manualTimes.splice(i, 1); renderManualChips(); }
document.querySelectorAll('input[name="schedMode"]').forEach(function (r) { r.addEventListener("change", updateScheduleUI); });
document.getElementById("intervalHours").addEventListener("change", updateIntervalPreview);
document.getElementById("firstTime").addEventListener("change", updateIntervalPreview);
document.getElementById("addTimeBtn").addEventListener("click", function () {
  var v = document.getElementById("manualTime").value;
  if (v && manualTimes.indexOf(v) < 0) { manualTimes.push(v); manualTimes.sort(); }
  renderManualChips();
});

function updateFreqUI() {
  var mode = freqMode();
  document.getElementById("weekBox").hidden = mode !== "semana";
  document.querySelectorAll(".week-chip").forEach(function (b) {
    b.setAttribute("aria-pressed", weekDays.indexOf(+b.getAttribute("data-dow")) >= 0 ? "true" : "false");
  });
  var hint = document.getElementById("freqHint");
  if (mode === "semana") {
    hint.textContent = weekDays.length
      ? "Vai tomar: " + weekDays.slice().sort().map(function (d) { return A.DIAS_CURTOS[d]; }).join(", ") + "."
      : "Toque nos dias da semana em que o remédio deve ser tomado.";
  } else if (mode === "alternado") {
    var start = document.getElementById("medStart").value || todayKey();
    hint.textContent = "Toma no dia de início (" + fmtDateShort(start) + "), pula o dia seguinte, toma no outro, e assim por diante.";
  } else {
    hint.textContent = "";
  }
}
document.querySelectorAll('input[name="freqMode"]').forEach(function (r) { r.addEventListener("change", updateFreqUI); });
document.querySelectorAll(".week-chip").forEach(function (b) {
  b.addEventListener("click", function () {
    var d = +b.getAttribute("data-dow"), i = weekDays.indexOf(d);
    if (i >= 0) weekDays.splice(i, 1); else weekDays.push(d);
    updateFreqUI();
  });
});

function updateDurationPreview() {
  var el = document.getElementById("durationPreview");
  var raw = document.getElementById("medDays").value;
  var start = document.getElementById("medStart").value || todayKey();
  if (raw === "") { el.textContent = "Uso contínuo: sem data de término."; return; }
  var days = parseInt(raw, 10);
  if (!isFinite(days) || days < 1) { el.textContent = "Escreva quantos dias dura o tratamento (ex.: 7, 8 ou 15)."; return; }
  var end = addDaysKey(start, days - 1);
  el.textContent = "Tratamento de " + days + (days === 1 ? " dia" : " dias") + ": de " + fmtDateShort(start) + " até " + fmtDateShort(end) + ".";
}
document.getElementById("medDays").addEventListener("input", updateDurationPreview);
document.getElementById("medStart").addEventListener("change", function () { updateDurationPreview(); updateFreqUI(); });
document.querySelectorAll(".day-chip").forEach(function (b) {
  b.addEventListener("click", function () {
    document.getElementById("medDays").value = b.getAttribute("data-days");
    updateDurationPreview();
  });
});

function updateFormaUI(resetUnit) {
  var f = FORMAS[document.getElementById("medForma").value] || FORMAS.comprimido;
  var unitEl = document.getElementById("medDoseUnit");
  if (resetUnit || !unitEl.value.trim()) unitEl.value = f.doseUnit;
  document.getElementById("medDoseQty").placeholder = "Ex.: " + f.doseEx;
  document.getElementById("doseHint").textContent =
    "Ex.: " + f.doseEx + " " + f.doseUnit + ". Você pode trocar a unidade se precisar (ex.: 500 mg).";
  document.getElementById("medStockLabel").textContent = f.stockLabel;
  document.getElementById("medStock").placeholder = f.stockEx;
  document.getElementById("stockHint").textContent =
    "Na mesma unidade da dose: " + f.stockEx.toLowerCase() + ". O app desconta cada dose tomada a partir de agora e avisa o dia em que vai acabar. Deixe vazio se não quiser controlar o estoque.";
}
document.getElementById("medForma").addEventListener("change", function () { updateFormaUI(true); });

function stockHtmlFor(med) {
  var si = A.stockInfo(state, med, new Date());
  var unit = esc(stockUnitOf(med));
  var editing = stockEditId === med.id;
  var editBox = editing
    ? '<div class="stock-edit"><input type="number" id="stockEditInput" min="0" step="any" inputmode="decimal" placeholder="Quantos tem agora?" aria-label="Quantidade que você tem agora" />' +
      '<button class="btn btn-green" type="button" onclick="saveStockEdit(' + jsArg(med.id) + ')">Salvar</button></div>' +
      '<p class="muted small" style="margin:6px 0 0">Escreva quanto você tem <strong>agora</strong> (' + unit + "). A conta recomeça deste momento.</p>"
    : "";
  if (!si) {
    return '<div class="card" style="box-shadow:none;margin:12px 0 0;padding:12px 14px"><span class="muted">Estoque não controlado.</span>' + editBox + "</div>";
  }
  var cls = "", txt;
  if (si.status === "acabou") {
    cls = " stock-out";
    txt = "<strong>O estoque acabou.</strong> Comprou mais? Toque em <strong>Atualizar estoque</strong>.";
  } else if (si.status === "cobre-tratamento") {
    txt = "<strong>Restam " + fmtQty(si.remaining) + " " + unit + "</strong> · dá até o fim do tratamento (" + fmtDateShort(si.endKey) + ")" +
      (si.sobra > 0 ? " e ainda sobram " + fmtQty(si.sobra) + " " + unit : "") + ".";
  } else if (si.status === "longe") {
    txt = "<strong>Restam " + fmtQty(si.remaining) + " " + unit + "</strong>" + (si.endKey ? " · dá para muito tempo." : ".");
  } else {
    if (si.daysLeft <= 5) cls = " stock-warn";
    txt = "<strong>Restam " + fmtQty(si.remaining) + " " + unit + "</strong> · acaba dia <strong>" + fmtDateShort(si.endKey) + "</strong> (" +
      (si.daysLeft <= 1 ? "hoje é o último dia" : "em " + si.daysLeft + " dias") + ")";
    if (A.medEndKey(med)) txt += ", antes do fim do tratamento (" + fmtDateShort(A.medEndKey(med)) + ")";
    txt += ".";
  }
  return '<div class="card' + cls + '" style="box-shadow:none;margin:12px 0 0;padding:12px 14px">' + txt + editBox + "</div>";
}

function renderMeds() {
  var box = document.getElementById("medList");
  var p = activePerson();
  if (!p) {
    box.innerHTML = '<div class="card empty"><p>Cadastre uma pessoa na aba <strong>Família</strong> para começar a adicionar remédios.</p></div>';
    return;
  }
  var meds = medsOf(p.id);
  if (!meds.length) {
    box.innerHTML = '<div class="card empty"><p>Nenhum remédio cadastrado para <strong>' + esc(p.name) + "</strong> ainda. Use o formulário abaixo.</p></div>";
    return;
  }
  // Se o campo de estoque está aberto, não redesenha por cima do que a pessoa está digitando.
  var active = document.activeElement;
  if (active && active.id === "stockEditInput") return;
  box.innerHTML = meds.map(function (med) {
    var endK = A.medEndKey(med);
    var sch = A.scheduleOf(med);
    var treatHtml = med.days != null
      ? '<p class="dose-detail">Tratamento de ' + med.days + (med.days === 1 ? " dia" : " dias") + " · de " + fmtDateShort(A.medStartKey(med)) + " até " + fmtDateShort(endK) + (todayKey() > endK ? " · <strong>encerrado</strong>" : "") + "</p>"
      : '<p class="dose-detail">Uso contínuo</p>';
    var del = confirmDeleteMedId === med.id
      ? '<button class="btn btn-red" type="button" onclick="deleteMed(' + jsArg(med.id) + ')">Confirmar exclusão</button>'
      : '<button class="btn btn-outline" type="button" onclick="askDeleteMed(' + jsArg(med.id) + ')">Excluir</button>';
    return '<div class="card"><div class="med-head"><div class="grow">' +
      '<div class="med-name">' + esc(med.name) + "</div>" +
      '<p class="dose-detail">' + esc(med.dose) + " · " + esc(formaLabel(med)) + " · de " + esc(p.name) + "</p>" +
      '<p class="dose-detail">' + esc(A.freqLabel(med)) + (sch.mode === "interval" ? " · de " + sch.hours + " em " + sch.hours + " horas" : "") + "</p>" +
      treatHtml +
      '<div class="time-chips">' + med.times.map(function (t) { return '<span class="time-chip">' + t + "</span>"; }).join("") + "</div>" +
      "</div></div>" + stockHtmlFor(med) +
      '<div class="card-actions">' +
      '<button class="btn btn-blue" type="button" onclick="editMed(' + jsArg(med.id) + ')">Editar</button>' +
      '<button class="btn btn-outline" type="button" onclick="openStockEdit(' + jsArg(med.id) + ')">Atualizar estoque</button>' + del +
      "</div></div>";
  }).join("");
  if (stockEditId) {
    var inp = document.getElementById("stockEditInput");
    if (inp) inp.focus();
  }
}
function openStockEdit(id) { stockEditId = stockEditId === id ? null : id; if (document.activeElement) document.activeElement.blur(); renderMeds(); }
function saveStockEdit(id) {
  var med = medById(id), inp = document.getElementById("stockEditInput");
  if (!med || !inp) return;
  var raw = String(inp.value).replace(",", ".").trim();
  var v = parseFloat(raw);
  if (raw === "" || !isFinite(v) || v < 0) { toast("Escreva quanto você tem agora."); return; }
  med.stockTotal = v;
  med.stockSetAt = Date.now();
  stockEditId = null;
  inp.blur();
  save(); render(); toast("Estoque atualizado: " + fmtQty(v) + " " + stockUnitOf(med) + ".");
}
function askDeleteMed(id) { confirmDeleteMedId = id; renderMeds(); }
function deleteMed(id) {
  state.meds = state.meds.filter(function (m) { return m.id !== id; });
  for (var k in state.records) if (k.split("|")[1] === id) delete state.records[k];
  if (editingMedId === id) cancelEdit();
  confirmDeleteMedId = null;
  save(); render(); toast("Remédio excluído.");
}
function setRadio(name, value) {
  var r = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
  if (r) r.checked = true;
}
function editMed(id) {
  var med = medById(id);
  if (!med) return;
  editingMedId = id;
  document.getElementById("medName").value = med.name;
  document.getElementById("medForma").value = formaOf(med);
  document.getElementById("medDoseQty").value = qtyPerDose(med);
  document.getElementById("medDoseUnit").value = doseUnitOf(med);
  updateFormaUI(false);
  document.getElementById("medStock").value = med.stockTotal == null ? "" : med.stockTotal;
  document.getElementById("medDays").value = med.days == null ? "" : med.days;
  document.getElementById("medStart").value = A.medStartKey(med);
  updateDurationPreview();
  // Mantém "de X em X horas" quando o remédio foi cadastrado assim.
  var sch = A.scheduleOf(med);
  if (sch.mode === "interval") {
    setRadio("schedMode", "interval");
    document.getElementById("intervalHours").value = String(sch.hours);
    document.getElementById("firstTime").value = sch.first;
    manualTimes = [];
  } else {
    setRadio("schedMode", "manual");
    manualTimes = med.times.slice();
  }
  updateScheduleUI();
  var f = A.freqOf(med);
  setRadio("freqMode", f.tipo);
  weekDays = f.tipo === "semana" ? f.dias.slice() : [];
  updateFreqUI();
  document.getElementById("medFormTitle").textContent = "Editar remédio";
  document.getElementById("medSubmitBtn").textContent = "Salvar alterações";
  document.getElementById("medCancelEdit").hidden = false;
  document.getElementById("medFormMsg").textContent = "Editando " + med.name + ".";
  document.getElementById("medFormTitle").scrollIntoView({ behavior: "smooth", block: "start" });
}
function cancelEdit() {
  editingMedId = null;
  document.getElementById("medForm").reset();
  document.getElementById("medForma").value = "comprimido";
  document.getElementById("medDoseUnit").value = "comprimido";
  updateFormaUI(false);
  manualTimes = []; weekDays = [];
  document.getElementById("medStart").value = todayKey();
  updateDurationPreview();
  setRadio("schedMode", "interval");
  setRadio("freqMode", "todos");
  updateScheduleUI(); updateFreqUI();
  document.getElementById("medFormTitle").textContent = "Adicionar remédio";
  document.getElementById("medSubmitBtn").textContent = "Salvar remédio";
  document.getElementById("medCancelEdit").hidden = true;
  document.getElementById("medFormMsg").textContent = "";
}
document.getElementById("medCancelEdit").addEventListener("click", cancelEdit);

document.getElementById("medForm").addEventListener("submit", function (ev) {
  ev.preventDefault();
  var p = activePerson();
  var msg = document.getElementById("medFormMsg");
  if (!p) { msg.textContent = "Cadastre uma pessoa primeiro, na aba Família."; return; }
  var name = document.getElementById("medName").value.trim();
  var forma = document.getElementById("medForma").value;
  if (!FORMAS[forma]) forma = "comprimido";
  var doseQty = parseFloat(String(document.getElementById("medDoseQty").value).replace(",", "."));
  var doseUnit = document.getElementById("medDoseUnit").value.trim() || FORMAS[forma].doseUnit;
  if (!name) { msg.textContent = "Escreva o nome do remédio."; return; }
  if (!isFinite(doseQty) || doseQty <= 0) { msg.textContent = "Escreva a quantidade por dose, ex.: " + FORMAS[forma].doseEx + " " + FORMAS[forma].doseUnit + "."; return; }
  var dose = fmtQty(doseQty) + " " + doseUnit;
  var stockUnit = doseUnit === FORMAS[forma].doseUnit ? FORMAS[forma].stockUnit : doseUnit;
  var modeNow = schedMode(), times, intervalHours = null, startTimeVal = null;
  if (modeNow === "interval") {
    startTimeVal = document.getElementById("firstTime").value;
    if (!startTimeVal) { msg.textContent = "Escolha o horário da primeira dose."; return; }
    intervalHours = +document.getElementById("intervalHours").value;
    times = A.genIntervalTimes(startTimeVal, intervalHours);
  } else {
    times = manualTimes.slice();
    if (!times.length) { msg.textContent = "Adicione pelo menos um horário."; return; }
  }
  var fm = freqMode(), freq;
  if (fm === "semana") {
    if (!weekDays.length) { msg.textContent = "Toque nos dias da semana em que o remédio deve ser tomado."; return; }
    freq = { tipo: "semana", dias: weekDays.slice().sort() };
  } else if (fm === "alternado") freq = { tipo: "alternado" };
  else freq = { tipo: "todos" };
  var stockRaw = document.getElementById("medStock").value;
  var stock = stockRaw === "" ? null : Math.max(0, parseFloat(String(stockRaw).replace(",", ".")) || 0);
  var daysRaw = document.getElementById("medDays").value;
  var days = daysRaw === "" ? null : parseInt(daysRaw, 10);
  if (days != null && (!isFinite(days) || days < 1)) { msg.textContent = "Em “Tomar por quantos dias?”, escreva um número (ex.: 7) ou deixe vazio para uso contínuo."; return; }
  var startKey = document.getElementById("medStart").value || todayKey();
  var firstDoseTime = startTimeVal || times.slice().sort()[0];
  var firstDoseAt = doseDateTime(startKey, firstDoseTime).getTime();
  if (editingMedId) {
    var m = medById(editingMedId);
    if (m) {
      var startChanged = m.startKey !== startKey;
      // Estoque: se o número mudou, a contagem recomeça a partir de agora.
      if (stock !== m.stockTotal) m.stockSetAt = Date.now();
      m.name = name; m.dose = dose; m.forma = forma; m.doseQty = doseQty; m.doseUnit = doseUnit; m.stockUnit = stockUnit;
      m.times = times; m.stockTotal = stock; m.days = days; m.startKey = startKey; m.freq = freq;
      m.schedMode = modeNow; m.intervalHours = intervalHours;
      if (modeNow === "interval") {
        if (startChanged || m.startTime !== startTimeVal || !m.firstDoseAt) m.firstDoseAt = firstDoseAt;
        m.startTime = startTimeVal;
      } else if (startChanged || !m.firstDoseAt) {
        m.firstDoseAt = firstDoseAt;
      }
    }
    toast("Remédio atualizado.");
  } else {
    state.meds.push({
      id: uid(), personId: p.id, name: name, dose: dose, forma: forma, doseQty: doseQty, doseUnit: doseUnit, stockUnit: stockUnit,
      times: times, schedMode: modeNow, intervalHours: intervalHours, startTime: startTimeVal, freq: freq,
      stockTotal: stock, stockSetAt: Date.now(), days: days, startKey: startKey, firstDoseAt: firstDoseAt, createdAt: Date.now()
    });
    toast("Remédio salvo para " + p.name + ".");
  }
  save(); cancelEdit(); render();
});

/* ---------------- HISTÓRICO ---------------- */
function renderHistory() {
  var box = document.getElementById("historyContent");
  var p = activePerson();
  if (!p) {
    box.innerHTML = '<div class="card empty"><p>Cadastre uma pessoa na aba <strong>Família</strong> para ver o histórico.</p></div>';
    return;
  }
  var now = new Date();
  var expected = 0, taken = 0, skipped = 0;
  for (var d = 29; d >= 0; d--) {
    var dk = addDaysKey(todayKey(), -d);
    A.dosesOn(state, p.id, dk).forEach(function (x) {
      if (x.dt <= now || x.rec) {
        expected++;
        if (x.rec && x.rec.status === "taken") taken++;
        else if (x.rec && x.rec.status === "skipped") skipped++;
      }
    });
  }
  var missed = Math.max(0, expected - taken - skipped);
  var pct = expected ? Math.round((taken / expected) * 100) : null;
  var html = '<div class="stat-grid">' +
    '<div class="stat hero"><div class="num">' + (pct == null ? "—" : pct + "%") + '</div><div class="lbl">das doses tomadas nos últimos 30 dias (' + esc(p.name) + ")</div></div>" +
    '<div class="stat"><div class="num" style="color:var(--green-dark)">' + taken + '</div><div class="lbl">Tomadas</div></div>' +
    '<div class="stat"><div class="num" style="color:var(--amber)">' + skipped + '</div><div class="lbl">Puladas</div></div>' +
    '<div class="stat"><div class="num" style="color:var(--red)">' + missed + '</div><div class="lbl">Perdidas (sem registro)</div></div>' +
    '<div class="stat"><div class="num">' + expected + '</div><div class="lbl">Doses previstas no período</div></div>' +
    "</div>";
  var entries = [];
  for (var k in state.records) {
    var parts = k.split("|");
    if (parts[0] !== p.id) continue;
    var med = medById(parts[1]);
    entries.push({ dk: parts[2], time: parts[3], medName: med ? med.name : "(remédio excluído)", dose: med ? med.dose : "", rec: state.records[k] });
  }
  entries.sort(function (a, b) { return (b.dk + b.time).localeCompare(a.dk + a.time); });
  if (!entries.length) {
    html += '<div class="card empty"><p>Nenhum registro ainda. Quando você marcar <strong>Tomei</strong> ou <strong>Pulei</strong>, aparece aqui.</p></div>';
  } else {
    var lastDay = "";
    entries.slice(0, 60).forEach(function (e) {
      if (e.dk !== lastDay) {
        lastDay = e.dk;
        html += '<p class="hist-day">' + (e.dk === todayKey() ? "Hoje · " : "") + fmtDateLong(e.dk) + "</p>";
      }
      html += '<div class="hist-item"><span class="t">' + e.time + '</span><span class="grow"><strong>' + esc(e.medName) + '</strong><br><span class="muted small">' + esc(e.dose) + "</span></span>" +
        '<span class="chip ' + (e.rec.status === "taken" ? "taken" : "skipped") + '">' + (e.rec.status === "taken" ? "Tomada" : "Pulada") + "</span></div>";
    });
  }
  box.innerHTML = html;
}

/* ---------------- FAMÍLIA ---------------- */
function overdueDoses() {
  var now = new Date(), out = [], tk = todayKey();
  state.people.forEach(function (person) {
    A.dosesOn(state, person.id, tk).forEach(function (d) {
      if (!d.rec && now - d.dt > 60 * 60000) out.push({ person: person, med: d.med, time: d.time, lateMs: now - d.dt });
    });
  });
  out.sort(function (a, b) { return b.lateMs - a.lateMs; });
  return out;
}
function whatsUrl(phoneRaw, text) {
  var phone = (phoneRaw || "").replace(/\D/g, "");
  if (!phone) return null;
  return "https://wa.me/" + (phone.length <= 11 ? "55" + phone : phone) + "?text=" + encodeURIComponent(text);
}
function renderFamily() {
  var alertsBox = document.getElementById("familyAlerts");
  var over = overdueDoses();
  if (over.length) {
    alertsBox.innerHTML = over.map(function (o) {
      var sentAt = new Date();
      var msg = "Olá! Aviso do app Controle de Medicamentos Top.\n" +
        "Dose atrasada: " + o.med.name + " (" + o.med.dose + "), de " + o.person.name + ".\n" +
        "Horário da dose: " + o.time + ".\n" +
        "Atraso: " + fmtLateWords(o.lateMs) + ".\n" +
        "Mensagem enviada às " + pad(sentAt.getHours()) + ":" + pad(sentAt.getMinutes()) + ".";
      var url = whatsUrl(state.familyPhone, msg);
      var btn = url ? '<div class="card-actions"><a class="btn btn-green" target="_blank" rel="noopener" href="' + esc(url) + '">Avisar a família no WhatsApp</a></div>' : "";
      return '<div class="card alert-card"><h3>Dose atrasada há mais de 1 hora</h3>' +
        "<p style='margin:0'><strong>" + esc(o.person.name) + "</strong> · " + esc(o.med.name) + " das " + o.time + "<br>" +
        '<span class="late-text">' + fmtLate(o.lateMs) + "</span></p>" + btn + "</div>";
    }).join("");
  } else {
    alertsBox.innerHTML = '<div class="card"><h3>Alertas de atraso</h3><p class="muted" style="margin:0">Nenhuma dose atrasada há mais de 1 hora. Quando acontecer, o alerta aparece aqui.</p></div>';
  }
  if (window.renderFamilyLink) window.renderFamilyLink();

  var box = document.getElementById("peopleList");
  if (!state.people.length) {
    box.innerHTML = '<div class="card empty"><p>Nenhuma pessoa cadastrada ainda. Adicione a primeira no formulário abaixo.</p></div>';
  } else {
    box.innerHTML = state.people.map(function (person) {
      var n = medsOf(person.id).length;
      var isActive = activePerson() && activePerson().id === person.id;
      var del = confirmDeletePersonId === person.id
        ? '<button class="btn btn-red" type="button" onclick="deletePerson(' + jsArg(person.id) + ')">Confirmar exclusão</button>'
        : '<button class="btn btn-outline" type="button" onclick="askDeletePerson(' + jsArg(person.id) + ')">Excluir</button>';
      return '<div class="card"><div class="person-row"><div class="avatar">' + esc(person.name.trim().charAt(0).toUpperCase() || "?") + "</div>" +
        '<div class="grow"><strong style="font-size:1.15rem">' + esc(person.name) + "</strong><br>" +
        '<span class="muted small">' + n + (n === 1 ? " remédio" : " remédios") + (isActive ? " · vendo agora" : "") + "</span></div></div>" +
        '<div class="card-actions">' +
        (isActive ? "" : '<button class="btn btn-blue" type="button" onclick="setActivePerson(' + jsArg(person.id) + ')">Ver agenda desta pessoa</button>') +
        del + "</div></div>";
    }).join("");
  }
  var phoneEl = document.getElementById("familyPhone");
  if (document.activeElement !== phoneEl) phoneEl.value = state.familyPhone || "";
}
function setActivePerson(id) { state.activePersonId = id; save(); render(); toast("Mostrando a agenda de " + (personById(id) || {}).name + "."); }
function askDeletePerson(id) { confirmDeletePersonId = id; renderFamily(); }
function deletePerson(id) {
  var medIds = {};
  state.meds.forEach(function (m) { if (m.personId === id) medIds[m.id] = true; });
  state.meds = state.meds.filter(function (m) { return m.personId !== id; });
  for (var k in state.records) { var parts = k.split("|"); if (parts[0] === id || medIds[parts[1]]) delete state.records[k]; }
  state.people = state.people.filter(function (x) { return x.id !== id; });
  if (state.activePersonId === id) state.activePersonId = state.people.length ? state.people[0].id : null;
  confirmDeletePersonId = null;
  save(); render(); toast("Pessoa excluída.");
}
document.getElementById("personForm").addEventListener("submit", function (ev) {
  ev.preventDefault();
  var name = document.getElementById("personName").value.trim();
  var msg = document.getElementById("personFormMsg");
  if (!name) { msg.textContent = "Escreva o nome da pessoa."; return; }
  var person = { id: uid(), name: name };
  state.people.push(person);
  if (!state.activePersonId) state.activePersonId = person.id;
  document.getElementById("personName").value = "";
  msg.textContent = "";
  save(); render(); toast(name + " foi cadastrada.");
});
document.getElementById("savePhoneBtn").addEventListener("click", function () {
  state.familyPhone = document.getElementById("familyPhone").value.trim();
  save(); renderFamily(); toast("Telefone da família salvo.");
});

/* ---------------- SOBRE: testador, indicar, instalar ---------------- */
var APP_URL = location.origin + location.pathname.replace(/index\.html$/, "");
document.getElementById("testerBtn").href = "https://wa.me/" + WHATS_TESTADOR + "?text=" +
  encodeURIComponent("Olá! Quero ser testador do app Controle de Medicamentos Top.");
document.getElementById("shareAppBtn").addEventListener("click", function () {
  var text = "Conheça o Controle de Medicamentos Top: agenda de remédios com alarme, letra grande e fácil de usar. Grátis: " + APP_URL;
  if (navigator.share) {
    navigator.share({ title: "Controle de Medicamentos Top", text: text, url: APP_URL }).catch(function () {});
  } else {
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener");
  }
});
var installEvt = null;
window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault(); installEvt = e;
  document.getElementById("installBtn").hidden = false;
});
document.getElementById("installBtn").addEventListener("click", function () {
  if (!installEvt) return;
  installEvt.prompt();
  installEvt.userChoice.finally(function () { installEvt = null; document.getElementById("installBtn").hidden = true; });
});
document.getElementById("versionText").textContent = "Versão " + VERSAO;

/* ---------------- Cópia de segurança ---------------- */
function backupFile() {
  var data = { app: "controle-medicamentos", versao: 1, salvoEm: new Date().toISOString(), dados: state };
  var name = "medicamentos-copia-" + todayKey() + ".json";
  var blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  return { name: name, blob: blob };
}
document.getElementById("backupSaveBtn").addEventListener("click", function () {
  var f = backupFile();
  var a = document.createElement("a");
  a.href = URL.createObjectURL(f.blob); a.download = f.name;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  state.backupAt = Date.now(); save(); renderBackupInfo();
  toast("Cópia salva: " + f.name);
});
(function () {
  try {
    var test = new File(["x"], "t.json", { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [test] })) document.getElementById("backupShareBtn").hidden = false;
  } catch (e) { /* sem compartilhamento de arquivos */ }
})();
document.getElementById("backupShareBtn").addEventListener("click", function () {
  var f = backupFile();
  var file = new File([f.blob], f.name, { type: "application/json" });
  navigator.share({ files: [file], title: "Cópia dos remédios" }).then(function () {
    state.backupAt = Date.now(); save(); renderBackupInfo();
  }).catch(function () {});
});
document.getElementById("backupRestoreBtn").addEventListener("click", function () { document.getElementById("backupFile").click(); });
var pendingRestore = null;
document.getElementById("backupFile").addEventListener("change", function (ev) {
  var file = ev.target.files && ev.target.files[0];
  ev.target.value = "";
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var box = document.getElementById("backupConfirm");
    try {
      var obj = JSON.parse(reader.result);
      var dados = obj && obj.dados ? obj.dados : obj;
      if (!validState(dados)) throw new Error("formato");
      dados.records = dados.records || {};
      pendingRestore = dados;
      var quando = obj.salvoEm ? new Date(obj.salvoEm).toLocaleString("pt-BR") : "data desconhecida";
      box.innerHTML = '<div class="confirm-box"><p style="margin-top:0"><strong>Restaurar a cópia de ' + esc(quando) + "?</strong><br>" +
        dados.people.length + " pessoa(s) e " + dados.meds.length + " remédio(s). Os dados que estão agora neste celular serão trocados pelos da cópia.</p>" +
        '<div class="btn-col"><button class="btn btn-red btn-block" type="button" onclick="confirmRestore()">Sim, restaurar</button>' +
        '<button class="btn btn-outline btn-block" type="button" onclick="cancelRestore()">Cancelar</button></div></div>';
    } catch (e) {
      pendingRestore = null;
      box.innerHTML = '<div class="confirm-box"><strong>Este arquivo não é uma cópia do app.</strong> Escolha o arquivo “medicamentos-copia-….json”.</div>';
    }
  };
  reader.readAsText(file);
});
function confirmRestore() {
  if (!pendingRestore) return;
  var keepTheme = state.theme;
  state = pendingRestore; pendingRestore = null;
  if (state.theme == null) state.theme = keepTheme;
  document.getElementById("backupConfirm").innerHTML = "";
  save(); applyTheme(); render(); toast("Cópia restaurada.");
}
function cancelRestore() { pendingRestore = null; document.getElementById("backupConfirm").innerHTML = ""; }
function renderBackupInfo() {
  document.getElementById("backupInfo").textContent = state.backupAt
    ? "Última cópia: " + new Date(state.backupAt).toLocaleDateString("pt-BR") + "."
    : "Você ainda não fez nenhuma cópia.";
}

/* ---------------- Tela de ajuda: avisos com o celular bloqueado ---------------- */
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
function isStandalone() { return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; }
function renderAvisos() {
  var box = document.getElementById("avisosContent");
  var perm = Plataforma.permissao();
  var permTxt = perm === "granted" ? '<span class="ok-text">✅ Notificações permitidas</span>'
    : perm === "denied" ? '<strong style="color:var(--red)">❌ Notificações bloqueadas</strong> — siga o passo 2 abaixo para liberar.'
    : perm === "indisponivel" ? "<strong>Este navegador não mostra notificações.</strong>" + (isIOS() ? " No iPhone, primeiro coloque o app na Tela de Início (passo 1)." : "")
    : "Ainda não permitidas.";
  var cloud = window.Nuvem && Nuvem.statusHtml ? Nuvem.statusHtml() : "";
  var ios = isIOS();
  var html = '<div class="card"><h3>Como está agora</h3><p style="margin:0">' + permTxt + "</p>" + cloud +
    (perm !== "granted" && perm !== "indisponivel" ? '<button class="btn btn-green btn-block btn-giant" type="button" style="margin-top:12px" onclick="pedirNotificacoes()">Permitir notificações</button>' : "") +
    '<button class="btn btn-blue btn-block" type="button" style="margin-top:12px" onclick="testarNotificacao()">Mandar um aviso de teste</button></div>';
  var android = '<div class="card"><h3>Android (Samsung, Motorola, Xiaomi…)</h3><ol class="steps">' +
    "<li><strong>Instale o app</strong>: no Chrome, toque nos três pontinhos e em “Instalar app”.</li>" +
    "<li><strong>Libere as notificações</strong>: segure o dedo no ícone do app → ⓘ Informações do app → Notificações → <strong>Permitir</strong>. Deixe ligado “Som” e “Pop-up / Mostrar na tela”.</li>" +
    "<li><strong>Tire da economia de bateria</strong>: Informações do app → Bateria → escolha <strong>“Sem restrições”</strong> (ou “Não otimizar”).</li>" +
    "<li>Faça o mesmo com o <strong>Chrome</strong> (Configurações → Apps → Chrome → Bateria → Sem restrições), porque é ele que entrega os avisos.</li>" +
    "<li><strong>Samsung</strong>: Configurações → Bateria → Limites de uso em segundo plano → tire o Chrome e o app de “Apps em suspensão”.</li>" +
    "<li><strong>Xiaomi/Redmi</strong>: Informações do app → Economia de bateria → “Sem restrições” e ligue “Início automático”.</li>" +
    "<li>Não deixe o celular no modo <strong>Não perturbe</strong> nos horários dos remédios.</li></ol></div>";
  var iphone = '<div class="card"><h3>iPhone</h3><ol class="steps">' +
    "<li><strong>Coloque na Tela de Início</strong>: no Safari, toque em Compartilhar → “Adicionar à Tela de Início”. No iPhone, os avisos <strong>só funcionam</strong> abrindo pelo ícone.</li>" +
    "<li>Abra o app pelo ícone e toque em <strong>Permitir notificações</strong> aqui em cima.</li>" +
    "<li>Ajustes → Notificações → <strong>Medicamentos</strong> → ligue “Permitir Notificações”, “Sons” e “Tela Bloqueada”.</li>" +
    "<li>Ajustes → Bateria → desligue o <strong>Modo de Pouca Energia</strong> (ele atrasa os avisos).</li>" +
    "<li>Se usar <strong>Foco / Não Perturbe</strong>, adicione o app Medicamentos como permitido.</li>" +
    "<li>No iPhone, os botões Tomei/Pulei não aparecem na notificação: toque no aviso para abrir o app e marcar.</li></ol></div>";
  html += ios ? iphone + android : android + iphone;
  if (!isStandalone()) html += '<p class="muted small center">Dica: você está usando pelo navegador. Instale o app para os avisos ficarem mais confiáveis.</p>';
  box.innerHTML = html;
}
function pedirNotificacoes() {
  Plataforma.pedirPermissao().then(function (p) {
    if (p === "granted") { toast("Notificações permitidas."); Nuvem.sincronizar(state, true).catch(function () {}); }
    else if (p === "denied") toast("O celular bloqueou. Libere nas configurações (passo 2).");
    render();
  });
}
function testarNotificacao() {
  Plataforma.pedirPermissao().then(function (p) {
    if (p !== "granted") { toast("Primeiro permita as notificações."); render(); return; }
    Plataforma.mostrarAviso({ titulo: "Teste de aviso", corpo: "Se você viu isto, as notificações estão funcionando. ✅", tag: "teste" });
    if (Nuvem.testar) Nuvem.testar().catch(function () {});
  });
}
document.getElementById("setupAvisosBtn").addEventListener("click", function () { showView("avisos"); });

/* ---------------- Render geral ---------------- */
function render() {
  renderPersonBar();
  renderToday();
  renderMeds();
  renderHistory();
  renderFamily();
  renderBackupInfo();
  updateAlarmUI();
  if (currentView === "avisos") renderAvisos();
  document.getElementById("dataText").innerHTML = Nuvem.ativo()
    ? "Remédios, pessoas e histórico ficam salvos <strong>somente neste celular</strong>. Para avisar com o celular bloqueado, o app envia ao servidor de avisos <strong>apenas o nome do remédio e os horários</strong> — nada de nomes de pessoas, doses ou estoque. Faça uma <strong>cópia de segurança</strong> de vez em quando."
    : "Tudo o que você cadastra fica salvo <strong>somente neste celular</strong>. Se limpar os dados do navegador, a agenda é apagada — por isso, faça uma <strong>cópia de segurança</strong> de vez em quando.";
}

/* ---------------- ALARME ---------------- */
var audioCtx = null, beepTimer = null, ringing = false;
var currentAlarm = null; // {personId, personName, med, time, dk, kind:'pre'|'due'|'test'}
var firedKeys = {};

function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
  } catch (e) { audioCtx = null; }
}
function beep() {
  if (!audioCtx) return;
  try {
    var t = audioCtx.currentTime;
    [0, 0.28].forEach(function (off) {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t + off);
      g.gain.exponentialRampToValueAtTime(0.5, t + off + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.22);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t + off); o.stop(t + off + 0.25);
    });
  } catch (e) { /* sem som */ }
}
function startRinging() {
  if (ringing) return;
  ringing = true;
  ensureAudio(); beep();
  beepTimer = setInterval(beep, 1600);
  if (navigator.vibrate) { try { navigator.vibrate([400, 200, 400, 200, 400]); } catch (e) {} }
}
function stopRinging() {
  ringing = false;
  if (beepTimer) { clearInterval(beepTimer); beepTimer = null; }
  if (navigator.vibrate) { try { navigator.vibrate(0); } catch (e) {} }
}
function showAlarm(alarm) {
  currentAlarm = alarm;
  var isPre = alarm.kind === "pre", isTest = alarm.kind === "test";
  var lateMs = !isPre && !isTest ? Date.now() - doseDateTime(alarm.dk, alarm.time).getTime() : 0;
  var isLate = lateMs > 10 * 60000;
  var yesterday = alarm.dk && alarm.dk !== todayKey();
  var title = isTest ? "Teste de alarme" : isPre ? "Lembrete: remédio em 5 minutos" : isLate ? "Dose atrasada!" : "Hora do remédio!";
  document.getElementById("alarmTitle").textContent = title;
  document.getElementById("alarmWho").textContent = isTest ? "É assim que o alarme aparece e toca." : "Para: " + alarm.personName;
  document.getElementById("alarmMed").textContent = isTest ? "Nome do remédio — 08:00" : alarm.med.name + " — " + (yesterday ? "ontem, " : "") + alarm.time;
  document.getElementById("alarmDetail").textContent =
    isTest ? "Se você ouviu o som e sentiu a vibração, está funcionando."
      : isPre ? alarm.med.dose + " · faltam 5 minutos. É só um lembrete para se preparar: na hora da dose o aviso toca de novo, com os botões Tomei/Pulei."
      : isLate ? alarm.med.dose + " · era às " + alarm.time + " (" + fmtLateWords(lateMs) + " de atraso). Já tomou? Toque em Tomei ou Pulei."
      : alarm.med.dose + " · é agora. Toque em Tomei ou Pulei para finalizar esta dose.";
  var takenBtn = document.getElementById("alarmTakenBtn"), skipBtn = document.getElementById("alarmSkipBtn");
  var closeBtn = document.getElementById("alarmCloseBtn"), actionsBox = takenBtn.parentElement;
  if (isPre) {
    actionsBox.style.display = "none"; closeBtn.textContent = "Entendi";
  } else if (isTest) {
    actionsBox.style.display = ""; takenBtn.textContent = "Ouvi o alarme"; skipBtn.style.display = "none"; closeBtn.textContent = "Fechar aviso";
  } else {
    actionsBox.style.display = ""; takenBtn.textContent = "Tomei"; skipBtn.style.display = ""; closeBtn.textContent = "Fechar aviso";
  }
  document.getElementById("alarmOverlay").hidden = false;
  startRinging();
  if (!isTest) {
    var key = recordKey(alarm.personId, alarm.med.id, alarm.dk, alarm.time);
    Plataforma.mostrarAviso({
      titulo: title, corpo: alarm.med.name + " — " + alarm.time + " (" + alarm.personName + ")" + (isPre ? " · faltam 5 minutos" : ""),
      tag: "dose:" + key + ":" + (isPre ? "pre" : "hora"), chave: isPre ? null : key, tipo: isPre ? "pre" : "hora", comBotoes: !isPre
    });
  }
}
function hideAlarm() {
  stopRinging();
  document.getElementById("alarmOverlay").hidden = true;
  currentAlarm = null;
  // Se houver outra dose atrasada esperando, mostra em seguida.
  setTimeout(checkAlarms, 1200);
}
function alarmAnswer(status) {
  var a = currentAlarm;
  hideAlarm();
  if (a && a.kind === "due") markDose(a.med.id, a.time, status, a.dk, a.personId);
}
document.getElementById("alarmTakenBtn").addEventListener("click", function () { alarmAnswer("taken"); });
document.getElementById("alarmSkipBtn").addEventListener("click", function () { alarmAnswer("skipped"); });
document.getElementById("alarmCloseBtn").addEventListener("click", hideAlarm);

function updateAlarmUI() {
  var toggle = document.getElementById("alarmToggle"), status = document.getElementById("alarmStatus");
  toggle.checked = !!state.alarmOn;
  if (!state.alarmOn) { status.textContent = "Desligado"; return; }
  var perm = Plataforma.permissao();
  status.textContent = "Ligado" + (perm === "granted" ? " · notificações permitidas"
    : perm === "denied" ? " · notificações bloqueadas (o aviso na tela continua funcionando)" : "");
}
document.getElementById("alarmToggle").addEventListener("change", function (ev) {
  state.alarmOn = ev.target.checked;
  save(); updateAlarmUI();
  if (state.alarmOn) {
    ensureAudio();
    Plataforma.pedirPermissao().then(function (p) {
      updateAlarmUI();
      if (p === "granted") Nuvem.sincronizar(state, true).catch(function () {});
    });
    toast("Alarme ligado.");
    checkAlarms();
  } else {
    toast("Alarme desligado.");
  }
});
document.getElementById("testAlarmBtn").addEventListener("click", function () { ensureAudio(); showAlarm({ kind: "test" }); });

function findDose(key) {
  var k = A.parseKey(key), person = personById(k.personId), med = medById(k.medId);
  if (!person || !med || !k.time) return null;
  return { personId: person.id, personName: person.name, med: med, time: k.time, dk: k.dk };
}
function checkAlarms() {
  if (currentAlarm) {
    // Lembrete de 5 min na tela e chegou a hora: troca pelo aviso da dose, com Tomei/Pulei.
    if (currentAlarm.kind === "pre") {
      var c = currentAlarm, base = recordKey(c.personId, c.med.id, c.dk, c.time);
      if (new Date() >= doseDateTime(c.dk, c.time) && !firedKeys[base + "|due"] && !state.records[base]) {
        firedKeys[base + "|due"] = true;
        stopRinging();
        showAlarm({ kind: "due", personId: c.personId, personName: c.personName, med: c.med, time: c.time, dk: c.dk });
      }
    }
    return;
  }
  if (!state.alarmOn) return;
  var now = new Date(), dk = todayKey();
  for (var i = 0; i < state.people.length; i++) {
    var person = state.people[i];
    var doses = A.dosesOn(state, person.id, dk);
    for (var j = 0; j < doses.length; j++) {
      var d = doses[j];
      if (d.rec) continue;
      var diff = d.dt - now;
      var key = recordKey(person.id, d.med.id, dk, d.time);
      // Na hora OU atrasada (o app pode ter sido aberto bem depois): mostra já.
      if (diff <= 0 && !firedKeys[key + "|due"]) {
        firedKeys[key + "|due"] = true;
        showAlarm({ kind: "due", personId: person.id, personName: person.name, med: d.med, time: d.time, dk: dk });
        return;
      }
      if (diff > 0 && diff <= 5 * 60000 && !firedKeys[key + "|pre"]) {
        firedKeys[key + "|pre"] = true;
        showAlarm({ kind: "pre", personId: person.id, personName: person.name, med: d.med, time: d.time, dk: dk });
        return;
      }
    }
  }
}

/* ---------------- Tomei/Pulei vindos da notificação ---------------- */
function applyQueue() {
  if (!window.Fila) return Promise.resolve();
  return Fila.retirarTudo().then(function (items) {
    var changed = false;
    items.forEach(function (it) {
      if (!it || !it.chave || state.records[it.chave]) return;
      var k = A.parseKey(it.chave);
      if (!personById(k.personId) || !medById(k.medId)) return;
      state.records[it.chave] = { status: it.status, at: it.at || Date.now() };
      changed = true;
    });
    if (changed) {
      save(); render();
      toast(items.length === 1 ? "Dose marcada pela notificação." : "Doses marcadas pela notificação.");
    }
  }).catch(function () {});
}
function openDoseFromLink(key) {
  if (!key || state.records[key]) return;
  var d = findDose(key);
  if (!d) return;
  firedKeys[key + "|due"] = true;
  if (currentAlarm) hideAlarm();
  setTimeout(function () {
    if (currentAlarm) { stopRinging(); document.getElementById("alarmOverlay").hidden = true; currentAlarm = null; }
    showAlarm({ kind: "due", personId: d.personId, personName: d.personName, med: d.med, time: d.time, dk: d.dk });
  }, 50);
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", function (ev) {
    var m = ev.data || {};
    if (m.tipo === "fila") applyQueue();
    if (m.tipo === "abrir") {
      if (m.aviso === "familia") showView("familia");
      else applyQueue().then(function () { openDoseFromLink(m.chave); });
    }
  });
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("./sw.js").catch(function () { /* sem modo offline */ });
  });
}

/* ---------------- Sem internet ---------------- */
function updateOnline() { document.getElementById("offlineBar").hidden = navigator.onLine !== false; }
window.addEventListener("online", function () { updateOnline(); Nuvem.sincronizar(state).catch(function () {}); });
window.addEventListener("offline", updateOnline);

/* ---------------- Início ---------------- */
applyTheme();
updateOnline();
document.getElementById("medStart").value = todayKey();
updateFormaUI(false);
updateScheduleUI();
updateFreqUI();
updateDurationPreview();
var params = new URLSearchParams(location.search);
showView(params.get("aba") || "hoje");
applyQueue().then(function () {
  var link = params.get("dose");
  if (link) openDoseFromLink(link); else checkAlarms();
  if (params.has("dose") || params.has("aba")) history.replaceState(null, "", location.pathname);
});
syncMarcadas();
Nuvem.sincronizar(state).catch(function () {});
setInterval(checkAlarms, 15000);
setInterval(function () { if ((currentView === "hoje" || currentView === "agenda") && !currentAlarm) renderToday(); }, 30000);
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    applyQueue().then(checkAlarms);
    if (currentView === "hoje" || currentView === "agenda") renderToday();
  }
});

/* =====================================================================
   Chave de acesso – a mesma tela de entrada em todos os apps do Ricardo.
   Uso (antes dos outros scripts do app):
     <script src="chave-acesso.js" data-app="rota"></script>
   Só entra quem o administrador cadastrou no Painel ADM (telefone).
   No 1º acesso a pessoa cria um PIN; depois o aparelho fica conectado.
   Sem internet, quem já entrou continua usando normalmente.
   ===================================================================== */
(function () {
  "use strict";
  var API = "https://gps.topvtrine.com/acesso-api.php";
  var ADMIN_WHATS = "5511961950268";
  var eu = document.currentScript;
  var APP = (eu && eu.getAttribute("data-app")) || "";
  var NOMES = { rota: "Rota Liberada", financeiro: "Controle Financeiro Top", medicamentos: "Controle de Medicamentos Top" };
  var NOME = NOMES[APP] || "o app";
  var CHAVE = "chaveAcesso:" + APP;

  function ler() { try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch (e) { return null; } }
  function gravar(v) { try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch (e) {} }
  function chamar(corpo) {
    corpo.app = APP;
    return fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(corpo), cache: "no-store" })
      .then(function (r) { return r.json().then(function (j) { j.__status = r.status; return j; }); });
  }
  function soNumeros(v) { return String(v || "").replace(/\D/g, ""); }

  var css =
    "#ca-tela{position:fixed;inset:0;z-index:2147483647;background:#0d3554;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;overflow:auto}" +
    "#ca-tela *{box-sizing:border-box}" +
    "#ca-caixa{background:#fff;color:#1d2733;border-radius:22px;padding:24px 20px;width:100%;max-width:420px;box-shadow:0 10px 40px rgba(0,0,0,.35)}" +
    "#ca-caixa h1{font-size:1.45rem;margin:0 0 6px;color:#0d3554}" +
    "#ca-caixa p{font-size:1.05rem;line-height:1.45;margin:8px 0}" +
    "#ca-caixa label{display:block;font-weight:700;font-size:1.05rem;margin:14px 0 6px}" +
    "#ca-caixa input{width:100%;font-size:1.4rem;padding:14px;border:2px solid #9fb3c4;border-radius:14px;letter-spacing:.04em;background:#fff!important;color:#1d2733!important;-webkit-text-fill-color:#1d2733;margin:0}" +
    "#ca-caixa input:focus{outline:none;border-color:#0d6efd}" +
    ".ca-bt{display:block;width:100%;margin-top:14px;padding:16px;border:0;border-radius:14px;font-size:1.15rem;font-weight:800;background:#0d6efd;color:#fff;text-align:center;text-decoration:none;cursor:pointer}" +
    ".ca-bt.ca-zap{background:#1f9d55}.ca-bt.ca-leve{background:#e8eef4;color:#0d3554}" +
    ".ca-erro{color:#b3261e;font-weight:700}.ca-dica{color:#5f6b7a;font-size:.95rem!important}" +
    ".ca-chave{font-size:2.4rem;line-height:1;margin-bottom:8px}";

  var tela, telAtual = "";
  function montar() {
    if (tela) return;
    var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    tela = document.createElement("div"); tela.id = "ca-tela"; tela.setAttribute("role", "dialog"); tela.setAttribute("aria-modal", "true");
    tela.innerHTML = '<div id="ca-caixa"></div>';
    (document.body || document.documentElement).appendChild(tela);
    document.documentElement.style.overflow = "hidden";
  }
  function caixa(html) { montar(); var c = document.getElementById("ca-caixa"); c.innerHTML = html; var i = c.querySelector("input"); if (i) setTimeout(function () { i.focus(); }, 50); return c; }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fechar() { if (tela) { tela.remove(); tela = null; document.documentElement.style.overflow = ""; } }
  function linkZap(tel, nome) {
    var t = "Olá! Quero acesso ao app " + NOME + "." + (nome ? " Meu nome: " + nome + "." : "") + (tel ? " Meu telefone: " + tel + "." : "");
    return "https://wa.me/" + ADMIN_WHATS + "?text=" + encodeURIComponent(t);
  }

  function passoTelefone(aviso) {
    var c = caixa(
      '<div class="ca-chave">🔑</div><h1>' + esc(NOME) + '</h1>' +
      '<p>Para entrar, digite o seu telefone com DDD.</p>' +
      (aviso ? '<p class="ca-erro">' + esc(aviso) + '</p>' : '') +
      '<form><label for="ca-tel">Seu telefone</label><input id="ca-tel" type="tel" inputmode="numeric" autocomplete="tel" placeholder="(11) 99999-9999" value="' + esc(telAtual) + '">' +
      '<p class="ca-erro" id="ca-msg"></p><button class="ca-bt" type="submit">Continuar</button></form>');
    c.querySelector("form").onsubmit = function (ev) {
      ev.preventDefault();
      var tel = soNumeros(c.querySelector("#ca-tel").value);
      if (tel.length > 11 && tel.indexOf("55") === 0) tel = tel.slice(2);
      if (tel.length < 10 || tel.length > 11) { c.querySelector("#ca-msg").textContent = "Digite o telefone com DDD, ex.: 11 98765-4321."; return; }
      telAtual = tel;
      var bt = c.querySelector("button"); bt.disabled = true; bt.textContent = "Conferindo…";
      chamar({ acao: "verificar", tel: tel }).then(function (j) {
        if (j.situacao === "nao_cadastrado") return passoSemAcesso(tel, false);
        if (j.situacao === "bloqueado") return passoSemAcesso(tel, true);
        if (j.situacao === "criar_pin") return passoPin(tel, true, j.nome);
        if (j.situacao === "pedir_pin") return passoPin(tel, false, j.nome);
        bt.disabled = false; bt.textContent = "Continuar"; c.querySelector("#ca-msg").textContent = j.erro || "Não deu certo. Tente de novo.";
      }).catch(function () {
        bt.disabled = false; bt.textContent = "Continuar"; c.querySelector("#ca-msg").textContent = "Sem internet. Conecte e tente de novo.";
      });
    };
  }

  function passoSemAcesso(tel, bloqueado) {
    var c = caixa(
      '<div class="ca-chave">' + (bloqueado ? "⛔" : "🔒") + '</div>' +
      '<h1>' + (bloqueado ? "Seu acesso está suspenso" : "Este telefone não está cadastrado") + '</h1>' +
      '<p>' + (bloqueado ? "Para voltar a usar o " + esc(NOME) + ", mande uma mensagem para o administrador do app."
        : "O " + esc(NOME) + " é só para pessoas cadastradas. Para obter acesso, mande uma mensagem para o administrador do app.") + '</p>' +
      '<label for="ca-nome">Seu nome</label><input id="ca-nome" maxlength="60" autocomplete="name" placeholder="Ex.: Maria Souza">' +
      '<a class="ca-bt ca-zap" id="ca-zap" href="#" target="_blank" rel="noopener">💬 Pedir acesso ao administrador</a>' +
      '<p class="ca-dica" id="ca-feito"></p>' +
      '<button class="ca-bt ca-leve" type="button" id="ca-voltar">Usar outro telefone</button>');
    var zap = c.querySelector("#ca-zap");
    var atualizar = function () { zap.href = linkZap(tel, c.querySelector("#ca-nome").value.trim()); };
    atualizar();
    c.querySelector("#ca-nome").oninput = atualizar;
    zap.onclick = function () {
      atualizar();
      if (!bloqueado) chamar({ acao: "pedir", tel: tel, nome: c.querySelector("#ca-nome").value.trim() }).catch(function () {});
      c.querySelector("#ca-feito").textContent = "Pedido enviado. Quando o administrador liberar, é só abrir o app de novo e digitar o seu telefone.";
    };
    c.querySelector("#ca-voltar").onclick = function () { telAtual = ""; passoTelefone(); };
  }

  function passoPin(tel, criar, nome) {
    var c = caixa(
      '<div class="ca-chave">🔑</div><h1>' + (criar ? "Crie o seu PIN" : "Digite o seu PIN") + '</h1>' +
      '<p>' + (nome ? "Olá, " + esc(nome.split(" ")[0]) + "! " : "") +
      (criar ? "É o seu primeiro acesso. Escolha um PIN de 4 a 6 números e guarde bem: ele é a sua senha." : "Digite o PIN que você criou no primeiro acesso.") + '</p>' +
      '<form><label for="ca-pin">PIN</label><input id="ca-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="' + (criar ? "new-password" : "current-password") + '">' +
      (criar ? '<label for="ca-pin2">Repita o PIN</label><input id="ca-pin2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password">' : '') +
      '<p class="ca-erro" id="ca-msg"></p><button class="ca-bt" type="submit">Entrar</button></form>' +
      (criar ? '' : '<p class="ca-dica">Esqueceu o PIN? <a href="' + linkZap(tel, nome) + '" target="_blank" rel="noopener">Peça ao administrador para zerar</a>.</p>') +
      '<button class="ca-bt ca-leve" type="button" id="ca-voltar">Usar outro telefone</button>');
    c.querySelector("#ca-voltar").onclick = function () { telAtual = ""; passoTelefone(); };
    c.querySelector("form").onsubmit = function (ev) {
      ev.preventDefault();
      var msg = c.querySelector("#ca-msg"), pin = soNumeros(c.querySelector("#ca-pin").value);
      if (pin.length < 4 || pin.length > 6) { msg.textContent = "O PIN tem de 4 a 6 números."; return; }
      if (criar && pin !== soNumeros(c.querySelector("#ca-pin2").value)) { msg.textContent = "Os dois PINs não são iguais."; return; }
      var bt = c.querySelector("button[type=submit]"); bt.disabled = true; bt.textContent = "Entrando…";
      chamar({ acao: criar ? "criarPin" : "entrar", tel: tel, pin: pin }).then(function (j) {
        if (j.ok && j.token) { gravar({ token: j.token, tel: j.tel, nome: j.nome || "", em: new Date().toISOString() }); fechar(); avisarApp(); return; }
        if (j.situacao === "criar_pin") return passoPin(tel, true, nome);
        bt.disabled = false; bt.textContent = "Entrar"; msg.textContent = j.erro || "Não deu certo. Tente de novo.";
      }).catch(function () { bt.disabled = false; bt.textContent = "Entrar"; msg.textContent = "Sem internet. Conecte e tente de novo."; });
    };
  }

  function avisarApp() { try { document.dispatchEvent(new CustomEvent("chave-acesso-ok", { detail: ler() })); } catch (e) {} }

  /* Para o app (ex.: botão "Sair deste aparelho") */
  window.ChaveAcesso = {
    usuario: function () { var s = ler(); return s ? { tel: s.tel, nome: s.nome } : null; },
    sair: function () { var s = ler(); if (s) chamar({ acao: "sair", token: s.token }).catch(function () {}); gravar(null); passoTelefone(); }
  };

  function iniciar() {
    var s = ler();
    if (!s || !s.token) { passoTelefone(); return; }
    // Já entrou neste aparelho: abre direto e confere em segundo plano (sem internet, continua usando)
    chamar({ acao: "conferir", token: s.token }).then(function (j) {
      if (j && j.sair) {
        gravar(null); telAtual = s.tel || "";
        if (j.situacao === "bloqueado") passoSemAcesso(s.tel, true);
        else if (j.situacao === "nao_cadastrado") passoSemAcesso(s.tel, false);
        else passoTelefone("Entre de novo com o seu telefone e PIN.");
      }
    }).catch(function () {});
  }
  if (!APP) return;
  if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
  // Ao voltar para o app depois de um tempo, confere de novo
  var ultima = Date.now();
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && Date.now() - ultima > 30 * 60000) { ultima = Date.now(); if (!tela) iniciar(); }
  });
})();

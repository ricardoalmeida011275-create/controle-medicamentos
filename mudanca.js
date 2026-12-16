/* =====================================================================
   Mudança de endereço do Controle de Medicamentos Top.
   Antigo: ricardoalmeida011275-create.github.io/controle-medicamentos/
   Novo:   medicamentos.topvtrine.com
   Os dados do app ficam guardados por endereço. Por isso, o endereço
   antigo leva uma CÓPIA deles para o novo, na parte do link depois do
   "#", que o navegador não envia a nenhum servidor. Nada é apagado no
   endereço antigo, e o novo nunca troca dados sem perguntar.
   Precisa ser o primeiro script da página.
   ===================================================================== */
(function () {
  "use strict";
  var ANTIGO = "https://ricardoalmeida011275-create.github.io";
  var NOVO = "https://medicamentos.topvtrine.com";
  var DADOS = "controle-medicamentos-teste-v1", CHAVE = "chaveAcesso:medicamentos";
  var ID = "medicamentos-mudanca-id", FOI = "medicamentos-mudanca-foi", VEIO = "medicamentos-mudanca-veio";
  var LIMITE = 1500000; // link maior que isto pode ser recusado pelo navegador

  var BUSCA = location.search; // guardada já: o app limpa o ?dose/?aba ao abrir

  function ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function estado(txt) {
    try { var s = JSON.parse(txt); return s && Array.isArray(s.people) && Array.isArray(s.meds) ? s : null; } catch (e) { return null; }
  }
  function temAlgo(s) { return !!s && (s.people.length > 0 || s.meds.length > 0); }

  /* ---------- Endereço antigo: leva para o novo ---------- */
  function partir() {
    var p = new URLSearchParams(BUSCA), dados = ler(DADOS), id = ler(ID);
    if (!id) { id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); if (!gravar(ID, id)) return false; }
    var pacote = { v: 1, id: id, dose: p.get("dose") || "", aba: p.get("aba") || "", chave: ler(CHAVE) || "" };
    if (temAlgo(estado(dados))) pacote.dados = dados;
    var link = NOVO + "/#mudanca=" + encodeURIComponent(JSON.stringify(pacote));
    if (link.length > LIMITE) return false;
    gravar(FOI, "1");
    location.replace(link);
    return true;
  }
  function sair() {
    var raiz = document.documentElement;
    raiz.style.visibility = "hidden";
    var mostrar = function () { raiz.style.visibility = ""; };
    if (ler(FOI)) { if (!partir()) mostrar(); return; } // já mudou: vai direto, até sem internet
    // Primeira vez: só muda se o endereço novo estiver mesmo no ar. Senão, o app abre aqui como sempre.
    var controle = window.AbortController ? new AbortController() : null;
    var desistiu = false;
    var relogio = setTimeout(function () { desistiu = true; if (controle) controle.abort(); mostrar(); }, 5000);
    var carregou = new Promise(function (ok) { if (document.readyState === "complete") ok(); else window.addEventListener("load", ok); });
    fetch(NOVO + "/endereco.json?t=" + Date.now(), { cache: "no-store", signal: controle ? controle.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || j.app !== "medicamentos") throw new Error("endereço novo fora do ar");
        return carregou;
      })
      // Antes de copiar, junta as doses marcadas pela notificação.
      .then(function () { return window.applyQueue ? window.applyQueue() : null; })
      .then(function () { if (desistiu) return; clearTimeout(relogio); if (!partir()) mostrar(); })
      .catch(function () { clearTimeout(relogio); mostrar(); });
  }

  /* ---------- Endereço novo: recebe a cópia ---------- */
  function chegar() {
    var m = /^#mudanca=(.+)$/.exec(location.hash);
    if (!m) return;
    var pacote = null;
    try { pacote = JSON.parse(decodeURIComponent(m[1])); } catch (e) { /* link incompleto */ }
    // Tira os dados do link na hora.
    var q = new URLSearchParams();
    if (pacote && pacote.dose) q.set("dose", String(pacote.dose));
    if (pacote && pacote.aba) q.set("aba", String(pacote.aba));
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q.toString() : ""));
    if (!pacote || pacote.v !== 1 || !pacote.id) return;
    if (ler(VEIO) === String(pacote.id)) return; // esta cópia já chegou antes

    var novo = estado(pacote.dados), atualTxt = ler(DADOS), doAntigo = document.referrer.indexOf(ANTIGO + "/") === 0;
    if (temAlgo(novo)) {
      var ocupado = temAlgo(estado(atualTxt));
      var pergunta = ocupado
        ? "Este aparelho já tem remédios cadastrados aqui. Quer trocar pelos que estavam no endereço antigo do app?"
        : doAntigo ? "" : "Este link traz remédios cadastrados em outro endereço. Abra só se foi você quem veio do app antigo. Quer trazer?";
      if (pergunta && !window.confirm(pergunta)) { gravar(VEIO, String(pacote.id)); return; }
      if (ocupado) gravar(DADOS + ":antes-da-mudanca", atualTxt);
      if (!gravar(DADOS, pacote.dados) || ler(DADOS) !== pacote.dados) { aoAbrir(function () { aviso(null); }); return; }
      aoAbrir(function () { aviso(novo); });
    }
    if (doAntigo && pacote.chave && !ler(CHAVE)) {
      try { if (JSON.parse(pacote.chave).token) gravar(CHAVE, pacote.chave); } catch (e) { /* entra com telefone e PIN */ }
    }
    gravar(VEIO, String(pacote.id));
  }
  function aoAbrir(fn) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); }
  function aviso(s) {
    var main = document.querySelector("main");
    if (!main) return;
    var iphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
    var pedir = s && s.alarmOn && window.Plataforma && window.Plataforma.permissao() === "default";
    var c = document.createElement("div");
    c.className = "card";
    c.innerHTML = s
      ? "<h3>O app mudou de endereço</h3><p>Seus remédios e o histórico já estão aqui: <strong>" + s.meds.length + (s.meds.length === 1 ? " remédio" : " remédios") + "</strong>.</p>" +
        (pedir ? "<p><strong>Falta permitir os avisos</strong> neste endereço, para o alarme aparecer na hora do remédio.</p>" : "") +
        "<p>" + (iphone ? "Pode continuar abrindo pelo mesmo ícone." : "Para o ícone novo: Menu › Sobre › Instalar. Depois, apague o ícone antigo.") + "</p>" +
        '<button class="btn btn-green btn-block" type="button">' + (pedir ? "Permitir avisos" : "Entendi") + "</button>"
      : "<h3>Não deu para trazer os seus remédios</h3><p>O aparelho está sem espaço. Nada foi perdido: eles continuam no endereço antigo. Libere espaço e abra o ícone antigo de novo.</p>" +
        '<button class="btn btn-green btn-block" type="button">Entendi</button>';
    c.querySelector("button").onclick = function () {
      if (pedir) window.Plataforma.pedirPermissao().then(function () { if (window.render) window.render(); });
      c.remove();
    };
    main.insertBefore(c, main.firstChild);
  }

  if (location.origin === ANTIGO) sair();
  else if (location.origin === NOVO) chegar();
})();

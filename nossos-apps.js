/* =====================================================================
   "Conheça nossos outros apps" — o mesmo arquivo em todos os apps.
   Uso:
     <div data-nossos-apps data-app="ID-DESTE-APP"
          data-url="https://.../nossos-apps.json"></div>
     <script src="nossos-apps.js" defer></script>
   Lê a lista única (nossos-apps.json), mostra todos menos o próprio app
   e guarda a última lista (com os ícones) para mostrar sem internet.
   Para divulgar um app novo, basta acrescentá-lo no nossos-apps.json.
   ===================================================================== */
(function () {
  "use strict";
  var CHAVE = "nossos-apps-cache-v1";

  function css() {
    if (document.getElementById("na-estilo")) return;
    var s = document.createElement("style");
    s.id = "na-estilo";
    s.textContent =
      ".na-lista{display:flex;flex-direction:column;gap:12px;margin-top:8px}" +
      ".na-app{display:flex;align-items:center;gap:14px;padding:12px;border-radius:16px;border:1px solid rgba(128,128,128,.3);text-decoration:none;color:inherit;background:rgba(128,128,128,.06)}" +
      ".na-app img,.na-letra{flex:none;width:60px;height:60px;border-radius:14px;object-fit:cover;background:#fff}" +
      ".na-letra{display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.6rem;background:#1d6fe0;color:#fff}" +
      ".na-txt{flex:1;min-width:0}" +
      ".na-nome{display:block;font-weight:800;font-size:1.08rem;line-height:1.2}" +
      ".na-desc{display:block;font-size:.92rem;opacity:.8;margin-top:2px;line-height:1.3}" +
      ".na-abrir{flex:none;font-weight:800;font-size:.95rem;padding:10px 14px;border-radius:12px;background:#1d6fe0;color:#fff}" +
      ".na-aviso{font-size:.85rem;opacity:.7;margin:8px 0 0}";
    document.head.appendChild(s);
  }
  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function seguro(u) { return /^https:\/\//i.test(u || "") ? u : ""; }
  function lerCache(eu) { try { return JSON.parse(localStorage.getItem(CHAVE + ":" + eu)) || null; } catch (e) { return null; } }
  function gravarCache(eu, c) { try { localStorage.setItem(CHAVE + ":" + eu, JSON.stringify(c)); } catch (e) { /* cheio */ } }

  function desenhar(el, dados, offline) {
    var eu = el.getAttribute("data-app");
    var apps = (dados && dados.apps || []).filter(function (a) { return a && a.id !== eu && seguro(a.link); });
    if (!apps.length) { el.hidden = true; return; }
    el.hidden = false;
    var icones = (dados && dados.icones) || {};
    el.innerHTML = '<div class="na-lista">' + apps.map(function (a) {
      var ic = icones[a.id] || seguro(a.icone);
      var img = ic
        ? '<img src="' + esc(ic) + '" alt="" loading="lazy" onerror="this.outerHTML=\'<span class=&quot;na-letra&quot;>' + esc((a.nome || "?").charAt(0)) + '</span>\'">'
        : '<span class="na-letra">' + esc((a.nome || "?").charAt(0)) + "</span>";
      return '<a class="na-app" href="' + esc(a.link) + '" target="_blank" rel="noopener">' + img +
        '<span class="na-txt"><span class="na-nome">' + esc(a.nome) + '</span><span class="na-desc">' + esc(a.descricao) + "</span></span>" +
        '<span class="na-abrir">Abrir</span></a>';
    }).join("") + "</div>" + (offline ? '<p class="na-aviso">Sem internet: mostrando a última lista salva.</p>' : "");
  }

  // Guarda os ícones como imagem dentro do cache, para aparecerem sem internet.
  function guardarIcones(dados, eu) {
    var icones = {};
    var pend = (dados.apps || []).filter(function (a) { return a.id !== eu && seguro(a.icone); }).map(function (a) {
      return fetch(a.icone).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
        if (!b || b.size > 80000) return;
        return new Promise(function (ok) {
          var fr = new FileReader();
          fr.onload = function () { icones[a.id] = fr.result; ok(); };
          fr.onerror = function () { ok(); };
          fr.readAsDataURL(b);
        });
      }).catch(function () {});
    });
    return Promise.all(pend).then(function () { return icones; });
  }

  function iniciar(el) {
    css();
    var url = el.getAttribute("data-url"), eu = el.getAttribute("data-app");
    var cache = lerCache(eu);
    if (cache) desenhar(el, cache, false);
    if (!url) return;
    fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (dados) {
      desenhar(el, dados, false);
      return guardarIcones(dados, eu).then(function (icones) {
        dados.icones = icones;
        gravarCache(eu, dados);
      });
    }).catch(function () {
      if (cache) desenhar(el, cache, true); // sem lista salva: deixa o conteúdo que já estava na página
    });
  }

  function todos() {
    var els = document.querySelectorAll("[data-nossos-apps]");
    for (var i = 0; i < els.length; i++) iniciar(els[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", todos); else todos();
  window.NossosApps = { atualizar: todos };
})();

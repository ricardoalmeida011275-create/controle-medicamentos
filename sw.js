/* Service worker: faz o app abrir sem internet, recebe os avisos do
   servidor (push) e trata os botões Tomei/Pulei da notificação. */
importScripts("./fila.js");

var CACHE = "medicamentos-v5";
var ARQUIVOS = [
  "./", "./index.html", "./mudanca.js", "./estilo.css", "./agenda.js", "./fila.js", "./plataforma.js", "./nuvem.js", "./app.js", "./nossos-apps.js", "./chave-acesso.js",
  "./manifest.json", "./icones/icone-192.png", "./icones/icone-512.png", "./icones/icone-180.png", "./icones/badge-96.png"
];
var CACHE_FONTES = "medicamentos-fontes-v1";

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(nomes.filter(function (n) { return n.indexOf("medicamentos-") === 0 && n !== CACHE && n !== CACHE_FONTES; }).map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  // Letras (Google Fonts): guarda a cópia para abrir sem internet.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.open(CACHE_FONTES).then(function (c) {
      return c.match(req).then(function (tem) {
        return tem || fetch(req).then(function (r) { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; });
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // Arquivos do app: tenta a internet (versão nova); sem internet ou se demorar, usa a cópia guardada.
  var daRede = fetch(req).then(function (r) {
    if (r.ok) { var copia = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copia); }); }
    return r;
  });
  var reserva = function () {
    return caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(function (r) { return r || caches.match("./index.html"); });
  };
  e.respondWith(new Promise(function (ok) {
    var feito = false;
    var t = setTimeout(function () { reserva().then(function (r) { if (r && !feito) { feito = true; ok(r); } }); }, 4000);
    daRede.then(function (r) { if (!feito) { feito = true; clearTimeout(t); ok(r); } })
      .catch(function () { reserva().then(function (r) { if (!feito) { feito = true; clearTimeout(t); ok(r || Response.error()); } }); });
  }));
});

/* ---------- Avisos vindos do servidor (Etapas 2 e 3) ----------
   Conteúdo: { titulo, corpo, tag, chave, tipo: "pre" | "hora" | "familia", botoes: true/false } */
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { titulo: "Controle de Medicamentos", corpo: e.data ? e.data.text() : "" }; }
  var opcoes = {
    body: d.corpo || "", icon: "icones/icone-192.png", badge: "icones/badge-96.png",
    tag: d.tag || ("aviso-" + Date.now()), renotify: true, requireInteraction: !!d.botoes,
    vibrate: [400, 200, 400, 200, 400], data: { chave: d.chave || null, tipo: d.tipo || "" }
  };
  if (d.botoes) opcoes.actions = [{ action: "taken", title: "✅ Tomei" }, { action: "skipped", title: "Pulei" }];
  e.waitUntil(
    // Se a dose já foi marcada no celular, não avisa de novo.
    jaMarcada(d.chave).then(function (marcada) {
      if (marcada && d.tipo !== "familia") return;
      return self.registration.showNotification(d.titulo || "Controle de Medicamentos", opcoes);
    })
  );
});

function jaMarcada(chave) {
  if (!chave) return Promise.resolve(false);
  return Fila.lerConfig("marcadas").then(function (m) { return !!(m && m[chave]); }).catch(function () { return false; });
}

function avisarJanelas(msg) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
    cs.forEach(function (c) { c.postMessage(msg); });
    return cs;
  });
}

// Confirma a dose também no servidor, para o familiar não receber alerta.
function confirmarNoServidor(chave, status) {
  return Promise.all([Fila.lerConfig("servidor"), Fila.lerConfig("aparelho")]).then(function (v) {
    var servidor = v[0], aparelho = v[1];
    if (!servidor || !aparelho) return;
    return fetch(servidor + "/confirmar", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ aparelho: aparelho.id, segredo: aparelho.segredo, chave: chave, status: status })
    });
  }).catch(function () { /* sem internet: o app confirma quando abrir */ });
}

self.addEventListener("notificationclick", function (e) {
  var n = e.notification, d = n.data || {};
  n.close();
  e.waitUntil((function () {
    if ((e.action === "taken" || e.action === "skipped") && d.chave) {
      return Fila.adicionar({ chave: d.chave, status: e.action, at: Date.now() })
        .then(function () {
          return Fila.lerConfig("marcadas").then(function (m) { m = m || {}; m[d.chave] = e.action; return Fila.guardarConfig("marcadas", m); });
        })
        .then(function () { return confirmarNoServidor(d.chave, e.action); })
        .then(function () { return avisarJanelas({ tipo: "fila" }); })
        .then(function () {
          return self.registration.getNotifications().then(function (ns) {
            ns.forEach(function (x) { if (x.data && x.data.chave === d.chave) x.close(); });
          });
        });
    }
    // Toque no aviso: abre o app mostrando a dose.
    var alvo = "./" + (d.chave ? "?dose=" + encodeURIComponent(d.chave) : "") + (d.tipo === "familia" ? (d.chave ? "&" : "?") + "aba=familia" : "");
    return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
      for (var i = 0; i < cs.length; i++) {
        if ("focus" in cs[i]) {
          cs[i].postMessage({ tipo: "abrir", chave: d.chave, aviso: d.tipo });
          return cs[i].focus();
        }
      }
      return self.clients.openWindow(alvo);
    });
  })());
});

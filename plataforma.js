/* =====================================================================
   Tudo o que depende do aparelho fica aqui: notificação, permissão e
   alarmes. Hoje roda no navegador (PWA).
   Para a futura versão da Play Store (Capacitor), basta trocar este
   arquivo por um que use @capacitor/local-notifications:
     - mostrarAviso()     -> LocalNotifications.schedule({ at: agora })
     - agendarAlarmes()   -> LocalNotifications.schedule() de cada dose,
                             com actionTypeId "dose" (botões Tomei/Pulei),
                             o que faz o alarme tocar SEM internet.
   O resto do app (agenda.js e app.js) não precisa mudar.
   ===================================================================== */
(function (root) {
  "use strict";
  var ICONE = "icones/icone-192.png", BADGE = "icones/badge-96.png";

  function suporta() { return "Notification" in root; }
  function registro() {
    if (!("serviceWorker" in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration().then(function (r) { return r || null; }).catch(function () { return null; });
  }

  root.Plataforma = {
    tipo: "web",
    notificacoesSuportadas: suporta,
    permissao: function () { return suporta() ? Notification.permission : "indisponivel"; },
    pedirPermissao: function () {
      if (!suporta()) return Promise.resolve("indisponivel");
      if (Notification.permission !== "default") return Promise.resolve(Notification.permission);
      try {
        var p = Notification.requestPermission();
        if (p && p.then) return p;
      } catch (e) { /* navegadores antigos */ }
      return new Promise(function (ok) { Notification.requestPermission(ok); });
    },
    /* aviso: { titulo, corpo, tag, chave, comBotoes } */
    mostrarAviso: function (aviso) {
      if (!suporta() || Notification.permission !== "granted") return Promise.resolve(false);
      var opcoes = {
        body: aviso.corpo, icon: ICONE, badge: BADGE, tag: aviso.tag, renotify: true,
        requireInteraction: !!aviso.comBotoes, vibrate: [400, 200, 400, 200, 400],
        data: { chave: aviso.chave || null, tipo: aviso.tipo || "" }
      };
      if (aviso.comBotoes) opcoes.actions = [{ action: "taken", title: "✅ Tomei" }, { action: "skipped", title: "Pulei" }];
      return registro().then(function (reg) {
        if (reg && reg.showNotification) return reg.showNotification(aviso.titulo, opcoes).then(function () { return true; });
        delete opcoes.actions; // fora do service worker, botões não são permitidos
        new Notification(aviso.titulo, opcoes);
        return true;
      }).catch(function () { return false; });
    },
    fecharAvisos: function (tag) {
      return registro().then(function (reg) {
        if (!reg || !reg.getNotifications) return;
        return reg.getNotifications(tag ? { tag: tag } : undefined).then(function (ns) { ns.forEach(function (n) { n.close(); }); });
      }).catch(function () {});
    },
    // No navegador, quem avisa com o app fechado é o servidor de avisos (push).
    // Na versão Play Store, esta função agenda os alarmes no próprio celular.
    agendarAlarmes: function (/* doses */) { return Promise.resolve(false); }
  };
})(window);

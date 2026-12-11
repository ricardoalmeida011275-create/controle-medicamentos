/* Caderninho compartilhado entre o app e o service worker (IndexedDB).
   - "acoes": Tomei/Pulei tocados na notificação com o app fechado.
     O app lê e aplica na próxima vez que abrir.
   - "config": dados que o service worker precisa para falar com o
     servidor de avisos (endereço e identificador do aparelho). */
(function (root) {
  "use strict";
  var DB = "medicamentos-fila", VER = 1;
  function abrir() {
    return new Promise(function (ok, erro) {
      if (!root.indexedDB) { erro(new Error("sem IndexedDB")); return; }
      var req = root.indexedDB.open(DB, VER);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("acoes")) db.createObjectStore("acoes", { autoIncrement: true });
        if (!db.objectStoreNames.contains("config")) db.createObjectStore("config");
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { erro(req.error); };
    });
  }
  function tx(loja, modo, fn) {
    return abrir().then(function (db) {
      return new Promise(function (ok, erro) {
        var t = db.transaction(loja, modo), s = t.objectStore(loja), res;
        res = fn(s);
        t.oncomplete = function () { ok(res && "result" in res ? res.result : res); db.close(); };
        t.onerror = function () { erro(t.error); db.close(); };
      });
    });
  }
  root.Fila = {
    adicionar: function (acao) { return tx("acoes", "readwrite", function (s) { return s.add(acao); }); },
    // Lê e apaga tudo de uma vez.
    retirarTudo: function () {
      return abrir().then(function (db) {
        return new Promise(function (ok, erro) {
          var t = db.transaction("acoes", "readwrite"), s = t.objectStore("acoes"), itens = [];
          var cur = s.openCursor();
          cur.onsuccess = function () {
            var c = cur.result;
            if (c) { itens.push(c.value); c.continue(); } else { s.clear(); }
          };
          t.oncomplete = function () { ok(itens); db.close(); };
          t.onerror = function () { erro(t.error); db.close(); };
        });
      });
    },
    guardarConfig: function (chave, valor) { return tx("config", "readwrite", function (s) { return s.put(valor, chave); }); },
    lerConfig: function (chave) { return tx("config", "readonly", function (s) { return s.get(chave); }); }
  };
})(typeof self !== "undefined" ? self : this);

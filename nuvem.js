/* Servidor de avisos (Etapa 2). Enquanto não houver servidor configurado,
   o app funciona só com o alarme local. */
(function (root) {
  "use strict";
  root.Nuvem = {
    SERVIDOR: "",
    ativo: function () { return false; },
    sincronizar: function () { return Promise.resolve(false); },
    confirmar: function () { return Promise.resolve(false); }
  };
})(window);

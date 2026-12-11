/* =====================================================================
   Regras da agenda de remédios — sem nada de tela.
   Este arquivo só calcula: quais doses existem em cada dia, frequência,
   fim do tratamento, estoque e previsão de quando acaba.
   Ele é usado pelo app no navegador e foi feito para ser reaproveitado
   sem mudanças numa futura versão da Play Store (Capacitor), que só
   troca a forma de avisar (alarme nativo) — ver plataforma.js.
   ===================================================================== */
(function (root) {
  "use strict";

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dateKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function keyToDate(dk) { var p = dk.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDaysKey(dk, n) { var p = dk.split("-"); return dateKey(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function daysBetween(aKey, bKey) { return Math.round((keyToDate(bKey) - keyToDate(aKey)) / 86400000); }
  function doseDateTime(dk, time) {
    var p = dk.split("-"), t = time.split(":");
    return new Date(+p[0], +p[1] - 1, +p[2], +t[0], +t[1], 0, 0);
  }
  function recordKey(personId, medId, dk, time) { return personId + "|" + medId + "|" + dk + "|" + time; }
  function parseKey(k) { var p = k.split("|"); return { personId: p[0], medId: p[1], dk: p[2], time: p[3] }; }

  function qtyPerDose(med) {
    if (med.doseQty != null) {
      var q = parseFloat(med.doseQty);
      if (isFinite(q) && q > 0) return q;
    }
    var m = /^\s*(\d+(?:[.,]\d+)?)/.exec(med.dose || "");
    if (!m) return 1;
    var v = parseFloat(m[1].replace(",", "."));
    return isFinite(v) && v > 0 ? v : 1;
  }

  /* ---------- Horários "de X em X horas" ---------- */
  function genIntervalTimes(first, hours) {
    var parts = first.split(":"), start = (+parts[0]) * 60 + (+parts[1]);
    var out = [];
    for (var t = start; t < start + 24 * 60; t += hours * 60) {
      var m = t % (24 * 60);
      out.push(pad(Math.floor(m / 60)) + ":" + pad(m % 60));
    }
    out.sort();
    return out;
  }
  // Remédios antigos não guardavam o modo. Descobre se os horários vieram de "X em X horas".
  function scheduleOf(med) {
    if (med.schedMode === "interval" && med.intervalHours && med.startTime) {
      return { mode: "interval", hours: +med.intervalHours, first: med.startTime };
    }
    if (med.schedMode === "manual") return { mode: "manual" };
    if (med.startTime) {
      var hs = [4, 6, 8, 12, 24];
      for (var i = 0; i < hs.length; i++) {
        if (genIntervalTimes(med.startTime, hs[i]).join(",") === med.times.slice().sort().join(",")) {
          return { mode: "interval", hours: hs[i], first: med.startTime };
        }
      }
    }
    return { mode: "manual" };
  }

  /* ---------- Período e frequência ---------- */
  function medStartKey(med) {
    if (med.startKey) return med.startKey;
    return med.createdAt ? dateKey(new Date(med.createdAt)) : "0000-00-00";
  }
  function medEndKey(med) {
    if (med.days == null) return null;
    return addDaysKey(medStartKey(med), med.days - 1);
  }
  // freq: { tipo: "todos" } | { tipo: "semana", dias: [0..6] (0 = domingo) } | { tipo: "alternado" }
  function freqOf(med) {
    var f = med.freq;
    if (!f || !f.tipo) return { tipo: "todos" };
    if (f.tipo === "semana" && (!f.dias || !f.dias.length)) return { tipo: "todos" };
    return f;
  }
  function freqMatches(med, dk) {
    var f = freqOf(med);
    if (f.tipo === "semana") return f.dias.indexOf(keyToDate(dk).getDay()) >= 0;
    if (f.tipo === "alternado") {
      var d = daysBetween(medStartKey(med), dk);
      return ((d % 2) + 2) % 2 === 0;
    }
    return true;
  }
  var DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  function freqLabel(med) {
    var f = freqOf(med);
    if (f.tipo === "semana") {
      return "Só " + f.dias.slice().sort().map(function (d) { return DIAS_CURTOS[d]; }).join(", ");
    }
    if (f.tipo === "alternado") return "Dia sim, dia não";
    return "Todos os dias";
  }
  function medActiveOn(med, dk) {
    if (dk < medStartKey(med)) return false;
    var e = medEndKey(med);
    if (e && dk > e) return false;
    return freqMatches(med, dk);
  }
  function medFirstDoseAt(med) {
    if (med.firstDoseAt) return med.firstDoseAt;
    if (med.startTime) return doseDateTime(medStartKey(med), med.startTime).getTime();
    return null;
  }
  // Uma dose só existe a partir do início do tratamento e do momento do cadastro:
  // nunca cria horários retroativos.
  function doseExists(med, dk, time) {
    if (!medActiveOn(med, dk)) return false;
    var dt = doseDateTime(dk, time).getTime();
    var first = medFirstDoseAt(med);
    if (first != null && dt < first) return false;
    if (med.createdAt && dt < Math.floor(med.createdAt / 60000) * 60000) return false;
    return true;
  }

  /* ---------- Doses de um dia ---------- */
  function medsOf(state, personId) {
    return state.meds.filter(function (m) { return m.personId === personId; });
  }
  function dosesOn(state, personId, dk) {
    var out = [];
    medsOf(state, personId).forEach(function (med) {
      med.times.forEach(function (time) {
        if (!doseExists(med, dk, time)) return;
        out.push({ med: med, time: time, dk: dk, dt: doseDateTime(dk, time), rec: state.records[recordKey(personId, med.id, dk, time)] || null });
      });
    });
    out.sort(function (a, b) { return a.dt - b.dt; });
    return out;
  }
  // Próximas doses de todas as pessoas, entre dois instantes (para os avisos).
  function dosesBetween(state, fromMs, toMs) {
    var out = [];
    var dk = dateKey(new Date(fromMs)), lastKey = dateKey(new Date(toMs));
    for (var guard = 0; dk <= lastKey && guard < 400; guard++, dk = addDaysKey(dk, 1)) {
      state.people.forEach(function (person) {
        medsOf(state, person.id).forEach(function (med) {
          med.times.forEach(function (time) {
            if (!doseExists(med, dk, time)) return;
            var at = doseDateTime(dk, time).getTime();
            if (at < fromMs || at > toMs) return;
            out.push({ person: person, med: med, dk: dk, time: time, at: at, key: recordKey(person.id, med.id, dk, time) });
          });
        });
      });
    }
    out.sort(function (a, b) { return a.at - b.at; });
    return out;
  }

  /* ---------- Estoque ----------
     O estoque informado vale a partir do momento em que foi digitado
     (stockSetAt). Só descontam as doses marcadas como tomadas DEPOIS disso. */
  function takenSinceStock(state, med) {
    var since = med.stockSetAt || 0, n = 0;
    for (var k in state.records) {
      var r = state.records[k];
      if (r.status !== "taken") continue;
      if (k.split("|")[1] !== med.id) continue;
      if ((r.at || 0) >= since) n++;
    }
    return n;
  }
  /* Previsão: simula as doses que ainda faltam (hoje sem registro + próximos dias),
     respeitando a frequência e o FIM DO TRATAMENTO. */
  function stockInfo(state, med, now) {
    if (med.stockTotal == null) return null;
    now = now || new Date();
    var q = qtyPerDose(med);
    var remaining = Math.max(0, med.stockTotal - takenSinceStock(state, med) * q);
    var todayK = dateKey(now);
    var endT = medEndKey(med);
    var left = remaining, lastCovered = null, doses = 0, runsOut = false;
    var dk = todayK;
    for (var i = 0; i < 731; i++, dk = addDaysKey(dk, 1)) {
      if (endT && dk > endT) break;
      var times = med.times.slice().sort();
      for (var t = 0; t < times.length; t++) {
        if (!doseExists(med, dk, times[t])) continue;
        if (state.records[recordKey(med.personId, med.id, dk, times[t])]) continue;
        if (left + 1e-9 < q) { runsOut = true; break; }
        left -= q; doses++; lastCovered = dk;
      }
      if (runsOut) break;
    }
    var info = { remaining: remaining, perDose: q, dosesCovered: doses };
    if (remaining <= 0 || (remaining + 1e-9 < q)) {
      info.status = "acabou";
    } else if (!runsOut && endT && dk > endT) {
      // Dá para terminar o tratamento e ainda sobra.
      info.status = "cobre-tratamento";
      info.endKey = endT;
      info.sobra = Math.max(0, left);
    } else if (!runsOut) {
      info.status = "longe"; // mais de 2 anos, ou sem doses futuras
      info.endKey = lastCovered;
    } else {
      info.status = "vai-acabar";
      info.endKey = lastCovered || todayK;
      info.daysLeft = daysBetween(todayK, info.endKey) + 1;
    }
    return info;
  }

  root.Agenda = {
    pad: pad, dateKey: dateKey, keyToDate: keyToDate, addDaysKey: addDaysKey, daysBetween: daysBetween,
    doseDateTime: doseDateTime, recordKey: recordKey, parseKey: parseKey, qtyPerDose: qtyPerDose,
    genIntervalTimes: genIntervalTimes, scheduleOf: scheduleOf,
    medStartKey: medStartKey, medEndKey: medEndKey, freqOf: freqOf, freqLabel: freqLabel, medActiveOn: medActiveOn,
    doseExists: doseExists, medsOf: medsOf, dosesOn: dosesOn, dosesBetween: dosesBetween,
    takenSinceStock: takenSinceStock, stockInfo: stockInfo, DIAS_CURTOS: DIAS_CURTOS
  };
})(typeof self !== "undefined" ? self : this);

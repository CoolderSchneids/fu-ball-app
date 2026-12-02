/* logic.js – reine Spiel-Logik ohne DOM.
   Läuft im Browser (window.FT) und in Node (module.exports) – so lässt sie sich testen. */
(function (root) {
  'use strict';
  var FT = {};

  /* ---------- Grundlagen ---------- */
  FT.uid = function () {
    return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
  };

  FT.defaultRules = function () {
    return { periods: 2, periodLength: 45, fieldPlayers: 11, maxSubs: null, reentry: true };
  };

  FT.unitName = function (n) {
    return n === 1 ? 'Spielzeit' : n === 2 ? 'Halbzeit' : n === 3 ? 'Drittel' : 'Viertel';
  };
  FT.periodLabel = function (rules, i) {
    return rules.periods === 1 ? 'Spielzeit' : (i + 1) + '. ' + FT.unitName(rules.periods);
  };

  FT.playerLabel = function (p) {
    if (!p) return 'Unbekannt';
    return p.name || (p.number != null && p.number !== '' ? '#' + p.number : 'Spieler');
  };

  /* ---------- Uhr ---------- */
  // Dauer eines Spielabschnitts in Sekunden (laufend: bis jetzt)
  FT.periodDur = function (m, i, now) {
    var p = m.periods && m.periods[i];
    if (!p || !p.startTs) return 0;
    var end = p.endTs || (now || Date.now());
    return Math.max(0, (end - p.startTs) / 1000 + (p.offsetSec || 0));
  };

  FT.totalDur = function (m, now) {
    var t = 0;
    for (var i = 0; i < (m.periods || []).length; i++) t += FT.periodDur(m, i, now);
    return t;
  };

  // Absolute Spielzeit (Sekunden) eines Zeitpunkts: Dauer aller früheren Abschnitte + Sekunden im Abschnitt
  FT.absSec = function (m, period, sec, now) {
    var t = 0;
    for (var k = 0; k < period; k++) t += FT.periodDur(m, k, now);
    return t + sec;
  };

  // Spielminute im Fußball-Stil: 1.–45., danach 45+1 … ; 2. Halbzeit ab 46.
  FT.minuteLabel = function (rules, period, sec) {
    var len = rules.periodLength;
    var m = Math.floor(Math.max(0, sec) / 60) + 1;
    var base = period * len;
    if (m > len) return (base + len) + '+' + (m - len) + "'";
    return (base + m) + "'";
  };

  // Anzeige für die große Uhr: { main:'45:00', extra:'+2:13' }
  FT.clockInfo = function (m, now) {
    var len = m.rules.periodLength * 60;
    var cur = m.cur || 0;
    var e = m.status === 'planned' ? 0 : FT.periodDur(m, cur, now);
    var mainSec = cur * len + Math.min(e, len);
    var extra = Math.max(0, e - len);
    function mmss(s) {
      s = Math.floor(s);
      var mm = Math.floor(s / 60), ss = s % 60;
      return (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
    }
    return { main: mmss(mainSec), extra: extra > 0 ? '+' + Math.floor(extra / 60) + ':' + (('0' + Math.floor(extra % 60)).slice(-2)) : '' };
  };

  // Position „jetzt“ für neue Ereignisse
  FT.nowPos = function (m, now) {
    var cur = m.cur || 0;
    return { period: cur, sec: m.status === 'planned' ? 0 : Math.floor(FT.periodDur(m, cur, now)) };
  };

  /* ---------- Ereignisse ---------- */
  FT.chron = function (m) {
    return (m.events || []).slice().sort(function (a, b) {
      return (a.period - b.period) || (a.sec - b.sec) || ((a.seq || 0) - (b.seq || 0));
    });
  };

  FT.score = function (m) {
    var own = 0, opp = 0;
    (m.events || []).forEach(function (e) {
      if (e.type === 'goal') { if (e.side === 'own') own++; else opp++; }
    });
    return { own: own, opp: opp };
  };

  FT.result = function (m) {
    var s = FT.score(m);
    return s.own > s.opp ? 'W' : s.own === s.opp ? 'D' : 'L';
  };

  // Wer steht zu einem Zeitpunkt auf dem Platz? excludeId: Ereignis ignorieren (beim Bearbeiten)
  FT.fieldState = function (m, period, sec, excludeId) {
    var field = new Set(m.lineup || []);
    var out = new Set(), sentOff = new Set(), subs = 0;
    FT.chron(m).forEach(function (e) {
      if (e.id === excludeId) return;
      if (e.period > period || (e.period === period && e.sec > sec)) return;
      if (e.type === 'sub' && e.side === 'own') {
        subs++;
        if (e.outId) { field.delete(e.outId); out.add(e.outId); }
        if (e.inId) field.add(e.inId);
      } else if (e.type === 'card' && e.side === 'own' && e.player && (e.kind === 'red' || e.kind === 'yellowred')) {
        field.delete(e.player); sentOff.add(e.player);
      }
    });
    return { field: field, out: out, sentOff: sentOff, subs: subs };
  };

  // Spielerstatistik für ein Spiel
  FT.matchPlayerStats = function (m, now) {
    var total = FT.totalDur(m, now);
    var S = {}, open = {};
    function get(id) {
      return S[id] || (S[id] = { id: id, started: false, played: false, minutes: 0, secs: 0, goals: 0, pens: 0,
        assists: 0, yellow: 0, yr: 0, red: 0, ownGoals: 0, subIn: 0, subOut: 0 });
    }
    function close(id, t) {
      if (open[id] != null) { get(id).secs += Math.max(0, t - open[id]); delete open[id]; }
    }
    (m.lineup || []).forEach(function (id) { var s = get(id); s.started = true; s.played = true; open[id] = 0; });
    FT.chron(m).forEach(function (e) {
      var t = FT.absSec(m, e.period, e.sec, now);
      if (e.type === 'sub' && e.side === 'own') {
        if (e.outId) { get(e.outId).subOut++; close(e.outId, t); }
        if (e.inId) { var si = get(e.inId); si.subIn++; si.played = true; open[e.inId] = t; }
      } else if (e.type === 'goal') {
        if (e.side === 'own' && !e.og && e.scorer) { var g = get(e.scorer); g.goals++; if (e.pen) g.pens++; }
        if (e.side === 'own' && !e.og && e.assist) get(e.assist).assists++;
        if (e.side === 'opp' && e.og && e.scorer) get(e.scorer).ownGoals++;
      } else if (e.type === 'card' && e.side === 'own' && e.player) {
        var c = get(e.player);
        if (e.kind === 'yellow') c.yellow++;
        else if (e.kind === 'red') { c.red++; close(e.player, t); }
        else if (e.kind === 'yellowred') { c.yr++; close(e.player, t); }
      }
    });
    Object.keys(open).forEach(function (id) { close(id, total); });
    Object.keys(S).forEach(function (id) { S[id].minutes = Math.round(S[id].secs / 60); });
    return S;
  };

  // Saisonstatistik (nur beendete Spiele)
  FT.seasonStats = function (season, now) {
    var rows = {};
    (season.players || []).forEach(function (p) {
      rows[p.id] = { id: p.id, name: p.name, number: p.number, position: p.position || '', games: 0, starts: 0, minutes: 0,
        goals: 0, pens: 0, assists: 0, yellow: 0, yr: 0, red: 0, ownGoals: 0 };
    });
    var team = { games: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    (season.matches || []).filter(function (m) { return m.status === 'finished'; }).forEach(function (m) {
      var sc = FT.score(m);
      team.games++; team.gf += sc.own; team.ga += sc.opp;
      var r = FT.result(m); if (r === 'W') team.w++; else if (r === 'D') team.d++; else team.l++;
      var ps = FT.matchPlayerStats(m, now);
      Object.keys(ps).forEach(function (id) {
        var row = rows[id]; if (!row) return;
        var s = ps[id];
        if (s.played) row.games++;
        if (s.started) row.starts++;
        row.minutes += s.minutes; row.goals += s.goals; row.pens += s.pens; row.assists += s.assists;
        row.yellow += s.yellow; row.yr += s.yr; row.red += s.red; row.ownGoals += s.ownGoals;
      });
    });
    return { rows: Object.keys(rows).map(function (k) { return rows[k]; }), team: team };
  };

  /* ---------- Texte ---------- */
  // ctx: { name(id) -> string, team: Teamname, opp: Gegnername }
  FT.eventText = function (e, ctx) {
    var who = function (id) { return id ? ctx.name(id) : null; };
    var on = function (no) { return no ? (ctx.oppLabel ? ctx.oppLabel(no) : 'Nr. ' + no) : null; };
    if (e.type === 'goal') {
      var parts = [], head;
      if (e.side === 'own') {
        if (e.og) head = 'Tor für uns – Eigentor Gegner' + (e.scorerNo ? ' (' + on(e.scorerNo) + ')' : '');
        else head = 'Tor – ' + (who(e.scorer) || 'Torschütze unbekannt');
      } else {
        if (e.og) head = 'Gegentor – Eigentor ' + (who(e.scorer) || 'eigener Spieler');
        else head = 'Gegentor' + (e.scorerNo ? ' – ' + on(e.scorerNo) : '');
      }
      if (e.pen) parts.push('Elfmeter');
      var as = e.side === 'own' ? who(e.assist) : on(e.assistNo);
      if (as && !e.og) parts.push('Vorlage: ' + as);
      return { icon: '⚽', text: head + (parts.length ? ' (' + parts.join(', ') + ')' : ''), cls: e.side };
    }
    if (e.type === 'card') {
      var kinds = { yellow: ['🟨', 'Gelbe Karte'], red: ['🟥', 'Rote Karte'], yellowred: ['🟨🟥', 'Gelb-Rote Karte'], time: ['⏱️', 'Zeitstrafe'] };
      var k = kinds[e.kind] || kinds.yellow;
      var w = e.side === 'own' ? (who(e.player) || 'Spieler unbekannt') : 'Gegner' + (e.playerNo ? ' ' + on(e.playerNo) : '');
      return { icon: k[0], text: k[1] + ' – ' + w + (e.reason ? ' · ' + e.reason : ''), cls: e.side };
    }
    if (e.type === 'sub') {
      if (e.side === 'own') return { icon: '🔁', text: 'Wechsel: ' + (who(e.inId) || '?') + ' für ' + (who(e.outId) || '?'), cls: 'own' };
      return { icon: '🔁', text: 'Wechsel Gegner: ' + (on(e.inNo) || '?') + ' für ' + (on(e.outNo) || '?'), cls: 'opp' };
    }
    return { icon: '📝', text: e.text || 'Notiz', cls: '' };
  };

  // Spielverlauf inkl. Anstoß/Pfiff-Markierungen, chronologisch
  FT.timeline = function (m, ctx, now) {
    var list = [];
    (m.periods || []).forEach(function (p, i) {
      if (!p || !p.startTs) return;
      list.push({ kind: 'marker', period: i, sec: -1, order: 0,
        label: '', icon: '🏁', text: i === 0 ? 'Anstoß' : 'Anpfiff ' + FT.periodLabel(m.rules, i) });
      if (p.endTs) {
        var d = FT.periodDur(m, i, now);
        list.push({ kind: 'marker', period: i, sec: d + 0.5, order: 2,
          label: FT.minuteLabel(m.rules, i, Math.max(0, d - 1)), icon: '⏸️',
          text: (i === m.rules.periods - 1 || (m.status === 'finished' && i === m.cur)) ? 'Abpfiff' : (m.rules.periods === 2 ? 'Halbzeitpfiff' : 'Ende ' + FT.periodLabel(m.rules, i)) });
      }
    });
    (m.events || []).forEach(function (e) {
      var t = FT.eventText(e, ctx);
      list.push({ kind: 'event', id: e.id, period: e.period, sec: e.sec, order: 1, seq: e.seq || 0,
        label: FT.minuteLabel(m.rules, e.period, e.sec), icon: t.icon, text: t.text, cls: t.cls, ev: e });
    });
    list.sort(function (a, b) {
      return (a.period - b.period) || (a.sec - b.sec) || (a.order - b.order) || ((a.seq || 0) - (b.seq || 0));
    });
    return list;
  };

  /* ---------- Datum ---------- */
  var WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  FT.parseDate = function (iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  FT.fmtDE = function (iso, withWeekday) {
    var d = FT.parseDate(iso); if (!d) return iso || '';
    var s = ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear();
    return withWeekday ? WD[d.getDay()] + ' ' + s : s;
  };
  FT.todayISO = function () {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  };

  /* ---------- CSV ---------- */
  FT.csv = function (rows) {
    function esc(v) {
      if (v == null) return '';
      var s = String(v);
      if (typeof v === 'string' && /^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s;
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    return '﻿' + rows.map(function (r) { return r.map(esc).join(';'); }).join('\r\n');
  };

  /* ---------- Import: Kalender (.ics) und CSV ---------- */
  function icsUnescape(s) {
    return s.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
  }
  function pad2(n) { return ('0' + n).slice(-2); }
  function parseIcsDate(v) {
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec((v || '').trim());
    if (!m) return null;
    if (m[7]) {
      var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
      return { date: d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()), time: pad2(d.getHours()) + ':' + pad2(d.getMinutes()) };
    }
    return { date: m[1] + '-' + m[2] + '-' + m[3], time: m[4] ? m[4] + ':' + m[5] : '' };
  }

  FT.guessOpponent = function (summary, ownName) {
    var s = (summary || '').replace(/^\s*(spiel|match|punktspiel|freundschaftsspiel)\s*:\s*/i, '').trim();
    var parts = s.split(/\s+(?:-|–|—|:|vs\.?|gegen)\s+/i);
    if (parts.length < 2) return { opponent: s, home: null };
    var norm = function (x) { return x.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim(); };
    var own = norm(ownName || ''), a = norm(parts[0]), b = norm(parts[1]);
    var isOwn = function (x) { return !!own && !!x && (x.indexOf(own) >= 0 || own.indexOf(x) >= 0); };
    if (isOwn(a) && !isOwn(b)) return { opponent: parts[1].trim(), home: true };
    if (isOwn(b) && !isOwn(a)) return { opponent: parts[0].trim(), home: false };
    return { opponent: s, home: null };
  };

  FT.parseICS = function (text, ownName) {
    var lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    var evs = [], cur = null;
    lines.forEach(function (line) {
      if (line === 'BEGIN:VEVENT') cur = {};
      else if (line === 'END:VEVENT') { if (cur) evs.push(cur); cur = null; }
      else if (cur) {
        var i = line.indexOf(':'); if (i < 0) return;
        var left = line.slice(0, i), name = left.split(';')[0].toUpperCase();
        cur[name] = icsUnescape(line.slice(i + 1));
      }
    });
    var out = [];
    evs.forEach(function (e) {
      var dt = parseIcsDate(e.DTSTART); if (!dt) return;
      var g = FT.guessOpponent(e.SUMMARY || '', ownName);
      out.push({ date: dt.date, time: dt.time, opponent: g.opponent, home: g.home, location: e.LOCATION || '', summary: e.SUMMARY || '' });
    });
    return out;
  };

  FT.parseFixturesCSV = function (text) {
    var lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (!lines.length) return [];
    var delim = lines[0].split(';').length >= lines[0].split(',').length ? ';' : ',';
    var out = [];
    lines.forEach(function (l) {
      var c = l.split(delim).map(function (x) { return x.trim().replace(/^"|"$/g, ''); });
      var date = null, d1 = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(c[0] || ''), d2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c[0] || '');
      if (d1) { var y = +d1[3]; if (y < 100) y += 2000; date = y + '-' + pad2(d1[2]) + '-' + pad2(d1[1]); }
      else if (d2) date = c[0];
      if (!date) return; // Kopfzeile oder ungültig
      var time = /^(\d{1,2}):(\d{2})/.exec(c[1] || ''); time = time ? pad2(time[1]) + ':' + time[2] : '';
      var h = (c[3] || '').toLowerCase();
      out.push({ date: date, time: time, opponent: c[2] || '', home: h ? (h[0] === 'h') : true, location: c[4] || '' });
    });
    return out;
  };

  /* ---------- Spielbericht als Text (zum Teilen) ---------- */
  FT.reportText = function (m, team, ctx) {
    var sc = FT.score(m);
    var home = m.home ? team : m.opponent, away = m.home ? m.opponent : team;
    var hs = m.home ? sc.own : sc.opp, as = m.home ? sc.opp : sc.own;
    var L = [];
    L.push(home + ' ' + hs + ':' + as + ' ' + away);
    L.push(FT.fmtDE(m.date, true) + (m.time ? ', ' + m.time + ' Uhr' : '') + (m.competition ? ' · ' + m.competition : ''));
    L.push('');
    var tl = FT.timeline(m, ctx).filter(function (x) { return x.kind === 'event' && x.ev.type !== 'sub'; });
    if (tl.length) { L.push('Spielverlauf:'); tl.forEach(function (x) { L.push(x.label + ' ' + x.icon + ' ' + x.text); }); }
    return L.join('\n');
  };

  root.FT = FT;
  if (typeof module !== 'undefined' && module.exports) module.exports = FT;
})(typeof window !== 'undefined' ? window : globalThis);

/* app.js – Oberfläche, Speicherung, Aktionen */
(function () {
  'use strict';
  var FT = window.FT;
  var KEY = 'spieltag.v1';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function trim(s) { return String(s == null ? '' : s).trim(); }

  /* ================= Daten ================= */
  var memoryOnly = false;
  function seasonDefaultName() {
    var d = new Date(), y = d.getFullYear();
    return d.getMonth() >= 6 ? 'Saison ' + y + '/' + String(y + 1).slice(2) : 'Saison ' + (y - 1) + '/' + String(y).slice(2);
  }
  function defaultDB() {
    return { v: 1, settings: { accent: '#3ddc97', rules: FT.defaultRules(), lastBackup: null }, seasons: [], currentSeason: null };
  }
  function migrate(d) {
    var base = defaultDB();
    d = d && typeof d === 'object' ? d : {};
    d.settings = Object.assign(base.settings, d.settings || {});
    d.settings.rules = Object.assign(FT.defaultRules(), d.settings.rules || {});
    d.seasons = Array.isArray(d.seasons) ? d.seasons : [];
    d.seasons.forEach(function (s) {
      s.players = s.players || []; s.matches = s.matches || [];
      s.matches.forEach(function (m) {
        m.rules = Object.assign(FT.defaultRules(), m.rules || {});
        m.periods = m.periods || []; m.events = m.events || []; m.squad = m.squad || []; m.lineup = m.lineup || [];
        m.oppRoster = m.oppRoster || []; m.cur = m.cur || 0; m.seq = m.seq || 0;
      });
    });
    if (!d.currentSeason || !d.seasons.some(function (s) { return s.id === d.currentSeason; })) d.currentSeason = d.seasons.length ? d.seasons[0].id : null;
    return d;
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { memoryOnly = true; }
    if (raw) {
      try { return migrate(JSON.parse(raw)); }
      catch (e) { try { localStorage.setItem(KEY + '.broken', raw); } catch (_) {} }
    }
    return defaultDB();
  }
  var db = load();
  var warnedSave = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) {
      memoryOnly = true;
      if (!warnedSave) { warnedSave = true; toast('⚠️ Speichern nicht möglich – bitte sofort ein Backup erstellen (Mehr → Daten).'); }
    }
  }

  /* ================= Zustand ================= */
  var ui = { tab: 'games', matchId: null, mode: 'main', modal: null, sort: { key: 'minutes', dir: -1 }, form: { team: '', season: seasonDefaultName() } };

  function S() { return db.seasons.find(function (s) { return s.id === db.currentSeason; }) || db.seasons[0] || null; }
  function curMatch() { var s = S(); return s && ui.matchId ? s.matches.find(function (m) { return m.id === ui.matchId; }) || null : null; }
  function byNum(a, b) {
    var x = parseInt(a.number, 10), y = parseInt(b.number, 10);
    if (isNaN(x) && isNaN(y)) return (a.name || '').localeCompare(b.name || '', 'de');
    if (isNaN(x)) return 1; if (isNaN(y)) return -1;
    return x - y || (a.name || '').localeCompare(b.name || '', 'de');
  }
  function activePlayers(s) { return s.players.filter(function (p) { return !p.inactive; }).sort(byNum); }
  function pById(s, id) { return s.players.find(function (p) { return p.id === id; }); }
  function pname(s, id) { var p = pById(s, id); return p ? FT.playerLabel(p) : '?'; }
  function ctxFor(m) {
    var s = S();
    return {
      name: function (id) { return pname(s, id); }, team: s.teamName, opp: m.opponent,
      oppLabel: function (no) {
        var r = (m.oppRoster || []).find(function (x) { return String(x.no) === String(no); });
        return 'Nr. ' + no + (r && r.name ? ' ' + r.name : '');
      }
    };
  }
  function commit() { save(); render(); }

  /* ================= Helfer ================= */
  var toastT;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }
  function applyTheme() {
    var c = /^#[0-9a-f]{6}$/i.test(db.settings.accent) ? db.settings.accent : '#3ddc97';
    var r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    var lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255, st = document.documentElement.style;
    st.setProperty('--accent', c); st.setProperty('--on-accent', lum > 0.6 ? '#0d1117' : '#ffffff');
    st.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',.16)');
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain' }), url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1500);
  }
  function slug(s) { return String(s || 'spiel').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '') || 'spiel'; }
  function sortMatches(list) { return list.slice().sort(function (a, b) { var x = a.date + (a.time || ''), y = b.date + (b.time || ''); return x < y ? -1 : x > y ? 1 : 0; }); }
  function matchTitle(m, s) { return m.home ? esc(s.teamName) + ' – ' + esc(m.opponent || 'Gegner') : esc(m.opponent || 'Gegner') + ' – ' + esc(s.teamName); }
  function resultStr(m) { var sc = FT.score(m); return m.home ? sc.own + ':' + sc.opp : sc.opp + ':' + sc.own; }
  function btn(label, act, cls, attrs) { return '<button class="btn ' + (cls || '') + '" data-a="' + act + '" ' + (attrs || '') + '>' + label + '</button>'; }
  function dataAttrs(o) { return Object.keys(o).map(function (k) { return 'data-' + k + '="' + esc(o[k]) + '"'; }).join(' '); }
  function parseMinute(m, txt) {
    var len = m.rules.periodLength, P = m.rules.periods;
    var mm = /^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?$/.exec(String(txt || '').trim().replace(/['’′]/g, ''));
    if (!mm) return null;
    var A = +mm[1], B = mm[2] != null ? +mm[2] : 0; if (A < 1) return null;
    var period = Math.min(P - 1, Math.floor((A - 1) / len));
    var mip = Math.max(1, A - period * len + B);
    return { period: period, sec: (mip - 1) * 60 };
  }
  function minTxt(m, pos) { return FT.minuteLabel(m.rules, pos.period, pos.sec).replace("'", ''); }
  function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

  /* ================= Rendering: Hauptbereich ================= */
  function render() {
    applyTheme();
    var s = S(), app = $('#app');
    if (!s) { app.innerHTML = welcomeView(); $('#nav').innerHTML = ''; renderModal(); return; }
    var m = curMatch();
    if (ui.matchId && !m) ui.matchId = null;
    document.body.classList.toggle('nonav', !!m);
    if (m) {
      $('#nav').innerHTML = '';
      if (ui.mode === 'setup') app.innerHTML = setupView(m, s);
      else if (m.status === 'finished') app.innerHTML = reportView(m, s);
      else app.innerHTML = liveView(m, s);
      wake(m.status === 'live' && ui.mode === 'main');
    } else {
      app.innerHTML = ui.tab === 'squad' ? squadView(s) : ui.tab === 'stats' ? statsView(s) : ui.tab === 'settings' ? settingsView(s) : gamesView(s);
      $('#nav').innerHTML = '<div class="inner">' + [['games', '📅', 'Spiele'], ['squad', '👥', 'Kader'], ['stats', '📊', 'Statistik'], ['settings', '⚙️', 'Mehr']]
        .map(function (t) { return '<button class="' + (ui.tab === t[0] ? 'on' : '') + '" data-a="tab" data-tab="' + t[0] + '"><span>' + t[1] + '</span>' + t[2] + '</button>'; }).join('') + '</div>';
      wake(false);
    }
    renderModal();
  }

  function welcomeView() {
    return '<div class="hero"><div class="ball">⚽</div><h1>Spieltag</h1><p class="muted">Dein Spiel-Tracker für den Spielfeldrand.<br>Alles bleibt auf diesem Gerät und funktioniert offline.</p></div>' +
      '<div class="card"><label class="f">Name deiner Mannschaft</label><input class="in" data-fm="team" placeholder="z. B. SG Musterstadt U15" value="' + esc(ui.form.team) + '">' +
      '<label class="f">Saison</label><input class="in" data-fm="season" value="' + esc(ui.form.season) + '">' +
      '<div class="gap">' + btn('Los geht’s', 'createFirstSeason', 'primary block big') + '</div></div>' +
      installHint();
  }
  function installHint() {
    if (isStandalone()) return '';
    var txt = isIOS() ? 'Zum Installieren: in Safari auf <b>Teilen</b> tippen und <b>„Zum Home-Bildschirm“</b> wählen.'
      : 'Zum Installieren: im Browser-Menü <b>„App installieren“</b> bzw. <b>„Zum Startbildschirm hinzufügen“</b> wählen.';
    return '<div class="card"><h2>Als App installieren</h2><p class="small muted" style="margin:0">' + txt + '</p>' +
      (deferredPrompt ? '<div class="gap">' + btn('Jetzt installieren', 'install', 'sm') + '</div>' : '') + '</div>';
  }

  /* ---------- Spiele ---------- */
  function matchCard(m, s) {
    var meta = FT.fmtDE(m.date, true) + (m.time ? ' · ' + m.time + ' Uhr' : '') + ' · ' + (m.home ? 'Heim' : 'Auswärts') + (m.competition ? ' · ' + esc(m.competition) : '');
    var badge;
    if (m.status === 'finished') badge = '<div class="badge ' + FT.result(m) + '">' + resultStr(m) + '</div>';
    else if (m.status === 'planned') badge = '<div class="badge muted">–</div>';
    else badge = '<div class="badge live">' + resultStr(m) + '</div>';
    return '<button class="match" data-a="openMatch" data-id="' + m.id + '"><div class="info"><div class="t">' + matchTitle(m, s) + '</div><div class="m">' + meta + '</div></div>' + badge + '</button>';
  }
  function gamesView(s) {
    var ms = sortMatches(s.matches);
    var live = ms.filter(function (m) { return m.status === 'live' || m.status === 'break'; });
    var plan = ms.filter(function (m) { return m.status === 'planned'; });
    var done = ms.filter(function (m) { return m.status === 'finished'; }).reverse();
    var h = '<div class="hdr"><h1>' + esc(s.teamName) + '<span class="sub">' + esc(s.name) + '</span></h1>' +
      '<label class="icon-btn" title="Spielplan importieren" for="fx-file">📥</label><input type="file" id="fx-file" data-file="fixtures" accept=".ics,.csv,text/calendar,text/csv,.txt">' +
      '<button class="icon-btn" data-a="newMatch" title="Neues Spiel">＋</button></div>';
    var finished = done.length, lb = db.settings.lastBackup;
    if (finished && (!lb || Date.now() - lb > 14 * 864e5)) {
      h += '<div class="note">💾 ' + (lb ? 'Letztes Backup vor ' + Math.floor((Date.now() - lb) / 864e5) + ' Tagen.' : 'Noch kein Backup erstellt.') + ' <button class="btn sm" style="margin-left:6px" data-a="exportBackup">Jetzt sichern</button></div>';
    }
    if (live.length) h += '<div class="sec">Läuft gerade</div>' + live.map(function (m) { return matchCard(m, s); }).join('');
    h += '<div class="sec">Anstehend</div>' + (plan.length ? plan.map(function (m) { return matchCard(m, s); }).join('') :
      '<div class="empty">Noch kein Spiel geplant.<br><br>' + btn('＋ Neues Spiel', 'newMatch', 'primary') + '</div>');
    if (done.length) h += '<div class="sec">Beendet</div>' + done.map(function (m) { return matchCard(m, s); }).join('');
    return h;
  }

  /* ---------- Spiel vorbereiten ---------- */
  function setupView(m, s) {
    var started = m.status !== 'planned';
    var players = activePlayers(s);
    var r = m.rules;
    var h = '<div class="hdr"><button class="icon-btn" data-a="' + (started ? 'closeSetup' : 'back') + '">‹</button><h1>' + (started ? 'Spiel bearbeiten' : 'Spiel vorbereiten') + '</h1></div>';
    h += '<div class="card"><h2>Spiel</h2>' +
      '<label class="f">Gegner</label><input class="in" data-model="m.opponent" value="' + esc(m.opponent) + '" placeholder="Name des Gegners">' +
      '<div class="grid2"><div><label class="f">Datum</label><input class="in" type="date" data-model="m.date" value="' + esc(m.date) + '"></div>' +
      '<div><label class="f">Uhrzeit</label><input class="in" type="time" data-model="m.time" value="' + esc(m.time) + '"></div></div>' +
      '<div class="grid2"><div><label class="f">Heim / Auswärts</label><select class="in" data-model="m.home" data-bool data-re><option value="1"' + (m.home ? ' selected' : '') + '>Heimspiel</option><option value="0"' + (!m.home ? ' selected' : '') + '>Auswärts</option></select></div>' +
      '<div><label class="f">Wettbewerb</label><input class="in" list="comps" data-model="m.competition" value="' + esc(m.competition) + '" placeholder="z. B. Liga"><datalist id="comps"><option>Liga</option><option>Pokal</option><option>Testspiel</option></datalist></div></div></div>';
    h += '<div class="card"><h2>Spielregeln</h2><div class="grid2">' +
      '<div><label class="f">Spielabschnitte</label><select class="in" data-model="m.rules.periods" data-num data-re' + (started ? ' disabled' : '') + '>' +
      [1, 2, 3, 4].map(function (n) { return '<option value="' + n + '"' + (r.periods === n ? ' selected' : '') + '>' + n + (n === 1 ? ' Abschnitt' : n === 2 ? ' Halbzeiten' : n === 3 ? ' Drittel' : ' Viertel') + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="f">Minuten je Abschnitt</label><input class="in" inputmode="numeric" data-model="m.rules.periodLength" data-num value="' + r.periodLength + '"></div>' +
      '<div><label class="f">Spieler auf dem Feld</label><input class="in" inputmode="numeric" data-model="m.rules.fieldPlayers" data-num data-re value="' + r.fieldPlayers + '"></div>' +
      '<div><label class="f">Max. Wechsel (leer = frei)</label><input class="in" inputmode="numeric" data-model="m.rules.maxSubs" data-num data-nullable value="' + (r.maxSubs == null ? '' : r.maxSubs) + '"></div></div>' +
      '<label class="check"><input type="checkbox" data-model="m.rules.reentry" ' + (r.reentry ? 'checked' : '') + '> Wiedereinwechseln erlaubt</label></div>';

    var inL = m.lineup.length, sq = m.squad.length;
    h += '<div class="card"><h2>Kader &amp; Startelf</h2>';
    if (!players.length) {
      h += '<div class="empty">Noch keine Spieler im Kader.<br><br>' + btn('Spieler anlegen', 'goSquad', 'primary') + '</div>';
    } else {
      h += '<div class="row wrap" style="margin-bottom:6px"><span class="grow small muted">Kader: <b>' + sq + '</b> · Startelf: <b style="color:' + (inL === r.fieldPlayers ? 'var(--accent)' : 'var(--warn)') + '">' + inL + '/' + r.fieldPlayers + '</b></span>' +
        '<button class="btn sm" data-a="allSquad">Alle</button><button class="btn sm" data-a="noSquad">Keiner</button></div>';
      h += players.map(function (p) {
        var inSq = m.squad.indexOf(p.id) >= 0, inSt = m.lineup.indexOf(p.id) >= 0;
        return '<div class="pl"><span class="no">' + esc(p.number) + '</span><span class="nm">' + esc(p.name) + (p.position ? ' <span class="muted small">' + esc(p.position) + '</span>' : '') + '</span>' +
          '<button class="tog ' + (inSq ? 'on' : '') + '" data-a="togSquad" data-id="' + p.id + '">Kader</button>' +
          '<button class="tog ' + (inSt ? 'on' : '') + '" data-a="togStart" data-id="' + p.id + '">Startelf</button></div>';
      }).join('');
    }
    h += '</div>';

    h += '<div class="card"><h2>Gegner – Trikotnummern</h2><p class="small muted" style="margin:0 0 8px">Optional. Nur die Nummer ist nötig, der Name ist freiwillig. Beim Eintragen von Toren, Karten und Wechseln kannst du die Nummern dann antippen.</p>';
    if (m.oppRoster.length) {
      h += '<div class="chips opp">' + m.oppRoster.slice().sort(function (a, b) { return (parseInt(a.no, 10) || 999) - (parseInt(b.no, 10) || 999); }).map(function (o) {
        return '<button class="chip" data-a="delOpp" data-no="' + esc(o.no) + '" title="Entfernen"><b>' + esc(o.no) + '</b>' + esc(o.name || '') + ' ✕</button>';
      }).join('') + '</div>';
    }
    h += '<div class="row gap"><input class="in" id="oppNo" inputmode="numeric" placeholder="Nr." style="width:80px"><input class="in grow" id="oppName" placeholder="Name (optional)">' + btn('＋', 'addOpp', 'sm') + '</div></div>';

    h += '<div class="gap">' + (started ? btn('Fertig', 'closeSetup', 'primary block big') : btn('Zum Spiel →', 'toMain', 'primary block big')) + '</div>';
    if (started) h += '<div class="gap">' + btn('Spiel löschen', 'askDelMatch', 'danger block') + '</div>';
    else h += '<div class="gap">' + btn('Spiel löschen', 'askDelMatch', 'danger block') + '</div>';
    return h;
  }

  /* ---------- Live ---------- */
  function scoreboard(m, s) {
    var sc = FT.score(m);
    var L = m.home ? { n: s.teamName, v: sc.own, own: 1 } : { n: m.opponent || 'Gegner', v: sc.opp, own: 0 };
    var R = m.home ? { n: m.opponent || 'Gegner', v: sc.opp, own: 0 } : { n: s.teamName, v: sc.own, own: 1 };
    return '<div class="score"><div class="side ' + (L.own ? 'own' : '') + '"><div class="tn">' + esc(L.n) + '</div></div><div class="num">' + L.v + '<span>:</span>' + R.v + '</div><div class="side ' + (R.own ? 'own' : '') + '"><div class="tn">' + esc(R.n) + '</div></div></div>';
  }
  function timelineHtml(m, s, reverse) {
    var list = FT.timeline(m, ctxFor(m));
    if (reverse) list = list.reverse();
    if (!list.length) return '<div class="empty">Noch keine Ereignisse.</div>';
    return '<ul class="tl">' + list.map(function (x) {
      if (x.kind === 'marker') return '<li class="marker"><span class="mn">' + esc(x.label) + '</span><span class="ic">' + x.icon + '</span><span class="tx">' + esc(x.text) + '</span></li>';
      return '<li class="' + x.cls + '" role="button" tabindex="0" data-a="editEv" data-id="' + x.id + '"><span class="mn">' + esc(x.label) + '</span><span class="ic">' + x.icon + '</span><span class="tx">' + esc(x.text) + '</span></li>';
    }).join('') + '</ul>';
  }
  function liveView(m, s) {
    var ci = FT.clockInfo(m), st = m.status, r = m.rules;
    var lab = st === 'planned' ? 'Vor dem Spiel' : st === 'break' ? 'Pause nach ' + FT.periodLabel(r, m.cur) : FT.periodLabel(r, m.cur);
    var ctl = '';
    if (st === 'planned') ctl = btn('▶ Anstoß', 'startPeriod', 'primary block big');
    else if (st === 'live') {
      var last = m.cur >= r.periods - 1;
      ctl = btn((last ? 'Abpfiff' : r.periods === 2 ? 'Halbzeitpfiff' : 'Ende ' + FT.periodLabel(r, m.cur)), 'askEndPeriod', 'warn block big');
    } else ctl = btn('▶ Anpfiff ' + FT.periodLabel(r, m.cur + 1), 'startPeriod', 'primary block big');
    var h = '<div class="hdr"><button class="icon-btn" data-a="back">‹</button><h1>' + esc(m.opponent || 'Spiel') + '<span class="sub">' + FT.fmtDE(m.date, true) + (m.competition ? ' · ' + esc(m.competition) : '') + '</span></h1><button class="icon-btn" data-a="menu" title="Mehr">⋯</button></div>';
    h += '<div class="card">' + scoreboard(m, s) +
      '<div class="clock"><span class="big" id="clk">' + ci.main + '</span><span class="extra" id="clkx">' + ci.extra + '</span><div class="lab">' + esc(lab) + '</div></div></div>';
    h += ctl;
    h += '<div class="actions"><button class="act goal" data-a="openEv" data-kind="goal" data-side="own"><span>⚽</span>Tor</button>' +
      '<button class="act opp" data-a="openEv" data-kind="goal" data-side="opp"><span>🥅</span>Gegentor</button></div>' +
      '<div class="actions three"><button class="act small" data-a="openEv" data-kind="card" data-side="own"><span>🟨</span>Karte</button>' +
      '<button class="act small" data-a="openEv" data-kind="sub" data-side="own"><span>🔁</span>Wechsel</button>' +
      '<button class="act small" data-a="openEv" data-kind="note" data-side=""><span>📝</span>Notiz</button></div>';
    h += '<div class="card"><h2>Spielverlauf</h2>' + timelineHtml(m, s, true) + '</div>';
    return h;
  }

  /* ---------- Bericht (beendetes Spiel) ---------- */
  function matchStatsTable(m, s) {
    var st = FT.matchPlayerStats(m);
    var rows = Object.keys(st).map(function (id) { return st[id]; }).filter(function (x) { return x.played || x.goals || x.assists || x.yellow || x.red || x.yr; });
    var order = {}; (m.lineup || []).forEach(function (id, i) { order[id] = i; });
    rows.sort(function (a, b) { var pa = pById(s, a.id) || {}, pb = pById(s, b.id) || {}; return (b.started - a.started) || byNum(pa, pb); });
    if (!rows.length) return '<div class="empty">Keine Spielerdaten – Startelf eintragen.</div>';
    return '<div class="tw"><table class="st"><thead><tr><th>Spieler</th><th>Min</th><th>⚽</th><th>🅰️</th><th>🟨</th><th>🟥</th></tr></thead><tbody>' +
      rows.map(function (x) {
        var p = pById(s, x.id);
        return '<tr><td>' + (p && p.number !== '' ? '<span class="muted">' + esc(p.number) + '</span> ' : '') + esc(pname(s, x.id)) + (x.started ? '' : ' <span class="muted small">(eingew.)</span>') + '</td><td>' + x.minutes + '</td><td>' + (x.goals || '') + '</td><td>' + (x.assists || '') + '</td><td>' + ((x.yellow + x.yr) || '') + '</td><td>' + ((x.red + x.yr) || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function reportView(m, s) {
    var r = FT.result(m), word = r === 'W' ? 'Sieg' : r === 'D' ? 'Unentschieden' : 'Niederlage';
    var h = '<div class="hdr"><button class="icon-btn" data-a="back">‹</button><h1>' + esc(m.opponent || 'Spiel') + '<span class="sub">' + FT.fmtDE(m.date, true) + (m.time ? ' · ' + m.time : '') + (m.competition ? ' · ' + esc(m.competition) : '') + '</span></h1><button class="icon-btn" data-a="menu" title="Mehr">⋯</button></div>';
    h += '<div class="card">' + scoreboard(m, s) + '<div class="center gap"><span class="badge ' + r + '">' + word + '</span></div></div>';
    h += '<div class="row wrap">' + btn('📤 Teilen', 'shareReport', 'grow') + btn('⬇️ CSV', 'exportMatch', 'grow') + btn('＋ Ereignis', 'openEv', 'grow', 'data-kind="goal" data-side="own" data-manual="1"') + '</div>';
    h += '<div class="card"><h2>Spielverlauf</h2>' + timelineHtml(m, s, false) + '</div>';
    h += '<div class="card"><h2>Einsatzzeiten &amp; Statistik</h2>' + matchStatsTable(m, s) + '</div>';
    return h;
  }

  /* ---------- Kader ---------- */
  function squadView(s) {
    var pl = activePlayers(s);
    var h = '<div class="hdr"><h1>Kader<span class="sub">' + esc(s.teamName) + ' · ' + esc(s.name) + '</span></h1><button class="icon-btn" data-a="editPlayer" data-id="" title="Spieler anlegen">＋</button></div>';
    if (!pl.length) return h + '<div class="empty">Noch keine Spieler.<br><br>' + btn('＋ Spieler anlegen', 'editPlayer', 'primary', 'data-id=""') + '</div>';
    h += '<div class="card">' + pl.map(function (p) {
      return '<button class="pl" style="width:100%;text-align:left" data-a="editPlayer" data-id="' + p.id + '"><span class="no">' + esc(p.number) + '</span><span class="nm">' + esc(p.name || '(ohne Namen)') + '</span><span class="muted small">' + esc(p.position || '') + '</span><span class="muted">›</span></button>';
    }).join('') + '</div><p class="small muted center">' + pl.length + ' Spieler · Tippen zum Bearbeiten</p>';
    return h;
  }

  /* ---------- Statistik ---------- */
  var STAT_COLS = [['games', 'Sp'], ['starts', 'St'], ['minutes', 'Min'], ['goals', '⚽'], ['assists', '🅰️'], ['gp', 'Pkt'], ['yellow', '🟨'], ['red', '🟥'], ['ownGoals', 'ET']];
  function statsRows(s) {
    var st = FT.seasonStats(s);
    var rows = st.rows.filter(function (r) { var p = pById(s, r.id); return !(p && p.inactive) || r.games > 0; }).map(function (r) {
      r.gp = r.goals + r.assists; r.yellow = r.yellow + r.yr; r.red = r.red + r.yr; return r;
    });
    var k = ui.sort.key, d = ui.sort.dir;
    rows.sort(function (a, b) { return k === 'name' ? d * (a.name || '').localeCompare(b.name || '', 'de') : (d * ((a[k] || 0) - (b[k] || 0))) || byNum(a, b); });
    return { rows: rows, team: st.team };
  }
  function statsView(s) {
    var d = statsRows(s), t = d.team;
    var h = '<div class="hdr"><h1>Statistik<span class="sub">' + esc(s.name) + '</span></h1><button class="icon-btn" data-a="exportSeason" title="Export als CSV">⬇️</button></div>';
    h += '<div class="card"><div class="kpis"><div><b>' + t.games + '</b><span>Spiele</span></div><div><b>' + t.w + '-' + t.d + '-' + t.l + '</b><span>S-U-N</span></div><div><b>' + t.gf + ':' + t.ga + '</b><span>Tore</span></div><div><b>' + (t.gf - t.ga > 0 ? '+' : '') + (t.gf - t.ga) + '</b><span>Differenz</span></div></div></div>';
    if (!d.rows.length) return h + '<div class="empty">Noch keine Spieler im Kader.</div>';
    h += '<div class="card"><div class="tw"><table class="st"><thead><tr><th class="' + (ui.sort.key === 'name' ? 'on' : '') + '" data-a="sort" data-k="name">Spieler</th>' +
      STAT_COLS.map(function (c) { return '<th class="' + (ui.sort.key === c[0] ? 'on' : '') + '" data-a="sort" data-k="' + c[0] + '">' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      d.rows.map(function (r) {
        return '<tr><td class="nm"><button data-a="playerStats" data-id="' + r.id + '"><span class="muted">' + esc(r.number) + '</span> ' + esc(r.name || '–') + '</button></td>' +
          STAT_COLS.map(function (c) { return '<td>' + (r[c[0]] || 0) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
    h += '<p class="small muted center">Zählt nur beendete Spiele · Pkt = Tore + Vorlagen · ET = Eigentore<br>Spielername antippen für Details je Spiel.</p>';
    h += '<div class="row wrap">' + btn('⬇️ Spielerstatistik (CSV)', 'exportSeason', 'grow') + btn('⬇️ Spielübersicht (CSV)', 'exportGames', 'grow') + '</div>';
    return h;
  }

  /* ---------- Einstellungen ---------- */
  var SWATCHES = ['#3ddc97', '#4aa3ff', '#ff6b6b', '#ffc857', '#b388ff', '#ff8a65', '#e6e6e6'];
  function settingsView(s) {
    var st = db.settings, r = st.rules;
    var h = '<div class="hdr"><h1>Mehr</h1></div>';
    h += '<div class="card"><h2>Mannschaft &amp; Saison</h2><label class="f">Mannschaft</label><input class="in" data-model="s.teamName" value="' + esc(s.teamName) + '">' +
      '<label class="f">Saison</label><input class="in" data-model="s.name" value="' + esc(s.name) + '">';
    if (db.seasons.length > 1) h += '<label class="f">Saison wechseln</label><select class="in" data-model="db.currentSeason" data-re>' + db.seasons.map(function (x) { return '<option value="' + x.id + '"' + (x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + ' – ' + esc(x.teamName) + '</option>'; }).join('') + '</select>';
    h += '<div class="gap">' + btn('Neue Saison / andere Mannschaft', 'newSeason', 'block') + '</div></div>';

    h += '<div class="card"><h2>Farbe</h2><div class="swatches">' + SWATCHES.map(function (c) {
      return '<button class="sw ' + (st.accent.toLowerCase() === c ? 'on' : '') + '" style="background:' + c + '" data-a="setAccent" data-c="' + c + '" aria-label="Farbe ' + c + '"></button>';
    }).join('') + '<input type="color" value="' + esc(st.accent) + '" data-accent title="Eigene Vereinsfarbe"></div></div>';

    h += '<div class="card"><h2>Standard-Spielregeln (neue Spiele)</h2><div class="grid2">' +
      '<div><label class="f">Abschnitte</label><select class="in" data-model="set.rules.periods" data-num>' + [1, 2, 3, 4].map(function (n) { return '<option value="' + n + '"' + (r.periods === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div>' +
      '<div><label class="f">Minuten je Abschnitt</label><input class="in" inputmode="numeric" data-model="set.rules.periodLength" data-num value="' + r.periodLength + '"></div>' +
      '<div><label class="f">Spieler auf dem Feld</label><input class="in" inputmode="numeric" data-model="set.rules.fieldPlayers" data-num value="' + r.fieldPlayers + '"></div>' +
      '<div><label class="f">Max. Wechsel (leer = frei)</label><input class="in" inputmode="numeric" data-model="set.rules.maxSubs" data-num data-nullable value="' + (r.maxSubs == null ? '' : r.maxSubs) + '"></div></div>' +
      '<label class="check"><input type="checkbox" data-model="set.rules.reentry" ' + (r.reentry ? 'checked' : '') + '> Wiedereinwechseln erlaubt</label>' +
      '<div class="row wrap gap"><button class="btn sm" data-a="presetFree">Frei (Standard)</button><button class="btn sm" data-a="presetStrict">Strenge Regel (5 Wechsel, keine Rückkehr)</button></div>' +
      '<p class="small muted">Gilt für neue Spiele. Pro Spiel änderbar (z. B. Testspiel mit 3 oder 4 Abschnitten).</p></div>';

    var lb = st.lastBackup ? new Date(st.lastBackup).toLocaleString('de-DE') : 'noch nie';
    h += '<div class="card"><h2>Daten &amp; Backup</h2><p class="small muted" style="margin:0 0 10px">Alle Daten liegen nur in diesem Browser auf diesem Gerät. Sichere sie regelmäßig als Datei – vor allem vor einem Handywechsel oder dem Löschen von Browserdaten.</p>' +
      (memoryOnly ? '<div class="note">⚠️ Der Browser erlaubt kein dauerhaftes Speichern (privater Modus?). Daten gehen beim Schließen verloren!</div>' : '') +
      '<div class="row wrap">' + btn('💾 Backup speichern', 'exportBackup', 'primary grow') + '<label class="btn grow" for="bk-file">📂 Backup laden</label><input type="file" id="bk-file" data-file="backup" accept=".json,application/json"></div>' +
      '<p class="small muted">Letztes Backup: ' + lb + '</p><div class="row wrap">' + btn('Alle Daten löschen', 'askWipe', 'danger sm') + '</div></div>';
    h += installHint();
    h += '<p class="small muted center">Spieltag · Version 1.0 · funktioniert offline</p>';
    return h;
  }

  /* ================= Modals ================= */
  function shell(title, body, foot) {
    return '<div class="scrim" data-a="closeModal"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-h"><h3>' + title + '</h3><button class="x" data-a="closeModal" aria-label="Schließen">✕</button></div><div class="sheet-b">' + body + '</div>' + (foot ? '<div class="sheet-f">' + foot + '</div>' : '') + '</div>';
  }
  function chipOpt(label, no, name, f, selected, opp, disabled) {
    return '<button class="chip' + (selected ? ' on' : '') + '" ' + (disabled ? 'disabled ' : '') + 'data-a="' + (opp ? 'pickNo' : 'pick') + '" data-f="' + f + '" data-v="' + esc(opp ? no : label) + '"><b>' + esc(no) + '</b>' + esc(name) + '</button>';
  }
  function playerChips(list, f, sel, disabled) {
    return '<div class="chips">' + list.map(function (p) {
      return '<button class="chip' + (sel === p.id ? ' on' : '') + '" ' + (disabled && disabled.has(p.id) ? 'disabled ' : '') + 'data-a="pick" data-f="' + f + '" data-v="' + p.id + '">' + (p.number !== '' && p.number != null ? '<b>' + esc(p.number) + '</b>' : '') + esc(p.name || '') + '</button>';
    }).join('') + '</div>';
  }
  function oppChips(m, f, sel) {
    var l = (m.oppRoster || []).slice().sort(function (a, b) { return (parseInt(a.no, 10) || 999) - (parseInt(b.no, 10) || 999); });
    if (!l.length) return '';
    return '<div class="chips opp">' + l.map(function (o) {
      return '<button class="chip' + (String(sel) === String(o.no) ? ' on' : '') + '" data-a="pickNo" data-f="' + f + '" data-v="' + esc(o.no) + '"><b>' + esc(o.no) + '</b>' + esc(o.name || '') + '</button>';
    }).join('') + '</div>';
  }
  function noInput(f, d, ph) { return '<input class="in" inputmode="numeric" data-md="' + f + '" value="' + esc(d[f] || '') + '" placeholder="' + ph + '" style="margin-top:6px">'; }
  function modalPos(m, d) {
    var t = trim(d.minute);
    if (t === d.minute0 && d.pos) return d.pos;
    return parseMinute(m, t) || d.pos || { period: m.rules.periods - 1, sec: 1e9 };
  }
  // Eigene Spieler am angegebenen Zeitpunkt: Feld zuerst, dann Rest des Kaders
  function ownGroups(m, s, pos, excludeId) {
    var fs = FT.fieldState(m, pos.period, pos.sec, excludeId);
    var pool = activePlayers(s).filter(function (p) { return !m.squad.length || m.squad.indexOf(p.id) >= 0 || fs.field.has(p.id); });
    return { fs: fs, field: pool.filter(function (p) { return fs.field.has(p.id); }), bench: pool.filter(function (p) { return !fs.field.has(p.id); }) };
  }
  function groupedChips(g, f, sel, labels) {
    var h = '';
    if (g.field.length) h += (g.bench.length ? '<div class="glabel">Auf dem Platz</div>' : '') + playerChips(g.field, f, sel);
    if (g.bench.length) h += '<div class="glabel">' + (g.field.length ? 'Bank / Kader' : 'Kader') + '</div>' + playerChips(g.bench, f, sel);
    return h || '<p class="small muted">Keine Spieler im Kader.</p>';
  }
  function minuteField(m, d) {
    return '<label class="f">Minute</label><input class="in" data-md="minute" value="' + esc(d.minute) + '" placeholder="z. B. 38 oder 45+2" inputmode="text">';
  }
  function sideSeg(d, kinds) {
    return '<div class="seg ' + (d.side === 'opp' ? 'opp' : '') + '"><button class="' + (d.side === 'own' ? 'on' : '') + '" data-a="setd" data-f="side" data-v="own">Wir</button><button class="' + (d.side === 'opp' ? 'on' : '') + '" data-a="setd" data-f="side" data-v="opp">Gegner</button></div>';
  }

  function goalBody(m, s, d, md) {
    var pos = modalPos(m, d), h = '';
    h += '<div class="seg ' + (d.side === 'opp' ? 'opp' : '') + '"><button class="' + (d.side === 'own' ? 'on' : '') + '" data-a="setd" data-f="side" data-v="own">⚽ Tor</button><button class="' + (d.side === 'opp' ? 'on' : '') + '" data-a="setd" data-f="side" data-v="opp">🥅 Gegentor</button></div>';
    if (d.side === 'own' && !d.og) {
      var g = ownGroups(m, s, pos, md.editId);
      h += '<div class="glabel">Torschütze (optional)</div>' + groupedChips(g, 'scorer', d.scorer);
      var gA = { field: g.field.filter(function (p) { return p.id !== d.scorer; }), bench: g.bench.filter(function (p) { return p.id !== d.scorer; }) };
      h += '<div class="glabel">Vorlage (optional)</div>' + groupedChips(gA, 'assist', d.assist);
    } else if (d.side === 'own' && d.og) {
      h += '<div class="glabel">Eigentor von Gegner Nr. (optional)</div>' + oppChips(m, 'scorerNo', d.scorerNo) + noInput('scorerNo', d, 'Trikotnummer');
    } else if (d.side === 'opp' && !d.og) {
      h += '<div class="glabel">Torschütze Gegner – Nr. (optional)</div>' + oppChips(m, 'scorerNo', d.scorerNo) + noInput('scorerNo', d, 'Trikotnummer');
      h += '<div class="glabel">Vorlage Gegner – Nr. (optional)</div>' + noInput('assistNo', d, 'Trikotnummer');
    } else {
      var g2 = ownGroups(m, s, pos, md.editId);
      h += '<div class="glabel">Eigentor von (optional)</div>' + groupedChips(g2, 'scorer', d.scorer);
    }
    h += '<div class="row wrap gap"><label class="check"><input type="checkbox" data-md="pen" ' + (d.pen ? 'checked' : '') + '> Elfmeter</label><label class="check"><input type="checkbox" data-md="og" data-re ' + (d.og ? 'checked' : '') + '> Eigentor</label></div>';
    return h + minuteField(m, d);
  }
  function cardBody(m, s, d, md) {
    var pos = modalPos(m, d), h = sideSeg(d);
    h += '<div class="seg gap">' + [['yellow', '🟨 Gelb'], ['yellowred', 'Gelb-Rot'], ['red', '🟥 Rot'], ['time', '⏱ Zeit']].map(function (k) { return '<button class="' + (d.kind === k[0] ? 'on' : '') + '" data-a="setd" data-f="kind" data-v="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>';
    if (d.side === 'own') h += '<div class="glabel">Spieler (optional)</div>' + groupedChips(ownGroups(m, s, pos, md.editId), 'player', d.player);
    else h += '<div class="glabel">Gegner Nr. (optional)</div>' + oppChips(m, 'playerNo', d.playerNo) + noInput('playerNo', d, 'Trikotnummer');
    h += '<label class="f">Grund / Notiz (optional)</label><input class="in" data-md="reason" value="' + esc(d.reason || '') + '" placeholder="z. B. Foulspiel">';
    return h + minuteField(m, d);
  }
  function subBody(m, s, d, md) {
    var pos = modalPos(m, d), h = sideSeg(d);
    if (d.side === 'own') {
      var fs = FT.fieldState(m, pos.period, pos.sec, md.editId), pool = activePlayers(s).filter(function (p) { return !m.squad.length || m.squad.indexOf(p.id) >= 0 || fs.field.has(p.id); });
      var field = pool.filter(function (p) { return fs.field.has(p.id); });
      var bench = pool.filter(function (p) { return !fs.field.has(p.id) && !fs.sentOff.has(p.id); });
      var blocked = new Set(); if (!m.rules.reentry) bench.forEach(function (p) { if (fs.out.has(p.id)) blocked.add(p.id); });
      var used = m.events.filter(function (e) { return e.type === 'sub' && e.side === 'own' && e.id !== md.editId; }).length;
      if (m.rules.maxSubs != null) h += '<div class="note ' + (used >= m.rules.maxSubs ? '' : 'info') + '">Wechsel: ' + used + ' von ' + m.rules.maxSubs + ' genutzt' + (used >= m.rules.maxSubs ? ' – Kontingent aufgebraucht!' : '') + '</div>';
      if (!m.rules.reentry && blocked.size) h += '<div class="note info">Ausgewechselte Spieler dürfen hier nicht zurück (grau).</div>';
      h += '<div class="glabel">Raus</div>' + (field.length ? playerChips(field, 'outId', d.outId) : '<p class="small muted">Keine Startelf eingetragen – Spiel bearbeiten, um die Startelf zu wählen.</p>');
      h += '<div class="glabel">Rein</div>' + (bench.length ? playerChips(bench, 'inId', d.inId, blocked) : '<p class="small muted">Keine Spieler auf der Bank.</p>');
    } else {
      h += '<div class="glabel">Raus – Nr. (optional)</div>' + noInput('outNo', d, 'Trikotnummer') + '<div class="glabel">Rein – Nr. (optional)</div>' + noInput('inNo', d, 'Trikotnummer');
    }
    return h + minuteField(m, d);
  }
  function noteBody(m, s, d) { return '<label class="f">Notiz</label><input class="in" data-md="text" value="' + esc(d.text || '') + '" placeholder="z. B. Verletzung #7, Pause wegen Regen">' + minuteField(m, d); }

  function renderModal() {
    var el = $('#modal'), md = ui.modal;
    var sc = $('.sheet-b', el), top = sc ? sc.scrollTop : 0;
    if (!md) { el.innerHTML = ''; document.body.classList.remove('modal-open'); return; }
    var s = S(), m = curMatch(), d = md.d, html = '';
    switch (md.kind) {
      case 'newMatch':
        html = shell('Neues Spiel',
          '<label class="f">Gegner</label><input class="in" data-md="opponent" value="' + esc(d.opponent) + '" placeholder="Name des Gegners">' +
          '<div class="grid2"><div><label class="f">Datum</label><input class="in" type="date" data-md="date" value="' + esc(d.date) + '"></div><div><label class="f">Uhrzeit</label><input class="in" type="time" data-md="time" value="' + esc(d.time) + '"></div></div>' +
          '<label class="f">Heim / Auswärts</label><div class="seg"><button class="' + (d.home ? 'on' : '') + '" data-a="setd" data-f="home" data-v="1">Heim</button><button class="' + (!d.home ? 'on' : '') + '" data-a="setd" data-f="home" data-v="0">Auswärts</button></div>' +
          '<label class="f">Wettbewerb (optional)</label><div class="seg">' + ['Liga', 'Pokal', 'Testspiel'].map(function (c) { return '<button class="' + (d.competition === c ? 'on' : '') + '" data-a="setd" data-f="competition" data-v="' + c + '">' + c + '</button>'; }).join('') + '</div>',
          btn('Abbrechen', 'closeModal') + btn('Weiter', 'createMatch', 'primary'));
        break;
      case 'goal': case 'card': case 'sub': case 'note': {
        var titles = { goal: 'Tor eintragen', card: 'Karte', sub: 'Wechsel', note: 'Notiz' };
        var body = md.kind === 'goal' ? goalBody(m, s, d, md) : md.kind === 'card' ? cardBody(m, s, d, md) : md.kind === 'sub' ? subBody(m, s, d, md) : noteBody(m, s, d);
        if (md.manual) body = '<div class="seg" style="margin-bottom:10px">' + [['goal', '⚽ Tor'], ['card', '🟨 Karte'], ['sub', '🔁 Wechsel'], ['note', '📝 Notiz']].map(function (k) { return '<button class="' + (md.kind === k[0] ? 'on' : '') + '" data-a="switchKind" data-kind="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>' + body;
        var overSub = md.kind === 'sub' && d.side === 'own' && m.rules.maxSubs != null && m.events.filter(function (e) { return e.type === 'sub' && e.side === 'own' && e.id !== md.editId; }).length >= m.rules.maxSubs;
        html = shell(md.editId ? 'Ereignis bearbeiten' : titles[md.kind], body,
          (md.editId ? btn('🗑', 'askDelEv', 'danger', 'style="flex:0 0 56px" aria-label="Löschen"') : '') + btn('Abbrechen', 'closeModal') + btn(overSub ? 'Trotzdem eintragen' : 'Speichern', 'saveEv', 'primary'));
        break; }
      case 'player': {
        html = shell(d.id ? 'Spieler bearbeiten' : 'Spieler anlegen',
          '<div class="grid2"><div><label class="f">Nr.</label><input class="in" inputmode="numeric" data-md="number" value="' + esc(d.number) + '"></div><div><label class="f">Position (optional)</label><input class="in" data-md="position" value="' + esc(d.position) + '" placeholder="z. B. IV"></div></div>' +
          '<label class="f">Name</label><input class="in" data-md="name" value="' + esc(d.name) + '" placeholder="Vor- und Nachname">',
          (d.id ? btn('🗑', 'askDelPlayer', 'danger', 'style="flex:0 0 56px"') : '') + btn('Abbrechen', 'closeModal') + btn('Speichern', 'savePlayer', 'primary'));
        break; }
      case 'menu': {
        var items = [];
        if (m.status !== 'finished') {
          items.push(['🛠 Aufstellung / Spiel bearbeiten', 'editSetup']);
          if (m.status === 'live') items.push(['⏱ Uhr korrigieren', 'clockModal']);
          if (m.status === 'live' || m.status === 'break') items.push(['🏁 Spiel jetzt beenden', 'askFinish']);
        } else {
          items.push(['🛠 Aufstellung / Spiel bearbeiten', 'editSetup']); items.push(['⏱ Spielzeiten korrigieren', 'timesModal']); items.push(['↩️ Abpfiff rückgängig (Spiel fortsetzen)', 'reopen']);
        }
        items.push(['🗑 Spiel löschen', 'askDelMatch']);
        html = shell('Spiel', items.map(function (i) { return '<button class="btn block" style="margin-bottom:8px;justify-content:flex-start" data-a="' + i[1] + '">' + i[0] + '</button>'; }).join(''));
        break; }
      case 'clock': {
        var ci = FT.clockInfo(m);
        html = shell('Uhr korrigieren', '<p class="muted small">Falls der Anstoß zu spät oder zu früh gedrückt wurde. Die Zeit der bereits eingetragenen Ereignisse bleibt unverändert.</p><div class="center" style="font-size:40px;font-weight:700;font-variant-numeric:tabular-nums">' + ci.main + ' <span style="color:var(--warn);font-size:22px">' + ci.extra + '</span></div>' +
          '<div class="grid2 gap">' + [[-5, '−5 Min'], [-1, '−1 Min'], [1, '+1 Min'], [5, '+5 Min']].map(function (x) { return btn(x[1], 'adjClock', '', 'data-min="' + x[0] + '"'); }).join('') + '</div>', btn('Fertig', 'closeModal', 'primary'));
        break; }
      case 'times': {
        var ph = m.periods.map(function (p, i) {
          if (!p || !p.startTs) return '';
          return '<label class="f">' + esc(FT.periodLabel(m.rules, i)) + ' – Dauer in Minuten</label><input class="in" inputmode="decimal" data-md="p' + i + '" value="' + esc(d['p' + i]) + '">';
        }).join('');
        html = shell('Spielzeiten korrigieren', '<p class="muted small">Tatsächliche Dauer je Abschnitt inkl. Nachspielzeit. Einsatzminuten werden daraus berechnet.</p>' + ph, btn('Abbrechen', 'closeModal') + btn('Speichern', 'saveTimes', 'primary'));
        break; }
      case 'confirm':
        html = shell(esc(md.title), '<p>' + esc(md.text) + '</p>', btn('Abbrechen', 'closeModal') + btn(esc(md.yesLabel || 'Ja'), 'confirmYes', md.danger ? 'danger' : 'primary'));
        break;
      case 'playerStats': {
        var p = pById(s, md.id), rows = '';
        s.matches.filter(function (x) { return x.status === 'finished'; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (x) {
          var st = FT.matchPlayerStats(x)[md.id]; if (!st || !st.played) return;
          rows += '<tr><td>' + FT.fmtDE(x.date) + ' ' + esc(x.opponent) + '</td><td>' + resultStr(x) + '</td><td>' + st.minutes + '</td><td>' + (st.goals || '') + '</td><td>' + (st.assists || '') + '</td><td>' + ((st.yellow + st.yr) ? '🟨' + (st.yellow + st.yr) : '') + ((st.red + st.yr) ? '🟥' : '') + '</td></tr>';
        });
        html = shell(esc(p ? (p.number ? '#' + p.number + ' ' : '') + p.name : 'Spieler'), rows ? '<div class="tw"><table class="st"><thead><tr><th>Spiel</th><th>Erg.</th><th>Min</th><th>⚽</th><th>🅰️</th><th>Karten</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="empty">Noch keine Einsätze.</div>', btn('Schließen', 'closeModal', 'primary'));
        break; }
      case 'import': {
        var list = d.rows.map(function (r, i) {
          return '<label class="check" style="align-items:flex-start"><input type="checkbox" data-a="togImp" data-i="' + i + '" ' + (r.sel ? 'checked' : '') + '><span>' + FT.fmtDE(r.date, true) + (r.time ? ' ' + r.time : '') + ' – <b>' + esc(r.opponent || '?') + '</b><span class="muted small"> · ' + (r.home === false ? 'Auswärts' : r.home ? 'Heim' : 'Heim/Ausw. unklar → Heim') + (r.dup ? ' · bereits vorhanden' : '') + '</span></span></label>';
        }).join('');
        html = shell('Spielplan importieren', '<p class="small muted">' + d.rows.length + ' Termine gefunden. Bitte Gegner prüfen – die Namen werden aus dem Titel geraten.</p>' + list, btn('Abbrechen', 'closeModal') + btn('Hinzufügen', 'doImport', 'primary'));
        break; }
      case 'newSeason':
        html = shell('Neue Saison / Mannschaft', '<label class="f">Mannschaft</label><input class="in" data-md="team" value="' + esc(d.team) + '"><label class="f">Saison</label><input class="in" data-md="name" value="' + esc(d.name) + '">' +
          '<label class="check gap"><input type="checkbox" data-md="copy" ' + (d.copy ? 'checked' : '') + '> Spielerkader aus der aktuellen Saison übernehmen</label>', btn('Abbrechen', 'closeModal') + btn('Anlegen', 'doNewSeason', 'primary'));
        break;
    }
    el.innerHTML = html;
    document.body.classList.add('modal-open');
    var sc2 = $('.sheet-b', el); if (sc2 && top) sc2.scrollTop = top;
  }

  /* ================= Aktionen ================= */
  var A = {};
  function confirmDlg(title, text, yes, arg, o) { ui.modal = { kind: 'confirm', title: title, text: text, yes: yes, arg: arg, danger: !o || o.danger !== false, yesLabel: o && o.label }; renderModal(); }
  A.confirmYes = function () { var md = ui.modal; ui.modal = null; if (A[md.yes]) A[md.yes](md.arg); };
  A.closeModal = function () { ui.modal = null; renderModal(); };

  A.tab = function (t) { ui.tab = t.dataset.tab; render(); window.scrollTo(0, 0); };
  A.goSquad = function () { ui.matchId = null; ui.tab = 'squad'; render(); };
  A.install = function () { if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; render(); } };
  A.sort = function (t) { var k = t.dataset.k; ui.sort = ui.sort.key === k ? { key: k, dir: -ui.sort.dir } : { key: k, dir: k === 'name' ? 1 : -1 }; render(); };
  A.setAccent = function (t) { db.settings.accent = t.dataset.c; commit(); };
  A.presetFree = function () { db.settings.rules = Object.assign(db.settings.rules, { maxSubs: null, reentry: true }); commit(); };
  A.presetStrict = function () { db.settings.rules = Object.assign(db.settings.rules, { maxSubs: 5, reentry: false }); commit(); };

  A.createFirstSeason = function () {
    var team = trim(ui.form.team);
    if (!team) { toast('Bitte einen Mannschaftsnamen eingeben.'); return; }
    var s = { id: FT.uid(), name: trim(ui.form.season) || seasonDefaultName(), teamName: team, players: [], matches: [] };
    db.seasons.push(s); db.currentSeason = s.id; ui.tab = 'squad'; persistRequest(); commit();
    toast('Mannschaft angelegt – jetzt Spieler hinzufügen.');
  };
  A.newSeason = function () { var s = S(); ui.modal = { kind: 'newSeason', d: { team: s.teamName, name: seasonDefaultName(), copy: true } }; renderModal(); };
  A.doNewSeason = function () {
    var d = ui.modal.d, old = S(), team = trim(d.team); if (!team) { toast('Bitte Mannschaftsnamen eingeben.'); return; }
    var s = { id: FT.uid(), name: trim(d.name) || seasonDefaultName(), teamName: team, players: [], matches: [] };
    if (d.copy && old) s.players = activePlayers(old).map(function (p) { return { id: FT.uid(), name: p.name, number: p.number, position: p.position || '' }; });
    db.seasons.push(s); db.currentSeason = s.id; ui.modal = null; ui.tab = 'games'; commit();
  };

  /* --- Spiele --- */
  A.newMatch = function () { ui.modal = { kind: 'newMatch', d: { opponent: '', date: FT.todayISO(), time: '', home: true, competition: '' } }; renderModal(); };
  function makeMatch(o) {
    var s = S(), prev = sortMatches(s.matches).filter(function (x) { return x.squad.length; }).pop();
    var act = activePlayers(s).map(function (p) { return p.id; });
    var squad = prev ? prev.squad.filter(function (id) { return act.indexOf(id) >= 0; }) : act;
    return { id: FT.uid(), date: o.date || FT.todayISO(), time: o.time || '', opponent: o.opponent || '', home: o.home !== false, competition: o.competition || '', location: o.location || '',
      rules: Object.assign({}, db.settings.rules), status: 'planned', cur: 0, periods: [], squad: squad, lineup: [], events: [], oppRoster: [], seq: 0 };
  }
  A.createMatch = function () {
    var d = ui.modal.d; if (!trim(d.opponent)) { toast('Bitte den Gegner eintragen.'); return; }
    var m = makeMatch(d); m.opponent = trim(d.opponent); S().matches.push(m);
    ui.modal = null; ui.matchId = m.id; ui.mode = 'setup'; commit(); window.scrollTo(0, 0);
  };
  A.openMatch = function (t) { var m = S().matches.find(function (x) { return x.id === t.dataset.id; }); if (!m) return; ui.matchId = m.id; ui.mode = m.status === 'planned' ? 'setup' : 'main'; render(); window.scrollTo(0, 0); };
  A.back = function () { ui.matchId = null; ui.modal = null; render(); };
  A.toMain = function () {
    var m = curMatch(); if (!trim(m.opponent)) { toast('Bitte den Gegner eintragen.'); return; }
    ui.mode = 'main'; commit(); window.scrollTo(0, 0);
  };
  A.closeSetup = function () { ui.mode = 'main'; ui.modal = null; commit(); };
  A.editSetup = function () { ui.modal = null; ui.mode = 'setup'; render(); window.scrollTo(0, 0); };
  A.menu = function () { ui.modal = { kind: 'menu', d: {} }; renderModal(); };
  A.askDelMatch = function () { confirmDlg('Spiel löschen?', 'Das Spiel inklusive aller Ereignisse wird endgültig gelöscht.', 'delMatch'); };
  A.delMatch = function () { var s = S(); s.matches = s.matches.filter(function (x) { return x.id !== ui.matchId; }); ui.matchId = null; commit(); };
  A.togSquad = function (t) {
    var m = curMatch(), id = t.dataset.id, i = m.squad.indexOf(id);
    if (i >= 0) { m.squad.splice(i, 1); var j = m.lineup.indexOf(id); if (j >= 0) m.lineup.splice(j, 1); } else m.squad.push(id);
    commit();
  };
  A.togStart = function (t) {
    var m = curMatch(), id = t.dataset.id, j = m.lineup.indexOf(id);
    if (j >= 0) m.lineup.splice(j, 1); else { m.lineup.push(id); if (m.squad.indexOf(id) < 0) m.squad.push(id); }
    commit();
  };
  A.allSquad = function () { var m = curMatch(); m.squad = activePlayers(S()).map(function (p) { return p.id; }); commit(); };
  A.noSquad = function () { var m = curMatch(); m.squad = []; m.lineup = []; commit(); };
  A.addOpp = function () {
    var m = curMatch(), no = trim($('#oppNo').value), name = trim($('#oppName').value);
    if (!no) { toast('Bitte eine Trikotnummer eingeben.'); return; }
    var ex = m.oppRoster.find(function (o) { return String(o.no) === no; });
    if (ex) ex.name = name || ex.name; else m.oppRoster.push({ no: no, name: name });
    commit(); setTimeout(function () { var e = $('#oppNo'); if (e) e.focus(); }, 30);
  };
  A.delOpp = function (t) { var m = curMatch(); m.oppRoster = m.oppRoster.filter(function (o) { return String(o.no) !== t.dataset.no; }); commit(); };

  /* --- Spielablauf --- */
  A.startPeriod = function () {
    var m = curMatch(); if (!m) return;
    var i = m.status === 'planned' ? 0 : m.cur + 1; if (i >= m.rules.periods) return;
    m.cur = i; m.periods[i] = { startTs: Date.now(), endTs: null, offsetSec: 0 }; m.status = 'live'; commit();
  };
  A.askEndPeriod = function () {
    var m = curMatch(), last = m.cur >= m.rules.periods - 1;
    confirmDlg(last ? 'Abpfiff?' : (m.rules.periods === 2 ? 'Halbzeitpfiff?' : 'Abschnitt beenden?'), last ? 'Das Spiel wird beendet.' : 'Die Uhr wird angehalten.', 'endPeriod', null, { danger: false, label: last ? 'Abpfiff' : 'Pfiff' });
  };
  A.endPeriod = function () {
    var m = curMatch(); if (!m || m.status !== 'live') return;
    m.periods[m.cur].endTs = Date.now(); m.status = m.cur >= m.rules.periods - 1 ? 'finished' : 'break'; commit(); window.scrollTo(0, 0);
  };
  A.askFinish = function () { ui.modal = null; confirmDlg('Spiel jetzt beenden?', 'Das Spiel wird mit dem aktuellen Stand abgeschlossen.', 'finishNow', null, { danger: false, label: 'Beenden' }); };
  A.finishNow = function () {
    var m = curMatch(); if (!m) return;
    if (m.status === 'live') m.periods[m.cur].endTs = Date.now();
    m.status = 'finished'; commit(); window.scrollTo(0, 0);
  };
  A.reopen = function () {
    var m = curMatch(); if (!m || m.status === 'planned' || !m.periods.length) return;
    var p = m.periods[m.cur], d = FT.periodDur(m, m.cur);
    p.startTs = Date.now(); p.offsetSec = d; p.endTs = null; m.status = 'live'; ui.modal = null; ui.mode = 'main'; commit();
    toast('Spiel läuft weiter – Uhr bei ' + FT.clockInfo(m).main);
  };
  A.clockModal = function () { ui.modal = { kind: 'clock', d: {} }; renderModal(); };
  A.adjClock = function (t) {
    var m = curMatch(), p = m.periods[m.cur]; if (!p) return;
    var add = +t.dataset.min * 60, now = FT.periodDur(m, m.cur);
    if (now + add < 0) add = -now;
    p.offsetSec = (p.offsetSec || 0) + add; save(); renderModal(); tick();
  };
  A.timesModal = function () {
    var m = curMatch(), d = {};
    m.periods.forEach(function (p, i) { if (p && p.startTs) d['p' + i] = String(Math.round(FT.periodDur(m, i) / 6) / 10).replace('.', ','); });
    ui.modal = { kind: 'times', d: d }; renderModal();
  };
  A.saveTimes = function () {
    var m = curMatch(), d = ui.modal.d;
    for (var i = 0; i < m.periods.length; i++) {
      var p = m.periods[i]; if (!p || !p.startTs) continue;
      var v = parseFloat(String(d['p' + i]).replace(',', '.'));
      if (isNaN(v) || v < 0) { toast('Bitte gültige Minuten eingeben.'); return; }
      var raw = ((p.endTs || Date.now()) - p.startTs) / 1000;
      p.offsetSec = v * 60 - raw;
    }
    ui.modal = null; commit();
  };

  /* --- Ereignisse --- */
  function newDraft(kind, side, m) {
    var pos = FT.nowPos(m), t = minTxt(m, pos);
    var d = { side: side || 'own', pos: pos, minute: t, minute0: t, kind: 'yellow', scorer: null, assist: null, scorerNo: '', assistNo: '', pen: false, og: false, player: null, playerNo: '', reason: '', outId: null, inId: null, outNo: '', inNo: '', text: '' };
    return d;
  }
  A.openEv = function (t) {
    var m = curMatch(), kind = t.dataset.kind, manual = !!t.dataset.manual;
    var d = newDraft(kind, t.dataset.side, m);
    if (manual) { d.pos = null; d.minute = ''; d.minute0 = ''; }
    ui.modal = { kind: kind, d: d, editId: null, manual: manual }; renderModal();
  };
  A.switchKind = function (t) { var md = ui.modal; md.kind = t.dataset.kind; if (md.kind === 'note') md.d.side = ''; else if (!md.d.side) md.d.side = 'own'; renderModal(); };
  A.editEv = function (t) {
    var m = curMatch(), e = m.events.find(function (x) { return x.id === t.dataset.id; }); if (!e) return;
    var d = newDraft(e.type, e.side, m), pos = { period: e.period, sec: e.sec }, tx = minTxt(m, pos);
    Object.assign(d, { side: e.side, pos: pos, minute: tx, minute0: tx, kind: e.kind || 'yellow', scorer: e.scorer || null, assist: e.assist || null, scorerNo: e.scorerNo || '', assistNo: e.assistNo || '', pen: !!e.pen, og: !!e.og,
      player: e.player || null, playerNo: e.playerNo || '', reason: e.reason || '', outId: e.outId || null, inId: e.inId || null, outNo: e.outNo || '', inNo: e.inNo || '', text: e.text || '' });
    ui.modal = { kind: e.type, d: d, editId: e.id, manual: false }; renderModal();
  };
  A.setd = function (t) {
    var d = ui.modal.d, f = t.dataset.f, v = t.dataset.v;
    if (f === 'home') d.home = v === '1';
    else { d[f] = v; if (f === 'side') { d.scorer = d.assist = d.player = d.outId = d.inId = null; d.scorerNo = d.assistNo = d.playerNo = d.outNo = d.inNo = ''; d.og = false; } }
    renderModal();
  };
  A.pick = function (t) {
    var d = ui.modal.d, f = t.dataset.f, v = t.dataset.v;
    d[f] = d[f] === v ? null : v;
    if (f === 'scorer' && d.assist === v) d.assist = null;
    renderModal();
  };
  A.pickNo = function (t) { var d = ui.modal.d, f = t.dataset.f, v = t.dataset.v; d[f] = String(d[f]) === v ? '' : v; renderModal(); };
  A.saveEv = function () {
    var md = ui.modal, d = md.d, m = curMatch(), pos, mt = trim(d.minute);
    if (md.kind === 'note' && !trim(d.text)) { toast('Bitte eine Notiz eingeben.'); return; }
    if (md.kind === 'sub' && d.side === 'own' && !d.outId && !d.inId) { toast('Bitte mindestens einen Spieler wählen.'); return; }
    if (mt === d.minute0 && d.pos) pos = d.pos;
    else { pos = parseMinute(m, mt); if (!pos) { toast('Bitte Minute eingeben, z. B. 38 oder 45+2.'); return; } }
    var ev = { type: md.kind, side: md.kind === 'note' ? '' : d.side, period: pos.period, sec: pos.sec };
    if (md.kind === 'goal') {
      ev.pen = !!d.pen; ev.og = !!d.og; ev.scorer = null; ev.assist = null; ev.scorerNo = ''; ev.assistNo = '';
      if (d.side === 'own' && !d.og) { ev.scorer = d.scorer || null; ev.assist = d.assist || null; }
      else if (d.side === 'own') ev.scorerNo = trim(d.scorerNo);
      else if (!d.og) { ev.scorerNo = trim(d.scorerNo); ev.assistNo = trim(d.assistNo); }
      else ev.scorer = d.scorer || null;
    } else if (md.kind === 'card') {
      ev.kind = d.kind; ev.reason = trim(d.reason); ev.player = d.side === 'own' ? d.player || null : null; ev.playerNo = d.side === 'opp' ? trim(d.playerNo) : '';
    } else if (md.kind === 'sub') {
      if (d.side === 'own') { ev.outId = d.outId || null; ev.inId = d.inId || null; } else { ev.outNo = trim(d.outNo); ev.inNo = trim(d.inNo); }
    } else ev.text = trim(d.text);
    if (md.editId) {
      var i = m.events.findIndex(function (x) { return x.id === md.editId; }); ev.id = md.editId; ev.seq = m.events[i].seq; m.events[i] = ev;
    } else { ev.id = FT.uid(); m.seq = (m.seq || 0) + 1; ev.seq = m.seq; m.events.push(ev); }
    ui.modal = null; commit();
    if (md.kind === 'goal' && !md.editId) { var sc = FT.score(m); toast('Tor eingetragen – Stand ' + (m.home ? sc.own + ':' + sc.opp : sc.opp + ':' + sc.own)); }
  };
  A.askDelEv = function () { var id = ui.modal.editId; confirmDlg('Ereignis löschen?', 'Das Ereignis wird aus dem Spielverlauf entfernt.', 'delEv', id); };
  A.delEv = function (id) { var m = curMatch(); m.events = m.events.filter(function (e) { return e.id !== id; }); commit(); };

  /* --- Spieler --- */
  A.editPlayer = function (t) {
    var s = S(), p = t.dataset.id ? pById(s, t.dataset.id) : null;
    ui.modal = { kind: 'player', d: { id: p ? p.id : '', name: p ? p.name : '', number: p ? p.number : '', position: p ? p.position || '' : '' } }; renderModal();
  };
  A.savePlayer = function () {
    var s = S(), d = ui.modal.d, name = trim(d.name), no = trim(d.number);
    if (!name && !no) { toast('Bitte Name oder Nummer eingeben.'); return; }
    if (d.id) { var p = pById(s, d.id); p.name = name; p.number = no; p.position = trim(d.position); }
    else s.players.push({ id: FT.uid(), name: name, number: no, position: trim(d.position) });
    ui.modal = null; commit();
  };
  A.askDelPlayer = function () { var id = ui.modal.d.id; confirmDlg('Spieler entfernen?', 'Bereits eingetragene Spiele und Statistiken bleiben erhalten.', 'delPlayer', id, { label: 'Entfernen' }); };
  A.delPlayer = function (id) {
    var s = S(), used = s.matches.some(function (m) { return m.lineup.indexOf(id) >= 0 || m.squad.indexOf(id) >= 0 || m.events.some(function (e) { return e.scorer === id || e.assist === id || e.player === id || e.outId === id || e.inId === id; }); });
    if (used) pById(s, id).inactive = true; else s.players = s.players.filter(function (p) { return p.id !== id; });
    s.matches.forEach(function (m) { if (m.status === 'planned') { m.squad = m.squad.filter(function (x) { return x !== id; }); m.lineup = m.lineup.filter(function (x) { return x !== id; }); } });
    commit();
  };
  A.playerStats = function (t) { ui.modal = { kind: 'playerStats', id: t.dataset.id, d: {} }; renderModal(); };

  /* --- Export / Backup / Import --- */
  function statsCsvRows(s) {
    var d = statsRows(s);
    var rows = [['Nr.', 'Name', 'Position', 'Spiele', 'Startelf', 'Minuten', 'Tore', 'davon Elfmeter', 'Vorlagen', 'Gelbe Karten', 'Rote Karten', 'Eigentore']];
    d.rows.sort(byNum).forEach(function (r) { rows.push([r.number, r.name, r.position, r.games, r.starts, r.minutes, r.goals, r.pens, r.assists, r.yellow, r.red, r.ownGoals]); });
    return rows;
  }
  A.exportSeason = function () { var s = S(); download('spielerstatistik-' + slug(s.teamName) + '-' + slug(s.name) + '.csv', FT.csv(statsCsvRows(s)), 'text/csv;charset=utf-8'); };
  A.exportGames = function () {
    var s = S(), rows = [['Datum', 'Uhrzeit', 'Gegner', 'Heim/Auswärts', 'Wettbewerb', 'Tore', 'Gegentore', 'Ergebnis', 'Status']];
    sortMatches(s.matches).forEach(function (m) {
      var sc = FT.score(m), fin = m.status === 'finished';
      rows.push([m.date, m.time, m.opponent, m.home ? 'Heim' : 'Auswärts', m.competition, fin ? sc.own : '', fin ? sc.opp : '', fin ? (FT.result(m) === 'W' ? 'Sieg' : FT.result(m) === 'D' ? 'Unentschieden' : 'Niederlage') : '', { planned: 'geplant', live: 'läuft', break: 'Pause', finished: 'beendet' }[m.status]]);
    });
    download('spieluebersicht-' + slug(s.teamName) + '-' + slug(s.name) + '.csv', FT.csv(rows), 'text/csv;charset=utf-8');
  };
  A.exportMatch = function () {
    var s = S(), m = curMatch(), ctx = ctxFor(m), sc = FT.score(m);
    var rows = [[s.teamName + ' vs. ' + m.opponent, FT.fmtDE(m.date), 'Ergebnis ' + resultStr(m)], [], ['Minute', 'Ereignis']];
    FT.timeline(m, ctx).forEach(function (x) { rows.push([x.label, x.text]); });
    rows.push([], ['Nr.', 'Spieler', 'Startelf', 'Minuten', 'Tore', 'Vorlagen', 'Gelb', 'Rot']);
    var st = FT.matchPlayerStats(m);
    Object.keys(st).map(function (id) { return st[id]; }).filter(function (x) { return x.played || x.goals || x.assists; }).sort(function (a, b) { return byNum(pById(s, a.id) || {}, pById(s, b.id) || {}); })
      .forEach(function (x) { var p = pById(s, x.id) || {}; rows.push([p.number, pname(s, x.id), x.started ? 'ja' : 'nein', x.minutes, x.goals, x.assists, x.yellow + x.yr, x.red + x.yr]); });
    download('spiel-' + m.date + '-' + slug(m.opponent) + '.csv', FT.csv(rows), 'text/csv;charset=utf-8');
  };
  A.shareReport = function () {
    var s = S(), m = curMatch(), txt = FT.reportText(m, s.teamName, ctxFor(m));
    if (navigator.share) navigator.share({ text: txt }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast('Spielbericht in die Zwischenablage kopiert.'); }, function () { toast('Kopieren nicht möglich.'); });
  };
  A.exportBackup = function () {
    db.settings.lastBackup = Date.now(); save();
    download('spieltag-backup-' + FT.todayISO() + '.json', JSON.stringify(db, null, 1), 'application/json');
    toast('Backup gespeichert (Downloads-Ordner).'); render();
  };
  A.askWipe = function () { confirmDlg('Alle Daten löschen?', 'Alle Mannschaften, Spieler und Spiele auf diesem Gerät werden endgültig gelöscht. Ein Backup ist empfohlen.', 'wipe', null, { label: 'Alles löschen' }); };
  A.wipe = function () { db = defaultDB(); ui.matchId = null; ui.tab = 'games'; ui.form = { team: '', season: seasonDefaultName() }; commit(); };
  A.togImp = function (t) { ui.modal.d.rows[+t.dataset.i].sel = t.checked; };
  A.doImport = function () {
    var s = S(), n = 0;
    ui.modal.d.rows.forEach(function (r) {
      if (!r.sel) return;
      var m = makeMatch({ date: r.date, time: r.time, opponent: r.opponent, home: r.home !== false, location: r.location }); s.matches.push(m); n++;
    });
    ui.modal = null; commit(); toast(n + ' Spiel(e) hinzugefügt.');
  };
  function handleFile(el) {
    var f = el.files && el.files[0]; if (!f) return;
    var kind = el.dataset.file, rd = new FileReader();
    rd.onload = function () {
      var text = String(rd.result);
      el.value = '';
      if (kind === 'fixtures') {
        var s = S(), rows = /BEGIN:VCALENDAR/i.test(text) ? FT.parseICS(text, s.teamName) : FT.parseFixturesCSV(text);
        if (!rows.length) { toast('Keine Spiele in der Datei gefunden.'); return; }
        rows.forEach(function (r) { r.dup = s.matches.some(function (m) { return m.date === r.date && trim(m.opponent).toLowerCase() === trim(r.opponent).toLowerCase(); }); r.sel = !r.dup; });
        ui.modal = { kind: 'import', d: { rows: rows } }; renderModal();
      } else {
        var obj; try { obj = JSON.parse(text); } catch (e) { obj = null; }
        if (!obj || !Array.isArray(obj.seasons)) { toast('Das ist keine gültige Backup-Datei.'); return; }
        confirmDlg('Backup laden?', 'Alle aktuellen Daten auf diesem Gerät werden durch das Backup ersetzt (' + obj.seasons.length + ' Saison(s)).', 'restore', obj, { label: 'Backup laden' });
      }
    };
    rd.readAsText(f);
  }
  A.restore = function (obj) { db = migrate(obj); ui.matchId = null; ui.tab = 'games'; commit(); toast('Backup geladen.'); };

  /* ================= Events ================= */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-a]'); if (!t || t.disabled) return;
    if (t.tagName === 'INPUT' && t.type === 'checkbox') return; // wird über change behandelt
    var f = A[t.dataset.a]; if (f) f(t, e);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('li[data-a]')) { e.preventDefault(); A[e.target.dataset.a](e.target, e); }
  });
  function bindModel(el) {
    var path = el.dataset.model.split('.'), roots = { m: curMatch(), s: S(), set: db.settings, db: db }, o = roots[path[0]];
    if (!o) return;
    for (var i = 1; i < path.length - 1; i++) o = o[path[i]];
    var k = path[path.length - 1], v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.dataset.bool != null) v = el.value === '1';
    else if (el.dataset.num != null) { if (el.value === '') v = el.dataset.nullable != null ? null : 0; else { v = Number(String(el.value).replace(',', '.')); if (isNaN(v) || v < 0) return; } }
    else v = el.value;
    if (k === 'periodLength' && v < 1) return;
    if (k === 'fieldPlayers' && v < 1) return;
    o[k] = v; save();
  }
  function bindMd(el) {
    var md = ui.modal; if (!md) return;
    md.d[el.dataset.md] = el.type === 'checkbox' ? el.checked : el.value;
  }
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset.model && el.type !== 'checkbox' && el.tagName !== 'SELECT') bindModel(el);
    else if (el.dataset.md && el.type !== 'checkbox') bindMd(el);
    else if (el.dataset.fm) ui.form[el.dataset.fm] = el.value;
    else if (el.dataset.accent != null) { db.settings.accent = el.value; applyTheme(); }
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.dataset.file) return handleFile(el);
    if (el.dataset.a === 'togImp') return A.togImp(el);
    if (el.dataset.model && (el.type === 'checkbox' || el.tagName === 'SELECT')) { bindModel(el); if (el.dataset.re != null) render(); }
    else if (el.dataset.md && el.type === 'checkbox') { bindMd(el); if (el.dataset.re != null) renderModal(); }
    else if (el.dataset.accent != null) { db.settings.accent = el.value; save(); render(); }
  });

  /* ================= Uhr, Wachhalten, PWA ================= */
  function tick() {
    var m = curMatch(); if (!m || ui.mode !== 'main' || m.status === 'finished') return;
    var c = $('#clk'), x = $('#clkx'); if (!c) return;
    var ci = FT.clockInfo(m); c.textContent = ci.main; x.textContent = ci.extra;
  }
  setInterval(tick, 1000);
  var wl = null;
  function wake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wl) { navigator.wakeLock.request('screen').then(function (l) { wl = l; l.addEventListener('release', function () { wl = null; }); }, function () {}); }
      else if (!on && wl) { wl.release(); wl = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { tick(); var m = curMatch(); if (m && m.status === 'live' && ui.mode === 'main') wake(true); }
  });
  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; if (!S() || ui.tab === 'settings') render(); });
  function persistRequest() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  persistRequest();
  // Jede Änderung wird sofort gespeichert. Ändert ein anderer Tab/Fenster die Daten, hier übernehmen
  // (verhindert, dass ein veralteter Tab neuere Daten überschreibt).
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || !e.newValue) return;
    try { db = migrate(JSON.parse(e.newValue)); render(); } catch (err) {}
  });

  // Läuft ein Spiel (App wurde neu gestartet, Handy war aus), direkt dorthin zurückkehren
  (function resumeLive() {
    var s = S(); if (!s) return;
    var live = s.matches.filter(function (m) { return m.status === 'live' || m.status === 'break'; })
      .sort(function (a, b) { return ((b.periods[b.cur] || {}).startTs || 0) - ((a.periods[a.cur] || {}).startTs || 0); })[0];
    if (live) { ui.matchId = live.id; ui.mode = 'main'; }
  })();

  render();
})();

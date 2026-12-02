// Einfache Tests der Spiel-Logik: node tests/logic.test.js
const assert = require('assert');
const FT = require('../logic.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

function mkMatch() {
  const T0 = 1_000_000;
  return {
    id: 'm1', rules: { periods: 2, periodLength: 45, fieldPlayers: 11, maxSubs: null, reentry: true },
    status: 'finished', cur: 1, seq: 0,
    periods: [
      { startTs: T0, endTs: T0 + 47 * 60000, offsetSec: 0 },          // 1. HZ: 47 Min (2 Min Nachspielzeit)
      { startTs: T0 + 62 * 60000, endTs: T0 + 62 * 60000 + 46 * 60000, offsetSec: 0 } // 2. HZ: 46 Min
    ],
    squad: ['a', 'b', 'c', 'd'], lineup: ['a', 'b', 'c'],
    events: []
  };
}
function add(m, e) { m.seq++; e.seq = m.seq; e.id = 'e' + m.seq; m.events.push(e); }

t('Minutenanzeige inkl. Nachspielzeit', () => {
  const r = mkMatch().rules;
  assert.strictEqual(FT.minuteLabel(r, 0, 0), "1'");
  assert.strictEqual(FT.minuteLabel(r, 0, 44 * 60 + 59), "45'");
  assert.strictEqual(FT.minuteLabel(r, 0, 45 * 60), "45+1'");
  assert.strictEqual(FT.minuteLabel(r, 0, 46 * 60 + 10), "45+2'");
  assert.strictEqual(FT.minuteLabel(r, 1, 0), "46'");
  assert.strictEqual(FT.minuteLabel(r, 1, 45 * 60 + 5), "90+1'");
});

t('Uhr läuft aus Zeitstempeln (Gerät aus -> Zeit läuft weiter)', () => {
  const m = mkMatch(); m.status = 'live'; m.cur = 0; m.periods = [{ startTs: 1000, endTs: null, offsetSec: 0 }];
  assert.strictEqual(FT.periodDur(m, 0, 1000 + 20 * 60000), 1200);
  assert.deepStrictEqual(FT.clockInfo(m, 1000 + 20 * 60000), { main: '20:00', extra: '' });
  assert.deepStrictEqual(FT.clockInfo(m, 1000 + (46 * 60 + 13) * 1000), { main: '45:00', extra: '+1:13' });
});

t('2. Halbzeit startet bei 45:00', () => {
  const m = mkMatch(); m.status = 'live'; m.cur = 1; m.periods[1].endTs = null;
  const now = m.periods[1].startTs + 5 * 60000;
  assert.strictEqual(FT.clockInfo(m, now).main, '50:00');
});

t('Spielstand, Ergebnis, Eigentor', () => {
  const m = mkMatch();
  add(m, { type: 'goal', side: 'own', scorer: 'a', period: 0, sec: 600 });
  add(m, { type: 'goal', side: 'opp', scorerNo: '9', period: 0, sec: 1200 });
  add(m, { type: 'goal', side: 'opp', og: true, scorer: 'b', period: 1, sec: 100 });
  assert.deepStrictEqual(FT.score(m), { own: 1, opp: 2 });
  assert.strictEqual(FT.result(m), 'L');
});

t('Einsatzminuten mit Wechsel und roter Karte', () => {
  const m = mkMatch(); // gesamt 47 + 46 = 93 Min
  add(m, { type: 'sub', side: 'own', outId: 'a', inId: 'd', period: 1, sec: 15 * 60 }); // 47 + 15 = 62. Spielminute
  add(m, { type: 'card', side: 'own', kind: 'red', player: 'b', period: 1, sec: 30 * 60 }); // 77
  const s = FT.matchPlayerStats(m);
  assert.strictEqual(s.a.minutes, 62);
  assert.strictEqual(s.d.minutes, 31); // 93 - 62
  assert.strictEqual(s.b.minutes, 77);
  assert.strictEqual(s.c.minutes, 93);
  assert.ok(s.a.started && !s.d.started && s.d.played);
  assert.strictEqual(s.b.red, 1);
});

t('Tore und Vorlagen pro Spieler', () => {
  const m = mkMatch();
  add(m, { type: 'goal', side: 'own', scorer: 'a', assist: 'b', pen: false, period: 0, sec: 100 });
  add(m, { type: 'goal', side: 'own', scorer: 'a', pen: true, period: 0, sec: 900 });
  add(m, { type: 'goal', side: 'own', scorer: null, period: 1, sec: 100 }); // Schütze unbekannt
  const s = FT.matchPlayerStats(m);
  assert.strictEqual(s.a.goals, 2); assert.strictEqual(s.a.pens, 1); assert.strictEqual(s.b.assists, 1);
  assert.deepStrictEqual(FT.score(m), { own: 3, opp: 0 });
});

t('Spielfeld-Zustand: Wiedereinwechseln & Platzverweis', () => {
  const m = mkMatch();
  add(m, { type: 'sub', side: 'own', outId: 'a', inId: 'd', period: 0, sec: 600 });
  add(m, { type: 'card', side: 'own', kind: 'yellowred', player: 'b', period: 0, sec: 900 });
  const fs = FT.fieldState(m, 1, 0);
  assert.ok(fs.field.has('d') && fs.field.has('c') && !fs.field.has('a') && !fs.field.has('b'));
  assert.ok(fs.out.has('a') && fs.sentOff.has('b') && fs.subs === 1);
  const early = FT.fieldState(m, 0, 100);
  assert.ok(early.field.has('a') && early.field.has('b'));
});

t('Saisonstatistik zählt nur beendete Spiele', () => {
  const m1 = mkMatch(); add(m1, { type: 'goal', side: 'own', scorer: 'a', period: 0, sec: 60 });
  const m2 = mkMatch(); m2.status = 'live';
  add(m2, { type: 'goal', side: 'own', scorer: 'a', period: 0, sec: 60 });
  const season = { players: [{ id: 'a', name: 'A', number: '1' }, { id: 'b', name: 'B', number: '2' }], matches: [m1, m2] };
  const st = FT.seasonStats(season);
  const a = st.rows.find(r => r.id === 'a');
  assert.strictEqual(a.goals, 1); assert.strictEqual(a.games, 1); assert.strictEqual(a.minutes, 93);
  assert.deepStrictEqual(st.team, { games: 1, w: 1, d: 0, l: 0, gf: 1, ga: 0 });
});

t('CSV: Semikolon, Anführungszeichen, Formel-Schutz, BOM', () => {
  const c = FT.csv([['a;b', 'x"y', '=1+1', 5]]);
  assert.ok(c.startsWith('﻿'));
  assert.strictEqual(c.slice(1), '"a;b";"x""y";\'=1+1;5');
});

t('ICS-Import inkl. Gegner-Erkennung', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART:20261205T100000', 'SUMMARY:SG Muster - FC Beispiel', 'LOCATION:Sportplatz\\, Leipzig', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261212', 'SUMMARY:FC Beispiel - SG Muster', 'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
  const r = FT.parseICS(ics, 'SG Muster');
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual([r[0].date, r[0].time, r[0].opponent, r[0].home, r[0].location], ['2026-12-05', '10:00', 'FC Beispiel', true, 'Sportplatz, Leipzig']);
  assert.deepStrictEqual([r[1].date, r[1].opponent, r[1].home], ['2026-12-12', 'FC Beispiel', false]);
});

t('Spielplan-CSV-Import', () => {
  const r = FT.parseFixturesCSV('Datum;Uhrzeit;Gegner;Heim/Auswärts;Ort\n05.12.2026;10:00;FC Beispiel;Heim;Platz 1\n12.12.26;9:30;TSV Test;Auswärts;');
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual([r[0].date, r[0].time, r[0].home], ['2026-12-05', '10:00', true]);
  assert.deepStrictEqual([r[1].date, r[1].time, r[1].home], ['2026-12-12', '09:30', false]);
});

t('Zeitleiste enthält Anstoß, Halbzeit- und Abpfiff', () => {
  const m = mkMatch();
  add(m, { type: 'goal', side: 'own', scorer: 'a', period: 0, sec: 60 });
  const ctx = { name: id => id.toUpperCase(), team: 'Wir', opp: 'Die' };
  const tl = FT.timeline(m, ctx);
  const texts = tl.map(x => x.text);
  assert.ok(texts[0] === 'Anstoß' && texts.includes('Halbzeitpfiff') && texts.includes('Abpfiff'));
  assert.ok(texts.indexOf('Tor – A') === 1);
});

t('Vorzeitig beendetes Spiel zeigt Abpfiff statt Halbzeitpfiff', () => {
  const m = mkMatch(); m.cur = 0; m.status = 'finished'; m.periods = [m.periods[0]];
  const texts = FT.timeline(m, { name: x => x, team: 'W', opp: 'D' }).map(x => x.text);
  assert.ok(texts.includes('Abpfiff') && !texts.includes('Halbzeitpfiff'));
});

console.log('\n' + n + ' Tests bestanden');

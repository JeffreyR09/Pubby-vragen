// Gegenereerd uit pubby-app/src/voice/regels.ts met npm run stem:export. Niet met de hand aanpassen.
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/voice/regels.ts
var regels_exports = {};
__export(regels_exports, {
  AWARDS: () => AWARDS,
  FMT: () => FMT,
  FMTINFO: () => FMTINFO,
  KLEUR: () => KLEUR,
  L: () => L,
  TC: () => TC,
  Z: () => Z,
  hash: () => hash,
  key: () => key,
  mcFrom: () => mcFrom,
  norm: () => norm,
  qAnswer: () => qAnswer,
  qRead: () => qRead,
  seeded: () => seeded,
  vasteZinnen: () => vasteZinnen
});
module.exports = __toCommonJS(regels_exports);
var L = "ABCD";
var norm = (s) => String(s).replace(/\s+/g, " ").trim();
function hash(str) {
  let h1 = 3735928559, h2 = 1103547991;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ h1 >>> 16, 2246822507) ^ Math.imul(h2 ^ h2 >>> 13, 3266489909);
  h2 = Math.imul(h2 ^ h2 >>> 16, 2246822507) ^ Math.imul(h1 ^ h1 >>> 13, 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}
var key = (t) => hash(norm(t)).slice(0, 14);
function seeded(a, seed) {
  let s = parseInt(hash(seed).slice(0, 8), 16) || 1;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function mcFrom(it) {
  const o = seeded(it.slice(1), it[0]);
  return { text: it[0], o, ok: o.indexOf(it[1]) };
}
var qRead = (q) => norm(`${q.text} ${q.o.map((o, k) => `${L[k]}: ${o}.`).join(" ")}`);
var qAnswer = (q) => norm(`Het juiste antwoord is ${L[q.ok]}: ${q.o[q.ok]}.`);
var FMT = { music: ["Muziekronde", "Muziek"], who: ["Wie van ons\u2026", "Wie van ons"], emoji: ["Emoji-ronde", "Emoji"], flag: ["Vlaggenronde", "Vlaggen"], buzz: ["Snelste vinger", "Snelste vinger"], wipe: ["Alles of niets", "Alles of niets"], mix: ["Gemengde ronde", "Gemengd"], mc: ["Gemengde ronde", "Gemengd"] };
var FMTINFO = { buzz: "Alleen het snelste team met het goede antwoord krijgt punten: 1000 per vraag. Twijfel niet te lang!", wipe: "E\xE9n fout antwoord en je bent al je punten van deze ronde kwijt. Niet antwoorden mag wel. Durf jij?", emoji: "Raad de film, het spreekwoord of de stad aan de hand van emoji's.", flag: "Herken het land aan de vlag." };
var TC = ["#ff6b6b", "#4d96ff", "#ffd23f", "#2ec4b6", "#c77dff", "#ff9f43", "#ff5fa2", "#9bdc3a"];
var KLEUR = ["rode", "blauwe", "gele", "turquoise", "paarse", "oranje", "roze", "groene"];
var TAL = ["nul", "\xE9\xE9n", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen", "tien"];
var Hoofd = (s) => s[0].toUpperCase() + s.slice(1);
var AWARDS = ["Scherpschutter", "Snelste vinger", "Bluf-kampioen", "Saboteur", "Bijna-winnaar"];
var Z = {
  welkom: "Welkom bij Pubby!",
  welkomEigen: "Welkom allemaal!",
  rondes: (n) => `We spelen ${TAL[n] || n} rondes.`,
  ronde: (n) => `Ronde ${TAL[n] || n}.`,
  titel: (t) => `${t.replace(/…$/, "")}.`,
  joker: "Wie zet de joker in?",
  vraag: (n) => `Vraag ${TAL[n] || n}.`,
  solo: "Let op, dit is een solovraag. Kijk op je telefoon wie er mag antwoorden.",
  tijd: "De tijd loopt!",
  iedereen: "Iedereen had het goed!",
  niemand: "Niemand had het goed!",
  punten1: (k) => `Punten voor het ${KLEUR[k]} team!`,
  puntenN: (n) => `${Hoofd(TAL[n] || String(n))} teams hadden het goed!`,
  pauze: "Even pauze. Haal snel nog wat te drinken, we gaan zo verder.",
  stand: (n) => `Tussenstand na ronde ${TAL[n] || n}.`,
  kop: (k) => `Aan kop staat het ${KLEUR[k]} team!`,
  twee: (k) => `Op de tweede plaats: het ${KLEUR[k]} team.`,
  winnaarIs: "En de winnaar van vanavond is...",
  winnaar: (k) => `Het ${KLEUR[k]} team! Gefeliciteerd!`,
  awards: "Dan de awards van de avond.",
  award: (a, k) => `${a}: het ${KLEUR[k]} team.`,
  bedankt: "Bedankt voor het spelen!",
  test: "Hallo! Ik ben vanavond jullie quizmaster. Zo klink ik."
};
function vasteZinnen(categorieen) {
  const out = [Z.welkom, Z.welkomEigen, Z.joker, Z.solo, Z.tijd, Z.iedereen, Z.niemand, Z.pauze, Z.winnaarIs, Z.awards, Z.bedankt, Z.test];
  for (let n = 2; n <= 6; n++) out.push(Z.rondes(n));
  for (let n = 1; n <= 6; n++) out.push(Z.ronde(n), Z.stand(n));
  for (let n = 1; n <= 10; n++) out.push(Z.vraag(n));
  for (let n = 2; n <= 7; n++) out.push(Z.puntenN(n));
  const titels = /* @__PURE__ */ new Set([...categorieen, ...Object.values(FMT).map((f) => f[0])]);
  titels.forEach((t) => out.push(Z.titel(t)));
  Object.values(FMTINFO).forEach((t) => out.push(t));
  KLEUR.forEach((_, k) => {
    out.push(Z.punten1(k), Z.kop(k), Z.twee(k), Z.winnaar(k));
    AWARDS.forEach((a) => out.push(Z.award(a, k)));
  });
  return [...new Set(out.map(norm))];
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AWARDS,
  FMT,
  FMTINFO,
  KLEUR,
  L,
  TC,
  Z,
  hash,
  key,
  mcFrom,
  norm,
  qAnswer,
  qRead,
  seeded,
  vasteZinnen
});

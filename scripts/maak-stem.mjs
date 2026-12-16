// Pubby: spreekt alle zinnen van de quizmaster in, als mp3-bestandjes die de app gebruikt.
// Werkt stap voor stap: alleen wat nog ontbreekt wordt ingesproken, dus elke run gaat verder waar de vorige stopte.
// Gratis Gemini-sleutel = ongeveer 10 verzoeken per dag. Per verzoek spreken we een groepje zinnen in en knippen dat daarna.
//
// Instellingen (Settings → Secrets and variables → Actions → Variables), allemaal optioneel:
//   STEM_ENGINE  gemini (standaard) of pocket
//   STEM_VOICE   bijvoorbeeld Sadachbia, Puck, Sulafat (Gemini) of alba (Pocket)
//   STEM_MODEL   Gemini-spraakmodel(len), komma-gescheiden
//   STEM_GROEP   zinnen per verzoek (standaard 30)
//   STEM_MAX     maximaal aantal verzoeken per run (standaard 9)
//
// Test zonder sleutel en zonder internet: node scripts/maak-stem.mjs --test

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { schrijfMp3, bijsnijden, duur, KnipFout } from './audio.mjs';
import { geminiGroep, pocketSpreek, LimietBereikt, gekozenModel } from './tts.mjs';

const R = createRequire(import.meta.url)('./stem-regels.cjs');
const TEST = process.argv.includes('--test');
const MAP = 'docs/stem', INDEX = `${MAP}/index.json`;
// Keuze staat in stem-instellingen.json (of in GitHub-variabelen, die gaan voor).
const INST = (() => { try { return JSON.parse(fs.readFileSync('stem-instellingen.json', 'utf8')); } catch { return {}; } })();
const ENGINE = (process.env.STEM_ENGINE || INST.engine || 'gemini').toLowerCase();
const STEM = process.env.STEM_VOICE || INST.stem || '';
if (!STEM && !process.argv.includes('--test')) { console.log('Nog geen stem gekozen (stem-instellingen.json). Eerst de Stem-proef beluisteren en kiezen.'); process.exit(0); }
const GROEP = Number(process.env.STEM_GROEP || 30);
const MAX = Number(process.env.STEM_MAX || 9);
const MAX_MIN = Number(process.env.STEM_MAX_MINUTEN || 300);
const start = Date.now();
const handtekening = ENGINE === 'pocket' ? `pocket:${STEM}` : `gemini:${STEM}`;

// ---------- wat moet er gezegd worden ----------
const lees = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const vast = lees('docs/stem-teksten.json', { teksten: [] }).teksten;
const nu = new Date();
const actueel = (lees('docs/actueel.json', { vragen: [] }).vragen || [])
  .filter(v => new Date(v.houdbaar_tot + 'T23:59:59') > nu)
  .flatMap(v => { const q = R.mcFrom([v.vraag, v.goed, ...v.fout]); return [R.qRead(q), R.qAnswer(q)]; });
// volgorde = voorrang: korte vaste zinnen eerst, dan actueel, dan de rest van de vragenbank
const isVraag = t => / A: .*\. B: /.test(t) || /^Het juiste antwoord is /.test(t);
const gewenst = [...new Set([...vast.filter(t => !isVraag(t)), ...actueel, ...vast.filter(isVraag)].map(R.norm))];

const idx = lees(INDEX, { clips: {} });
idx.clips = idx.clips || {};
fs.mkdirSync(MAP, { recursive: true });
const sleutels = new Map(gewenst.map(t => [R.key(t), t]));

// weg met clips die niet meer nodig zijn (verlopen actuele vragen, gewijzigde vragen)
let weg = 0;
for (const k of Object.keys(idx.clips)) if (!sleutels.has(k)) { fs.rmSync(`${MAP}/${idx.clips[k].f}`, { force: true }); delete idx.clips[k]; weg++; }

const todo = [...sleutels].filter(([k]) => !idx.clips[k] || idx.clips[k].h !== handtekening || !fs.existsSync(`${MAP}/${idx.clips[k].f}`)).map(([k, t]) => ({ k, t }));
console.log(`${gewenst.length} zinnen nodig, ${gewenst.length - todo.length} klaar, ${todo.length} te gaan${weg ? `, ${weg} oude verwijderd` : ''}. Stem: ${handtekening}`);

let verzoeken = 0, gemaakt = 0, mislukt = 0;
function bewaar(item, audio) {
  const f = `${item.k}.mp3`;
  schrijfMp3(audio, `${MAP}/${f}`);
  idx.clips[item.k] = { f, d: Math.round(duur(audio) * 1000), h: handtekening };
}
function schrijfIndex() {
  const klaar = gewenst.filter(t => idx.clips[R.key(t)]?.h === handtekening).length;
  const oud = (() => { try { return JSON.parse(fs.readFileSync(INDEX, 'utf8')); } catch { return {}; } })();
  idx.stem = { engine: ENGINE, stem: STEM, model: ENGINE === 'gemini' ? gekozenModel() : (oud.stem?.model || 'pocket-tts') };
  if (ENGINE === 'gemini' && !gemaakt && oud.stem?.model) idx.stem.model = oud.stem.model;
  idx.voortgang = { klaar, totaal: gewenst.length };
  // stabiele volgorde zodat git-verschillen klein blijven
  idx.clips = Object.fromEntries(Object.entries(idx.clips).sort(([a], [b]) => a.localeCompare(b)));
  // alleen opslaan als er echt iets veranderde (anders geen nieuwe commit en niets nieuws voor de app)
  const zonderDatum = o => JSON.stringify({ ...o, bijgewerkt: undefined });
  idx.bijgewerkt = oud.bijgewerkt;
  if (zonderDatum(idx) !== zonderDatum(oud)) { idx.bijgewerkt = new Date().toISOString().slice(0, 10); fs.writeFileSync(INDEX, JSON.stringify(idx) + '\n'); }
  return klaar;
}

// ---------- inspreken ----------
const rij = [...todo];
let grootte = GROEP; // wordt kleiner als knippen niet lukt, en groeit weer als het goed gaat

if (TEST) {
  // Nep-stem: een toontje per zin, zodat de rest (knippen, mp3, index) getest wordt zonder sleutel.
  const nep = t => ({ rate: 24000, s: Int16Array.from({ length: 2400 + t.length * 1500 }, (_, i) => Math.round(Math.sin(i / 9) * 6000 * (i % 2400 < 2000 ? 1 : 0.3))) });
  todo.slice(0, 12).forEach(it => { bewaar(it, bijsnijden(nep(it.t))); gemaakt++; });
} else if (ENGINE === 'pocket') {
  // eigen stem als bestand in de repo (bijvoorbeeld een m4a van je iPhone): eerst omzetten naar wav
  let stem = STEM;
  if (/\.(m4a|mp3|aac|ogg|wav)$/i.test(STEM) && fs.existsSync(STEM)) {
    const { leesAudioBestand, schrijfWav } = await import('./audio.mjs');
    stem = '/tmp/pubby-stem.wav'; schrijfWav(leesAudioBestand(STEM), stem);
  }
  for (const it of todo) {
    if ((Date.now() - start) / 60000 > MAX_MIN) break;
    try { bewaar(it, bijsnijden(pocketSpreek(it.t, stem))); gemaakt++; }
    catch (e) { console.log('Mislukt:', it.t.slice(0, 60), '→', e.message); mislukt++; if (mislukt > 5 && !gemaakt) break; }
    if (gemaakt % 25 === 0) schrijfIndex();
  }
} else {
  while (rij.length && verzoeken < MAX && (Date.now() - start) / 60000 < MAX_MIN) {
    const g = rij.splice(0, grootte);
    verzoeken++;
    try {
      const { opname, stukken } = await geminiGroep(g.map(x => x.t), STEM);
      stukken.forEach((a, i) => bewaar(g[i], a));
      gemaakt += g.length;
      console.log(`Verzoek ${verzoeken}: ${g.length} zinnen (${duur(opname).toFixed(0)} s geluid)`);
      schrijfIndex();
      if (grootte < GROEP) grootte = Math.min(GROEP, Math.ceil(grootte * 1.5));
    } catch (e) {
      if (e instanceof LimietBereikt) { console.log(e.message); break; }
      if (e instanceof KnipFout) {
        rij.unshift(...g);
        grootte = Math.max(1, Math.ceil(g.length / 2));
        console.log(`Verzoek ${verzoeken}: knippen niet betrouwbaar (${e.message}). Volgende keer ${grootte} zinnen per verzoek.`);
        continue;
      }
      throw e;
    }
  }
}

const klaar = schrijfIndex();
console.log(`Klaar voor nu: ${gemaakt} nieuw ingesproken${mislukt ? `, ${mislukt} mislukt` : ''}. Totaal ${klaar} van ${gewenst.length}.`);
if (klaar < gewenst.length && ENGINE === 'gemini' && !TEST)
  console.log(`Nog ${gewenst.length - klaar} te gaan. De volgende run gaat automatisch verder (elke 3 uur; de gratis limiet ververst rond 09:00).`);

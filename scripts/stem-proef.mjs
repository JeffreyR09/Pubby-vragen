// Stem-proef: dezelfde quizzinnen met een paar Gemini-stemmen en met Pocket TTS,
// plus een luisterpagina (docs/stem-proef/index.html) die je op je telefoon opent via GitHub Pages.
// Kost met Gemini één verzoek per stem (van de ongeveer 10 gratis per dag).
//
// node scripts/stem-proef.mjs gemini Sadachbia,Puck,Sulafat
// node scripts/stem-proef.mjs pocket alba,jean
// node scripts/stem-proef.mjs pagina          (luisterpagina opnieuw opbouwen)
// node scripts/stem-proef.mjs test            (zonder sleutel, met nep-geluid)

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { schrijfMp3, bijsnijden, plak, duur, knip, leesAudioBestand } from './audio.mjs';
import { geminiSpreek, STIJL, pocketSpreek, gekozenModel } from './tts.mjs';

const R = createRequire(import.meta.url)('./stem-regels.cjs');
const MAP = 'docs/stem-proef', INFO = `${MAP}/proef.json`;
fs.mkdirSync(MAP, { recursive: true });
const info = (() => { try { return JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch { return { stemmen: {} }; } })();

const vraag = { text: 'In welke stad zetelt de Nederlandse regering?', o: ['Amsterdam', 'Rotterdam', 'Utrecht', 'Den Haag'], ok: 3 };
export const ZINNEN = [R.Z.welkom + ' ' + R.Z.rondes(4), R.Z.vraag(1) + ' ' + R.qRead(vraag), R.Z.tijd, R.qAnswer(vraag) + ' ' + R.Z.punten1(1), R.Z.winnaarIs + ' ' + R.Z.winnaar(1)];

const [soort = 'pagina', lijst = ''] = process.argv.slice(2);
const stemmen = lijst.split(',').map(s => s.trim()).filter(Boolean);
const naam = (engine, stem) => `${engine}-${stem}`.replace(/[^a-zA-Z0-9_-]/g, '_');

function bewaarStem(engine, stem, voorbeeld, stukken, extra = {}) {
  const id = naam(engine, stem);
  schrijfMp3(voorbeeld, `${MAP}/${id}.mp3`, 64);
  (stukken || []).forEach((a, i) => schrijfMp3(a, `${MAP}/${id}-${i + 1}.mp3`, 64));
  info.stemmen[id] = { engine, stem, bestand: `${id}.mp3`, zinnen: stukken ? stukken.length : 0, seconden: Math.round(duur(voorbeeld)), datum: new Date().toISOString().slice(0, 10), ...extra };
  console.log(`✓ ${id}: ${Math.round(duur(voorbeeld))} s${extra.opmerking ? ' — ' + extra.opmerking : ''}`);
}
function fout(engine, stem, e) {
  const id = naam(engine, stem);
  info.stemmen[id] = { engine, stem, fout: String(e.message || e).slice(0, 400), datum: new Date().toISOString().slice(0, 10) };
  console.log(`✗ ${id}: ${e.message || e}`);
}

if (soort === 'gemini') {
  for (const stem of stemmen) {
    try {
      const opname = await geminiSpreek(`${STIJL}\n\n${ZINNEN.join('\n\n')}`, stem);
      let stukken = null, extra = { model: gekozenModel() };
      try { stukken = knip(opname, ZINNEN); extra = { ...extra, ...knip.laatste, knippen: 'gelukt' }; }
      catch (e) { extra = { ...extra, ...(knip.laatste || {}), knippen: 'niet gelukt: ' + e.message }; }
      bewaarStem('gemini', stem, bijsnijden(opname), stukken, extra);
    } catch (e) { fout('gemini', stem, e); if (/daglimiet|weigert|ontbreekt/i.test(e.message)) break; }
  }
} else if (soort === 'pocket') {
  // eigen stem: zet een opname (m4a/mp3/wav, 10–30 seconden, rustige ruimte) in docs/stem-proef/mijn-stem.*
  const eigen = fs.readdirSync(MAP).find(f => /^mijn-stem\.(m4a|mp3|wav|aac|ogg)$/i.test(f));
  if (eigen) { const x = leesAudioBestand(`${MAP}/${eigen}`); fs.mkdirSync('/tmp/pubby', { recursive: true }); (await import('./audio.mjs')).schrijfWav(x, '/tmp/pubby/mijn-stem.wav'); stemmen.push('/tmp/pubby/mijn-stem.wav'); }
  for (const stem of stemmen) {
    const label = stem.includes('mijn-stem') ? 'mijn-stem' : stem;
    try {
      const stukken = ZINNEN.map(z => bijsnijden(pocketSpreek(z, stem)));
      bewaarStem('pocket', label, plak(stukken), stukken, { model: 'pocket-tts' });
    } catch (e) { fout('pocket', label, e); }
  }
} else if (soort === 'test') {
  const nep = t => ({ rate: 24000, s: Int16Array.from({ length: 2400 + t.length * 1200 }, (_, i) => Math.round(Math.sin(i / (6 + t.length % 5)) * 5000)) });
  const stukken = ZINNEN.map(nep);
  bewaarStem('test', 'piep', plak(stukken), stukken, { opmerking: 'nep-geluid om de pagina te testen' });
}

fs.writeFileSync(INFO, JSON.stringify(info, null, 1) + '\n');

// ---------- luisterpagina ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kaarten = Object.entries(info.stemmen).sort(([a], [b]) => a.localeCompare(b)).map(([id, s]) => {
  const titel = s.engine === 'gemini' ? `Gemini · ${s.stem}` : s.engine === 'pocket' ? `Pocket TTS · ${s.stem === 'mijn-stem' ? 'jouw eigen stem' : s.stem}` : `${s.engine} · ${s.stem}`;
  if (s.fout) return `<section class="k fout"><h2>${esc(titel)}</h2><p>Dit lukte niet: ${esc(s.fout)}</p></section>`;
  const los = s.zinnen ? `<details><summary>Losse zinnen (zo gebruikt de app ze)</summary><ol>${ZINNEN.map((z, i) => i < s.zinnen ? `<li><p>${esc(z)}</p><audio controls preload="none" src="${id}-${i + 1}.mp3"></audio></li>` : '').join('')}</ol></details>` : '';
  const knipInfo = s.knippen ? `<p class="m">Knippen: ${esc(s.knippen)}${s.minPauzeTussen != null ? ` · pauze tussen zinnen ${s.minPauzeTussen.toFixed(2)} s, binnen zinnen max ${s.maxPauzeBinnen.toFixed(2)} s` : ''}</p>` : '';
  return `<section class="k"><h2>${esc(titel)}</h2><audio controls preload="metadata" src="${s.bestand}"></audio>
<p class="m">${s.seconden} seconden · gemaakt op ${esc(s.datum)}${s.model ? ' · ' + esc(s.model) : ''}</p>${knipInfo}${los}
<p class="kies">Deze kiezen: zet in <code>stem-instellingen.json</code> engine <code>${esc(s.engine)}</code> en stem <code>${esc(s.stem === 'mijn-stem' ? 'docs/stem-proef/mijn-stem.m4a' : s.stem)}</code>, of vraag het aan Claude.</p></section>`;
}).join('\n');
fs.writeFileSync(`${MAP}/index.html`, `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pubby · stem-proef</title><style>
:root{--bg:#10382c;--pn:#174a3b;--t:#f6f3ea;--m:#c9d8cf;--ac:#ffd23f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:17px/1.5 -apple-system,system-ui,sans-serif;padding:20px;max-width:720px;margin-inline:auto}
h1{font-size:1.8rem;margin:.2em 0}h2{font-size:1.15rem;margin:0 0 .5em}.intro{color:var(--m)}
.k{background:var(--pn);border-radius:16px;padding:16px;margin:14px 0}.k.fout{opacity:.8}
audio{width:100%;margin:.3em 0}.m{color:var(--m);font-size:.9rem;margin:.2em 0}.kies{font-size:.9rem;margin:.6em 0 0}
code{background:#0006;padding:1px 6px;border-radius:6px;font-size:.85em}details{margin-top:.6em}summary{cursor:pointer;color:var(--ac);min-height:44px;display:flex;align-items:center}
ol{padding-left:1.2em}li p{margin:.4em 0 0;font-size:.9rem;color:var(--m)}blockquote{border-left:3px solid var(--ac);margin:12px 0;padding:4px 12px;color:var(--m)}
</style></head><body><h1>Pubby · stem-proef</h1>
<p class="intro">Luister met geluid aan en kies de stem die het minst als een robot klinkt. Alle stemmen lezen dezelfde zinnen voor:</p>
<blockquote>${ZINNEN.map(esc).join('<br>')}</blockquote>
${kaarten || '<p>Nog geen stemmen. Draai in GitHub bij Actions de taak <b>Stem-proef</b>.</p>'}
<p class="m">Bijgewerkt ${new Date().toISOString().slice(0, 10)}.</p></body></html>
`);
console.log(`Luisterpagina: ${MAP}/index.html (${Object.keys(info.stemmen).length} stemmen)`);

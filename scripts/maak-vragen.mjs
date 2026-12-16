// Pubby: maakt elke week nieuwe actuele quizvragen.
// Draait op GitHub Actions (Node 20), zonder extra packages.
// Bron: Wikipedia "Current events" (vrij te gebruiken). Vragen: Google Gemini (gratis versie).
// Test zonder sleutel:  node scripts/maak-vragen.mjs --test

import fs from 'node:fs/promises';

const BESTAND = 'docs/actueel.json';
const TEST = process.argv.includes('--test');
const SLEUTEL = process.env.GEMINI_API_KEY || '';
const MODEL_VOORKEUR = process.env.GEMINI_MODEL || '';
const DAGEN = Number(process.env.DAGEN || 7);        // hoeveel dagen nieuws per keer
const AANTAL = Number(process.env.AANTAL || 25);     // hoeveel vragen per keer
const MAX_VRAGEN = 400;                              // maximaal in het bestand
const MAX_HOUDBAAR = 120;                            // dagen

const MAANDEN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const VERBODEN = /oorlog|aanslag|terror|doden|gedood|overle|dood|moord|schiet|bom|raket|leger|militair|verkiez|partij|premier|president|minister|regering|kabinet|parlement|protest|ramp|aardbeving|overstroming|ongeluk|crash|brand|ziekte|virus|kanker|ziekenhuis|politie|arrest|rechtbank|proces|gevangen|drugs|religie|kerk|moskee|abortus|migrant|asiel|vluchteling|gaza|isra|palestin|oekra|rusland|iran/i;

const vandaag = new Date();
const iso = d => d.toISOString().slice(0, 10);
const plusDagen = (d, n) => new Date(d.getTime() + n * 86400000);
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim();
const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

// ---------- nieuws ophalen ----------
function opschonen(w) {
  return w
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[https?:\/\/[^\s\]]+\s*([^\]]*)\]/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .split('\n').map(r => r.replace(/^[*:#;\s]+/, '').trim()).filter(r => r.length > 25)
    .join('\n');
}
async function nieuwsVanDag(d) {
  const titel = `Portal:Current_events/${d.getUTCFullYear()}_${MAANDEN[d.getUTCMonth()]}_${d.getUTCDate()}`;
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(titel)}&prop=wikitext&format=json&formatversion=2`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'PubbyQuizBot/1.0 (actuele vragen voor een pubquiz-app)' } });
    if (!r.ok) return '';
    const j = await r.json();
    return opschonen(j.parse?.wikitext || '');
  } catch { return ''; }
}
async function nieuws() {
  const delen = [];
  for (let i = 1; i <= DAGEN; i++) {
    const d = plusDagen(vandaag, -i);
    const t = await nieuwsVanDag(d);
    if (t) delen.push(`## ${iso(d)}\n${t}`);
  }
  return delen.join('\n\n').slice(0, 60000);
}

// ---------- Gemini ----------
let MODEL = MODEL_VOORKEUR;
async function kiesModel() {
  if (MODEL) return MODEL;
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': SLEUTEL } });
    const j = await r.json();
    const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace('models/', ''))
      .filter(n => /flash/.test(n) && !/image|tts|audio|live|embed|thinking/.test(n));
    MODEL = ok.find(n => /latest/.test(n)) || ok.find(n => !/preview|exp/.test(n)) || ok[0] || 'gemini-flash-latest';
  } catch { MODEL = 'gemini-flash-latest'; }
  console.log('Model:', MODEL);
  return MODEL;
}
async function gemini(prompt, schema) {
  await kiesModel();
  for (let poging = 1; poging <= 4; poging++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': SLEUTEL },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: schema }
      })
    });
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 20000 * poging)); continue; }
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 400)}`);
    const j = await r.json();
    const tekst = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    return JSON.parse(tekst);
  }
  throw new Error('Gemini bleef bezet (limiet bereikt). Volgende week opnieuw.');
}

const S_VRAGEN = { type: 'ARRAY', items: { type: 'OBJECT', properties: {
  vraag: { type: 'STRING' }, goed: { type: 'STRING' }, fout: { type: 'ARRAY', items: { type: 'STRING' } },
  niveau: { type: 'STRING', enum: ['e', 'm', 'h', 'x'] }, onderwerp: { type: 'STRING' }, houdbaar_tot: { type: 'STRING' }, feit: { type: 'STRING' }
}, required: ['vraag', 'goed', 'fout', 'niveau', 'onderwerp', 'houdbaar_tot', 'feit'] } };
const S_CHECK = { type: 'ARRAY', items: { type: 'OBJECT', properties: {
  nr: { type: 'INTEGER' }, goedgekeurd: { type: 'BOOLEAN' }, reden: { type: 'STRING' }
}, required: ['nr', 'goedgekeurd'] } };

async function maakVragen(bron) {
  const laatste = iso(plusDagen(vandaag, MAX_HOUDBAAR));
  const prompt = `Je schrijft vragen voor Pubby, een gezellige Nederlandse pubquiz-app. Vandaag is het ${iso(vandaag)}.
Maak ${AANTAL} meerkeuzevragen in het Nederlands, uitsluitend op basis van de nieuwsfeiten hieronder.

Regels:
- Alleen luchtige onderwerpen: sport, muziek, film en tv, wetenschap en ruimtevaart, techniek, records, natuur, cultuur, opvallend nieuws.
- Nooit over politiek, verkiezingen, oorlog, aanslagen, misdaad, rampen, ongelukken, ziekte, overlijden, religie of andere gevoelige of omstreden onderwerpen.
- Het juiste antwoord moet eenduidig zijn en blijven kloppen tot "houdbaar_tot". Kies houdbaar_tot uiterlijk ${laatste}, en eerder als het feit snel kan veranderen (zoals een tussenstand).
- Geef precies 3 foute antwoorden van hetzelfde soort als het goede antwoord, geloofwaardig maar zeker fout.
- Schrijf in je eigen woorden; neem geen zinnen letterlijk over. Vraag maximaal 140 tekens, antwoorden maximaal 50 tekens.
- Niveau: e = makkelijk, m = gemiddeld, h = moeilijk, x = expert. Maak een mix.
- "feit": de zin uit het nieuws waarop de vraag rust, kort samengevat.
- Liever minder vragen dan twijfelachtige vragen.

Nieuwsfeiten:
${bron}`;
  return gemini(prompt, S_VRAGEN);
}
async function controleer(vragen, bron) {
  const lijst = vragen.map((v, i) => `${i}. ${v.vraag} | goed: ${v.goed} | fout: ${v.fout.join(' / ')} | feit: ${v.feit}`).join('\n');
  const prompt = `Controleer deze quizvragen streng tegen de nieuwsfeiten. Keur een vraag alleen goed als:
het goede antwoord aantoonbaar klopt volgens de feiten, geen van de foute antwoorden ook juist kan zijn, de vraag eenduidig is,
en het onderwerp luchtig is (geen politiek, oorlog, misdaad, rampen, ziekte, overlijden, religie).
Geef voor elk nummer goedgekeurd true of false met een korte reden.

Vragen:
${lijst}

Nieuwsfeiten:
${bron}`;
  const uit = await gemini(prompt, S_CHECK);
  const ok = new Set(uit.filter(c => c.goedgekeurd).map(c => c.nr));
  return vragen.filter((_, i) => ok.has(i));
}

// ---------- vragen nalopen en samenvoegen ----------
function geldig(v) {
  if (!v || typeof v.vraag !== 'string' || typeof v.goed !== 'string' || !Array.isArray(v.fout)) return false;
  const fout = v.fout.map(String).map(s => s.trim()).filter(Boolean);
  const alle = [v.goed.trim(), ...fout].map(norm);
  if (fout.length !== 3 || new Set(alle).size !== 4) return false;
  if (v.vraag.length > 160 || v.vraag.length < 15 || [v.goed, ...fout].some(a => a.length > 60)) return false;
  if (!['e', 'm', 'h', 'x'].includes(v.niveau)) return false;
  if (VERBODEN.test(`${v.vraag} ${v.goed} ${fout.join(' ')}`)) return false;
  const h = new Date(v.houdbaar_tot);
  if (isNaN(h) || h <= vandaag) return false;
  return true;
}
function schoon(v) {
  const max = plusDagen(vandaag, MAX_HOUDBAAR);
  const h = new Date(v.houdbaar_tot) > max ? iso(max) : v.houdbaar_tot.slice(0, 10);
  return { id: hash(norm(v.vraag)), vraag: v.vraag.trim(), goed: v.goed.trim(), fout: v.fout.map(s => String(s).trim()),
    niveau: v.niveau, onderwerp: String(v.onderwerp || 'Actueel').trim().slice(0, 30), houdbaar_tot: h, toegevoegd: iso(vandaag) };
}

async function main() {
  let pakket = { naam: 'Pubby actuele vragen', bijgewerkt: iso(vandaag), vragen: [] };
  try { pakket = JSON.parse(await fs.readFile(BESTAND, 'utf8')); } catch {}
  const oud = (pakket.vragen || []).filter(v => new Date(v.houdbaar_tot) > vandaag);
  console.log(`Bestaand: ${pakket.vragen?.length || 0}, nog geldig: ${oud.length}`);

  let nieuw = [];
  if (TEST) {
    console.log('Testmodus: geen nieuws en geen AI, alleen opruimen.');
  } else {
    if (!SLEUTEL) throw new Error('GEMINI_API_KEY ontbreekt. Zet hem bij Settings > Secrets and variables > Actions.');
    const bron = await nieuws();
    if (bron.length < 500) { console.log('Te weinig nieuws gevonden, niets gedaan.'); }
    else {
      const ruw = (await maakVragen(bron)).filter(geldig);
      console.log(`Gemaakt en technisch in orde: ${ruw.length}`);
      nieuw = ruw.length ? (await controleer(ruw, bron)).map(schoon) : [];
      console.log(`Goedgekeurd na controle: ${nieuw.length}`);
    }
  }

  const gezien = new Set(oud.map(v => norm(v.vraag)));
  const samen = [...oud, ...nieuw.filter(v => !gezien.has(norm(v.vraag)))]
    .sort((a, b) => b.toegevoegd.localeCompare(a.toegevoegd)).slice(0, MAX_VRAGEN);
  pakket = { naam: 'Pubby actuele vragen', bijgewerkt: iso(vandaag), aantal: samen.length,
    bron: 'Gebaseerd op Wikipedia Current events (CC BY-SA), in eigen woorden herschreven', vragen: samen };
  await fs.writeFile(BESTAND, JSON.stringify(pakket, null, 2) + '\n');
  console.log(`Klaar: ${samen.length} actuele vragen in ${BESTAND}`);
}

main().catch(e => { console.error(e.message); process.exit(1); });

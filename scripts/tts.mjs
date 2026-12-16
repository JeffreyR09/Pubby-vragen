// Spraak maken met Google Gemini (gratis sleutel) of Kyutai Pocket TTS (gratis, draait op GitHub zelf).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pcmUitBytes, leesWav, knip } from './audio.mjs';

// Regie staat los van de tekst: nieuwere Gemini-stemmen lezen alles in de tekst letterlijk voor.
export const STIJL = process.env.STEM_STIJL ||
  'enthusiastic, warm pub quiz host in a cosy Dutch cafe; clear Dutch with a Netherlands (not Flemish) accent; relaxed pace; smiling voice';
const PAUZE = '\n\n<long pause>\n\n';
const nieuwApiNaam = m => /gemini-3\.[8-9]|gemini-[4-9]/.test(m);
let nieuwApi = m => nieuwApiNaam(m) && !oudeApi.has(m);
// zoekt base64-geluid in elk antwoord-formaat
function vindAudio(j) {
  const uit = [];
  (function zoek(o) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(zoek);
    if (o.inlineData?.data) uit.push({ data: o.inlineData.data, mime: o.inlineData.mimeType || '' });
    else if ((o.type === 'audio' || /^audio\//.test(o.mime_type || o.mimeType || '')) && typeof o.data === 'string') uit.push({ data: o.data, mime: o.mime_type || o.mimeType || '' });
    else Object.values(o).forEach(zoek);
  })(j);
  return uit;
}

export class LimietBereikt extends Error {}

const BASIS = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
const MODELLEN = (process.env.STEM_MODEL || 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview').split(',').map(s => s.trim()).filter(Boolean);
let werkendModel = null;
const oudeApi = new Set(); // modellen waarbij de nieuwe manier geweigerd werd
export const gekozenModel = () => werkendModel || MODELLEN[0];
const wacht = ms => new Promise(r => setTimeout(r, ms));

// Eén verzoek: tekst → { rate, s } (16-bit mono PCM)
export async function geminiSpreek(tekst, stem) {
  const sleutel = process.env.GEMINI_API_KEY;
  if (!sleutel) throw new Error('GEMINI_API_KEY ontbreekt. Zet de sleutel bij Settings → Secrets and variables → Actions.');
  const kandidaten = werkendModel ? [werkendModel] : MODELLEN;
  let laatsteFout;
  for (const model of kandidaten) {
    for (let poging = 0; poging < 4; poging++) {
      const body = nieuwApi(model)
        ? { model, input: [{ type: 'user_input', content: [{ type: 'text', text: tekst, annotations: [{ type: 'speech_metadata', style: STIJL }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: stem }] }, store: false }
        : { contents: [{ role: 'user', parts: [{ text: nieuwApiNaam(model) ? tekst.replace(/<long pause>/g, '...') : `Read aloud in the style of an ${STIJL}:\n\n${tekst.replace(/<long pause>/g, '')}` }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: stem } } } } };
      const r = await fetch(nieuwApi(model) ? `${BASIS}/interactions` : `${BASIS}/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': sleutel }, body: JSON.stringify(body),
      }).catch(e => ({ ok: false, status: 0, text: async () => String(e) }));
      if (r.ok) {
        const j = await r.json();
        const delen = vindAudio(j);
        if (!delen.length) { laatsteFout = new Error('Gemini gaf geen geluid terug: ' + JSON.stringify(j).slice(0, 300)); break; }
        werkendModel = model;
        const stukken = delen.map(p => pcmUitBytes(Buffer.from(p.data, 'base64'), p.mime));
        const n = stukken.reduce((a, x) => a + x.s.length, 0), s = new Int16Array(n);
        let o = 0; stukken.forEach(x => { s.set(x.s, o); o += x.s.length; });
        return { rate: stukken[0].rate, s };
      }
      const msg = (await r.text()).slice(0, 600);
      if (r.status === 404 || (r.status === 400 && /not found|not supported|unknown name|model/i.test(msg))) { laatsteFout = new Error(`Model ${model} niet beschikbaar: ${msg}`); break; }
      if (r.status === 429 && /per.?day|PerDay|daily|RPD/i.test(msg)) throw new LimietBereikt('Daglimiet van de gratis Gemini-stem bereikt; morgen gaat het verder.');
      if (r.status === 429 || r.status >= 500 || r.status === 0) {
        const s = Number((msg.match(/retry in (\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay":\s*"(\d+)s"/) || [])[1] || 25);
        if (poging === 3 && r.status === 429) throw new LimietBereikt('Gemini blijft "te veel verzoeken" melden; volgende keer verder. ' + msg.slice(0, 200));
        await wacht(Math.min(90, s + 2) * 1000); continue;
      }
      if (r.status === 400 && nieuwApi(model) && !oudeApi.has(model)) { console.log('Nieuwe Gemini-aanroep geweigerd, ik probeer de oude:', msg.slice(0, 200)); oudeApi.add(model); poging--; continue; }
      if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error(`Gemini weigert (${r.status}): ${msg}`);
      laatsteFout = new Error(`Gemini-fout ${r.status}: ${msg}`); break;
    }
  }
  throw laatsteFout || new Error('Geen enkel Gemini-spraakmodel werkt.');
}

// Meerdere zinnen in één verzoek (de gratis versie heeft maar een paar verzoeken per dag), daarna knippen.
export const geminiTekst = teksten => teksten.join(PAUZE);
export async function geminiGroep(teksten, stem) {
  const opname = await geminiSpreek(teksten.join(PAUZE), stem);
  return { opname, stukken: knip(opname, teksten) };
}

// ---------- Pocket TTS ----------
// Via de opdrachtregel, zoals beschreven op github.com/kyutai-labs/pocket-tts.
const pocketMap = fs.mkdtempSync(path.join(os.tmpdir(), 'pocket-'));
let pocketTaal = null;
export function pocketSpreek(tekst, stem, taal = process.env.POCKET_TAAL || '') {
  const talen = pocketTaal ? [pocketTaal] : (taal ? [taal] : ['dutch', 'dutch_24l', 'nl']);
  const fouten = [];
  for (const t of talen) {
    const uit = path.join(pocketMap, 'tts_output.wav');
    fs.rmSync(uit, { force: true });
    const r = spawnSync('pocket-tts', ['generate', '--text', tekst, '--voice', stem, '--language', t], { cwd: pocketMap, encoding: 'utf8', timeout: 600000 });
    if (r.status === 0 && fs.existsSync(uit)) { pocketTaal = t; return leesWav(fs.readFileSync(uit)); }
    const tekstFout = (r.stderr || r.stdout || String(r.error || '')).replace(/\x1b\[[0-9;]*m/g, '');
    console.log(`Pocket TTS met taal ${t} lukte niet:\n${tekstFout.slice(-3000)}`);
    fouten.push(`${t}: ${tekstFout.split('\n').filter(Boolean).slice(-4).join(' | ').slice(0, 300)}`);
  }
  throw new Error('Pocket TTS lukte niet. ' + fouten[0]);
}

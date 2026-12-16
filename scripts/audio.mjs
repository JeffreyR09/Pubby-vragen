// Geluidshulpjes voor de quizmaster-stem: PCM inlezen, een lange opname in zinnen knippen, mp3 maken.
// Geen packages nodig; mp3 maken gebeurt met ffmpeg (staat op GitHub Actions).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

// ---------- inlezen ----------
// Gemini geeft 16-bit mono PCM terug, soms met WAV-kop, soms zonder (audio/L16;rate=24000).
export function pcmUitBytes(buf, mime = '') {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF') return leesWav(buf);
  const rate = Number((mime.match(/rate=(\d+)/) || [])[1] || 24000);
  const s = new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + (buf.length & ~1)));
  return { rate, s };
}
export function leesWav(buf) {
  let p = 12, rate = 24000, fmt = 1, bits = 16, ch = 1;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), len = buf.readUInt32LE(p + 4), d = p + 8;
    if (id === 'fmt ') { fmt = buf.readUInt16LE(d); ch = buf.readUInt16LE(d + 2); rate = buf.readUInt32LE(d + 4); bits = buf.readUInt16LE(d + 14); }
    if (id === 'data') {
      const end = Math.min(buf.length, d + (len || buf.length));
      const n = Math.floor((end - d) / (bits / 8) / ch), s = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const o = d + i * ch * (bits / 8);
        if (fmt === 3 && bits === 32) s[i] = Math.max(-32768, Math.min(32767, Math.round(buf.readFloatLE(o) * 32767)));
        else if (bits === 16) s[i] = buf.readInt16LE(o);
        else if (bits === 32) s[i] = buf.readInt32LE(o) >> 16;
        else if (bits === 8) s[i] = (buf[o] - 128) << 8;
      }
      return { rate, s };
    }
    p = d + len + (len & 1);
  }
  throw new Error('Geen geluid gevonden in WAV-bestand');
}

export class KnipFout extends Error {}

// ---------- analyse ----------
const FRAME = 0.01; // 10 ms
function niveaus(s, rate) {
  const f = Math.round(rate * FRAME), n = Math.floor(s.length / f), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let j = i * f; j < (i + 1) * f; j++) a += s[j] * s[j]; r[i] = Math.sqrt(a / f); }
  return r;
}
function drempel(r) {
  const srt = Float32Array.from(r).sort();
  const p90 = srt[Math.floor(srt.length * 0.9)] || 0;
  return Math.max(120, p90 * 0.06);
}
// Stiltes (in frames) binnen de opname, niet aan het begin of eind.
function stiltes(r, thr, minFrames) {
  const out = []; let st = -1;
  for (let i = 0; i <= r.length; i++) {
    const stil = i < r.length && r[i] < thr;
    if (stil && st < 0) st = i;
    if (!stil && st >= 0) { if (st > 0 && i < r.length && i - st >= minFrames) out.push({ a: st, b: i }); st = -1; }
  }
  return out;
}

export const duur = x => x.s.length / x.rate;

// Knip een opname met N zinnen achter elkaar in N stukken.
// Kiest de N-1 knippunten tussen stiltes zo dat de lengte van elk stuk past bij de lengte van de tekst,
// en geeft de voorkeur aan lange stiltes. Lukt dat niet betrouwbaar, dan een fout (dan proberen we kleinere groepjes).
export function knip(opname, teksten) {
  const { s, rate } = opname, N = teksten.length;
  if (N === 1) return [bijsnijden(opname)];
  const r = niveaus(s, rate), thr = drempel(r);
  let eerste = 0, laatste = r.length - 1;
  while (eerste < r.length && r[eerste] < thr) eerste++;
  while (laatste > 0 && r[laatste] < thr) laatste--;
  const C = stiltes(r, thr, 15).filter(c => c.a > eerste && c.b < laatste); // ≥ 150 ms
  if (C.length < N - 1) throw new KnipFout(`te weinig stiltes (${C.length} voor ${N} zinnen)`);
  const w = teksten.map(t => t.length + 4), W = w.reduce((a, b) => a + b, 0);
  const langste = C.map(c => c.b - c.a).sort((a, b) => b - a).slice(0, N - 1).reduce((a, b) => a + b, 0);
  const spraak = (laatste - eerste) - langste;
  const verw = w.map(x => (x / W) * spraak);
  // DP: k = zin, j = stilte waar zin k eindigt
  knip.laatste = null;
  const M = C.length, INF = 1e18, kost = (dur, e) => { const l = Math.log(Math.max(dur, 1) / e); return l * l; };
  const gap = j => -1.2 * Math.log((C[j].b - C[j].a) / 15);
  let dp = new Float64Array(M).fill(INF); const terug = [];
  for (let j = 0; j < M; j++) dp[j] = kost(C[j].a - eerste, verw[0]) + gap(j);
  for (let k = 1; k < N - 1; k++) {
    const nd = new Float64Array(M).fill(INF), tb = new Int32Array(M).fill(-1);
    for (let j = k; j < M; j++) for (let i = k - 1; i < j; i++) {
      if (dp[i] >= INF) continue;
      const v = dp[i] + kost(C[j].a - C[i].b, verw[k]) + gap(j);
      if (v < nd[j]) { nd[j] = v; tb[j] = i; }
    }
    terug.push(tb); dp = nd;
  }
  let best = -1, bv = INF;
  for (let j = N - 2; j < M; j++) { const v = dp[j] + kost(laatste - C[j].b, verw[N - 1]); if (v < bv) { bv = v; best = j; } }
  if (best < 0) throw new KnipFout('geen indeling gevonden');
  const cuts = [best];
  for (let k = N - 3; k >= 0; k--) cuts.unshift(terug[k][cuts[0]]);
  // controle: elk stuk moet ongeveer zo lang zijn als verwacht
  const grenzen = [eerste, ...cuts.flatMap(j => [C[j].a, C[j].b]), laatste];
  const stukken = [];
  for (let k = 0; k < N; k++) {
    const a = grenzen[2 * k], b = grenzen[2 * k + 1], ratio = (b - a) / verw[k];
    const kortZin = teksten[k].length < 30; // heel korte zinnen ('De tijd loopt!') wisselen sterk in tempo
    if (ratio < (kortZin ? 0.3 : 0.5) || ratio > (kortZin ? 3 : 2)) throw new KnipFout(`zin ${k + 1} past niet (lengte ${(ratio * 100).toFixed(0)}% van verwacht)`);
    const f = Math.round(rate * FRAME);
    stukken.push(bijsnijden({ rate, s: s.slice(Math.max(0, (a - 8) * f), Math.min(s.length, (b + 8) * f)) }));
  }
  // Veiligheid: de pauzes tussen de zinnen moeten duidelijk langer zijn dan alle pauzes binnen een zin.
  // Anders kan een vraag bij het verkeerde antwoord terechtkomen; dan liever opnieuw in kleinere groepjes.
  const gekozen = new Set(cuts), G = cuts.map(j => C[j].b - C[j].a), U = C.filter((_, j) => !gekozen.has(j)).map(c => c.b - c.a);
  const minG = Math.min(...G), maxU = U.length ? Math.max(...U) : 0;
  knip.laatste = { minPauzeTussen: minG / 100, maxPauzeBinnen: maxU / 100 };
  if (maxU && minG < 1.15 * maxU) throw new KnipFout(`pauzes tussen zinnen (${(minG / 100).toFixed(2)} s) niet duidelijk langer dan binnen zinnen (${(maxU / 100).toFixed(2)} s)`);
  return stukken;
}

// Stilte aan begin en eind eraf, met een klein randje en zachte overgang.
export function bijsnijden({ s, rate }) {
  const r = niveaus(s, rate), thr = drempel(r), f = Math.round(rate * FRAME);
  let a = 0, b = r.length - 1;
  while (a < r.length && r[a] < thr) a++;
  while (b > a && r[b] < thr) b--;
  const uit = s.slice(Math.max(0, (a - 6) * f), Math.min(s.length, (b + 1 + 8) * f));
  const fade = Math.min(Math.round(rate * 0.008), uit.length >> 1);
  for (let i = 0; i < fade; i++) { const g = i / fade; uit[i] = uit[i] * g; uit[uit.length - 1 - i] = uit[uit.length - 1 - i] * g; }
  return { rate, s: uit };
}

export function plak(delen, pauze = 0.6) {
  const rate = delen[0].rate, stil = new Int16Array(Math.round(rate * pauze));
  const n = delen.reduce((a, d) => a + d.s.length, 0) + stil.length * (delen.length - 1), s = new Int16Array(n);
  let p = 0; delen.forEach((d, i) => { if (i) p += stil.length; s.set(d.s, p); p += d.s.length; });
  return { rate, s };
}

// ---------- opslaan ----------
export function schrijfMp3(x, pad, kbps = 48) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', String(x.rate), '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', `${kbps}k`, pad],
    { input: Buffer.from(x.s.buffer, x.s.byteOffset, x.s.byteLength) });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || '').toString().slice(0, 300));
}
export function leesAudioBestand(pad) {
  // elk formaat (m4a van een iPhone, mp3, wav) → 24 kHz mono
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', pad, '-f', 's16le', '-ar', '24000', '-ac', '1', 'pipe:1'], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg kon ' + pad + ' niet lezen');
  return pcmUitBytes(r.stdout, 'rate=24000');
}
export function schrijfWav(x, pad) {
  const d = Buffer.from(x.s.buffer, x.s.byteOffset, x.s.byteLength), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(x.rate, 24); h.writeUInt32LE(x.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  fs.writeFileSync(pad, Buffer.concat([h, d]));
}

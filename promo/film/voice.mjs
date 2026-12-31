// node voice.mjs   Puts every sentence of the recording where its picture is: build/voice.wav, and the captions.
// voice/times.json (made by voice/align.py) says when each sentence is heard in the recording; lines.mjs says when it is needed.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { LENGTH, SCENES } from './lines.mjs';
const heard = JSON.parse(readFileSync('voice/times.json', 'utf8')), cues = SCENES.flatMap((s) => s.says), RATE = 48000;
if (heard.length !== cues.length) throw new Error(`${cues.length} sentences, ${heard.length} heard`);
const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'voice/take-1.mp3', '-af', 'highpass=f=65,acompressor=threshold=-24dB:ratio=2.2:attack=8:release=140,loudnorm=I=-17:TP=-2:LRA=9', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 2 ** 28 }), x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const out = new Float32Array(Math.round(LENGTH * RATE));
heard.forEach((h, i) => { const a = Math.max(0, i ? Math.max(h.from - 0.12, (heard[i - 1].to + h.from) / 2) : h.from), b = i < heard.length - 1 ? Math.min(h.to + 0.3, (h.to + heard[i + 1].from) / 2) : h.to + 0.3, o = Math.round((cues[i].at - (h.from - a)) * RATE), k = Math.round(a * RATE), n = Math.round((b - a) * RATE); if (i && o / RATE < cues[i - 1].end) throw new Error(`"${cues[i].text}" starts before the one before it is over`); for (let j = 0; j < n; j++) out[o + j] += (x[k + j] ?? 0) * Math.min(1, j / 240, (n - j) / 900); });
const pcm = Buffer.alloc(44 + out.length * 2); pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + out.length * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(out.length * 2, 40); out.forEach((v, i) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); writeFileSync('build/voice.wav', pcm);
const clock = (t) => new Date(t * 1000).toISOString().slice(11, 23), show = (t) => t.replace('E U e-invoice', 'eu-einvoice');
const lines = cues.map((c, i) => [clock(Math.max(0, c.at - 0.05)), clock(Math.min(c.end + 0.7, (cues[i + 1]?.at ?? LENGTH) - 0.08)), show(c.text)]);
writeFileSync('eu-einvoice.vtt', `WEBVTT\n${lines.map(([a, b, t]) => `\n${a} --> ${b}\n${t}\n`).join('')}`); writeFileSync('eu-einvoice.srt', lines.map(([a, b, t], i) => `${i + 1}\n${a.replace('.', ',')} --> ${b.replace('.', ',')}\n${t}\n`).join('\n'));
console.log(cues.length, 'sentences placed');

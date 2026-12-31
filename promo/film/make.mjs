// node make.mjs [film] [sound] [voice] [join]   Everything from the pictures to the finished files; without words, all four.
//   film   every picture, build/film.mp4 (FAST=1 uses the second graphics card; a quarter of an hour)
//   sound  the tune and the noises, build/sound.wav
//   voice  the recording, every sentence at its picture, build/voice.wav, and the captions
//   join   eu-einvoice.mp4, one for the website, a small one for places with a limit of 10 MB, and the poster
import { execFileSync } from 'node:child_process';
import { LENGTH, S } from './lines.mjs';
const want = process.argv.slice(2), does = (x) => !want.length || want.includes(x);
const run = (cmd, ...args) => execFileSync(cmd, args.map(String), { stdio: ['ignore', 'inherit', 'inherit'] }), ff = (...args) => run('ffmpeg', '-y', '-loglevel', 'error', ...args);
if (does('film')) run('node', 'render.mjs', 'build/film.mp4', 0, LENGTH, 1440, 14);
if (does('sound')) run('node', 'sound.mjs', 'build/sound.wav');
if (does('voice')) run('node', 'voice.mjs');
if (does('join')) {
  // The band steps back while somebody speaks.
  const mix = '[2:a]asplit=2[v][key];[1:a]volume=-5dB,highpass=f=35[m];[m][key]sidechaincompress=threshold=0.02:ratio=4:attack=50:release=520:makeup=1[low];[v]pan=stereo|c0=c0|c1=c0[vv];[low][vv]amix=inputs=2:normalize=0,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[a]';
  ff('-i', 'build/film.mp4', '-i', 'build/sound.wav', '-i', 'build/voice.wav', '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-vf', 'scale=1080:1350:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', 22, '-maxrate', '5M', '-bufsize', '10M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-t', LENGTH, '-movflags', '+faststart', 'eu-einvoice.mp4');
  ff('-i', 'eu-einvoice.mp4', '-vf', 'hqdn3d=1.5:1.2:3:3', '-c:v', 'libx264', '-preset', 'medium', '-crf', 27, '-maxrate', '1800k', '-bufsize', '3600k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'eu-einvoice-web.mp4');
  const rate = `${Math.floor((9.3 * 8 * 1000) / LENGTH) - 96}k`, small = ['-vf', 'scale=720:900:flags=lanczos,hqdn3d=2:1.5:4:4', '-c:v', 'libx264', '-preset', 'medium', '-b:v', rate, '-pix_fmt', 'yuv420p', '-passlogfile', 'build/pass'];
  ff('-i', 'eu-einvoice.mp4', ...small, '-pass', 1, '-an', '-f', 'null', '-');
  ff('-i', 'eu-einvoice.mp4', ...small, '-pass', 2, '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', 'eu-einvoice-small.mp4');
  ff('-ss', S.midnight.start + 3.9, '-i', 'build/film.mp4', '-frames:v', 1, '-vf', 'scale=1080:-2', '-q:v', 2, 'poster.jpg');
}

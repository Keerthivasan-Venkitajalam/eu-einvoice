# python voice/align.py <take.wav> <sentences.txt> <times.json>   Which stretch of the reading is which sentence: the pauses are found by their quiet, and the stretches are shared out by length.
import json, subprocess, sys, re, wave
wav, lst, out = sys.argv[1:4]; S = [l.strip() for l in open(lst, encoding='utf8') if l.strip()]
e = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'silencedetect=noise=-38dB:d=0.16', '-f', 'null', '-'], capture_output=True, text=True).stderr
w = wave.open(wav); L = w.getnframes() / w.getframerate(); q = [(float(a), float(b)) for a, b in zip(re.findall(r'silence_start: ([-\d.]+)', e), re.findall(r'silence_end: ([-\d.]+)', e))]
seg = []; t = 0.0
for a, b in q:
    if a - t > 0.12: seg.append((max(0, t), a))
    t = b
if L - t > 0.2: seg.append((t, L))
n = len(' '.join(S)); talk = sum(b - a for a, b in seg); per = talk / (n + 3 * len(S)); want = [per * (len(s) + 3) for s in S]; INF = 1e18
D = [[INF] * (len(seg) + 1) for _ in range(len(S) + 1)]; B = [[0] * (len(seg) + 1) for _ in range(len(S) + 1)]; D[0][0] = 0
for i in range(1, len(S) + 1):
    for j in range(i, len(seg) + 1):
        for k in range(i - 1, j):
            if D[i - 1][k] >= INF: continue
            got = sum(b - a for a, b in seg[k:j]); inner = sum(seg[x + 1][0] - seg[x][1] for x in range(k, j - 1)); gap = seg[k][0] - seg[k - 1][1] if k else 0.4
            c = D[i - 1][k] + ((got - want[i - 1]) / (0.25 + 0.18 * want[i - 1])) ** 2 + inner * 1.2 - min(gap, 0.6) * 1.2
            if c < D[i][j]: D[i][j] = c; B[i][j] = k
r = []; j = len(seg)
for i in range(len(S), 0, -1): k = B[i][j]; r.append({'from': round(seg[k][0], 2), 'to': round(seg[j - 1][1], 2), 'text': S[i - 1], 'pieces': j - k}); j = k
r.reverse(); json.dump(r, open(out, 'w', encoding='utf8'), indent=1)
for x in r: print(f"{x['from']:6.2f} {x['to']:6.2f} {x['to'] - x['from']:5.2f} {x['pieces']} {x['text']}")

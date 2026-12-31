// The words, and with them the clock of the film. Every picture hangs on a sentence, so another reading moves the pictures along.
// lead: seconds before the first sentence. tail: seconds after the last. gap: the pause after a sentence.
import heard from './voice/times.json' with { type: 'json' };
const SAY = [
  ['clock', 2.6, 0.5, [['One minute to midnight.', 0.5], ['The thirty-first of December.', 0]]],
  ['board', 0.9, 1.1, [['At midnight, the rules for invoices change in four countries.', 0.45], ['Germany.', 0.5], ['Poland.', 0.5], ['Croatia.', 0.5], ['Slovakia.', 0]]],
  ['border', 0.6, 1.0, [['You can cross half of Europe without showing a passport.', 0.55], ['An invoice can’t.', 0]]],
  ['luggage', 0.7, 0.9, [['This is one invoice.', 0.4], ['A menu for a café, six kilos of coffee, and three cookbooks.', 0.5], ['Not much luggage.', 0]]],
  ['germany', 1.1, 1.1, [['Germany wants a name and a phone number.', 0.6], ['In case somebody would like to talk about it.', 0]]],
  ['france', 1.0, 1.6, [['France wants a beautiful page.', 0.9], ['And the same invoice again, hidden inside it.', 0]]],
  ['croatia', 1.0, 1.1, [['Croatia wants to know what coffee is.', 0.7], ['Coffee is ten, eighty-three, eleven.', 0]]],
  ['romania', 1.0, 1.1, [['Romania has never heard of Bucharest.', 0.6], ['It wants the sector.', 0.45], ['One word.', 0.4], ['In capitals.', 0]]],
  ['poland', 1.2, 2.2, [['And Poland looked at all of this,', 0.3], ['and wrote its own.', 0]]],
  ['wall', 0.7, 0.8, [['Same menu.', 0.35], ['Same coffee.', 0.35], ['Five different invoices.', 0]]],
  ['points', 0.7, 2.6, [['So write it once.', 0.5], ['E U e-invoice moves the points.', 0.5], ['One invoice goes in, and every country gets the one it asked for.', 0]]],
  ['wrong', 0.6, 1.0, [['It reads the ones you receive, too.', 0.4], ['This one wants two thousand, four hundred and eighty-six euros.', 0.5], ['Its own lines add up to eighteen less.', 0.6], ['This one stays on the platform.', 0]]],
  ['wheels', 0.7, 1.6, [['And it doesn’t mark its own homework.', 0.45], ['The files are tested against the official rulebooks, country by country.', 0]]],
  ['through', 0.5, 0.9, [['It doesn’t stop in Italy or Spain.', 0.6], ['Not yet.', 0]]],
  ['office', 0.8, 1.4, [['There is nothing to install.', 0.5], ['Open the page, write your invoice, take the file with you.', 1.2], ['Nothing you type leaves your computer.', 0]]],
  ['midnight', 1.0, 9.0, [['Midnight.', 2.2], ['Doors closing.', 0]]],
];
/** Half a bar of the music. Every picture changes on one. */
export const BEAT = 0.6;
let k = 0;
let at = 0;
export const SCENES = SAY.map(([id, lead, tail, list]) => {
  let t = lead;
  const says = list.map(([text, gap]) => {
    const long = heard[k] ? heard[k].to - heard[k].from : text.length * 0.062 + 0.25;
    k++;
    const p = { text, at: at + t, end: at + t + long };
    t += long + gap;
    return p;
  });
  const long = Math.ceil((t + tail) / (2 * BEAT)) * 2 * BEAT;
  const s = { id, start: at, end: at + long, long, says };
  at += long;
  return s;
});
export const LENGTH = at;
export const S = Object.fromEntries(SCENES.map((s) => [s.id, s]));
/** When sentence `i` of a scene starts and ends, counted from the start of that scene. */
export const say = (id, i) => S[id].says[i].at - S[id].start;
export const said = (id, i) => S[id].says[i].end - S[id].start;
if (globalThis.process?.argv?.[1]?.endsWith('lines.mjs')) for (const s of SCENES) console.log(s.id.padEnd(9), s.start.toFixed(1).padStart(6), s.long.toFixed(1).padStart(5), s.says.map((p) => `${(p.at - s.start).toFixed(1)} ${p.text}`).join(' | '));

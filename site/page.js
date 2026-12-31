const $ = (s) => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The film runs silently once it is on screen. The button starts it again from the first second, with sound and controls.
const film = $('#film');
const v = $('#v');
if (!calm)
  new IntersectionObserver(([e]) => {
    if (film.classList.contains('on')) return;
    if (e.isIntersecting) v.play().catch(() => {});
    else v.pause();
  }).observe(film);
$('#play').addEventListener('click', () => {
  film.classList.add('on');
  Object.assign(v, { muted: false, loop: false, controls: true, currentTime: 0 });
  v.play();
  v.focus();
});
v.addEventListener('ended', () => {
  film.classList.remove('on');
  v.controls = false;
  $('#play span').textContent = 'Once more';
});

const tick = () => {
  $('#clock').textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};
tick();
setInterval(tick, 5000);

// The rows of the board turn once, when they come into view.
const AZ = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const boards = new IntersectionObserver(
  (list) => {
    for (const { target, isIntersecting } of list) {
      if (!isIntersecting) continue;
      boards.unobserve(target);
      [...target.querySelectorAll('.cell')].forEach((cell, i) => {
        const letter = cell.firstChild;
        const to = letter.textContent;
        let left = 5 + i * 2;
        cell.classList.add('turn');
        const step = setInterval(() => {
          if (left-- > 0) {
            letter.textContent = AZ[(left * 7 + i * 3) % 27];
            return;
          }
          letter.textContent = to;
          cell.classList.remove('turn');
          clearInterval(step);
        }, 55);
      });
    }
  },
  { threshold: 0.6 },
);
for (const b of document.querySelectorAll('[data-flap]')) {
  const word = b.textContent;
  b.setAttribute('role', 'text');
  b.setAttribute('aria-label', word);
  b.replaceChildren(
    ...word
      .toUpperCase()
      .split('')
      .map((c) => {
        const cell = document.createElement('span');
        cell.className = 'cell';
        cell.ariaHidden = 'true';
        const s = document.createElement('span');
        s.textContent = c;
        cell.append(s);
        return cell;
      }),
  );
  b.classList.add('set');
  if (!calm) boards.observe(b);
}

for (const pre of document.querySelectorAll('pre')) {
  const text = pre.textContent;
  const b = document.createElement('button');
  b.className = 'copy';
  b.type = 'button';
  b.textContent = 'Copy';
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = 'Copied';
    } catch {
      b.textContent = 'Select it by hand';
    }
    setTimeout(() => {
      b.textContent = 'Copy';
    }, 1600);
  });
  pre.append(b);
}

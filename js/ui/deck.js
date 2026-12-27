// Draws the record player itself, modeled on a yellow Pro-Ject Debut EVO 2 at its real proportions.
// turntable.js puts it on the page, then calls updateDeck when the songs load or a song starts or stops.
import { armAngle, PLAYER, rings, songStarts } from '../rules/grooves.js';
import { h, svg } from './dom.js';
import { picture } from './parts.js';

const { width, depth, hub, pivot, reach, record } = PLAYER;
const ring = (name, ...inside) => h('div', { class: `round ${name}` }, ...inside);
const line = (d, thick, color) => svg('path', { d, stroke: color, 'stroke-width': thick, fill: 'none', 'stroke-linecap': 'round' });
const dot = (x, y, r, fill) => svg('circle', { cx: x, cy: y, r, fill });

/** A color that changes from one side to the other, which makes a flat shape look round. */
const shine = (id, colors) => svg('linearGradient', { id, x1: -19, x2: 19, y1: 0, y2: 0, gradientUnits: 'userSpaceOnUse' },
  colors.map(([at, color]) => svg('stop', { offset: at, 'stop-color': color })));

// The arm is drawn 338 long and pointing straight at you. Then it's sized to the real one, and CSS turns it.
const LONG = 338;
const TUBE = 'M0 0L20.6 287';
const HEAD = 'M-9 4H9L12 14V54Q12 58 8 58H-8Q-12 58-12 54V14Z';

const arm = () => svg('svg', { class: 'arm-area', 'aria-hidden': 'true', viewBox: `0 0 ${width} ${depth}` },
  svg('defs', {},
    shine('dark-metal', [[0, '#0c0c10'], [.3, '#6a6d77'], [.6, '#25262d'], [1, '#0c0c10']]),
    svg('radialGradient', { id: 'steel-cap', cx: .36, cy: .3, r: .8 },
      svg('stop', { 'stop-color': '#f7f8f9' }), svg('stop', { offset: .55, 'stop-color': '#a9acb3' }), svg('stop', { offset: 1, 'stop-color': '#7d8088' }))),
  svg('g', { transform: `translate(${pivot}) scale(${reach / LONG})` },
    // The round base, and the post the arm rests on.
    dot(0, 4, 46, '#0004'), dot(0, 0, 45, '#17181d'), dot(0, 0, 40, '#22242b'),
    svg('circle', { r: 40, fill: 'none', stroke: '#fff3' }),
    svg('g', { transform: 'rotate(5) translate(0 175)' }, svg('path', { d: 'M0 0H30', stroke: '#1a1b21', 'stroke-width': 8 }), dot(34, 0, 10, 'url(#dark-metal)')),
    svg('g', { class: 'arm-shadow' }, svg('g', { class: 'arm' },
      svg('circle', { class: 'needle', cx: 0, cy: LONG, r: 1 }),
      // The weight behind the pivot.
      line('M0 0V-36', 8, '#2a2b32'),
      svg('rect', { x: -19, y: -72, width: 38, height: 40, rx: 4, fill: 'url(#dark-metal)' }),
      svg('path', { d: 'M-19-40H19M-19-45H19', stroke: '#0006' }),
      line(TUBE, 11, '#0d0d11'), line(TUBE, 8, '#2b2d35'), line('M-1.5 0L19.1 287', 2, '#8b8e99'),
      // The head, with a red cartridge at the tip and a finger lift.
      svg('g', { transform: 'translate(20.6 287) rotate(22)' },
        svg('rect', { x: -8, y: -9, width: 16, height: 14, rx: 2, fill: 'url(#dark-metal)' }),
        svg('path', { d: HEAD, fill: '#1b1c22', stroke: '#000' }),
        svg('path', { d: 'M-10 42H10V56H-10Z', fill: '#d8321c' }),
        dot(-5, 22, 2.4, 'url(#steel-cap)'), dot(5, 22, 2.4, 'url(#steel-cap)'),
        line('M12 34Q24 36 25 48', 3.5, '#2b2d35')),
      svg('circle', { r: 22, fill: 'url(#dark-metal)', stroke: '#0006' }), dot(0, 0, 11, 'url(#steel-cap)'), dot(0, 0, 4, '#33353c'))),
    svg('g', { transform: 'rotate(5) translate(0 175)' }, line('M-9-3V5Q-9 9-5 9H5Q9 9 9 5V-3', 5, '#1a1b21'))));

export const deck = release => h('div', { class: 'deck', style: `--w: ${width}; --d: ${depth}; --x: ${hub[0]}; --y: ${hub[1]}; --record: ${record}` },
  h('div', { class: 'body' }), h('div', { class: 'top-plate' }),
  ring('well'), ring('platter'),
  ring('record',
    h('div', { class: 'wax' }),
    h('div', { class: 'label' }, picture(release.cover, 600, `${release.title} cover`)),
    h('div', { class: 'press' }), h('div', { class: 'sheen' })),
  ring('spindle'),
  arm());

/** The thin smooth rings between songs, as one CSS picture. */
function ringPicture(songs) {
  const at = far => `${(100 * far / record).toFixed(2)}%`;
  const stops = rings(songs).map(far => `#0000 ${at(far - 1)}, #050505 ${at(far - .7)}, #4b4b50 ${at(far)}, #050505 ${at(far + .7)}, #0000 ${at(far + 1)}`);
  return stops.length ? `radial-gradient(circle closest-side, ${stops.join(', ')})` : 'none';
}

/** Marks the songs on the record, and points the arm at the one that's playing. */
export function updateDeck(root, { songs, playing }) {
  const player = root.querySelector('.deck');
  player.style.setProperty('--rings', ringPicture(songs));
  const place = songs.findIndex(song => song.id === playing);
  // A touch past the ring, so the needle is in the song and not on the gap.
  if (place >= 0) player.style.setProperty('--turn', `${armAngle(songStarts(songs)[place] - 1).toFixed(2)}deg`);
  player.classList.toggle('playing', Boolean(playing));
}

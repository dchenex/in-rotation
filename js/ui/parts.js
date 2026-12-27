// The pieces the tabs share: the header, a record, and the walnut shelf with its brass label frames,
// the 45s for singles and EPs, and the hanging signs.
import { shortDate } from '../rules/text.js';
import { h } from './dom.js';

/** Apple's covers come in any size, so ask for one that fits. */
const sized = (address, pixels) => address.replace(/\/\d+x\d+bb\b/, `/${pixels}x${pixels}bb`);

/** Three dots that keep moving, after a message about something the app is still looking for. */
export const dots = () => h('span', { class: 'dots' }, h('i', {}, '.'), h('i', {}, '.'), h('i', {}, '.'));

/** The picture alone. With no cover, or one that won't load, a plain record shows instead. */
export function picture(address, pixels, alt = '') {
  const image = address && h('img', { src: sized(address, pixels), alt, decoding: 'async', onError: event => event.target.remove() });
  return h('span', { class: 'picture' }, image);
}

/** A record you can pick: a flat card sleeve with the vinyl peeking out. Size is 'big', 'small' or 'mini'. */
export function cover(release, { size = 'big', onPick }) {
  return h('button', {
    class: `cover ${size}`, 'data-key': `cover-${release.id}`, onClick: onPick,
    'aria-label': `${release.artistName}, ${release.title}`,
  },
  size !== 'mini' && h('span', { class: 'vinyl', 'aria-hidden': 'true' }),
  h('span', { class: 'sleeve' }, picture(release.cover, size === 'big' ? 440 : 300)));
}

/** The walnut shelf under a record, with a brass frame holding a card for its date or rank. */
export const ledge = label => h('div', { class: 'ledge' }, label && h('span', { class: 'holder' }, h('span', { class: 'card' }, label)));

/** Long titles and names stop at two lines. Point at one to read the rest. */
export const caption = (release, extra) => h('div', { class: 'caption' },
  h('strong', { class: 'clip', title: release.title }, release.title),
  h('span', { class: 'clip', title: release.artistName }, release.artistName), extra && h('span', {}, extra));

function moreButton(key, shown, total, onMore) {
  return shown < total && h('button', { class: 'button line', 'data-key': `more-${key}`, onClick: onMore }, 'Show more');
}

/** A row or more of records on walnut. `extra` adds a line under the names. `dated` writes the date its own way. */
export function shelf({ key, title, label, releases, shown, small, dated = shortDate, extra = () => null, onMore, onPick }) {
  const visible = releases.slice(0, shown);
  const across = small ? 7 : 5;
  // Empty places keep the shelf running to the end of the last row.
  const gaps = (across - (visible.length % across)) % across;
  // Each place knows its number, so the wood grain carries on from one to the next.
  const place = (i, props, ...inside) => h('div', { ...props, style: `--i: ${i}` }, ...inside);
  return h(title ? 'section' : 'div', { class: 'shelf-group' },
    title && h('h2', { class: 'sign' }, title),
    label && h('h3', {}, label),
    h('div', { class: `shelf ${small ? 'small' : ''}` },
      visible.map((release, i) => place(i, { class: 'place' },
        cover(release, { size: small ? 'small' : 'big', onPick: () => onPick(release, releases) }),
        ledge(dated(release.date)), caption(release, extra(release)))),
      Array.from({ length: gaps }, (_, i) => place(visible.length + i, { class: 'place gap', 'aria-hidden': 'true' }, ledge()))),
    moreButton(key, shown, releases.length, onMore));
}

/**
 * Singles and EPs, as small 45s with a jukebox title card each. They look nothing like the albums,
 * and take less room, because there are several times as many of them.
 */
export function fortyFives({ key, label, releases, shown, dated = shortDate, extra = () => null, onMore, onPick }) {
  return h('div', { class: 'shelf-group' },
    label && h('h3', {}, label),
    h('div', { class: 'forty-fives' }, releases.slice(0, shown).map(release =>
      h('button', { class: 'forty-five', 'data-key': `cover-${release.id}`, 'aria-label': `${release.artistName}, ${release.title}`, onClick: () => onPick(release, releases) },
        h('span', { class: 'disc', 'aria-hidden': 'true' }),
        picture(release.cover, 160),
        h('span', { class: 'title-card' },
          h('strong', { title: release.title }, release.title),
          h('span', { title: release.artistName }, release.artistName),
          h('small', {}, [release.type === 'ep' && 'EP', dated(release.date), extra(release)].filter(Boolean).join(', ')))))),
    moreButton(key, shown, releases.length, onMore));
}

/** A shop sign hanging from a peg, over a set of shelves. */
export const hangingSign = (text, note) => h('div', { class: 'hanging' }, h('h2', { class: 'sign' }, text), note && h('span', {}, note));

export const pill = (text, on, onClick, key) => h('button', { class: 'pill', 'aria-pressed': String(on), 'data-key': key ?? `pill-${text}`, onClick }, text);

/** A bar of choices where one is always on. `choices` is a list of { id, name, count }. */
export const picker = (label, choices, picked, onPick) => h('div', { class: 'pick', role: 'group', 'aria-label': label }, choices.map(({ id, name, count }) =>
  h('button', { 'aria-pressed': String(id === picked), 'data-key': `${label}-${id}`, onClick: () => onPick(id) },
    name, count !== undefined && [' ', h('small', {}, count.toLocaleString('en-US'))])));

const SORTS = [{ id: 'popular', name: 'Most popular' }, { id: 'new', name: 'Newest' }];
export const sortPicker = ({ sort }, actions) => picker('Sort by', SORTS, sort, actions.pickSort);

/** Looks up any album. The results follow as you type. */
const searchBox = (text, search) => h('form', { class: 'search', role: 'search', onSubmit: event => { event.preventDefault(); search(event.target.elements.search.value, true); } },
  h('input', { type: 'search', name: 'search', 'data-key': 'search', value: text, placeholder: 'Search any album', 'aria-label': 'Search any album', autocomplete: 'off', onInput: event => search(event.target.value) }));

/** The blue header with folder tabs and the search box, around whichever tab is open. */
export function frame({ tab, tabs, undo, search }, { openTab, unhide, search: find }, ...content) {
  return h('div', { class: 'shop' },
    h('header', { class: 'top' },
      h('h1', { class: 'logo' }, 'In Rotation'),
      searchBox(search.text, find),
      tabs.length > 1 && h('nav', { 'aria-label': 'Sections' }, tabs.map(({ id, name }) =>
        h('button', { class: 'tab', 'data-key': `tab-${id}`, 'aria-current': id === tab ? 'page' : null, onClick: () => openTab(id) }, name)))),
    h('main', {}, content),
    undo && h('div', { class: 'toast', role: 'status' }, `${undo.name} is hidden.`, h('button', { class: 'button yellow', 'data-key': 'undo', onClick: () => unhide(undo.key) }, 'Undo')));
}

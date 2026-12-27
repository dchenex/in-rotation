// The pieces the three tabs share: the header, a cover, a wooden shelf and the yellow rack.
import { shortDate } from '../rules/text.js';
import { h } from './dom.js';

/** Apple's covers come in any size, so ask for one that fits. */
const sized = (address, pixels) => address.replace(/\/\d+x\d+bb\b/, `/${pixels}x${pixels}bb`);

/** The picture alone. With no cover, or one that won't load, a plain record shows instead. */
export function picture(address, pixels, alt = '') {
  const image = address && h('img', { src: sized(address, pixels), alt, decoding: 'async', onError: event => event.target.remove() });
  return h('span', { class: 'picture' }, image);
}

/** A cover you can pick. `sticker` is { text, tone } and size is 'big', 'small' or 'single'. */
export function cover(release, { size = 'big', sticker, onPick }) {
  return h('button', {
    class: `cover ${size}`, 'data-key': `cover-${release.id}`, onClick: onPick,
    'aria-label': `${release.artistName}, ${release.title}`,
  },
  size === 'single' && h('span', { class: 'vinyl', 'aria-hidden': 'true' }),
  picture(release.cover, size === 'big' ? 440 : 300),
  sticker && h('span', { class: `sticker ${sticker.tone}` }, sticker.text));
}

/** Long titles and names stop at two lines. Point at one to read the rest. */
export const caption = (release, extra) => h('div', { class: 'caption' },
  h('strong', { class: 'clip', title: release.title }, release.title),
  h('span', { class: 'clip', title: release.artistName }, release.artistName), extra && h('span', {}, extra));

export function moreButton(key, shown, total, onMore) {
  return shown < total && h('button', { class: 'button line', 'data-key': `more-${key}`, onClick: onMore }, 'Show more');
}

/** A row or more of covers on wood. `tone` picks each release's sticker color. */
export function shelf({ key, title, label, releases, shown, small, tone = () => 'red', onMore, onPick }) {
  const visible = releases.slice(0, shown);
  const across = small ? 7 : 5;
  // Empty places keep the wood running to the end of the last row.
  const gaps = (across - (visible.length % across)) % across;
  return h(title ? 'section' : 'div', { class: 'shelf-group' },
    title && h('h2', { class: 'sign' }, title),
    label && h('h3', {}, label),
    h('div', { class: `shelf ${small ? 'small' : ''}` },
      visible.map(release => h('div', { class: 'place' },
        cover(release, { size: small ? 'small' : 'big', sticker: { text: shortDate(release.date), tone: tone(release) }, onPick: () => onPick(release, releases) }),
        h('div', { class: 'wood' }), caption(release))),
      Array.from({ length: gaps }, () => h('div', { class: 'place gap', 'aria-hidden': 'true' }, h('div', { class: 'wood' })))),
    moreButton(key, shown, releases.length, onMore));
}

/** The yellow rack for singles and EPs. */
export function rack({ key, label, releases, shown, onMore, onPick }) {
  return [label && h('h3', {}, label),
    h('div', { class: 'rack' }, releases.slice(0, shown).map(release => h('div', {},
      cover(release, { size: 'single', onPick: () => onPick(release, releases) }),
      caption(release, `${shortDate(release.date)}${release.type === 'ep' ? ', EP' : ''}`)))),
    moreButton(key, shown, releases.length, onMore)];
}

export const pill = (text, on, onClick, key) => h('button', { class: 'pill', 'aria-pressed': String(on), 'data-key': key ?? `pill-${text}`, onClick }, text);

/** The blue header with folder tabs, around whichever tab is open. */
export function frame({ tab, tabs, undo }, { openTab, unhide }, ...content) {
  return h('div', { class: 'shop' },
    h('header', { class: 'top' },
      h('h1', { class: 'logo' }, 'In Rotation'),
      tabs.length > 1 && h('nav', { 'aria-label': 'Sections' }, tabs.map(({ id, name }) =>
        h('button', { class: 'tab', 'data-key': `tab-${id}`, 'aria-current': id === tab ? 'page' : null, onClick: () => openTab(id) }, name)))),
    h('main', {}, content),
    undo && h('div', { class: 'toast', role: 'status' }, `${undo.name} is hidden.`, h('button', { class: 'button yellow', 'data-key': 'undo', onClick: () => unhide(undo.key) }, 'Undo')));
}

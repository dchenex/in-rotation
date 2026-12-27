// Draws the Best by year tab: pick a year and a ranking, No. 1 large, 2 to 10 as rows.
// app.js works out the ranking and swaps the result onto the page.
import { aotyYearLink, openBeside } from '../links.js';
import { count, longDate } from '../rules/text.js';
import { h } from './dom.js';
import { cover, frame, picture, pill } from './parts.js';

const PROBLEMS = {
  private: 'stats.fm is keeping your albums private. Open Settings there, then Privacy, and turn on Top albums.',
  down: 'stats.fm isn’t answering, so your own plays aren’t here.',
};

/** How each critics' list was made. A vote and an average score can favor different albums. */
const KINDS = { vote: 'a yearly vote by music critics', scores: 'ranked by the average score in critics’ reviews' };

export function renderBestOf(state, actions) {
  const { year, years, by, list, ready, today, played, problem, ranked, line } = state;
  if (!ready) return frame(state, actions, h('p', { role: 'status' }, 'Getting the lists…'));
  const releases = ranked.map(one => one.release);
  const pick = release => actions.open(release, releases, line);
  const [first, ...rest] = ranked;
  const critics = pill('Critics’ ranking', by === 'critics', () => actions.pickRanking('critics'));
  critics.disabled = !list;

  return frame(state, actions,
    h('div', { class: 'row', role: 'group', 'aria-label': 'Year' }, years.map(one => pill(String(one), one === year, () => actions.pickYear(one)))),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Ranking' }, critics, pill('My ranking', by === 'mine', () => actions.pickRanking('mine'))),
    h('div', {},
      h('h2', { class: 'sign big' }, by === 'critics' ? `Critics’ best albums of ${year}` : `Your most played albums from ${year}`),
      h('p', {}, by === 'critics'
        ? ['The top 10 from ', h('a', { href: list.source, target: '_blank', rel: 'noopener' }, list.name), `, ${KINDS[list.kind]}. `, list.asOf && `Scores as of ${longDate(list.asOf)}. `]
        : [`Albums that came out in ${year}${today.startsWith(String(year)) ? ' so far' : ''}, ranked by how often you’ve played them. `, !list && `There’s no ${year} critics’ list here. `],
      h('a', { href: aotyYearLink(year), target: '_blank', rel: 'noopener', onClick: event => { event.preventDefault(); openBeside(event.currentTarget.href); } }, `AOTY’s ${year} list`))),
    problem ? h('div', { class: 'status' }, h('p', { class: 'notice' }, PROBLEMS[problem] ?? PROBLEMS.down, ' ', h('button', { class: 'button line', 'data-key': 'best-again', onClick: actions.loadBest }, 'Try again')))
      : !played && h('p', { role: 'status' }, 'Getting your most played albums from stats.fm…'),
    played && !first && h('p', { class: 'lead' }, `None of your 2,000 most played albums came out in ${year}`),
    first && h('div', { class: 'best' },
      h('div', { class: 'number-one' },
        cover(first.release, { sticker: { text: '1', tone: 'red' }, onPick: () => pick(first.release) }),
        h('div', { class: 'wood' }),
        h('div', { class: 'caption' }, h('strong', {}, first.release.title), h('span', { class: 'by' }, first.release.artistName), h('span', {}, first.note))),
      rest.length > 0 && h('div', { class: 'ranked' }, rest.map(({ release, rank, plays }) =>
        h('button', { class: 'ranked-row', 'data-key': `cover-${release.id}`, 'aria-label': `${release.artistName}, ${release.title}`, onClick: () => pick(release) },
          h('span', { class: 'place-number' }, rank),
          picture(release.cover, 130),
          h('span', { class: 'names' }, h('strong', { class: 'clip', title: release.title }, release.title), release.artistName),
          h('span', { class: 'plays' }, plays > 0 && count(plays, 'play')))))));
}

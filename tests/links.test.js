// Checks the links to Spotify and AOTY.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spotifyLink, aotyLink, aotyYearLink } from '../js/links.js';

const release = { artistName: 'Simon & Garfunkel', title: 'Who? "Me"/You' };
test('Spotify opens an album search', () => {
  assert.equal(spotifyLink(release), 'https://open.spotify.com/search/Simon%20%26%20Garfunkel%20Who%3F%20%22Me%22%2FYou/albums');
});
test('Spotify opens the album itself once it’s known', () => {
  assert.equal(spotifyLink(release, 'spotify:album:abc'), 'https://open.spotify.com/album/abc');
});
test('AOTY opens a search, with awkward characters kept', () => {
  const url = new URL(aotyLink(release));
  assert.equal(url.host, 'www.albumoftheyear.org');
  assert.equal(url.searchParams.get('q'), 'Simon & Garfunkel Who? "Me"/You');
  assert.equal([...url.searchParams].length, 1);
});
test('AOTY year list', () => assert.match(aotyYearLink(2024), /^https:\/\/www\.albumoftheyear\.org\/.*2024/));

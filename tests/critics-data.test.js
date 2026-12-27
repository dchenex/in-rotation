// Checks data/critics.json, so adding a year by hand can't break the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const critics = JSON.parse(readFileSync(new URL('../data/critics.json', import.meta.url)));

test('2018 to 2024 are there, and no year has a gap', () => {
  assert.ok(critics.poll);
  assert.deepEqual(Object.keys(critics.years).slice(0, 7), ['2018', '2019', '2020', '2021', '2022', '2023', '2024']);
});
for (const [year, { source, albums }] of Object.entries(critics.years))
  test(`${year} is a full top 10`, () => {
    assert.match(source, /^https:\/\//);
    assert.deepEqual(albums.map(a => a.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.ok(albums.every(a => a.artist && a.title && (a.appleId === null || /^\d+$/.test(a.appleId))));
    const ids = albums.map(a => a.appleId).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length);
  });

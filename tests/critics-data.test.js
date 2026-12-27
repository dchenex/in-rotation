// Checks data/critics.json, so adding a year by hand can't break the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const critics = JSON.parse(readFileSync(new URL('../data/critics.json', import.meta.url)));

test('2015 to 2026 are there, with no year missing', () => {
  assert.deepEqual(Object.keys(critics.years).slice(0, 12), Array.from({ length: 12 }, (_, i) => String(2015 + i)));
});
for (const [year, { name, kind, asOf, source, albums }] of Object.entries(critics.years))
  test(`${year} is a full top 10`, () => {
    assert.match(source, /^https:\/\//);
    assert.ok(name && ['vote', 'scores'].includes(kind));
    if (asOf) assert.match(asOf, /^\d{4}-\d\d-\d\d$/);
    assert.deepEqual(albums.map(a => a.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.ok(albums.every(a => a.artist && a.title && (a.appleId === null || /^\d+$/.test(a.appleId))));
    const ids = albums.map(a => a.appleId).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length);
  });

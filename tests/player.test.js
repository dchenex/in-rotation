// Checks that one clip plays at a time, using a stand-in for the browser's audio player.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../js/services/player.js';

class FakeAudio extends EventTarget {
  src = ''; playing = false; currentTime = 0; blocked = false;
  async play() { if (this.blocked) throw new DOMException('no', 'NotSupportedError'); this.playing = true; }
  pause() { this.playing = false; }
}
const song = id => ({ id, previewUrl: `https://clips/${id}` });
function setup() {
  const audio = new FakeAudio(), said = [], player = createPlayer(audio);
  player.onChange(s => said.push(s));
  return { audio, said, player };
}
test('a second clip replaces the first', () => {
  const { audio, said, player } = setup();
  player.toggle(song('a')); player.toggle(song('b'));
  assert.deepEqual([audio.src, audio.playing, said.at(-1)], ['https://clips/b', true, { songId: 'b', failed: false }]);
});
test('pressing the same one stops it', () => {
  const { audio, said, player } = setup();
  player.toggle(song('a')); player.toggle(song('a'));
  assert.deepEqual([audio.playing, said.at(-1).songId], [false, null]);
});
test('the end of a clip resets', () => {
  const { audio, said, player } = setup();
  player.toggle(song('a')); audio.dispatchEvent(new Event('ended'));
  assert.deepEqual(said.at(-1), { songId: null, failed: false });
});
test('a clip that will not load says so', async () => {
  const one = setup();
  one.player.toggle(song('a')); one.audio.dispatchEvent(new Event('error'));
  assert.deepEqual(one.said.at(-1), { songId: null, failed: true });
  const two = setup(); two.audio.blocked = true;
  two.player.toggle(song('a')); await new Promise(setImmediate);
  assert.deepEqual(two.said.at(-1), { songId: null, failed: true });
});
test('a late failure of the first clip does not stop the second', async () => {
  const { audio, said, player } = setup();
  let fail; audio.play = () => new Promise((_, no) => { fail ??= no; });
  player.toggle(song('a')); player.toggle(song('b'));
  fail(new DOMException('replaced', 'AbortError')); await new Promise(setImmediate);
  assert.deepEqual(said.at(-1), { songId: 'b', failed: false });
});
test('a song with no clip is ignored', () => {
  const { said, player } = setup();
  player.toggle({ id: 'a', previewUrl: null });
  assert.deepEqual(said, []);
});
test('pausing from a keyboard counts as stopping', () => {
  const { said, audio, player } = setup();
  player.toggle(song('a')); audio.paused = true; audio.dispatchEvent(new Event('pause'));
  assert.deepEqual(said.at(-1), { songId: null, failed: false });
});
test('stop stops, once', () => {
  const { said, audio, player } = setup();
  player.stop(); assert.equal(said.length, 0);
  player.toggle(song('a')); player.stop();
  assert.deepEqual([audio.playing, said.length], [false, 2]);
});

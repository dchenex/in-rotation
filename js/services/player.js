// Plays Apple's 30-second clips, one at a time, straight from Apple's address.
// Used by the turntable. Clips are never downloaded or kept.

export function createPlayer(audio) {
  let playing = null; // the song that's on
  let tell = () => {};

  function finish(failed) {
    if (!playing) return;
    playing = null;
    tell({ songId: null, failed });
  }

  audio.addEventListener('ended', () => finish(false));
  audio.addEventListener('error', () => finish(true));
  // A keyboard or headset key can pause the clip without us.
  audio.addEventListener('pause', () => { if (audio.paused) finish(false); });

  function stop() {
    if (!playing) return;
    audio.pause();
    finish(false);
  }

  return {
    toggle(song) {
      if (!song.previewUrl) return;
      if (playing?.id === song.id) { stop(); return; }
      playing = song;
      audio.src = song.previewUrl;
      tell({ songId: song.id, failed: false });
      // Starting another clip also ends up here, so only listen to the clip that's still on.
      audio.play()?.catch(() => { if (playing === song) finish(true); });
    },
    stop,
    onChange(fn) { tell = fn; },
  };
}

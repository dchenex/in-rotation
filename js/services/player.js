// Presses play and pause in your Spotify app, and keeps the turntable in step with it.
// Used by app.js. It asks Spotify every few seconds what's on, because the record moves to the next song by itself.

const EVERY_MS = 5000;
const SETTLE_MS = 6000; // Spotify can take a moment to report a song that was just started

/** Where to play: wherever Spotify is already on, or else the kind of device you're holding. Never a TV nobody picked. */
export function pickDevice(devices, onPhone) {
  return devices.find(one => one.active) ?? devices.find(one => one.type === (onPhone ? 'smartphone' : 'computer')) ?? null;
}

export function createPlayer({ spotify, onPhone = false, now = Date.now, later = setTimeout, cancel = clearTimeout }) {
  let tell = () => {};
  let on = null;     // what's playing: { song, record, device, since }
  let turn = 0;      // goes up with each press, so a late answer to an old press is ignored
  let timer = null;
  let line = Promise.resolve(); // commands go one at a time, so a pause can't overtake its play

  const inLine = work => { line = line.then(work, work); return line; };
  const say = (problem = null) => tell({ songId: on?.song.id ?? null, device: on?.device?.name ?? '', secret: on?.device?.private ?? false, problem });

  function end(problem) {
    cancel(timer);
    on = null;
    say(problem);
  }

  function watch(mine) {
    cancel(timer);
    timer = later(async () => {
      let heard;
      try { heard = await spotify.nowPlaying(); } catch { if (mine === turn) watch(mine); return; } // ask again next time
      if (mine !== turn || !on) return;
      const { record, song, since } = on;
      const next = heard && (record.songs.find(one => record.uris.get(one.id) === heard.uri) ?? record.songs.find(one => record.uris.has(one.id) && one.name === heard.name));
      if (next?.id !== song.id && now() - since < SETTLE_MS) return watch(mine);
      if (!next) return end();
      if (next.id !== song.id) { on = { ...on, song: next }; say(); }
      watch(mine);
    }, EVERY_MS);
  }

  function stop() {
    if (!on) return;
    const { device } = on;
    turn += 1;
    end();
    // Without a device, the press never got as far as Spotify.
    inLine(() => device && spotify.pause(device.id).catch(() => {})); // it may be paused already
  }

  return {
    /** Plays a song, or stops it if it's on. `record` is the whole album: { album, songs, uris }. */
    toggle(song, record) {
      const uri = record.uris.get(song.id);
      if (!uri) return line;
      if (on?.song.id === song.id) { stop(); return line; }
      const mine = ++turn;
      cancel(timer);
      on = { song, record, device: on?.device ?? null, since: now() };
      say();
      return inLine(async () => {
        if (mine !== turn) return;
        try {
          const device = pickDevice(await spotify.devices(), onPhone);
          if (mine !== turn) return;
          if (!device) return end('no-device');
          on = { ...on, device, since: now() }; // from here, stopping also pauses Spotify
          await spotify.play(device.id, record.album, uri);
          if (mine !== turn) return;
          say();
          watch(mine);
        } catch (error) {
          if (mine === turn) end(error.reason ?? 'down');
        }
      });
    },
    stop,
    onChange(fn) { tell = fn; },
  };
}

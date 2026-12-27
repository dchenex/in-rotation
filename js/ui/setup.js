// The first screen: asks for a stats.fm username, and says what's wrong when it can't be used.
// app.js shows it on a first visit, after "change", or when stats.fm refuses the name.
import { h } from './dom.js';

export function problem(reason, name) {
  if (reason === 'not-found') return `stats.fm has no one called “${name}”. Check the spelling, or copy the name from your profile’s address.`;
  if (reason === 'private') return `“${name}” is private. On stats.fm, open Settings, then Privacy, and turn on Profile and Top artists. Then try again.`;
  return 'stats.fm isn’t answering right now. Try again in a few minutes.';
}

/** state: { name, looking, reason, canCancel } */
export function renderSetup({ name, looking, reason, canCancel }, { submit, cancel }) {
  return h('main', { class: 'setup' },
    h('h1', { class: 'logo' }, 'In Rotation'),
    h('p', {}, 'New releases from the artists you’ve played most.'),
    h('form', { onSubmit: event => { event.preventDefault(); submit(new FormData(event.target).get('username').trim()); } },
      h('label', { for: 'username' }, 'stats.fm username'),
      h('input', { id: 'username', name: 'username', 'data-key': 'username', required: true, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', value: name || null }),
      h('div', { class: 'row' },
        h('button', { class: 'button yellow', 'data-key': 'find', disabled: looking }, 'Find new releases'),
        canCancel && h('button', { class: 'button white', type: 'button', 'data-key': 'cancel', onClick: cancel }, 'Cancel'))),
    h('p', { role: 'status' }, looking ? `Looking up ${name}…` : reason ? problem(reason, name) : 'Your profile needs to be public. Nothing leaves this browser except the lookup.'));
}

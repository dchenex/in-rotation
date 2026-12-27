// Builds page elements safely and swaps them in without losing your place.
// Every screen uses `h`. Text goes in as text, so a title like "<b>" shows exactly as written.

/** h('p', { class: 'note' }, 'Hello') makes <p class="note">Hello</p>. onClick and friends add listeners. */
export function h(tag, props, ...children) {
  return fill(document.createElement(tag), props, children);
}

/** The same for drawings, which browsers keep in a separate family of elements. */
export function svg(tag, props, ...children) {
  return fill(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children);
}

function fill(element, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2).toLowerCase(), value);
    else element.setAttribute(name, value === true ? '' : value);
  }
  // Text nodes only ever show their characters. Nothing in them can become an element.
  element.append(...children.flat(Infinity).filter(child => child || child === 0));
  return element;
}

const byKey = (root, key) => key && root.querySelector(`[data-key="${CSS.escape(key)}"]`);

/** Swaps what's inside `root`, keeping the scroll position, the focus, and half-typed text. */
export function replaceContent(root, ...nodes) {
  const top = window.scrollY;
  const focused = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const { selectionStart: from, selectionEnd: to } = focused && document.activeElement.matches('input') ? document.activeElement : {};
  const typed = [...root.querySelectorAll('input[data-key]')].map(input => [input.dataset.key, input.value]);
  const strips = [...root.querySelectorAll('[data-strip]')].map(strip => [strip.dataset.strip, strip.scrollLeft]);
  root.replaceChildren(...nodes);
  for (const [key, value] of typed) { const input = byKey(root, key); if (input) input.value = value; }
  for (const [key, left] of strips) { const strip = root.querySelector(`[data-strip="${CSS.escape(key)}"]`); if (strip) strip.scrollLeft = left; }
  const again = byKey(root, focused);
  again?.focus({ preventScroll: true });
  if (Number.isInteger(from)) again?.setSelectionRange?.(from, to); // the cursor stays where you were typing
  window.scrollTo(0, top);
}

export function focusKey(root, key) {
  const element = byKey(root, key);
  element?.focus({ preventScroll: true });
  return Boolean(element);
}

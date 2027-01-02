const player = document.getElementById('turntable');
const find = selector => player.querySelector(selector);
const audio = find('audio');
const deck = find('.vinyl-deck');
const mat = find('.vinyl-mat');
const shelf = find('.vinyl-shelf');
const status = find('.vinyl-status');
const play = find('.vinyl-play');
const eject = find('.vinyl-eject');
const seek = find('.vinyl-seek');
const elapsed = find('.vinyl-time');
const total = find('.vinyl-total');
const tracks = document.getElementById('ep-tracks');
const playbackBase = 'https://us-central1-half-awake-eyes.cloudfunctions.net/vinylPlayback/';
const opener = document.createElement('button');
opener.type = 'button';
opener.className = 'vinyl-open';
opener.setAttribute('aria-haspopup', 'dialog');
opener.setAttribute('aria-controls', player.id);
opener.setAttribute('aria-label', 'Open vinyl player');
document.querySelector('.sleeve').append(opener);

let current = null;
let drag = null;
let gesture = null;
let seating = null;
const firstGroove = 27.5;
const lastGroove = 54;
const dropAngle = firstGroove - 5; // Allow a small margin outside the first groove.

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function updateProgress() {
  if (gesture?.cue) return;
  displayPosition(audio.currentTime || 0);
}

function displayPosition(position) {
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  const progress = duration ? position / duration : 0;
  seek.disabled = !duration;
  seek.max = duration || 1;
  seek.value = position;
  seek.style.setProperty('--progress', progress * 100 + '%');
  seek.setAttribute('aria-valuetext', clock(position) + ' of ' + clock(duration));
  elapsed.textContent = clock(position);
  total.textContent = clock(duration);
  deck.style.setProperty('--groove', firstGroove + progress * (lastGroove - firstGroove) + 'deg');
}

function syncControls() {
  const running = !audio.paused && !audio.ended;
  play.setAttribute('aria-label', running ? 'Pause' : 'Play');
  play.disabled = eject.disabled = !current;
  player.classList.toggle('is-playing', running);
  if (audio.paused) player.classList.remove('is-spinning');
}

function playRecord() {
  const record = current;
  audio.play().catch(error => {
    if (record !== current || error.name === 'AbortError') return;
    status.classList.add('is-error');
    status.textContent = error.name === 'NotAllowedError' ? 'Press play to start.' : 'Press play to retry.';
    syncControls();
  });
}

function selectRecord(record) {
  releaseDeck();
  seating?.cancel();
  if (current === record) {
    if (audio.paused) playRecord();
    return;
  }
  current?.button.setAttribute('aria-pressed', 'false');
  current = record;
  record.button.setAttribute('aria-pressed', 'true');
  audio.src = record.src;
  const vinyl = record.disc.cloneNode(true);
  vinyl.classList.add('vinyl-disc');
  mat.replaceChildren(vinyl);
  player.classList.remove('is-spinning');
  status.classList.remove('is-error');
  status.textContent = record.title;
  updateProgress();
  syncControls();
  playRecord();
}

function ejectRecord() {
  releaseDeck();
  seating?.cancel();
  if (!current) return;
  current.button.setAttribute('aria-pressed', 'false');
  current = null;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  mat.replaceChildren();
  player.classList.remove('is-spinning');
  status.classList.remove('is-error');
  status.textContent = 'Choose a record';
  updateProgress();
  syncControls();
}

audio.addEventListener('playing', () => {
  if (!current || audio.paused) return;
  player.classList.add('is-spinning');
  status.classList.remove('is-error');
  status.textContent = current.title;
});
audio.addEventListener('waiting', () => player.classList.remove('is-spinning'));
for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, syncControls);
for (const event of ['durationchange', 'timeupdate']) audio.addEventListener(event, updateProgress);
audio.addEventListener('error', () => {
  if (!current) return;
  audio.pause();
  syncControls();
  status.classList.add('is-error');
  status.textContent = 'Press play to retry.';
});
seek.addEventListener('input', () => {
  audio.currentTime = Number(seek.value);
  updateProgress();
});
play.addEventListener('click', () => {
  if (!current || gesture?.cue) return;
  if (audio.error) audio.load();
  if (audio.paused) playRecord();
  else audio.pause();
});
eject.addEventListener('click', () => {
  const button = current?.button;
  ejectRecord();
  button?.focus({ preventScroll: true });
});

// Keep the bearing, counterweight and pickup solid when the deck tilts.
function buildArm() {
  for (const drum of deck.querySelectorAll('.arm-cylinder')) {
    const polished = drum.matches('.arm-shaft, .arm-socket, .arm-weight');
    for (let angle = 0; angle < 360; angle += 15) {
      const facet = document.createElement('i');
      const light = (1 + Math.cos((angle - (polished ? 331 : 207)) * Math.PI / 180)) / 2;
      const reflection = Math.pow(light, 16) + .34 * Math.pow(1 - light, 8);
      const shade = polished ? 43 + 90 * light + 120 * reflection : 15 + 24 * light + 53 * reflection;
      facet.style.setProperty('--angle', angle + 'deg');
      facet.style.setProperty('--shade', Math.round(shade));
      drum.append(facet);
    }
  }
}

const chassis = find('.vinyl-chassis');
const bridge = find('.vinyl-bridge');
const arm = bridge.querySelector('.vinyl-arm');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function resetView() {
  chassis.style.removeProperty('--yaw');
  chassis.style.removeProperty('--pitch');
}
deck.addEventListener('dblclick', event => {
  if (!arm.contains(event.target)) resetView();
});

// The SVG viewport stays fixed while its arm swings about the bearing at (439, 76).
function pointerAngle(event) {
  const x = event.offsetX * 520 / bridge.clientWidth;
  const y = event.offsetY * 370 / bridge.clientHeight;
  return Math.atan2(439 - x, y - 76) * 180 / Math.PI;
}

function releaseDeck() {
  if (!gesture) return;
  const { surface, id, cue } = gesture;
  gesture = null;
  if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
  if (!cue) return;
  deck.classList.remove('is-cueing');
  deck.style.removeProperty('--cue-angle');
  updateProgress();
}

deck.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || gesture || drag) return;
  const cue = arm.contains(event.target);
  const surface = cue ? bridge : deck;
  surface.setPointerCapture(event.pointerId);
  const view = getComputedStyle(chassis);
  gesture = {
    surface, id: event.pointerId, cue, x: event.clientX, y: event.clientY,
    yaw: parseFloat(view.getPropertyValue('--yaw')),
    pitch: parseFloat(view.getPropertyValue('--pitch'))
  };
  if (cue) {
    const matrix = new DOMMatrix(getComputedStyle(arm).transform);
    gesture.angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
    gesture.offset = gesture.angle - pointerAngle(event);
    gesture.running = !audio.paused;
    deck.style.setProperty('--cue-angle', gesture.angle + 'deg');
    deck.classList.add('is-cueing');
    audio.pause();
  }
});

deck.addEventListener('pointermove', event => {
  if (gesture?.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
  gesture.moved = true;
  if (!gesture.cue) {
    const scale = 55 / chassis.clientWidth;
    chassis.style.setProperty('--yaw', clamp(gesture.yaw - dx * scale, -10, 10) + 'deg');
    chassis.style.setProperty('--pitch', clamp(gesture.pitch - dy * scale, 32, 51) + 'deg');
    return;
  }
  gesture.angle = clamp(pointerAngle(event) + gesture.offset, 0, lastGroove);
  deck.style.setProperty('--cue-angle', gesture.angle + 'deg');
  // Preview the time without streaming a new part of the song on each pointer move.
  if (Number.isFinite(audio.duration)) {
    const fraction = clamp((gesture.angle - firstGroove) / (lastGroove - firstGroove), 0, 1);
    gesture.position = Math.min(audio.duration - .5, audio.duration * fraction);
    displayPosition(gesture.angle >= dropAngle ? gesture.position : audio.currentTime);
  }
});

deck.addEventListener('pointerup', event => {
  if (gesture?.id !== event.pointerId) return;
  const { cue, moved, angle, position, running } = gesture;
  releaseDeck();
  if (!cue || !current) return;
  if (!moved) {
    if (!running) playRecord();
    return;
  }
  if (angle < dropAngle || position == null) return;
  audio.currentTime = position;
  updateProgress();
  playRecord();
});
deck.addEventListener('lostpointercapture', event => {
  if (gesture?.id !== event.pointerId) return;
  const resume = gesture.running;
  releaseDeck();
  if (resume && current && player.open) playRecord();
});

// Keep taps and keyboard activation native. Only lift a disc after a deliberate drag.
function overDeck(event) {
  const rect = deck.getBoundingClientRect();
  return event.clientX >= rect.left && event.clientX <= rect.right &&
    event.clientY >= rect.top && event.clientY <= rect.bottom;
}

function clearDrag() {
  drag?.ghost?.remove();
  drag?.record.button.classList.remove('is-lifted');
  deck.classList.remove('is-target');
  drag = null;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');

function liftRecord(record) {
  const slot = record.button.getBoundingClientRect();
  const platter = mat.getBoundingClientRect();
  const size = Math.min(slot.width * .91, platter.width * .97);
  const ghost = record.disc.cloneNode(true);
  ghost.classList.add('vinyl-ghost');
  ghost.style.setProperty('--size', size + 'px');
  player.append(ghost);
  record.button.classList.add('is-lifted');
  return { ghost, size, left: slot.left + slot.width / 2, top: slot.top, platter };
}

// Keep the bottom of the record behind the sleeve until the listener pulls it clear.
function pullRecord(event) {
  const { ghost, size, left, top } = drag;
  const distance = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
  const lift = still.matches ? 1 : Math.min(1, distance / (size * .58));
  const grip = top + size * .36;
  ghost.style.left = left + (event.clientX - left) * lift + 'px';
  ghost.style.top = grip + (event.clientY - grip) * lift + 'px';
  ghost.style.setProperty('--hidden', (1 - lift) * 85 + '%');
}

// A single activation provides the same lift and placement without requiring a drag.
function placeRecord(record) {
  if (current === record || still.matches) {
    selectRecord(record);
    return;
  }
  selectRecord(record);
  const { ghost, size, left, top, platter } = liftRecord(record);
  const endX = platter.left + platter.width / 2;
  const endY = platter.top + platter.height / 2;
  const flight = ghost.animate([
    { left: left+'px', top: top + size * .36+'px', clipPath:'inset(0 0 85% 0)' },
    { left: left+'px', top: Math.max(player.getBoundingClientRect().top + size / 2, top - size * .23)+'px', clipPath:'inset(0)', offset:.45 },
    { left: endX+'px', top: endY+'px', clipPath:'inset(0)' }
  ], { duration: 540, easing: 'ease-in-out' });
  seating = flight;
  flight.onfinish = flight.oncancel = () => {
    ghost.remove();
    record.button.classList.remove('is-lifted');
    if (seating === flight) seating = null;
  };
  mat.firstElementChild.classList.add('in-flight');
}

function mountRecord(row) {
  const id = row.dataset.record;
  if (!/^0[1-6]$/.test(id)) return;
  const title = row.querySelector('.duration').previousElementSibling.textContent.trim();
  const number = row.querySelector('.number').textContent.trim();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vinyl-choice';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', 'Play ' + title);
  const disc = document.createElement('span');
  disc.className = 'vinyl-pressing';
  disc.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'vinyl-label';
  label.textContent = number;
  disc.append(label);
  const name = document.createElement('span');
  name.className = 'vinyl-title';
  name.textContent = title;
  const length = document.createElement('span');
  length.className = 'vinyl-length';
  length.textContent = row.querySelector('.duration').textContent;
  const grip = document.createElement('span');
  grip.className = 'vinyl-disc';
  const mouth = document.createElement('span');
  mouth.className = 'vinyl-mouth';
  mouth.append(disc);
  const jacket = document.createElement('span');
  jacket.className = 'vinyl-jacket';
  const catalogue = document.createElement('span');
  catalogue.className = 'vinyl-catalogue';
  catalogue.textContent = number;
  jacket.append(catalogue, name, length);
  grip.append(mouth, jacket);
  button.append(grip);
  shelf.append(button);
  const record = { button, disc, title, src: playbackBase + id };
  let suppressClick = false;
  button.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) placeRecord(record);
    suppressClick = false;
  });
  button.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (current === record || !event.isPrimary || event.button !== 0 || drag || gesture) return;
    button.setPointerCapture(event.pointerId);
    drag = { record, id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  button.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
      Object.assign(drag, liftRecord(record));
    }
    pullRecord(event);
    deck.classList.toggle('is-target', overDeck(event));
  });
  button.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    suppressClick = !!drag.ghost;
    const dropped = suppressClick && overDeck(event);
    clearDrag();
    if (dropped) selectRecord(record);
  });
  button.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) clearDrag();
  });
}

tracks.querySelectorAll('[data-record]').forEach(mountRecord);
opener.addEventListener('click', () => {
  if (!find('.arm-base i')) buildArm();
  player.showModal();
  player.scrollTop = 0;
});
find('.vinyl-close').addEventListener('click', () => player.close());
player.addEventListener('click', event => {
  if (event.target !== player) return;
  const rect = player.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) player.close();
});
player.addEventListener('close', () => {
  clearDrag();
  ejectRecord();
  resetView();
});
window.addEventListener('pagehide', () => { if (player.open) player.close(); });
function syncRelease() {
  opener.hidden = tracks.hidden;
  if (tracks.hidden && player.open) player.close();
}
syncRelease();
new MutationObserver(syncRelease).observe(tracks, { attributeFilter: ['hidden'] });

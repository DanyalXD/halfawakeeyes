const links = [...document.querySelectorAll('#site-nav a[href^="#"]')];
const sections = links.map(link => document.querySelector(link.hash));
const header = document.querySelector('.site-header');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const hero = document.querySelector('.hero-image');
const shade = document.querySelector('.hero-shade');
const sleeve = document.querySelector('.sleeve');
const merch = document.querySelector('#merch');
const contact = document.querySelector('#contact');
const contactPhoto = contact.querySelector('.connect-image');

function setProgress(element, fraction) {
  const value = Math.min(1, Math.max(0, fraction)).toFixed(4);
  if (element.style.getPropertyValue('--scroll') !== value) {
    element.style.setProperty('--scroll', value);
  }
}

let pending = false;
function updatePage() {
  pending = false;
  const height = innerHeight;
  const marker = header.offsetHeight + Math.min(160, height * .22);
  const active = sections.findIndex(section => {
    const rect = section.getBoundingClientRect();
    return rect.top <= marker && rect.bottom > marker;
  });
  if (motion.matches) {
    // Read the stationary frames before moving any of their layers.
    const photo = hero.getBoundingClientRect();
    const store = merch.getBoundingClientRect();
    const signup = contact.getBoundingClientRect();
    const record = sleeve.getBoundingClientRect();
    const travelled = -photo.top / photo.height;
    setProgress(hero, travelled);
    setProgress(shade, travelled);
    shade.classList.toggle('is-offscreen', photo.bottom <= 0);
    setProgress(sleeve, (height - record.top) / ((height + record.height) / 2));
    setProgress(merch, (height - store.top) / (height * .65));
    setProgress(contactPhoto, (height - signup.top) / signup.height);
  }
  links.forEach((link, index) => {
    const current = index === active;
    if (link.hasAttribute('aria-current') === current) return;
    if (current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function queueUpdate() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(updatePage);
}
window.addEventListener('scroll', queueUpdate, { passive: true });
window.addEventListener('resize', queueUpdate);
window.addEventListener('pageshow', queueUpdate);
motion.addEventListener('change', queueUpdate);
if ('ResizeObserver' in window) {
  // The next show, release and store can change height after the first render.
  new ResizeObserver(queueUpdate).observe(document.querySelector('main'));
}
updatePage();

if ('IntersectionObserver' in window && motion.matches) {
  const observer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach(({ target }) => {
      target.classList.add('arrived');
      observer.unobserve(target);
    });
  });
  document.querySelectorAll('.release-copy, #contact > h2').forEach(el => observer.observe(el));
}

// Keep the timeline in sync with the EP track list, including release changes.
function setupSongTimeline() {
  const timeline = document.querySelector('.song-timeline');
  const list = document.getElementById('ep-tracks');
  if (!timeline || !list) return;

  const tracks = timeline.querySelector('.timeline-tracks');
  const caption = timeline.querySelector('.timeline-caption');
  const clock = seconds => [Math.floor(seconds / 60), seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  let elapsed = 0;

  function select(button) {
    tracks.querySelector('.is-active')?.classList.remove('is-active');
    button?.classList.add('is-active');
    caption.textContent = button?.getAttribute('aria-label') || '';
  }

  for (const duration of list.querySelectorAll('.track-list .duration')) {
    const length = duration.textContent.trim();
    const title = duration.previousElementSibling?.textContent.trim();
    if (!title || !/^\d+:[0-5]\d$/.test(length)) return;
    const [minutes, seconds] = length.split(':').map(Number);
    const segment = minutes * 60 + seconds;
    if (!segment) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.style.flexGrow = segment;
    button.setAttribute('aria-label', `${clock(elapsed)} · ${title} · ${length}`);
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') select(button);
    });
    button.addEventListener('focus', () => select(button));
    button.addEventListener('click', () => select(button));
    tracks.append(button);
    elapsed += segment;
  }
  if (!elapsed) return;
  timeline.querySelector('.timeline-end').textContent = clock(elapsed);
  tracks.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') select();
  });
  tracks.addEventListener('focusout', () => select());
  document.addEventListener('pointerdown', event => {
    if (!timeline.contains(event.target)) select();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') select();
  });

  function syncVisibility() {
    timeline.hidden = list.hidden;
    if (list.hidden) select();
  }
  syncVisibility();
  new MutationObserver(syncVisibility).observe(list, { attributeFilter: ['hidden'] });
}

setupSongTimeline();

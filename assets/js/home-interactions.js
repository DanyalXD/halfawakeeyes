const links = [...document.querySelectorAll('#site-nav a[href^="#"]')];
const sections = links.map(link => document.querySelector(link.hash));
const header = document.querySelector('.site-header');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const sleeve = document.querySelector('.sleeve');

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
    const record = sleeve.getBoundingClientRect();
    setProgress(sleeve, (height - record.top) / ((height + record.height) / 2));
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

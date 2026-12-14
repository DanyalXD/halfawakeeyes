const links = [...document.querySelectorAll('#site-nav a[href^="#"]')];
const sections = links.map(link => document.querySelector(link.hash));
const header = document.querySelector('.site-header');
let pending = false;
function updateSection() {
  pending = false;
  const marker = header.offsetHeight + Math.min(160, innerHeight * .22);
  const active = sections.findIndex(section => {
    const rect = section.getBoundingClientRect();
    return rect.top <= marker && rect.bottom > marker;
  });
  links.forEach((link, index) => {
    if (index === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function queueUpdate() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(updateSection);
}
window.addEventListener('scroll', queueUpdate, { passive: true });
window.addEventListener('resize', queueUpdate);
window.addEventListener('pageshow', queueUpdate);
updateSection();

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach(({ target }) => {
      target.classList.add('arrived');
      observer.unobserve(target);
    });
  }, { rootMargin: '0px 0px 5% 0px' });
  document.querySelectorAll('.music-content, #merch, #contact > h2, .signup-form').forEach(el => observer.observe(el));
}

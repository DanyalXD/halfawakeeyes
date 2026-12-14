import { showShare, addCountdown } from './fan-actions.js';
import { upcomingShows, ticketDestination, showPath } from './show-listings.js';
import { gigDetailLabel } from './gig-tools.js';
import { createEmailSignupService, firebaseConfig, getTrackingParams, PUBLIC_MIRROR_DOC_ID } from './public-site-utils.js?v=20261008-privacy-anchor';
import { applyHomeContent } from './home-content.js?v=20261214-store';
import { renderStore } from './store-content.js?v=20261214-feature';

const form = document.getElementById('home-signup');
const status = document.getElementById('signup-status');
const button = form.querySelector('button');
const details = document.getElementById('next-show-details');
const showLink = document.getElementById('next-show-link');

async function loadNextShow(db, doc, getDoc) {
  details.setAttribute('aria-busy', 'true');
  try {
    const snapshot = await getDoc(doc(db, 'gigs', PUBLIC_MIRROR_DOC_ID));
    const shows = upcomingShows(snapshot.data()?.items);
    if (!shows.length) {
      document.getElementById('next-show-title').textContent = 'Live dates';
      details.textContent = 'Be the first to hear about new shows.';
      showLink.href = '#contact';
      showLink.textContent = 'Get show updates';
      return;
    }
    const show = shows[0];
    const title = document.createElement('h2');
    const eventLink = document.createElement('a');
    eventLink.href = showPath(show);
    eventLink.textContent = show.event || 'Half Awake Eyes live';
    title.append(eventLink);
    const info = document.createElement('p');
    const date = document.createElement('time');
    date.dateTime = show.date;
    date.textContent = new Date(show.date).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    });
    info.append(date);
    const venue = [show.venue, show.city].filter(Boolean).join(', ');
    if (venue) info.append(' · ' + venue);
    details.replaceChildren(title, info);
    const label = gigDetailLabel(show);
    if (label) {
      const detail = document.createElement('p');
      detail.textContent = label;
      details.append(detail);
    }
    if (!['cancelled', 'postponed'].includes(show.status)) addCountdown(details, show.date);
    details.append(showShare(show));
    const ticketUrl = ticketDestination(show);
    if (ticketUrl) {
      showLink.href = ticketUrl;
      showLink.target = '_blank';
      showLink.rel = 'noopener noreferrer';
      showLink.textContent = 'Get tickets ↗';
    } else {
      showLink.href = eventLink.href;
      showLink.textContent = 'Show details';
    }
  } catch {
    details.textContent = 'Find upcoming shows and ticket information.';
  } finally {
    details.removeAttribute('aria-busy');
  }
}

async function initializeHome() {
  try {
    const [{ initializeApp, getApps }, { doc, getDoc, getFirestore, setDoc, serverTimestamp }] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js')
    ]);
    const db = getFirestore(getApps()[0] || initializeApp(firebaseConfig));
    void (async () => {
      const [homepage, store] = await Promise.allSettled([
        getDoc(doc(db, 'site-content', 'homepage')), getDoc(doc(db, 'site-content', 'store'))
      ]);
      try { if (homepage.status === 'fulfilled' && homepage.value.exists()) applyHomeContent(homepage.value.data(), document.getElementById('music')); } catch { /* Keep built-in content. */ }
      if (store.status === 'fulfilled' && store.value.exists()) {
        const merch = document.getElementById('merch');
        try {
          renderStore(store.value.data(), merch, { featured: true });
        } catch { /* Keep both built-in shirts if the store data is invalid. */ }
      }
    })();
    void loadNextShow(db, doc, getDoc);
    const { submitEmailSignup } = createEmailSignupService({
      db, doc, setDoc, serverTimestamp,
      getContext: () => ({ ...getTrackingParams(), pageName: 'home', pagePath: location.pathname })
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled || !form.reportValidity()) return;
      button.disabled = true;
      form.setAttribute('aria-busy', 'true');
      status.textContent = 'Joining the list…';
      try {
        await submitEmailSignup(form.elements.email.value.trim(), { label: 'Homepage signup' });
        form.reset();
        form.classList.add('joined');
        status.textContent = 'Thanks, you’re on the list. See you at a show.';
        status.tabIndex = -1;
        status.focus({ preventScroll: true });
      } catch {
        status.textContent = 'We couldn’t add this address. If you’ve joined before, no further action is needed. Otherwise, please email us.';
      } finally {
        button.disabled = false;
        form.removeAttribute('aria-busy');
      }
    });
    button.disabled = false;
    status.textContent = '';
  } catch {
    status.textContent = 'Signup is unavailable right now. Use the Email link below to ask to join the list.';
  }
}

void initializeHome();

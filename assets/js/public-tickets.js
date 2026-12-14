import { addCountdown, showShare } from './fan-actions.js';
import { gigDetailLabel, gigStatuses, normalizeGigDetails } from './gig-tools.js';
import { upcomingShows, ticketDestination, showPath, calendarFile } from './show-listings.js';
import { bindTicketAction } from './public-ticket-actions.js?v=20261008-privacy-anchor';
import { firebaseConfig, PUBLIC_MIRROR_DOC_ID } from './public-site-utils.js?v=20261008-privacy-anchor';

const list = document.getElementById('public-show-list');
const retry = document.getElementById('retry-shows');

function showRow(show) {
  const row = document.createElement('article');
  row.className = 'show-row';
  row.innerHTML = '<time class="show-date"><span></span><small></small></time><div class="show-info"><h2></h2><p></p></div><div class="show-actions"></div>';
  const date = new Date(show.date);
  const time = row.querySelector('time');
  time.dateTime = show.date;
  time.querySelector('span').textContent = show.date.slice(-2);
  time.querySelector('small').textContent = date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

  const info = row.querySelector('.show-info');
  const eventLink = document.createElement('a');
  eventLink.href = '../' + showPath(show);
  eventLink.textContent = show.event || 'Half Awake Eyes live';
  info.querySelector('h2').append(eventLink);
  info.querySelector('p').textContent = [show.venue, show.city].filter(Boolean).join(' · ');
  const details = gigDetailLabel({ ...show, status: 'available' });
  if (details) {
    const detail = document.createElement('p');
    detail.className = 'show-detail';
    detail.textContent = details;
    info.append(detail);
  }

  const actions = row.querySelector('.show-actions');
  const ticketUrl = ticketDestination(show);
  const { status } = normalizeGigDetails(show);
  if (ticketUrl) {
    const link = document.createElement('a');
    link.className = 'button button-solid';
    link.href = ticketUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Tickets';
    bindTicketAction(link, show);
    actions.append(link);
  } else {
    const label = document.createElement('span');
    label.className = 'show-status';
    label.textContent = status === 'available' ? 'Tickets TBA' : gigStatuses[status];
    actions.append(label);
  }
  if (status === 'available' || status === 'sold_out') {
    const save = document.createElement('a');
    save.className = 'save-date';
    save.textContent = 'Add to calendar';
    save.setAttribute('aria-label', 'Add to calendar: ' + eventLink.textContent + ' on ' + show.date);
    save.dataset.analyticsIgnore = '';
    save.download = 'half-awake-eyes-' + show.date + '.ics';
    save.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendarFile(show));
    actions.append(save);
  }
  if (status === 'available' || status === 'sold_out') addCountdown(info, show.date);
  actions.append(showShare(show));
  return row;
}

let reloadRequired = false;
async function fetchShows() {
  const [{ initializeApp, getApps }, { doc, getDoc, getFirestore }] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js')
  ]).catch(error => {
    // A failed module import can remain cached until the page reloads.
    reloadRequired = true;
    throw error;
  });
  const db = getFirestore(getApps()[0] || initializeApp(firebaseConfig));
  const snapshot = await getDoc(doc(db, 'gigs', PUBLIC_MIRROR_DOC_ID));
  return upcomingShows(snapshot.data()?.items);
}

async function loadShows() {
  if (reloadRequired) return location.reload();
  const retrying = !retry.hidden;
  retry.disabled = true;
  list.setAttribute('aria-busy', 'true');
  list.innerHTML = '<p class="show-state">Loading upcoming dates…</p>';
  let timer;
  try {
    const timeout = new Promise((_, reject) => { timer = setTimeout(reject, 12000); });
    const shows = await Promise.race([fetchShows(), timeout]);
    if (shows.length) list.replaceChildren(...shows.map(showRow));
    else list.innerHTML = '<p class="show-state">No upcoming dates announced. Check back soon.</p>';
    retry.hidden = true;
    if (retrying) list.focus();
  } catch {
    list.innerHTML = '<p class="show-state">Upcoming dates are unavailable right now. Please check again soon.</p>';
    retry.hidden = false;
    retry.disabled = false;
    if (retrying) retry.focus();
  } finally {
    clearTimeout(timer);
    list.removeAttribute('aria-busy');
  }
}

retry.addEventListener('click', loadShows);
void loadShows();

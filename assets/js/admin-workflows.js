import { overviewMarkup, setupOverview } from './admin-overview.js?v=20261214-workspace';
import { homeDefaults, validateHomeContent, safeContentUrl } from './home-content.js';
import { canBuyTickets, gigDetailLabel } from './gig-tools.js';
import { mountStore, setupStore } from './admin-store.js?v=20261005-sumup-collapse';

const $ = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fields = {
  releaseTitle: 'Release title', releaseDescription: 'Release introduction', releaseArtwork: 'Release artwork URL or asset path', firstTrack: 'Suggested first track',
  spotify: 'Spotify album URL', bandcamp: 'Bandcamp URL', youtube: 'YouTube URL',
  merchTitle: 'Merch title', merchPrice: 'Displayed price', merchAvailability: 'Sizes and availability', merchImage: 'Merch image URL or asset path', merchUrl: 'Shop product URL'
};

export function mountWorkflows() {
  const nav = document.querySelector('.dashboard-rail .nav');
  nav.insertAdjacentHTML('afterbegin', '<li class="nav-item"><a class="nav-link tab-label" href="#" data-page="overview">Overview</a></li>');
  nav.insertAdjacentHTML('beforeend', '<li class="nav-item"><a class="nav-link tab-label" href="#" data-page="homepage">Homepage</a></li>');
  mountStore();
  // Reuse the registered links so page routing and unsaved-change handling stay intact.
  const groups = [
    ['Workspace', ['overview', 'analytics', 'email']],
    ['Shows & sales', ['gigs', 'ticket-tracker', 'sumup']],
    ['Website', ['homepage', 'links', 'campaigns', 'store']]
  ];
  for (const [title, pages] of groups) {
    const label = document.createElement('li');
    label.className = 'nav-category';
    label.textContent = title;
    nav.append(label);
    for (const page of pages) nav.append(nav.querySelector('[data-page="' + page + '"]').parentElement);
  }
  nav.append(nav.querySelector('[data-page="settings"]').parentElement);
  const icons = {
    'ticket-tracker': '<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zM15 6v12"/>',
    sumup: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
    store: '<path d="M3 7h18l-2-4H5zM4 7v14h16V7M9 21v-8h6v8"/>',
    overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    analytics: '<path d="M4 20V10m8 10V4m8 16v-7"/>',
    gigs: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>',
    links: '<path d="m10 14 4-4m-6 6-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 12a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1"/>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    campaigns: '<path d="m3 10 17-6v16L3 14zM6 15l2 6h4l-2-5"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
    homepage: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12"/>'
  };
  nav.querySelectorAll('[data-page]').forEach(link => {
    link.insertAdjacentHTML('afterbegin', `<svg class="admin-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[link.dataset.page] || ''}</svg>`);
  });
  document.querySelector('.dashboard-content').insertAdjacentHTML('beforeend', `
    ${overviewMarkup(icons)}
    <div id="homepage-page" class="dashboard-page">
      <div class="summary-panel"><h2>Homepage</h2><p>Update the featured release and merch. Publishing changes the public homepage.</p></div>
      <form id="homepage-form" class="manager-card"><div class="workflow-grid">${Object.entries(fields).map(([key, label]) => `<label>${label}${["releaseDescription", "merchAvailability"].includes(key) ? `<textarea class="form-control" name="${key}" rows="3" maxlength="600" required>${escape(homeDefaults[key])}</textarea>` : `<input class="form-control" name="${key}" maxlength="600" required value="${escape(homeDefaults[key])}">`}</label>`).join('')}</div>
      <div class="workflow-actions"><button type="button" id="preview-homepage" class="btn ghost-button">Preview changes</button><button id="publish-homepage" class="btn btn-accent" disabled>Publish homepage</button></div><p id="homepage-status" role="status">Load this page to edit content.</p></form>
      <div id="homepage-preview" class="manager-card" hidden></div>
    </div>`);
}

export function setupWorkflows(api) {
  const { state, db, doc, getDoc, setDoc, updateDoc, setActivePage, callAdminEmailFunction } = api;
  const dirty = new Set();
  const loadOverview = setupOverview(api);
  let homeLoaded = false;
  let homeBusy = false;
  for (const kind of ['gigs', 'links']) {
    const panel = document.createElement('div'); panel.className = 'workflow-publish manager-card';
    panel.innerHTML = `<p id="${kind}-publish-status" role="status">Public publishing status will appear here.</p><button type="button" class="btn ghost-button" id="${kind}-publish-retry" hidden>Retry publishing</button>`;
    $(`${kind}-page`).prepend(panel);
    $(`${kind}-publish-retry`).addEventListener('click', async () => {
      const button = $(`${kind}-publish-retry`); button.disabled = true;
      try { await (kind === 'gigs' ? api.loadGigs() : api.loadLinks()); } finally { button.disabled = false; }
    });
  }
  function publishStatus(kind, message, failed = false) {
    $(`${kind}-publish-status`).textContent = message;
    $(`${kind}-publish-status`).parentElement.dataset.status = failed ? 'error' : message.startsWith('Published.') ? 'success' : 'pending';
    $(`${kind}-publish-retry`).hidden = !failed;
  }
  const tracked = ['gig-form', 'gig-edit-form', 'link-form', 'link-edit-form', 'homepage-form', 'campaign-form', 'store-form'];
  const markSaved = id => dirty.delete(id);
  const store = setupStore({ ...api, markSaved, isDirty: id => dirty.has(id) });
  function discard(id) { $(id)?.reset(); $(id)?.querySelector('.workflow-preview')?.remove(); dirty.delete(id); }
  const allowClose = id => !dirty.has(id) || (window.confirm('Discard your unsaved changes?') && (discard(id), true));
  tracked.forEach(id => {
    $(id)?.addEventListener('input', () => dirty.add(id));
    $(id)?.addEventListener('change', () => dirty.add(id));
    $(id)?.addEventListener('reset', () => dirty.delete(id));
  });
  window.addEventListener('beforeunload', event => { if (dirty.size) { event.preventDefault(); event.returnValue = ''; } });
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-page], [data-workflow-page], #sign-out')) return;
    if (dirty.size && !window.confirm('Discard unsaved changes and leave this page?')) { event.preventDefault(); event.stopImmediatePropagation(); }
    else [...dirty].forEach(discard);
  }, true);
  document.querySelectorAll('[data-workflow-page]').forEach(button => button.addEventListener('click', () => setActivePage(button.dataset.workflowPage)));
  const account = document.querySelector('.admin-account');
  document.addEventListener('click', event => {
    if (account?.open && !account.contains(event.target)) account.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && account?.open) { account.open = false; account.querySelector('summary').focus(); }
  });

  function previewCard(form, type) {
    const read = suffix => form.querySelector(`[id$="-${suffix}"]`)?.value.trim() || '';
    const isGig = type === 'gig';
    const title = read(isGig ? 'event' : 'title') || 'Untitled';
    const detail = isGig ? [read('date'), read('venue'), read('city')].filter(Boolean).join(' · ') : read('description');
    let output = form.querySelector('.workflow-preview');
    if (!output) { output = document.createElement('div'); output.className = 'workflow-preview'; output.setAttribute('aria-live', 'polite'); form.append(output); }
    const image = safeContentUrl(read('image-url'), true);
    output.innerHTML = `<small>Card preview · not published</small>${image ? `<p><img class="workflow-art" src="${escape(image)}" alt="Card artwork"></p>` : ''}<h3>${escape(title)}</h3><p>${escape(detail)}</p><span>${isGig ? read('ticket-url') ? 'Tickets available' : 'Ticket link not added' : escape(read('url'))}</span>`;
  }
  for (const [id, type] of [['gig-form','gig'], ['gig-edit-form','gig'], ['link-form','link'], ['link-edit-form','link']]) {
    const form = $(id);
    const button = document.createElement('button'); button.type = 'button'; button.className = 'btn ghost-button'; button.textContent = 'Preview card';
    button.addEventListener('click', () => previewCard(form, type)); form.append(button);
    form.addEventListener('input', () => { if (form.querySelector('.workflow-preview')) previewCard(form, type); });
  }
  for (const prefix of ['gig', 'gig-edit']) {
    const form = $(`${prefix}-form`);
    const grid = form.querySelector('.gig-form-grid, .gig-edit-grid');
    const advanced = document.createElement('details'); advanced.className = 'workflow-advanced full-span';
    advanced.innerHTML = '<summary>Advanced: prices, redirects and tracking</summary><div class="workflow-grid"></div>';
    for (const suffix of ['ticket-price', 'door-price', 'ticket-price-includes-fee', 'auto-redirect', 'meta-pixel-id']) {
      const control = $(`${prefix}-${suffix}`); const wrapper = control.closest('.full-span') || control.parentElement;
      advanced.lastElementChild.append(wrapper);
    }
    const save = grid.querySelector('button[type="submit"]');
    grid.insertBefore(advanced, save ? save.closest('.full-span') : null);
    form.querySelectorAll('input:not([type="checkbox"])').forEach(input => {
      if (input.labels.length) return;
      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.textContent = input.type === 'date' ? 'Gig date' :
        (input.placeholder || input.getAttribute('aria-label') || '').replace(/^Edit /, '');
      input.before(label);
    });
  }
  ['gig-edit-dialog', 'link-edit-dialog'].forEach(id => $(id).addEventListener('cancel', event => { if (!allowClose(id.replace('-dialog', '-form'))) event.preventDefault(); }));

  async function loadHomepage() {
    if (homeBusy || dirty.has('homepage-form')) return;
    homeBusy = true; homeLoaded = false; $('publish-homepage').disabled = true;
    $('homepage-status').textContent = 'Loading homepage content…';
    try {
      const snapshot = await getDoc(doc(db, 'site-content', 'homepage'));
      const values = { ...homeDefaults, ...(snapshot.exists() ? snapshot.data() : {}) };
      Object.keys(fields).forEach(key => { const input = $('homepage-form').elements[key]; input.value = values[key]; input.defaultValue = values[key]; });
      homeLoaded = true;
      $('homepage-status').textContent = snapshot.exists() ? 'Published content loaded.' : 'Current built-in content loaded. Your first publish will enable managed content.';
    } catch { $('homepage-status').textContent = 'Could not load content. Check your connection and that the updated access rules are deployed, then refresh.'; }
    finally { homeBusy = false; $('publish-homepage').disabled = !homeLoaded; if (state.activePage === 'homepage') api.updateHeroMeta(homeLoaded ? new Date().toLocaleString() : 'Unavailable'); }
  }
  function homeValues() { return validateHomeContent(Object.fromEntries(Object.keys(fields).map(key => [key, $('homepage-form').elements[key].value]))); }
  $('preview-homepage').addEventListener('click', () => {
    try {
      const d = homeValues(); const preview = $('homepage-preview'); preview.hidden = false;
      preview.innerHTML = `<p>Preview · not published</p><div class="workflow-grid"><article><img class="workflow-art" src="${escape(d.releaseArtwork)}" alt="Release artwork"><h3>${escape(d.releaseTitle)}</h3><p>${escape(d.releaseDescription)}</p><p>First listen? Try ${escape(d.firstTrack)}.</p><p>${['spotify','bandcamp','youtube'].map(key => `<a href="${escape(d[key])}" target="_blank" rel="noopener">${key} ↗</a>`).join(' · ')}</p></article><article><img class="workflow-art" src="${escape(d.merchImage)}" alt="Merch image"><h3>${escape(d.merchTitle)}</h3><p>${escape(d.merchPrice)} · ${escape(d.merchAvailability)}</p><a href="${escape(d.merchUrl)}" target="_blank" rel="noopener">Shop ↗</a></article></div>`;
    } catch(error) { $('homepage-status').textContent = error.message; }
  });
  $('homepage-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!homeLoaded || homeBusy) return;
    try {
      const values = homeValues(); homeBusy = true; $('publish-homepage').disabled = true;
      $('homepage-status').textContent = 'Publishing…';
      await setDoc(doc(db, 'site-content', 'homepage'), { ...values, updatedAt: new Date() });
      Object.keys(fields).forEach(key => $('homepage-form').elements[key].defaultValue = values[key]);
      markSaved('homepage-form'); $('homepage-status').textContent = 'Published. The homepage will use these changes on its next visit.';
    } catch(error) { $('homepage-status').textContent = `Not published. ${error.message || 'Please try again.'}`; }
    finally { homeBusy = false; $('publish-homepage').disabled = !homeLoaded; }
  });

  function decorateGig(gig, item, actions) {
    const today = new Date(); today.setHours(0,0,0,0);
    const future = new Date(`${gig.date}T00:00:00`) >= today;
    const publicShow = future && !gig.hideFromLinks;
    const next = state.gigs.filter(g => !g.hideFromLinks && new Date(`${g.date}T00:00:00`) >= today).sort((a,b) => a.date.localeCompare(b.date))[0];
    item.setAttribute('role', 'group');
    item.setAttribute('aria-label', [gig.event || 'Live show', gig.venue, gig.date].filter(Boolean).join(', '));
    const details = gigDetailLabel(gig);
    if (details) {
      const detail = document.createElement('p');
      detail.className = 'gig-show-info';
      detail.textContent = details;
      item.append(detail);
    }
    // CSS keeps the secondary actions visible on desktop, even after a resize.
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'gig-more';
    more.textContent = 'More';
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => {
      const expanded = more.getAttribute('aria-expanded') === 'true';
      more.setAttribute('aria-expanded', String(!expanded));
      more.textContent = expanded ? 'More' : 'Less';
    });
    actions.append(more);
    const secondary = document.createElement('div');
    secondary.className = 'gig-extra gig-secondary';
    actions.append(secondary);

    const visibility = document.createElement('div');
    visibility.className = 'workflow-visibility gig-extra gig-visibility';
    const locations = [
      ['Homepage', publicShow && gig.id === next?.id ? 'next show' : 'not featured'],
      ['Tickets', publicShow ? 'visible' : 'hidden'],
      ['Links', publicShow && gig.ticketUrl && canBuyTickets(gig) ? 'visible' : 'hidden'],
      ['EPK', gig.hideFromEpk ? 'hidden' : 'visible']
    ];
    for (const [name, value] of locations) {
      const entry = document.createElement('span');
      entry.textContent = name + ': ' + value;
      visibility.append(entry);
    }
    item.append(visibility);
    const duplicate = document.createElement('button'); duplicate.type = 'button'; duplicate.className = 'btn ghost-button'; duplicate.textContent = 'Duplicate';
    duplicate.addEventListener('click', () => {
      if (!allowClose('gig-form')) return;
      $('gig-form').reset();
      for (const key of ['event','venue','city','imageUrl']) { const id = key === 'imageUrl' ? 'image-url' : key; $(`gig-${id}`).value = gig[key] || ''; }
      dirty.add('gig-form'); api.openGigSettingsPanel(); $('gig-date').focus();
      $('gig-status').textContent = 'Copied event and venue. Choose a new date and ticket link, then save.';
    }); secondary.append(duplicate);
    if (gig.id && String(gig.hideFromLinks).toLowerCase() !== 'true') {
      const pageUrl = `https://halfawakeeyes.co.uk/shows/?gig=${encodeURIComponent(gig.id)}`;
      const view = document.createElement('a');
      view.className = 'btn ghost-button'; view.textContent = 'View page';
      view.href = pageUrl; view.target = '_blank'; view.rel = 'noopener noreferrer';
      const copy = document.createElement('button');
      copy.type = 'button'; copy.className = 'btn ghost-button'; copy.textContent = 'Copy page link';
      const feedback = document.createElement('p'); feedback.className = 'workflow-visibility'; feedback.setAttribute('role', 'status');
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(pageUrl);
          feedback.textContent = 'Gig page link copied.';
        } catch {
          feedback.textContent = `Copy this link: ${pageUrl}`;
        }
      });
      secondary.append(view, copy); item.append(feedback);
    }
  }

  const newsletterPanel = document.createElement('div'); newsletterPanel.className = 'mailing-selection-bar';
  newsletterPanel.innerHTML = '<div class="workflow-actions"><button type="button" id="newsletter-select-all" aria-label="Select visible subscribers" class="btn ghost-button">Select visible</button><button type="button" id="newsletter-clear" class="btn ghost-button">Clear</button><button type="button" id="newsletter-compose" class="btn btn-accent">Write to selected</button><span id="newsletter-selection-count" role="status"></span></div><p id="newsletter-status" role="status"></p>';
  $('email-address-book').querySelector('.mailing-contacts-layout').before(newsletterPanel);
  const selected = new Set();
  function renderRecipients() {
    const activeIds = new Set(state.mailingListSignups.filter(s => !s.unsubscribed).map(s => s.id));
    [...selected].forEach(id => { if (!activeIds.has(id)) selected.delete(id); });
    $('newsletter-selection-count').textContent = `${selected.size} selected`;
    $('newsletter-compose').disabled = !selected.size;
    $('newsletter-clear').disabled = !selected.size;
  }
  function recipientCheckbox(signup) {
    const check = document.createElement('input'); check.type = 'checkbox'; check.className = 'mailing-recipient-check';
    check.setAttribute('aria-label', `Select ${signup.email}`); check.disabled = Boolean(signup.unsubscribed); check.checked = selected.has(signup.id);
    check.addEventListener('change', () => { check.checked ? selected.add(signup.id) : selected.delete(signup.id); renderRecipients(); });
    return check;
  }
  async function unsubscribeContact(signup, button) {
    if (signup.unsubscribed || !confirm(`Unsubscribe ${signup.email} from newsletters?`)) return;
    button.disabled = true;
    try {
      await updateDoc(doc(db,'mailing-list-signups',signup.id),{unsubscribed:true,unsubscribedAt:new Date()});
      signup.unsubscribed = true; selected.delete(signup.id); api.renderMailingListSignups();
      $('newsletter-status').textContent = 'Contact unsubscribed and excluded from newsletters.';
    } catch { button.disabled = false; $('newsletter-status').textContent = 'Could not update contact. Please try again.'; }
  }
  $('newsletter-select-all').addEventListener('click', () => { api.getVisibleMailingContacts().filter(s => !s.unsubscribed).forEach(s => selected.add(s.id)); api.renderMailingListSignups(); });
  $('newsletter-clear').addEventListener('click', () => { selected.clear(); api.renderMailingListSignups(); });
  const selectedRecipients = () => state.mailingListSignups.filter(s => !s.unsubscribed && selected.has(s.id)).map(s => s.email);
  $('newsletter-compose').addEventListener('click', () => {
    const emails = selectedRecipients();
    if (!emails.length) return;
    api.composeNewsletter(emails);
  });
  document.addEventListener('hae-admin-account-changing', () => { selected.clear(); renderRecipients(); });
  const testButton = document.createElement('button'); testButton.type = 'button'; testButton.className = 'btn ghost-button'; testButton.textContent = 'Send test to myself';
  document.querySelector('.email-compose-footer').append(testButton);
  testButton.addEventListener('click', async () => {
    if (state.isSendingEmail || !state.authUser?.email) return;
    if (!$('email-subject').value.trim() || !api.getEmailBodyText().trim()) { api.setEmailComposeStatus('Add a subject and message first.', 'is-error'); return; }
    testButton.disabled = true; state.isSendingEmail = true; api.syncEmailFormState();
    try {
      const attachments = await api.getSelectedEmailAttachments();
      await callAdminEmailFunction('sendAdminEmail', { newsletterPreview:!!state.isNewsletterDraft, to: state.authUser.email, bcc: '', subject: `[Test] ${$('email-subject').value.trim()}`, text: api.getEmailBodyText(), html: api.getEmailBodyHtml(), attachments });
      api.setEmailComposeStatus('Test sent to your signed-in email. Newsletter recipients were not sent this test.', 'is-success');
    } catch { api.setEmailComposeStatus('Could not send test. Your draft is still here.', 'is-error'); }
    finally { testButton.disabled = false; state.isSendingEmail = false; api.syncEmailFormState(); }
  });
  return { selectedRecipients, recipientCheckbox, unsubscribeContact, markSaved, isDirty: id => dirty.has(id), allowClose, decorateGig, renderRecipients, publishStatus, loadPage: page => ['store', 'sumup'].includes(page) ? store.load(page) : page === 'overview' ? loadOverview() : loadHomepage() };
}

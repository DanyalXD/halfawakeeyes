import { upcomingShows } from './show-listings.js';
import { gigDetailLabel } from './gig-tools.js';

const $ = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-GB');
const dayLabel = new Intl.DateTimeFormat('en-GB', {weekday:'short', timeZone:'UTC'});
const showDate = new Intl.DateTimeFormat('en-GB', {weekday:'short', day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
const metrics = {views:'Page views', clicks:'Link clicks', tickets:'Ticket clicks'};

export function overviewMarkup(icons) {
  const icon = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
  const shortcut = (page,label) => '<button type="button" data-workflow-page="'+page+'">'+icon(page)+label+'<span aria-hidden="true">→</span></button>';
  return '<div id="overview-page" class="dashboard-page">'+
    '<div class="overview-show">'+
      '<div class="show-copy"><p class="eyebrow" id="upcoming-label">Next show</p>'+
      '<h2 id="upcoming-title">Checking dates…</h2><p id="upcoming-when"></p><p id="upcoming-where"></p>'+
      '<div class="show-buttons"><button type="button" class="btn btn-accent" data-workflow-page="gigs">'+icon('gigs')+'Manage gigs</button>'+
      '<button type="button" class="btn ghost-button" data-workflow-page="ticket-tracker">'+icon('ticket-tracker')+'Ticket tracker</button></div></div>'+
    '</div>'+
    '<div class="overview-panels">'+
      '<section class="overview-panel traffic" aria-labelledby="traffic-heading">'+
        '<div class="overview-heading"><h2 id="traffic-heading">Site activity</h2>'+
        '<select id="traffic-metric" aria-label="Activity metric">'+Object.entries(metrics).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></div>'+
        '<div class="traffic-total"><strong id="traffic-total">—</strong><span id="traffic-period">Last 7 days</span></div>'+
        '<div id="traffic-bars" role="group" aria-label="Daily counts"></div>'+
      '</section>'+
      '<section class="overview-panel overview-stats" aria-labelledby="snapshot-heading">'+
        '<h2 id="snapshot-heading">At a glance</h2>'+
        '<div class="snapshot">'+icon('analytics')+'<div>Ticket clicks<small>Last 7 days</small></div><strong id="overview-tickets">—</strong></div>'+
        '<div class="snapshot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M19 7v6m-3-3h6"/></svg><div>New signups<small id="overview-contacts">Last 7 days</small></div><strong id="overview-signups">—</strong></div>'+
        '<div class="snapshot">'+icon('email')+'<div>Unread email<small>Latest 25 inbox messages</small></div><strong id="overview-unread">—</strong></div>'+
      '</section>'+
    '</div>'+
    '<section class="overview-shortcuts" aria-labelledby="shortcuts-heading"><h2 id="shortcuts-heading">Quick actions</h2>'+
    '<div>'+shortcut('homepage','Edit homepage')+shortcut('email','Open email')+shortcut('campaigns','Manage campaigns')+shortcut('store','Edit store')+'</div></section>'+
    '<p id="overview-status" role="status"></p></div>';
}

// The server aggregates activity by UTC day. Include today and six preceding days.
export function weeklyActivity(entries, now = new Date()) {
  const days = new Map();
  for (let back=6; back>=0; back--) {
    const date = new Date(now.getTime()-back*86400000);
    days.set(date.toISOString().slice(0,10), {date, views:0, clicks:0, tickets:0});
  }
  for (const entry of entries) {
    if (entry.kind !== 'total') continue;
    const day = days.get(String(entry.timestamp).slice(0,10));
    if (!day) continue;
    for (const key of Object.keys(metrics)) {
      if (Number.isFinite(entry[key]) && entry[key]>0) day[key] += entry[key];
    }
  }
  return [...days.values()];
}

function drawChart(days) {
  const metric = $('traffic-metric').value;
  const chart = $('traffic-bars');
  chart.replaceChildren();
  $('traffic-total').textContent = days ? number.format(days.reduce((sum,day)=>sum+day[metric],0)) : '—';
  $('traffic-period').textContent = 'Last 7 days';
  chart.setAttribute('aria-label',metrics[metric]+' by day, UTC');
  const empty = !days || days.every(day=>day[metric]===0);
  chart.toggleAttribute('data-empty',empty);
  if (empty) {
    chart.textContent = days ? 'No '+metrics[metric].toLowerCase()+' in the last 7 days' : 'Activity unavailable';
    return;
  }
  const peak = Math.max(1,...days.map(day=>day[metric]));
  days.forEach((day,index)=>{
    const bar = document.createElement('div');
    const value = number.format(day[metric]);
    const label = index===6 ? 'Today' : dayLabel.format(day.date);
    bar.title = showDate.format(day.date)+' · '+metrics[metric]+' · '+value;
    bar.style.setProperty('--bar',(100*day[metric]/peak)+'%');
    const count=document.createElement('span');
    count.textContent=day[metric]>9999 ? Intl.NumberFormat('en-GB',{notation:'compact'}).format(day[metric]) : value;
    const caption=document.createElement('small');
    caption.textContent=label;
    bar.append(count,caption);
    chart.append(bar);
  });
}

function showNext(gigs) {
  const next = gigs && upcomingShows(gigs).find(show=>!['cancelled','postponed'].includes(show.status));
  $('upcoming-label').textContent = next ? 'Next show' : 'Live dates';
  $('upcoming-title').textContent = next ? (next.event || next.venue || 'Half Awake Eyes') : gigs ? 'No upcoming shows' : 'Shows unavailable';
  $('upcoming-when').textContent = next ? [showDate.format(new Date(next.date)),gigDetailLabel(next)].filter(Boolean).join(' · ') :
    gigs ? 'Add a gig to the public calendar.' : 'Refresh to check your schedule.';
  $('upcoming-where').textContent = next ? [next.event && next.venue, next.city].filter(Boolean).join(', ') : '';
}

export function setupOverview(api) {
  const {state, db, getDocs, collection, callAdminEmailFunction, normalizeEmailMessage} = api;
  let current, days;
  $('traffic-metric').addEventListener('change',()=>drawChart(days));
  document.addEventListener('hae-admin-account-changing',()=>{
    current=null;
    days=null;
    $('traffic-bars').replaceChildren();
    $('traffic-bars').removeAttribute('data-empty');
    for (const id of ['upcoming-when','upcoming-where','overview-status']) $(id).textContent='';
    for (const id of ['traffic-total','overview-tickets','overview-signups','overview-unread']) $(id).textContent='—';
    $('overview-contacts').textContent='Last 7 days';
    $('upcoming-title').textContent='Checking dates…';
  });
  return async function loadOverview() {
    if (current || !state.authUser) return;
    const request = current = {};
    const status = $('overview-status');
    status.textContent='Updating overview…';
    try {
      const results = await Promise.allSettled([
        getDocs(collection(db,'gigs')), getDocs(collection(db,'mailing-list-signups')),
        callAdminEmailFunction('getAdminAnalytics'),
        callAdminEmailFunction('listInboxMessages',{limit:25, folder:'inbox', search:''})
      ]);
      if (current!==request || !state.authUser) return;
      const [gigs,list,logs,inbox]=results.map(result=>result.status==='fulfilled' ? result.value : null);
      showNext(gigs?.docs.map(doc=>({...doc.data(),id:doc.id})));
      days = logs ? weeklyActivity(logs.entries || []) : null;
      drawChart(days);
      $('overview-tickets').textContent = days ? number.format(days.reduce((n,d)=>n+d.tickets,0)) : '—';
      const contacts=list?.docs.map(doc=>doc.data());
      const since=Date.now()-7*86400000;
      $('overview-signups').textContent=contacts ? number.format(contacts.filter(c=>new Date(c.createdAt?.toDate?.() ?? c.createdAt)>=since).length) : '—';
      $('overview-contacts').textContent=contacts ? '7 days · '+number.format(contacts.filter(c=>!c.unsubscribed).length)+' active contacts' : 'Mailing list unavailable';
      $('overview-unread').textContent=inbox ? number.format((inbox.messages || []).map(normalizeEmailMessage).filter(m=>m.unread).length) : '—';
      const time=new Date();
      status.textContent=results.some(r=>r.status==='rejected') ? 'Some data could not load. Refresh to try again.' : 'Updated '+time.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
      if (state.activePage==='overview') api.updateHeroMeta(time.toLocaleString());
    } catch {
      status.textContent='Could not update the overview. Refresh to try again.';
    } finally {
      if (current===request) current=null;
    }
  };
}

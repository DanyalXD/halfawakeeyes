import { canBuyTickets } from './gig-tools.js';

export function upcomingShows(items, now = new Date()) {
  if (!Array.isArray(items)) throw new TypeError('Show listings unavailable');
  // Use the venue's calendar day even for visitors in other time zones.
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(now);
  return items.filter(show => {
    if (!show || String(show.hideFromLinks ?? show.hidden).trim().toLowerCase() === 'true') return false;
    if (typeof show.id !== 'string' || !show.id.trim() || /[\/\\]/.test(show.id) || show.id === 'public-index') return false;
    if (typeof show.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(show.date) || show.date < today) return false;
    const day = new Date(show.date);
    return Number.isFinite(day.getTime()) && day.toISOString().startsWith(show.date);
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export function ticketDestination(show) {
  if (!canBuyTickets(show) || typeof show.ticketUrl !== 'string') return '';
  try {
    const url = new URL(show.ticketUrl);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function showPath(show) {
  return 'shows/?gig=' + encodeURIComponent(show.id);
}

// Dates are all-day reminders. Doors time is not a performance start time.
export function calendarFile(show) {
  const escape = text => String(text).replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&');
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Half Awake Eyes//Live Dates//EN',
    'BEGIN:VEVENT', 'UID:' + encodeURIComponent(show.id) + '@halfawakeeyes.co.uk',
    'DTSTAMP:' + timestamp, 'DTSTART;VALUE=DATE:' + show.date.replaceAll('-', ''),
    'SUMMARY:' + escape(show.event || 'Half Awake Eyes live'),
    'LOCATION:' + escape([show.venue, show.city].filter(Boolean).join(', ')),
    'URL:https://halfawakeeyes.co.uk/' + showPath(show),
    'END:VEVENT', 'END:VCALENDAR'
  ];
  // Fold at 75 octets without splitting UTF-8 characters.
  const encoder = new TextEncoder();
  return lines.map(line => {
    let length = 0, folded = '';
    for (const character of line) {
      const size = encoder.encode(character).length;
      if (length + size > 75) {
        folded += '\r\n ';
        length = 1;
      }
      folded += character;
      length += size;
    }
    return folded;
  }).join('\r\n') + '\r\n';
}

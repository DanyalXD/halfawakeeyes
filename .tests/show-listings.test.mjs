import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import renderer from '../functions/gig-page-renderer.js';

const source = file => readFile(new URL('../assets/js/' + file, import.meta.url), 'utf8');
const moduleUrl = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const tools = moduleUrl(await source('gig-tools.js'));
const listings = (await source('show-listings.js')).replace('./gig-tools.js', tools);
const { upcomingShows, ticketDestination, calendarFile } = await import(moduleUrl(listings));

const gig = { id: 'slay', event: 'Half Awake Eyes', date: '2099-07-02', venue: 'Slay', city: 'Glasgow' };
test('UK midnight, legacy visibility and invalid dates are handled consistently', () => {
  const items = [
    null, {}, gig, { ...gig, date: '2099-02-30' }, { ...gig, date: '2099-10-01" bad' },
    { ...gig, hidden: true }, { ...gig, hideFromLinks: 'true' }, { ...gig, date: '2099-07-01' },
    { ...gig, id: 'earlier', date: '2099-07-01', hidden: true, hideFromLinks: false }
  ];
  assert.deepEqual(upcomingShows(items, new Date('2099-07-01T23:30Z')), [gig]);
  assert.deepEqual(upcomingShows(items, new Date('2099-07-01T22:30Z')).map(g => g.id), ['slay','earlier','slay']);
  assert.throws(() => upcomingShows(null));
});

test('ticket destinations require HTTPS without embedded credentials on listings and show pages', () => {
  for (const ticketUrl of ['javascript:void(0)', 'http://tickets.example', 'https://name@tickets.example', '/store', '//example.com']) {
    const show = { ...gig, ticketUrl };
    assert.equal(ticketDestination(show), '');
    assert.doesNotMatch(renderer.renderGigPage(show, gig.id), /data-gig-ticket=/);
  }
  const ticketUrl = 'https://tickets.example/glasgow?source=site';
  assert.equal(ticketDestination({ ...gig, ticketUrl }), ticketUrl);
  assert.equal(ticketDestination({ ...gig, ticketUrl, status: 'sold_out' }), '');
});

test('calendar text is escaped and folded without corrupting Unicode', () => {
  const file = calendarFile({ ...gig, event: 'Live; A, B\r\nEND:VEVENT' + 'é'.repeat(85) });
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  const unfolded = file.replaceAll('\r\n ', '');
  assert.ok(unfolded.includes('SUMMARY:Live\\; A\\, B\\nEND:VEVENT' + 'é'.repeat(85)));
  assert.ok(unfolded.includes('LOCATION:Slay\\, Glasgow'));
  assert.equal(file.match(/\r\nEND:VEVENT/g).length, 1);
});

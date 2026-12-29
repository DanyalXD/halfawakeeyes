const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const home = read('index.html');
const press = read('epk.html');

test('the press kit and homepage describe the same EP and link it to the group', () => {
  function band(html) {
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    return data['@graph']?.find(entity => entity['@type'] === 'MusicGroup') ?? data;
  }
  const group = band(home);
  assert.deepEqual(group.album, band(press).album);
  assert.equal(group.album.byArtist['@id'], group['@id']);
  assert.equal(group.album.albumReleaseType, 'https://schema.org/EPRelease');
  assert.equal(group.album.numTracks, home.match(/<li data-record=/g).length);
  for (const page of [home, press]) {
    assert.ok(page.includes('href="' + group.album.url + '"'));
    assert.ok(!band(page).sameAs.includes(group.album.url));
  }
});

test('sitemap URLs point to their canonical pages', () => {
  const urls = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.ok(urls.includes('https://halfawakeeyes.co.uk/'));
  for (const url of urls) {
    const file = new URL(url).pathname.slice(1).replace(/(^|\/)$/, '$1index.html');
    assert.ok(read(file).includes('<link rel="canonical" href="' + url + '"'), url);
  }
});

test('skip links and header fragments have focusable destinations', () => {
  for (const html of [home, press, read('store/index.html'), read('live-dates/index.html')]) {
    const header = html.split('</header>')[0];
    assert.match(header, /class="skip-link" href="#main"/);
    for (const [, id] of header.matchAll(/href="#([\w-]+)"/g)) {
      const tag = html.match(new RegExp('<[^>]* id="' + id + '"[^>]*>'))[0];
      assert.match(tag, /tabindex="-1"/);
    }
  }
});

test('tabbing past the mobile menu closes it without stealing focus, Escape restores focus', () => {
  const classes = new Set();
  const events = {};
  const attributes = {};
  let focused = false;
  const toggle = {
    setAttribute(key, value) { attributes[key] = value; },
    addEventListener(name, fn) { events['toggle-' + name] = fn; },
    focus() { focused = true; }
  };
  const header = {
    contains: target => target === toggle,
    classList: {
      toggle(name) { return classes.delete(name) ? false : !!classes.add(name); },
      contains: name => classes.has(name),
      remove: name => classes.delete(name)
    }
  };
  const document = {
    querySelector: selector => selector === '.site-header' ? header : toggle,
    querySelectorAll: () => [],
    addEventListener(name, fn) { events[name] = fn; }
  };
  const window = { addEventListener() {}, matchMedia: () => ({ addEventListener() {} }) };
  vm.runInNewContext(read('assets/js/site.js'), { document, window });
  events['toggle-click']();
  events.focusin({ target: toggle });
  assert.equal(attributes['aria-expanded'], 'true');
  events.focusin({ target: {} });
  assert.equal(attributes['aria-expanded'], 'false');
  assert.equal(focused, false);
  events['toggle-click']();
  events.keydown({ key: 'Escape' });
  assert.equal(attributes['aria-expanded'], 'false');
  assert.equal(focused, true);
});

test('the signup photo and featured products use lightweight image variants', () => {
  const signup = read('join-us/index.html').match(/<img class="band-photo"[^>]*>/)[0];
  const variants = [...signup.matchAll(/\.\.\/(assets\/images\/[\w-]+\.webp) (\d+)w/g)];
  assert.deepEqual(variants.map(match => Number(match[2])), [480, 960]);
  for (const [, file] of variants) {
    assert.ok(fs.statSync(path.join(__dirname, '..', file)).size < 300_000, file);
  }
  for (const shirt of ['merch-dispossession', 'merch-taste-of-death']) {
    const file = 'assets/images/' + shirt;
    assert.ok(home.includes('src="' + file + '.webp"'));
    const size = ext => fs.statSync(path.join(__dirname, '..', file + ext)).size;
    assert.ok(size('.webp') < size('.png'));
  }
});

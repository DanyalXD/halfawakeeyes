const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://hae-preview.test';
const playback = 'https://us-central1-half-awake-eyes.cloudfunctions.net/vinylPlayback/';
// A seekable, 30-second mono WAV keeps the browser tests independent of the private EP.
const silentTrack = Buffer.alloc(44 + 8000 * 30, 128);
silentTrack.write('RIFF', 0);
silentTrack.writeUInt32LE(silentTrack.length - 8, 4);
silentTrack.write('WAVEfmt ', 8);
silentTrack.writeUInt32LE(16, 16);
silentTrack.writeUInt16LE(1, 20);
silentTrack.writeUInt16LE(1, 22);
silentTrack.writeUInt32LE(8000, 24);
silentTrack.writeUInt32LE(8000, 28);
silentTrack.writeUInt16LE(1, 32);
silentTrack.writeUInt16LE(8, 34);
silentTrack.write('data', 36);
silentTrack.writeUInt32LE(silentTrack.length - 44, 40);
const tomorrow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(Date.now()+86400000);
const gig = { id:'slay', event:'Half Awake Eyes', venue:'Slay', city:'Glasgow', date:tomorrow,
  imageUrl:origin+'/assets/images/ep-cover-800.webp', doorsTime:'19:00', ageRestriction:'18+', ticketPrice:'12', ticketUrl:'https://tickets.example/show' };
const release = { title:'Half Awake Eyes', live:true, badge:'Debut EP', subtitle:'Half Awake Eyes', releaseDate:'2026-02-11',
  artworkUrl:gig.imageUrl, spotifyUrl:'https://open.spotify.com/album/1McajSMOYTvWAYRFi19CG2', appleMusicUrl:'https://music.apple.com/gb/album/half-awake-eyes/1876301620',
  bandcampUrl:'https://halfawakeeyes.bandcamp.com/', youtubeUrl:'https://www.youtube.com/@halfawakeeyes' };
const shirt = { title:'The Taste of Death', image:'assets/images/merch-taste-of-death.png', url:'https://store.example/shirt', price:'£20' };
const data = {
  'public-campaigns':release, gigs:{items:[gig]}, store:{products:[shirt,{...shirt,title:'Dispossession',image:'assets/images/merch-dispossession.png',soldOut:true}]},
  links:{items:[{title:'Half Awake Eyes EP',url:release.spotifyUrl,featured:true,imageUrl:gig.imageUrl},{title:'Merch',url:shirt.url},{title:'Official Website',url:origin+'/'},{title:'Instagram',url:'https://instagram.com/halfawakeeyes'}]}
};
(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    for (const width of [1280,390,320,820]) {
      const page = await browser.newPage({viewport:{width,height:width>850?850:830},reducedMotion:'reduce',deviceScaleFactor:width>850?.75:1});
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(4000);
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.shared=payload}});
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('No access')}}});
      });
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        const js=body=>route.fulfill({contentType:'text/javascript',body});
        if(url.pathname.endsWith('/firebase-app.js'))return js('export const initializeApp=()=>({}),getApps=()=>[];');
        if(url.pathname.endsWith('/firebase-firestore.js'))return js(`
          const data=${JSON.stringify(data)};
          export const getFirestore=()=>({}), doc=(db,collection,id)=>({collection,id}), setDoc=async()=>{}, serverTimestamp=()=>new Date(),
            getDoc=async({collection,id})=>{
              const result=collection==='site-content'?data[id]:collection==='gigs'&&id!=='public-index'?(id==='sold'?{...data.gigs.items[0],status:'sold_out'}:data.gigs.items[0]):data[collection];
              return {id,exists:()=>!!result,data:()=>result};
            };`);
        if(url.hostname==='firestore.googleapis.com'){
          const fields=Object.fromEntries(Object.entries(gig).map(([key,value])=>[key,{stringValue:value}]));
          return route.fulfill({json:{fields}});
        }
        if (url.href === playback + '01') {
          const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
          const start = Number(range?.[1] || 0);
          const end = Math.min(Number(range?.[2] || silentTrack.length - 1), silentTrack.length - 1);
          const headers = {'accept-ranges':'bytes'};
          if (range) headers['content-range'] = 'bytes '+start+'-'+end+'/'+silentTrack.length;
          return route.fulfill({status:range ? 206 : 200, contentType:'audio/wav', headers,
            body:silentTrack.subarray(start, end + 1)});
        }
        if(url.origin!==origin){
          if(/fonts\.|spotify|amazonaws/.test(url.hostname))errors.push(url.hostname);
          return route.abort();
        }
        const file=path.resolve(root,'.'+url.pathname.replace(/\/$/,'/index.html'));
        if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){errors.push(url.pathname);return route.fulfill({status:404,body:''});}
        return route.fulfill({path:file});
      });
      async function visit(name,route,selector) {
        await page.goto(origin+route);
        await page.waitForSelector(selector);
        await page.evaluate(()=>document.fonts.ready);
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.ok(overflow<=1,name+' overflow '+overflow+' at '+width);
        assert.equal(await page.locator('video').count(),0);
        assert.deepEqual(errors,[],name);
        if(process.env.HAE_CAPTURES && [1280,390,320].includes(width))await page.screenshot({path:path.join(process.env.HAE_CAPTURES,name+width+'.png')});
        console.log(name,width);
      }
      await visit('home','/','#next-show-details .share-action');
      assert.equal(await page.locator('.song-timeline').count(),0);
      assert.equal(await page.locator('#next-show-link').getAttribute('href'),gig.ticketUrl);
      const layers = () => page.evaluate(() => {
        const style = (query,pseudo) => getComputedStyle(document.querySelector(query),pseudo);
        return [
          style('.hero-image img').translate, style('.sleeve','::before').rotate,
          style('.merch-item img').translate, style('.connect-image').translate
        ];
      });
      const still = await layers();
      assert.deepEqual(still, ['none','none','none','none']);
      await page.emulateMedia({reducedMotion:'no-preference'});
      const scrollToLayer = selector => page.locator(selector).evaluate(async element => {
        element.scrollIntoView({block:'center',behavior:'instant'});
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      await scrollToLayer('.hero-image');
      const start = await layers();
      await scrollToLayer('.sleeve');
      const middle = await layers();
      assert.equal(middle[0], 'none', 'hero photo stays still');
      assert.notEqual(middle[1],start[1], 'vinyl turns');
      await scrollToLayer('#contact');
      const end = await layers();
      assert.equal(end[2], 'none', 'shirts stay in place');
      assert.equal(end[3], 'none', 'contact photo stays still');
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.deepEqual(await layers(),still);
      await scrollToLayer('.hero-image');
      assert.equal(await page.locator('.show-countdown').innerText().then(s=>s.toLowerCase()),'tomorrow');
      const toggle = page.locator('.nav-toggle');
      const nav = page.locator('#site-nav');
      const mobile = width <= 800;
      assert.equal(await toggle.isVisible(), mobile);
      assert.equal(await nav.isVisible(), !mobile);
      if (mobile) {
        await toggle.press('Enter');
        await page.keyboard.press('Tab');
        assert.equal(await page.locator('#site-nav a:focus').getAttribute('href'), '#music');
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden');
        await page.keyboard.press('Escape');
        assert.ok(await toggle.evaluate(button => button === document.activeElement));
        assert.equal(await nav.isVisible(), false);
        await toggle.click();
        const menu = await nav.boundingBox();
        const listen = await page.locator('.listen-now').boundingBox();
        assert.ok(menu.y + menu.height < page.viewportSize().height / 2, 'menu leaves the page in view');
        await page.mouse.click(listen.x + listen.width / 2, listen.y + listen.height / 2);
        assert.equal(await nav.isVisible(), false, 'tapping outside dismisses the menu');
        assert.equal(page.url(), origin + '/', 'the tap does not activate Listen now beneath the menu');
        await toggle.click();
      }
      assert.ok(await nav.locator('a').evaluateAll(links => links.every(link => {
        const { x, y, width, height } = link.getBoundingClientRect();
        return height >= 44 && link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })), 'all navigation links have a clear tap target');
      await nav.locator('a[href="#music"]').click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      assert.equal(await nav.isVisible(), !mobile);
      assert.notEqual(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden');
      await page.waitForSelector('#site-nav a[href="#music"][aria-current="location"]',{state:'attached'});
      const player = page.locator('#turntable');
      const audio = player.locator('audio');
      assert.equal(await player.isVisible(), false);
      await page.getByRole('button', {name:'Open vinyl player'}).click();
      await player.waitFor({state:'visible'});
      const records = player.locator('.vinyl-choice');
      assert.equal(await records.count(), 6);
      assert.equal(await audio.evaluate(el => el.currentSrc), '', 'no audio preloaded');
      await audio.evaluate(el => { el.muted = true; });
      if (width === 1280) {
        await records.first().locator('.vinyl-disc').dragTo(player.locator('.vinyl-mat'));
      } else {
        await records.first().click();
      }
      await page.waitForFunction(() => document.querySelector('#turntable audio').currentTime > 0, null, {timeout:12000});
      assert.equal(await audio.evaluate(el => el.currentSrc), playback + '01');
      assert.ok(await player.evaluate(el => el.scrollWidth <= el.clientWidth), 'turntable fits the dialog');
      if (width === 1280 || width === 390) {
        const mat = await player.locator('.vinyl-mat').boundingBox();
        const moveNeedle = async (dx, dy) => {
          const tip = await player.locator('.vinyl-needle').boundingBox();
          const x = tip.x + tip.width / 2, y = tip.y + tip.height / 2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx * mat.width, y + dy * mat.height, {steps: 6});
          await page.mouse.up();
        };
        await moveNeedle(-.1, -.08);
        await page.waitForFunction(() => {
          const sound = document.querySelector('#turntable audio');
          return !sound.paused && sound.currentTime > sound.duration * .2;
        });
        await page.waitForSelector('#turntable.is-playing.is-spinning');
        await moveNeedle(.4, .12);
        assert.equal(await audio.evaluate(el => el.paused), true, 'returning the needle pauses playback');
        await player.getByRole('button', {name:'Play', exact:true}).click();
      }
      await player.getByRole('button', {name:'Pause'}).click();
      assert.equal(await audio.evaluate(el => el.paused), true);
      await player.getByRole('button', {name:'Eject record'}).click();
      assert.equal(await audio.getAttribute('src'), null);
      await page.keyboard.press('Escape');
      await player.waitFor({state:'hidden'});

      assert.equal(await page.locator('#music-service').count(),0);
      assert.equal(await page.locator('.listen-now').getAttribute('href'),'#music');
      assert.deepEqual(await page.locator('.streaming-links a').evaluateAll(links=>links.map(a=>a.href)),
        [release.spotifyUrl,release.bandcampUrl,release.youtubeUrl,release.appleMusicUrl]);
      assert.equal(await page.locator('#music .share-action').count(),0);
      await page.click('#next-show-details .share-action');
      assert.equal(await page.evaluate(()=>window.shared.url),'https://halfawakeeyes.co.uk/shows/?gig=slay');
      await page.waitForSelector('.store-product:nth-child(2) div.merch-item');
      assert.equal(await page.locator('.merch-item img').count(),2);
      assert.equal(await page.locator('#merch .shop-all').getAttribute('href'),'https://half-awake-eyes.sumupstore.com/products');
      await page.locator('#merch').evaluate(section=>section.scrollIntoView({block:'center',behavior:'instant'}));
      const art = await page.locator('.merch-item img').evaluateAll(images=>images.map(img=>{
        const box=img.getBoundingClientRect();
        const centre=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
        return {x:box.x,y:box.y,bottom:box.bottom,hit:centre===img};
      }));
      assert.ok(art.every(image=>image.hit),'each shirt has its own hit area');
      assert.ok(art[0].x<art[1].x && art[0].y<art[1].y);
      const heading=await page.locator('#merch h2').boundingBox();
      if(width<=800) assert.ok(art[1].bottom<heading.y);
      else assert.ok(art[0].x>heading.x+heading.width);
      assert.equal(await page.locator('a.merch-item').count(),1);
      assert.equal(await page.locator('a.merch-item').getAttribute('href'),shirt.url);
      assert.equal(await page.locator('.store-product:nth-child(2) .merch-price').innerText().then(s=>s.toLowerCase()),'sold out');
      assert.equal(await page.locator('.store-product:nth-child(2) a').count(),0);
      assert.equal(await page.locator('.merch-action').count(),1);
      assert.equal(await page.locator('#product-viewer').count(),0);
      await page.fill('#signup-email','fan@example.test');
      await page.click('#home-signup button');
      await page.waitForSelector('.joined #signup-status');
      await visit('dates','/live-dates/','.show-row');
      await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:undefined}));
      await page.click('.share-action');await page.waitForSelector('.share-url');
      assert.equal(await page.locator('.share-url').inputValue(),'https://halfawakeeyes.co.uk/shows/?gig=slay');
      await visit('links','/links.html','.link-card');
      await visit('release','/smartlink.html?campaign=ep','.platform-link');
      assert.equal(await page.locator('.share-action').count(),0);
      await visit('show','/shows/?gig=slay','.gig-heading .share-action');
      await visit('tickets','/tickets.html?gig=slay','#ticket-continue:visible, #ticket-continue-sticky:visible');
      assert.equal(await page.locator('#ticket-continue').getAttribute('href'),gig.ticketUrl);
      await page.goto(origin+'/tickets.html?gig=sold');
      await page.getByText(/Sold out/i).first().waitFor({state:'attached'});
      assert.equal(await page.locator('.cta-button:visible').count(),0);
      await page.goto(origin+'/tickets.html');
      await page.getByText('No show selected',{exact:true}).waitFor();
      assert.equal(await page.locator('.cta-button:visible').count(),0);
      data.gigs.items=[];
      await visit('noDates','/','#home-signup button:enabled');
      assert.equal(await page.locator('.next-show').isVisible(),false);
      assert.equal(await page.locator('.hero-actions a[href="live-dates/"]').isVisible(),true);
      if (width === 320) await page.setViewportSize({width,height:568});
      await page.locator('.listen-now').click();
      const platforms = await page.locator('.streaming-links').boundingBox();
      const tracks = await page.locator('#ep-tracks').boundingBox();
      const header = await page.locator('.site-header').boundingBox();
      assert.ok(platforms.y >= header.height && platforms.y + platforms.height <= page.viewportSize().height,
        'Listen now brings all four platforms into view');
      assert.ok(platforms.y + platforms.height <= tracks.y, 'streaming services precede the track list');
      if (width === 320) await page.setViewportSize({width,height:830});
      await visit('linksOnly','/links.html','.link-card');
      data.gigs.items=[gig];
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

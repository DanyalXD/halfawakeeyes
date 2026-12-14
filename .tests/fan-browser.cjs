const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const root = path.resolve(__dirname, '..');
const origin = 'https://hae-preview.test';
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
      assert.notEqual(middle[0],start[0], 'hero photo moves');
      assert.notEqual(middle[1],start[1], 'vinyl turns');
      await scrollToLayer('#contact');
      const end = await layers();
      assert.notEqual(end[2],start[2], 'shirts fan out');
      assert.notEqual(end[3],start[3], 'contact photo moves');
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.deepEqual(await layers(),still);
      await scrollToLayer('.hero-image');
      assert.equal(await page.locator('.show-countdown').innerText().then(s=>s.toLowerCase()),'tomorrow');
      await page.locator('#music').evaluate(section=>section.scrollIntoView());
      await page.waitForSelector('#site-nav a[href="#music"][aria-current="location"]',{state:'attached'});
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
      await visit('noDates','/','#next-show-link[href="#contact"]');
      await visit('linksOnly','/links.html','.link-card');
      data.gigs.items=[gig];
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

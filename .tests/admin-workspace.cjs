const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const origin='https://hae-admin.test',root=path.resolve(__dirname,'..');
const dateAt = offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const samples = {
  gigs: [{event:'Half Awake Eyes',venue:'King Tut’s Wah Wah Hut',city:'Glasgow',date:dateAt(9),doorsTime:'19:30',ticketUrl:'https://tickets.example/show',status:'available'},
    {event:'Winter Showcase',venue:'The Mash House',city:'Edinburgh',date:dateAt(24),ticketUrl:'https://tickets.example/show2'},
    {event:'Private rehearsal',hideFromLinks:true,date:dateAt(2)}],
  'mailing-list-signups': Array.from({length:124},(_,i)=>({email:"contact"+i+"@example.test",createdAt:dateAt(i<8?-1:-15),unsubscribed:i<2})),
  entries:[146,221,179,282,197,240,317].map((views,i)=>({kind:'total',timestamp:dateAt(i-6)+'T00:00:00.000Z',views,tickets:[4,9,12,5,10,6,8][i],clicks:17,signups:1})),
  messages:[
    ['Maya Reid','Summer festival booking','Can you confirm availability for the Saturday evening slot?'],
    ['Daniel Ross','Stage times for Glasgow','Doors are at 7 pm. Soundcheck is at 4.30 pm.'],
    ['Northline Radio','Interview request','We’d love to feature the new EP on our next show.'],
    ['Ellie Hart','Merch order enquiry','Will the shirts be available at the Glasgow show?'],
    ['Studio West','Press photos','The monochrome edits are ready to review.']
  ].map(([sender,subject,preview],i)=>({id:String(105-i),from:sender+' <contact'+i+'@example.test>',to:'band@example.test',subject,preview,
    text:'Hi everyone,\n\n'+preview+'\n\nThanks,\n'+sender,date:dateAt(-i-1),unread:i<3,hasRemoteAttachments:i===1}))

};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const width of [1440,390,320,820]){
   const ctx=await browser.newContext({viewport:{width,height:width>800?960:844},deviceScaleFactor:width>800?.8:1,serviceWorkers:'block',reducedMotion:'reduce'});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,350))});
   page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,160))});
   page.setDefaultTimeout(5000);
   await page.route('**/*',route=>{
    const u=new URL(route.request().url()),p=u.pathname;
    const js=body=>route.fulfill({body,contentType:'text/javascript'});
    if(p.endsWith('/firebase-app.js'))return js('export const initializeApp=()=>({});');
    if(p.endsWith('/firebase-auth.js'))return js("export const getAuth=()=>({}), onAuthStateChanged=(auth,cb)=>{window.changeAuth=user=>{auth.currentUser=user;cb(user)};setTimeout(()=>window.changeAuth(null),0)},signInWithEmailAndPassword=async()=>{},signOut=async()=>window.changeAuth(null);");
    if(p.endsWith('/firebase-messaging.js'))return js('export const getMessaging=()=>({}),getToken=()=>{},isSupported=async()=>false,onMessage=()=>{};');
    if(p.endsWith('/firebase-firestore.js'))return js('window.samples='+JSON.stringify(samples)+';'+
      "const fake=()=>{},first=(...args)=>args[0],empty={exists:()=>false,data:()=>({}),docs:[],empty:true,forEach:fake};"+
      "export const addDoc=fake,collection=(db,id)=>id,deleteDoc=fake,doc=(db,col,id)=>({id,col}),getDoc=async()=>empty,getDocs=async id=>{const docs=(window.samples[id]||[]).map((data,i)=>({id:'row-'+i,data:()=>data}));return {docs,empty:!docs.length,size:docs.length,forEach:fn=>docs.forEach(fn)}},getFirestore=()=>({}),orderBy=fake,limit=fake,onSnapshot=(ref,fn)=>{setTimeout(()=>fn(empty),0);return fake},query=first,runTransaction=fake,writeBatch=()=>({set:fake,delete:fake,commit:fake}),setDoc=fake,updateDoc=fake,where=fake;");
    if(p.endsWith('/firebase-functions.js'))return js("export const getFunctions=()=>({}),httpsCallable=(fn,name)=>async(args)=>{if(name.startsWith('send'))throw Error('Sending is disabled in tests');if(name==='listInboxMessages'){const search=args.search||'';if(search==='slow'){window.pendingSearch=true;await new Promise(r=>window.releaseSearch=r)}return {data:{messages:window.samples.messages.filter(m=>m.subject.toLowerCase().includes(search))}}}if(window.offline && name==='getAdminAnalytics')throw Error('Simulated failure');return {data:{entries:window.samples.entries,messages:window.samples.messages,success:true}}};");
    if(p.includes('qrcode@'))return js('export default {};');
    if(p.endsWith('bootstrap.min.css'))return route.fulfill({path:path.join(root,'.tests/analytics-preview-bootstrap.css'),contentType:'text/css'});
    if(u.origin!==origin)return route.abort();
    const file=path.resolve(root,'.'+p);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
    // Only the intercepted test response accepts the synthetic account. Firebase is mocked.
    if(p==='/assets/js/admin.js')return js(fs.readFileSync(file,'utf8').replace(/const ADMIN_EMAIL_ALLOWLIST = new Set\(\[[\s\S]*?\]\);/,"const ADMIN_EMAIL_ALLOWLIST = new Set(['preview@example.test']);"));
    return route.fulfill({path:file});
   });
   async function capture(name){
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(170);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow at '+width);
    if(process.env.HAE_CAPTURES && [1440,390,320,820].includes(width))await page.screenshot({fullPage:name==='overview',path:path.join(process.env.HAE_CAPTURES,name+width+'.png')});
   }
   await page.goto(origin+'/admin.html');
   await page.waitForSelector('#login-form:visible');
   assert.equal(await page.locator('#dashboard').isVisible(),false);
   await capture('login');
   await page.evaluate(()=>window.changeAuth({uid:'demo',email:'preview@example.test'}));
   await page.waitForSelector('#overview-page.active');
   await page.waitForTimeout(200);
   await capture('overview');
   assert.equal(await page.locator('#upcoming-title').innerText(),'Half Awake Eyes');
   assert.equal(await page.locator('#traffic-total').innerText(),'1,582');
   assert.equal(await page.locator('#overview-tickets').innerText(),'54');
   assert.equal(await page.locator('#overview-unread').innerText(),'3');
   assert.equal(await page.locator('#overview-signups').innerText(),'8');
   await page.selectOption('#traffic-metric','tickets');
   assert.equal(await page.locator('#traffic-total').innerText(),'54');
   await page.selectOption('#traffic-metric','clicks');
   assert.equal(await page.locator('#traffic-total').innerText(),'119');
   async function menu(){
    if(width>768)return;
    const toggle=page.locator('#mobile-nav-toggle:visible, #email-mobile-dashboard-menu:visible').first();
    await toggle.click();
    await page.waitForSelector('#dashboard.is-mobile-nav-open');
   }
   if(width<769){
    await menu();
    await capture('drawer');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#dashboard:not(.is-mobile-nav-open)');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mobile-nav-toggle');
    await menu();
    await page.click('#mobile-nav-close');
   }
   await menu();
   await page.click('[data-page="gigs"]');
   await page.waitForSelector('#gig-list .gig-admin-item');
   await capture('gigs');
   const gig = page.locator('#gig-list .gig-admin-item').filter({hasText:'King Tut'});
   const more = gig.locator('.gig-more');
   const copyLink = gig.getByRole('button',{name:'Copy page link'});
   assert.equal(await more.isVisible(),width<=900);
   assert.equal(await copyLink.isVisible(),width>900);
   if (width<=900) {
    assert.equal(await gig.getByRole('button',{name:'Ticket tracker'}).isVisible(),true);
    await more.click();
    assert.equal(await more.getAttribute('aria-expanded'),'true');
    assert.ok(await copyLink.isVisible());
    assert.ok(await gig.locator('.gig-visibility').isVisible());
    await capture('gig-more');
    assert.ok(await gig.locator('.gig-admin-actions').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.ok(await gig.locator('.gig-admin-actions :is(a,button)').evaluateAll(nodes=>nodes.every(el=>el.getBoundingClientRect().height>=44)));
    await more.click();
    assert.equal(await copyLink.isVisible(),false);
    await gig.getByRole('button',{name:'Edit',exact:true}).click();
    await page.waitForSelector('#gig-edit-dialog[open]');
    await capture('gig-edit');
    await page.click('#gig-edit-form .workflow-advanced summary');
    await page.locator('#save-gig-edit').scrollIntoViewIfNeeded();
    await capture('gig-edit-bottom');
    assert.ok(await page.locator('#gig-edit-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.click('#close-gig-edit');
    await page.click('#open-gig-settings');
    await page.waitForSelector('#gig-settings-card.is-mobile-open');
    await capture('gig-add');
    await page.click('#gig-form .workflow-advanced summary');
    await page.locator('#save-gig').scrollIntoViewIfNeeded();
    await capture('gig-add-bottom');
    assert.ok(await page.locator('#gig-settings-card').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.click('#close-gig-settings');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'open-gig-settings');
    await page.selectOption('#gig-sort-mode','newest-first');
    await page.waitForSelector('.gig-admin-group-title:has-text("Newest to oldest")');
   }
   for (const destination of ['ticket-tracker','links','campaigns','homepage','store','sumup','settings','analytics','email','overview']) {
    await menu();
    await page.click('.nav-link[data-page="'+destination+'"]');
    await page.waitForSelector('#'+destination+'-page.active');
    await capture(destination==='overview'?'returned':destination);
    if(destination==='email'){
      const rows=page.locator('.email-message-item');
      await page.waitForSelector('.email-message-item');
      assert.equal(await rows.count(),5);
      await page.click('#email-unread');
      assert.equal(await rows.count(),3);
      await rows.first().click();
      await page.waitForSelector('.email-reader-body-main:visible');
      await capture('reader');
      assert.ok(await page.locator('#email-reader-meta').isVisible());
      await page.getByRole('button',{name:'Reply',exact:true}).click();
      await page.waitForSelector('#email-compose-overlay:visible');
      assert.equal(await page.inputValue('#email-to'),'contact0@example.test');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#email-reader-close:visible');
      assert.equal(await rows.count(),2);
      await page.click('#email-reader-close');
      await page.click('#email-all');
      await page.fill('#email-search','slow');
      await page.waitForFunction(()=>window.pendingSearch);
      await page.fill('#email-search','glasgow');
      await page.waitForFunction(()=>document.querySelectorAll('.email-message-item').length===1);
      await page.evaluate(()=>window.releaseSearch());
      await page.waitForTimeout(80);
      assert.equal(await rows.count(),1);
      assert.match(await rows.first().innerText(),/Stage times/);
      await page.fill('#email-search','');
      await page.waitForFunction(()=>document.querySelectorAll('.email-message-item').length===5);
      await page.locator('#email-new:visible, .email-mobile-compose-fab:visible').first().click();
      await page.waitForSelector('#email-compose-close:visible');
      assert.equal(await page.inputValue('#email-to'),'');
      assert.equal(await page.inputValue('#email-subject'),'');
      await capture('compose');
      await page.click('.email-templates > summary');
      await page.waitForSelector('.email-templates select:visible');
      await page.click('.email-templates > summary');
      await page.fill('#email-subject','Example draft');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#email-compose-overlay',{state:'hidden'});
      assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('hae-email-draft-v1:demo')).subject==='Example draft'));
      await page.locator('#email-new:visible, .email-mobile-compose-fab:visible').first().click();
      assert.equal(await page.inputValue('#email-subject'),'Example draft');
      await page.click('#email-compose-close');
      for (const folder of ['sent','inbox']) {
        if(width<=768) await page.click('#email-mobile-menu');
        await page.click('.email-folder-item[data-email-folder="'+folder+'"]');
        await page.waitForSelector('.email-message-item:visible');
        assert.equal(await page.locator('.email-folder-item.is-active').getAttribute('data-email-folder'),folder);
      }
      await page.locator('[data-email-view="address-book"]:visible').first().click();
      await page.waitForSelector('#email-address-book:visible');
      await capture('subscribers');
      assert.ok(await page.locator('#email-address-book').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'contact list overflow');
      await page.locator('.mailing-contact-button').first().click();
      await page.waitForSelector('#mailing-list-detail:visible');
      if(width<=1099)await page.click('#mailing-contact-back');
      await page.selectOption('#mailing-filter','active');
      assert.equal(await page.locator('.mailing-contact-status').first().innerText().then(s=>s.toLowerCase()),'subscribed');
      await page.locator('.email-folder-item[data-email-folder="inbox"]:visible, .email-mobile-nav-item[data-email-view="mail"]:visible').first().click();
    }
    assert.equal(await page.locator('.nav-link[aria-current="page"]').getAttribute('data-page'),destination);
   }
   await page.click('#notification-bell');
   await page.waitForSelector('#notification-panel:visible');
   await page.click('#notification-close');
   await page.evaluate(()=>{window.samples.gigs=[];window.offline=true});
   await page.click('#refresh-data');
   await page.waitForFunction(()=>document.querySelector('#overview-status').textContent.includes('could not load'));
   assert.equal(await page.locator('#upcoming-title').innerText(),'No upcoming shows');
   assert.equal(await page.locator('#traffic-total').innerText(),'—');
   await page.click('[data-workflow-page="homepage"]');
   await page.waitForSelector('#homepage-page.active');
   await page.click('.admin-account summary');
   await page.click('#sign-out');
   await page.waitForSelector('#login-form:visible');
   assert.equal(await page.locator('#traffic-bars').textContent(),'');
   assert.deepEqual(errors,[]);
   console.log('Admin navigation, chart, account, sign-out and partial data passed at '+width+'px');
   await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

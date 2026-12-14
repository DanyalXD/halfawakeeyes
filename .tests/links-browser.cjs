const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const root = path.resolve(__dirname,'..');
const origin = 'https://hae-admin.test';

// Only these in-memory documents can be changed. No requests leave the browser.
const firestore = [
  "const noop=()=>{}, empty={exists:()=>false,data:noop,docs:[],empty:true,forEach:noop};",
  "const rows=['Instagram','TikTok','Music','Tickets'].map((title,i)=>({id:'r'+i,title,url:'https://example.test/'+i,group:i<2?'social':'main',sortOrder:[12,19,115,136][i]}));",
  "if(location.search==='?long')for(let i=4;i<28;i++)rows.push({...rows[3],id:'r'+i,title:'Show '+i,sortOrder:150+i});",
  "export const collection=(_,id)=>id,doc=(_,col,id)=>({col,id}),getFirestore=()=>({}),query=x=>x,",
  "getDoc=async()=>empty,getDocs=async id=>{const docs=(id==='links'?rows:[]).map(row=>({id:row.id,data:()=>({...row})}));return {...empty,docs,size:docs.length,empty:!docs.length,forEach:fn=>docs.forEach(fn)}},",
  "onSnapshot=(_,fn)=>{setTimeout(()=>fn(empty),0);return noop},orderBy=noop,limit=noop,where=noop,runTransaction=noop,",
  "addDoc=noop,deleteDoc=noop,updateDoc=noop,setDoc=noop;",
  "window.batches=[];",
  "export function writeBatch(){const writes=[];const put=(ref,value)=>writes.push({ref,value});return {set:put,update:put,delete:noop,async commit(){",
  "if (!writes.some(w=>w.ref.col==='links'))return;",
  "window.batches.push(writes);if(window.failCommit)throw Error('Simulated save error');",
  "for(const {ref,value} of writes){const row=rows.find(r=>r.id===ref.id);if(row)Object.assign(row,value)}",
  "}}}"
].join('\n');

function intercept(route){
  const u=new URL(route.request().url()), p=u.pathname;
  const js=body=>route.fulfill({body,contentType:'text/javascript'});
  if(p.endsWith('/firebase-app.js'))return js('export const initializeApp=()=>({});');
  if(p.endsWith('/firebase-firestore.js'))return js(firestore);
  if(p.endsWith('/firebase-auth.js'))return js("export const getAuth=()=>({}),onAuthStateChanged=(auth,fn)=>{window.login=()=>{auth.currentUser={uid:'test',email:'preview@example.test'};fn(auth.currentUser)};setTimeout(()=>fn(null),0)},signInWithEmailAndPassword=async()=>{},signOut=async()=>{};");
  if(p.endsWith('/firebase-messaging.js'))return js('export const getMessaging=()=>({}),getToken=()=>{},isSupported=async()=>false,onMessage=()=>{};');
  if(p.endsWith('/firebase-functions.js'))return js('export const getFunctions=()=>({}),httpsCallable=()=>async()=>({data:{entries:[],messages:[],success:true}});');
  if(p.includes('qrcode@'))return js('export default {};');
  if(p.endsWith('bootstrap.min.css'))return route.fulfill({path:path.join(root,'.tests/analytics-preview-bootstrap.css')});
  if(u.origin!==origin)return route.abort();
  const file=path.resolve(root,'.'+p);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  if(p==='/assets/js/admin.js')return js(fs.readFileSync(file,'utf8').replace(/const ADMIN_EMAIL_ALLOWLIST = new Set\(\[[\s\S]*?\]\);/,"const ADMIN_EMAIL_ALLOWLIST = new Set(['preview@example.test']);"));
  return route.fulfill({path:file});
}

async function exercise(browser,mobile,long=false){
  const page=await browser.newPage({viewport:{width:mobile?390:1440,height:mobile?844:960},hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce'});
  page.setDefaultTimeout(long?12000:5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',intercept);
  await page.goto(origin+'/admin.html'+(long?'?long':''));
  await page.waitForSelector('#login-form:visible');
  await page.evaluate(()=>window.login());
  await page.waitForSelector('#overview-page.active');
  if(mobile)await page.click('#mobile-nav-toggle');
  await page.click('.nav-link[data-page="links"]');
  const row=id=>page.locator('.link-admin-list .link-admin-item[data-link-id="'+id+'"]');
  const handle=id=>row(id).locator('.link-admin-handle');
  await handle('r0').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const cdp=mobile && await page.context().newCDPSession(page);
  const touch=(type,point)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(long){
    await row('r2').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    const a=await handle('r2').boundingBox();
    const start={x:a.x+a.width/2,y:a.y+a.height/2};
    const y=await page.evaluate(()=>scrollY);
    await touch('touchStart',start);
    await touch('touchMove',{x:start.x,y:825});
    await page.waitForFunction(before=>scrollY>before+180,y);
    await page.waitForFunction(()=>document.querySelector('[data-link-id="r27"]').getBoundingClientRect().bottom<=innerHeight+1);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-link-id="r27"].drop-after').count(),1,'last slot stays reachable');
    await touch('touchEnd');
    await page.waitForFunction(()=>window.batches.length===1);
    assert.equal(await page.locator('#main-link-list .link-admin-item').last().getAttribute('data-link-id'),'r2');
    const grip=await handle('r2').boundingBox();
    await touch('touchStart',{x:grip.x+20,y:grip.y+16});
    await touch('touchMove',{x:grip.x+20,y:80});
    await page.waitForFunction(()=>document.querySelector('[data-link-id="r0"].drop-before'));
    await page.waitForTimeout(220);
    await touch('touchEnd');
    await page.waitForFunction(()=>window.batches.length===2);
    assert.equal(await page.locator('#social-link-list .link-admin-item').first().getAttribute('data-link-id'),'r2');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Touch edge scrolling passed');
    return;
  }
  const commits=()=>page.evaluate(()=>window.batches.length);
  const order=async (social,main)=>{
    const ids=await page.locator('#links-page .link-admin-list').evaluateAll(lists=>lists.map(l=>[...l.querySelectorAll('.link-admin-item')].map(r=>r.dataset.linkId)));
    assert.deepEqual(ids,[social,main]);
    assert.equal(await page.locator('.link-admin-item.is-dragging,body.link-drag-active').count(),0);
  };
  async function drag(from,to,after,cancel=false){
    const before=await commits();
    await row(after ? from : to).evaluate(h=>h.scrollIntoView({block:'center',behavior:'instant'}));
    const a=await handle(from).boundingBox(), b=await row(to).boundingBox();
    const start={x:a.x+a.width/2,y:a.y+a.height/2};
    const end={x:b.x+b.width*.25,y:b.y+b.height*(after ? .83 : .17)};
    assert.ok(end.y>0&&end.y<page.viewportSize().height,'drop target is visible');
    if(mobile){
      await touch('touchStart',start);
      for(let i=1;i<=8;i++)await touch('touchMove',{x:start.x+(end.x-start.x)*i/8,y:start.y+(end.y-start.y)*i/8});
    }else{
      await page.mouse.move(start.x,start.y);await page.mouse.down();
      await page.mouse.move(end.x,end.y,{steps:10});
    }
    await page.waitForSelector('.link-admin-item.is-dragging',{state:'attached'});
    assert.equal(await commits(),before,'writes only on drop');
    assert.equal(await page.locator('.link-order-preview').count(),1);
    assert.equal(await page.locator('.drop-before,.drop-after').count(),1);
    if(mobile)await touch(cancel?'touchCancel':'touchEnd');
    else {if(cancel)await page.keyboard.press('Escape');await page.mouse.up();}
    if(!cancel)await page.waitForFunction(n=>window.batches.length>n,before);
    await page.waitForSelector('.link-admin-item.is-dragging',{state:'detached'});
    assert.equal(await commits(),before+Number(!cancel));
  }
  const social=['r0','r1'], main=['r2','r3'];
  await order(social,main);
  if(mobile)await handle('r0').tap();else await handle('r0').click();
  await page.keyboard.press('Escape');
  if(!mobile){
    const a=await handle('r0').boundingBox();
    await page.mouse.move(a.x+10,a.y+12);
    await page.mouse.down();
    await page.mouse.move(a.x+13,a.y+11);
    assert.equal(await page.locator('.link-order-preview').count(),0);
    await page.mouse.move(a.x+25,a.y+16);
    await page.mouse.up();
    await page.mouse.down();
    await page.mouse.move(10,300,{steps:3});
    await page.mouse.up();
  }
  await drag('r0','r1',true,true);
  assert.equal(await commits(),0);
  await order(social,main);
  await drag('r0','r1',true);
  await order(['r1','r0'],main);
  assert.ok(await page.evaluate(()=>window.batches[0].every(w=>['r0','r1','public-index'].includes(w.ref.id))),'untouched groups keep their sort numbers');
  const mirror=await page.evaluate(()=>window.batches[0].find(w=>w.ref.id==='public-index')?.value.items.map(i=>i.id));
  assert.deepEqual(mirror,['r1','r0',...main],'the same batch publishes the new order');
  await drag('r0','r1',false);
  await order(social,main);
  await handle('r0').focus();
  await page.keyboard.press('ArrowDown');
  await order(['r1','r0'],main);
  assert.ok(await handle('r0').evaluate(h=>h===document.activeElement));
  await page.keyboard.press('Home');
  await order(social,main);
  const step=row('r0').getByRole('button',{name:'Move Instagram down'});
  if(mobile)await step.tap();else await step.click();
  await order(['r1','r0'],main);
  await row('r0').getByRole('button',{name:'Move Instagram up'}).click();
  await order(social,main);
  if(!mobile){
    await drag('r1','r2',false);
    await order(['r0'],['r1',...main]);
    await page.evaluate(()=>{window.failCommit=true});
    await drag('r1','r2',true);
    await order(['r0'],['r1',...main]);
    assert.match(await page.locator('#link-order-status').textContent(),/restored/);
    await page.evaluate(()=>{window.failCommit=false});
    await row('r0').getByRole('button',{name:'To featured'}).click();
    await order([],['r1',...main,'r0']);
    await handle('r0').focus();
    await page.keyboard.press('ArrowUp');
    assert.ok(await handle('r0').evaluate(h=>h===document.activeElement));
    await page.keyboard.press('Home');
    await order([],['r0','r1',...main]);
    const a=await handle('r0').boundingBox(), b=await page.locator('#social-link-list').boundingBox();
    await page.mouse.move(a.x+12,a.y+12);
    await page.mouse.down();
    await page.mouse.move(b.x+45,b.y+b.height/2,{steps:6});
    assert.equal(await page.locator('#social-link-list.drop-empty').count(),1);
    await page.mouse.up();
    await order(['r0'],['r1',...main]);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(mobile?'Touch reorder passed':'Mouse reorder, group change and rollback passed');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {await exercise(browser,false);await exercise(browser,true);await exercise(browser,true,true);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

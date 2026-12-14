const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d+$/.test(host)) throw Error('Local Firestore emulator required');
const base = 'http://' + host + '/v1/projects/demo-hae-analytics/databases/(default)/documents/mailing-list-signups/';
const field = value => {
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'number') return { integerValue: String(value) };
  if (typeof value === 'boolean') return { booleanValue: value };
  return { stringValue: value };
};
const email = () => randomUUID() + '@example.test';
async function submit(id, changes = {}, serverTime = false) {
  const now = new Date();
  const payload = { email:id, sourcePage:'home', pagePath:'/', campaign:'', campaignSlug:'',
    source:'', medium:'', referrer:'https://example.test', signupLabel:'Homepage signup',
    signupCount:1, createdAt:now, updatedAt:now, ...changes };
  const fields = Object.fromEntries(Object.entries(payload).map(([k,v]) => [k,field(v)]));
  if (serverTime) {
    delete fields.createdAt;
    delete fields.updatedAt;
    const name = base.split('/v1/')[1] + id;
    const updateTransforms = ['createdAt','updatedAt'].map(fieldPath => ({fieldPath,setToServerValue:'REQUEST_TIME'}));
    return fetch(base.replace('/mailing-list-signups/',':commit'), {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({writes:[{update:{name,fields}, updateTransforms}]})});
  }
  return fetch(base + encodeURIComponent(id), {method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields})});
}
(async () => {
  const id = email();
  const created = await submit(email(),{},true);
  assert.equal(created.status,200,await created.text());
  const result = await submit(id);
  assert.equal(result.status,200,await result.text());
  for (const changes of [{email:email()}, {unsubscribed:false}, {signupCount:2}, {metadata:'extra'},
    {source:'x'.repeat(81)}, {referrer:'https://example.test/private'}, {createdAt:new Date(0),updatedAt:new Date(0)}]) {
    assert.equal((await submit(email(),changes)).status,403);
  }
  for (const invalid of ['not-an-email','has space@example.test','UPPER@example.test']) {
    assert.equal((await submit(invalid)).status,403);
  }
  assert.equal((await submit(id,{source:'changed'})).status,403);
  for (const method of ['GET','DELETE']) assert.equal((await fetch(base+id,{method})).status,403);
  console.log('Signup schema, immutable contacts, consent fields and private reads passed.');
})().catch(error => {console.error(error);process.exitCode=1;});

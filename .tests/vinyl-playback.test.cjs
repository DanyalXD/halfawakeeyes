"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {playback} = require("../vinyl-functions/playback");

const first = {path: "/01", method: "GET", ip: "192.0.2.1", query: {}, get: () => "https://halfawakeeyes.co.uk/"};
async function get(handle, req = {}) {
  const response = {
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.code = code; return this; },
    end() { return this; }
  };
  return handle({...first, ...req}, response);
}

test("only six exact IDs on player requests can reach the signer", async () => {
  let calls = 0;
  const serve = playback(async () => { calls++; });
  for (const path of ["/", "/00", "/07", "/1", "/01.mp3", "/../01", "/01/", "/01%2f"]) {
    assert.equal((await get(serve, {path})).code, 404);
  }
  assert.equal((await get(serve, {query:{file:"/02"}})).code, 404);
  assert.equal((await get(serve, {method:"POST"})).code, 405);
  for (const url of [undefined, "file:///", "https://halfawakeeyes.co.uk.example.org/", "http://halfawakeeyes.co.uk/"]) {
    assert.equal((await get(serve, {get: () => url})).code, 403);
  }
  assert.equal(calls, 0);
});

test("a fresh 15-minute redirect works for each track, with no cache or public error detail", async () => {
  const signed = [];
  const now = Date.now();
  const serve = playback(async (...args) => { signed.push(args); return "https://storage.googleapis.com/example"; }, () => now);
  for (let n = 1; n <= 6; n++) {
    const id = "0" + n;
    const res = await get(serve, {path:"/" + id});
    assert.equal(res.code, 302);
    assert.deepEqual(signed.pop(), [id, now + 900000]);
    assert.match(res.headers["Cache-Control"], /no-store/);
    assert.equal(res.headers.Location, "https://storage.googleapis.com/example");
  }
  const failed = await get(playback(async () => { throw Error("private"); }));
  assert.equal(failed.code, 503);
  assert.equal(failed.headers.Location, undefined);
});

test("burst limits are independent by address, bounded overall and expire", async () => {
  let now = 100;
  const serve = playback(async () => "signed", () => now);
  for (let i=0; i<30; i++) assert.equal((await get(serve)).code, 302);
  const blocked = await get(serve);
  assert.equal(blocked.code, 429);
  assert.equal(blocked.headers["Retry-After"], "600");
  for (let i=0; i<270; i++) assert.equal((await get(serve, {ip: "address" + i})).code, 302);
  assert.equal((await get(serve, {ip: "another"})).code, 429);
  now += 600000;
  assert.equal((await get(serve)).code, 302);
});

"use strict";

const {createHmac, randomBytes} = require("node:crypto");
const lifetime = 15 * 60 * 1000;
const windowMs = 10 * 60 * 1000;

function fromPlayer(referrer) {
  try {
    const {origin, protocol, hostname} = new URL(referrer);
    return origin === "https://halfawakeeyes.co.uk" ||
      origin === "https://www.halfawakeeyes.co.uk" ||
      (["https:", "http:"].includes(protocol) && ["localhost", "127.0.0.1", "[::1]"].includes(hostname));
  } catch {
    return false;
  }
}

// Burst protection for the single warm instance. Cold starts reset this state.
// Discard all counters and the keyed address hashes every ten minutes.
function playback(sign, now = Date.now) {
  let windowEnd = 0;
  let key;
  let total;
  const requests = new Map();

  return async (request, response) => {
    response.set("Cache-Control", "private, no-store");
    response.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.set("Referrer-Policy", "no-referrer");
    if (request.method !== "GET") return response.set("Allow", "GET").status(405).end();
    const id = /^\/(0[1-6])$/.exec(request.path)?.[1];
    if (!id || Object.keys(request.query).length) return response.status(404).end();

    // A referrer check deters hotlinking. It cannot authenticate a listener.
    if (!fromPlayer(request.get("referer"))) return response.status(403).end();
    const time = now();
    if (time >= windowEnd) {
      windowEnd = time + windowMs;
      key = randomBytes(32);
      requests.clear();
      total = 0;
    }
    const client = createHmac("sha256", key).update(request.ip || "unknown").digest("hex");
    const count = requests.get(client) || 0;
    if (count >= 30 || total >= 300) {
      response.set("Retry-After", String(Math.ceil((windowEnd - time) / 1000)));
      return response.status(429).end();
    }
    requests.set(client, count + 1);
    total++;
    try {
      const location = await sign(id, time + lifetime);
      // Let the storage service handle byte ranges and seeking directly.
      return response.set("Location", location).status(302).end();
    } catch {
      return response.status(503).end();
    }
  };
}

module.exports = {playback};

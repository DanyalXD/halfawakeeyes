"use strict";

const {onRequest} = require("firebase-functions/v2/https");
const {Storage} = require("@google-cloud/storage");
const {playback} = require("./playback");

const music = new Storage().bucket("half-awake-eyes-vinyl-01");

// Use the runtime identity's signBlob permission. Never ship a service account key.
exports.vinylPlayback = onRequest({
  region: "us-central1",
  serviceAccount: "vinyl-playback@half-awake-eyes.iam.gserviceaccount.com",
  invoker: "public",
  minInstances: 0,
  maxInstances: 1,
  concurrency: 12,
  memory: "256MiB",
  timeoutSeconds: 12
}, playback(async (track, expires) => {
  const [url] = await music.file("ep/" + track + ".mp3").getSignedUrl({
    version: "v4", action: "read", expires
  });
  return url;
}));

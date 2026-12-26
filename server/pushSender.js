// One place every Web Push leaves the server (friends.js device pushes, analyticsStore.js
// broadcasts, softLaunch.js intro pushes). Production uses web-push with the VAPID details set in
// analyticsStore.js.
//
// Tests:
//   __setPushSender(fn)        in-process tests swap the sender
//   BINGO_PUSH_SINK=<file>     with NODE_ENV=test, a spawned server writes each push as one JSON
//                              line { endpoint, payload, options, at } to <file> instead of sending
import fs from 'fs';
import webpush from 'web-push';

const PUSH_TIMEOUT_MS = 10000;

function sinkSender(file) {
  return async (subscription, payload, options = {}) => {
    const endpoint = subscription?.endpoint || '';
    // A fake endpoint containing "gone" answers like an expired subscription (410).
    if (endpoint.includes('gone')) {
      const err = new Error('Gone');
      err.statusCode = 410;
      throw err;
    }
    let body = payload;
    try { body = JSON.parse(payload); } catch {}
    fs.appendFileSync(file, JSON.stringify({ endpoint, payload: body, options: { TTL: options.TTL, urgency: options.urgency }, at: Date.now() }) + '\n');
    return { statusCode: 201 };
  };
}

const defaultSender = (subscription, payload, options = {}) =>
  webpush.sendNotification(subscription, payload, { timeout: PUSH_TIMEOUT_MS, ...options });

let sender = process.env.NODE_ENV === 'test' && process.env.BINGO_PUSH_SINK
  ? sinkSender(process.env.BINGO_PUSH_SINK)
  : defaultSender;

export function sendPush(subscription, payload, options) {
  return sender(subscription, payload, options);
}

export function __setPushSender(fn) {
  sender = typeof fn === 'function' ? fn : defaultSender;
}

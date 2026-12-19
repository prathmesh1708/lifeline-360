// Preload for the API (node --import) in call-screens.mjs: answers for Twilio, so no real phone can ring.
const real = globalThis.fetch
let n = 0
globalThis.fetch = (url, o) =>
  String(url).startsWith('https://api.twilio.com/')
    ? Promise.resolve(Response.json({ sid: `CAfake${++n}`, status: 'queued' }, { status: 201 }))
    : real(url, o)

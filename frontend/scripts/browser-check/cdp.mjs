/** Tiny CDP client: launch headless Chrome, navigate, evaluate. No deps. */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CHROME =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

export async function launch(port = 9333) {
  const profile = mkdtempSync(path.join(tmpdir(), 'cdp-profile-'))
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=420,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  )
  let target
  for (let i = 0; i < 60; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())
      target = list.find((t) => t.type === 'page')
      if (target?.webSocketDebuggerUrl) break
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  if (!target) throw new Error('Chrome did not expose a page target')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let id = 0
  const pending = new Map()
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data)
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) rej(new Error(JSON.stringify(msg.error)))
      else res(msg.result)
    }
  }
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const n = ++id
      pending.set(n, { res, rej })
      ws.send(JSON.stringify({ id: n, method, params }))
    })

  await send('Page.enable')
  await send('Runtime.enable')

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (r.exceptionDetails)
      throw new Error(
        'eval: ' +
          JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails)
      )
    return r.result.value
  }
  const goto = async (url) => {
    await send('Page.navigate', { url })
    // Wait for the SPA to settle: React mounted something under #root.
    for (let i = 0; i < 80; i++) {
      try {
        const ready = await evaluate(
          "document.readyState === 'complete' && !!document.querySelector('#root')?.firstChild"
        )
        if (ready) {
          await new Promise((r) => setTimeout(r, 400))
          return
        }
      } catch {
        /* navigating */
      }
      await new Promise((r) => setTimeout(r, 250))
    }
    throw new Error('page did not mount: ' + url)
  }
  const close = () => {
    try {
      ws.close()
    } catch {}
    child.kill()
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {}
  }
  return { send, evaluate, goto, close }
}

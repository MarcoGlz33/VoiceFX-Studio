'use strict';
// Minimal headless Chrome/Edge driver over the DevTools protocol (Node 22+ global WebSocket).
// Used by the end-to-end tests; it never touches the network beyond the local debugging socket.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BROWSERS = {
  chrome: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ],
  edge: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/microsoft-edge',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ],
};

function findBrowser(name) {
  if (process.env.VFX_BROWSER_PATH) return process.env.VFX_BROWSER_PATH;
  return (BROWSERS[name] || []).find((p) => fs.existsSync(p)) || null;
}

async function launch({ browser = 'chrome', args = [] } = {}) {
  const exe = findBrowser(browser);
  if (!exe) throw new Error(`browser not found: ${browser}`);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vfx-cdp-'));
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    ...args, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('browser did not start')), 30000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`browser exited (${code})`)); });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else {
      listeners.forEach((fn) => fn(msg));
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const waitEvent = (method, sessionId, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { listeners.delete(fn); reject(new Error(`timeout waiting for ${method}`)); }, timeoutMs);
    function fn(msg) {
      if (msg.method === method && msg.sessionId === sessionId) {
        clearTimeout(timer); listeners.delete(fn); resolve(msg.params);
      }
    }
    listeners.add(fn);
  });

  async function openPage(url, { downloadDir } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const logs = [];
    const requests = [];
    // Native dialogs (confirm, alert, beforeunload) would block the page: answer them (accept unless the
    // test set page.dialogAnswer = false) and keep their text in page.dialogs
    const dialogs = [];
    const page = { dialogAnswer: true };
    listeners.add((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Page.javascriptDialogOpening') {
        dialogs.push({ type: msg.params.type, message: msg.params.message });
        send('Page.handleJavaScriptDialog', { accept: page.dialogAnswer !== false }, sessionId).catch(() => {});
      } else if (msg.method === 'Network.requestWillBeSent') {
        requests.push(msg.params.request.url);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push({ type: msg.params.type, text: msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        logs.push({ type: 'exception', text: (d.exception && d.exception.description) || d.text });
      } else if (msg.method === 'Log.entryAdded') {
        logs.push({ type: `log:${msg.params.entry.level}`, text: msg.params.entry.text });
      }
    });
    await send('Runtime.enable', {}, sessionId);
    await send('Log.enable', {}, sessionId);
    await send('Page.enable', {}, sessionId);
    await send('Network.enable', {}, sessionId);
    if (downloadDir) {
      await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true });
    }
    const loaded = waitEvent('Page.loadEventFired', sessionId);
    await send('Page.navigate', { url }, sessionId);
    await loaded;
    return Object.assign(page, {
      sessionId,
      logs,
      requests,
      dialogs,
      // Real keyboard / mouse input (trusted events, focus and default actions included)
      async key(code, key, opts = {}) {
        const base = { code, key, windowsVirtualKeyCode: opts.keyCode || 0, modifiers: opts.modifiers || 0 };
        await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown', text: opts.text }, base), sessionId);
        await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base), sessionId);
      },
      async click(x, y) {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, sessionId);
        }
      },
      async eval(expression) {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) {
          const d = r.exceptionDetails;
          throw new Error((d.exception && d.exception.description) || d.text);
        }
        return r.result.value;
      },
      async screenshot(file) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
      },
      async setViewport(width, height) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
      },
    });
  }

  async function close() {
    try { await send('Browser.close'); } catch (_) { /* already gone */ }
    try { ws.close(); } catch (_) { /* ignore */ }
    await new Promise((r) => { if (proc.exitCode !== null) r(); else { proc.once('exit', r); setTimeout(r, 5000); } });
    for (let i = 0; i < 10; i++) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); break; } catch (_) { await new Promise((r) => setTimeout(r, 300)); }
    }
  }

  return { openPage, close, send };
}

module.exports = { launch, findBrowser };

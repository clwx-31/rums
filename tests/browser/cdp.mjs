// Tiny Chrome DevTools Protocol client for headless browser checks (no dependencies).
// Env: CHROME = path to a Chrome/Chromium binary.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const CANDIDATES = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch({ reducedMotion = false } = {}) {
  const bin = CANDIDATES.find(p => existsSync(p));
  if (!bin) throw new Error('No Chrome found. Set CHROME to a Chrome or Chromium binary.');
  const profile = mkdtempSync(join(tmpdir(), 'rums-chrome-'));
  const proc = spawn(bin, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(100);
  const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 1;
  const pending = new Map();
  const errors = [], logs = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { r, j } = pending.get(d.id); pending.delete(d.id); d.error ? j(new Error(d.error.message)) : r(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    else if (d.method === 'Runtime.consoleAPICalled') {
      const text = d.params.args.map(a => a.value ?? a.description).join(' ');
      if (d.params.type === 'error') errors.push(text); else logs.push(text);
    } else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`${d.params.entry.text} ${d.params.entry.url || ''}`);
    else if (d.method === 'Network.loadingFailed' && !d.params.canceled) errors.push(`network: ${d.params.errorText} ${d.params.requestId}`);
    else if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) errors.push(`HTTP ${d.params.response.status} ${d.params.response.url}`);
  };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const i = id++; pending.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cmd = (m, p) => send(m, p, sessionId);
  await cmd('Runtime.enable'); await cmd('Log.enable'); await cmd('Page.enable'); await cmd('Network.enable');
  if (reducedMotion) await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const page = {
    errors, logs, cmd,
    async js(expr) {
      const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async viewport(width, height, mobile = false) {
      await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
      await cmd('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    },
    async goto(url) {
      await cmd('Page.navigate', { url });
      for (let i = 0; i < 150; i++) { await sleep(50); try { if (await page.js('return document.readyState==="complete" && document.documentElement.classList.contains("ready")')) break; } catch { /* navigating */ } }
      await sleep(120);
    },
    async hash(h) { await page.js(`location.hash=${JSON.stringify(h)}`); await sleep(150); },
    async click(sel) { return page.js(`const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('missing ${sel.replace(/'/g, '')}'); e.click(); return true`); },
    async key(key, code = key, extra = {}) {
      for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: extra.vk || 0, text: type === 'keyDown' && key.length === 1 ? key : undefined, modifiers: extra.modifiers || 0 });
      await sleep(60);
    },
    async shot(file, full = true) {
      const { data } = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
    async close() { try { ws.close(); } catch { /* */ } proc.kill('SIGKILL'); await sleep(200); try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ } },
  };
  return page;
}

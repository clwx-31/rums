// Headless Chrome checks for the rudiments section. Run: node tests/browser.mjs
// Env: CHROME (browser path), SHOTS (folder for screenshots), TMPDIR (profile location).
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = resolve(new URL('../site/', import.meta.url).pathname);
const SHOTS = process.env.SHOTS || '';
// Same document skeleton the artifact host wraps around index.html.
const SKELETON = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.error('FAIL', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const f = resolve(join(ROOT, p));
  if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
  let body = readFileSync(f);
  if (p === '/index.html') body = SKELETON + body.toString();
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(body);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

const profile = mkdtempSync(join(tmpdir(), 'rud-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--mute-audio',
  '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: 'ignore' });
let portFile = join(profile, 'DevToolsActivePort');
for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
const [dport, wsPath] = readFileSync(portFile, 'utf8').trim().split('\n');
const ws = new WebSocket(`ws://127.0.0.1:${dport}${wsPath}`);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1; const pending = new Map(); const errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { const { r, j } = pending.get(d.id); pending.delete(d.id); d.error ? j(new Error(d.error.message)) : r(d.result); }
  else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value || a.description).join(' '));
  else if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(d.params.entry.text + ' ' + (d.params.entry.url || ''));
};
const send = (method, params = {}, sessionId) => new Promise((r, j) => {
  const id = nextId++; pending.set(id, { r, j }); ws.send(JSON.stringify({ id, method, params, sessionId }));
});
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true });
const cmd = (m, p) => send(m, p, S);
await cmd('Runtime.enable'); await cmd('Log.enable'); await cmd('Page.enable');
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function viewport(width, height, mobile) {
  await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
}
async function load(hash = '') {
  await cmd('Page.navigate', { url: BASE + hash });
  for (let i = 0; i < 100; i++) { await sleep(50); if (await js('return document.readyState==="complete"&&!!window.RudDebug')) break; }
  await sleep(150);
}
async function shot(name) {
  if (!SHOTS) return;
  const { data } = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(SHOTS, name + '.png'), Buffer.from(data, 'base64'));
}
const go = async hash => { await js(`location.hash=${JSON.stringify(hash)}`); await sleep(120); };
const click = sel => js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e) throw new Error('missing ${sel}');e.click();return true`);
const setRange = (sel, v) => js(`const e=document.querySelector(${JSON.stringify(sel)});e.value=${v};e.dispatchEvent(new Event('input',{bubbles:true}));return true`);
const setCheck = (sel, v) => js(`const e=document.querySelector(${JSON.stringify(sel)});if(e.checked!==${v}) e.click();return e.checked`);
const state = () => js('return RudDebug.state()');

try {
  await viewport(1280, 900, false);
  await load();
  const D = await js('return RUDIMENTS.list.map(r=>({id:r.id,name:r.name,fam:r.fam,notes:RudCore.parse(r.p).notes.length,strokes:RudCore.strokes(RudCore.parse(r.p)).length}))');
  ok(D.length === 40, 'page loads 40 rudiments');

  // Beginner page: rudiments hidden, obvious links present.
  ok(await js('return document.getElementById("view-rud").hidden && !document.getElementById("view-basics").hidden'), 'beginner view shows first');
  ok(await js('return document.querySelectorAll(\'#view-basics a[href="#rudiments"]\').length>=3'), 'beginner lessons link to rudiments');
  await shot('basics-desktop');

  // Library.
  await go('rudiments');
  ok(await js('return document.querySelectorAll(".rlist li").length') === 40, 'library lists 40');
  ok(await js('return [...document.querySelectorAll(".fam h3")].map(h=>h.firstChild.textContent.trim()).join()') === 'Rolls,Paradiddles,Flams,Drags', 'library families');
  ok(await js('return [...document.querySelectorAll(".path .pcard b")].map(b=>b.textContent).join()') === 'Single Stroke Roll,Double Stroke Open Roll,Single Paradiddle,Flam,Drag', 'Start Here path');
  ok(await js('return [...document.querySelectorAll(".ritem")].every(a=>/^#r-[a-z0-9-]+$/.test(a.getAttribute("href")))'), 'every rudiment links to its lesson');
  const search = q => js(`const i=document.getElementById("rb-q");i.value=${JSON.stringify(q)};i.dispatchEvent(new Event("input"));return {n:[...document.querySelectorAll(".rlist li")].filter(l=>!l.hidden).map(l=>l.dataset.id),best:document.querySelector("#rb-n a")?.textContent}`);
  let s = await search('7 Stroke Roll'); ok(s.best === 'Seven Stroke Roll', `search 7 Stroke Roll -> ${s.best}`);
  s = await search('Flammed Mill'); ok(s.best === 'Single Flammed Mill' && s.n.length === 1, 'search Flammed Mill');
  s = await search('Ratamacue'); ok(s.n.length === 3, 'search Ratamacue finds 3');
  s = await search('buzz roll'); ok(s.best === 'Multiple Bounce Roll', 'search buzz roll');
  s = await search('qqq'); ok(s.n.length === 0 && await js('return !document.getElementById("rb-none").hidden'), 'search with no match');
  await search('');
  await shot('library-desktop');

  // Every lesson renders and plays; switching lessons mid-playback stops the old audio.
  for (const r of D) {
    await go('r-' + r.id);
    const v = await js(`return {h1:document.querySelector("#view-rud h1").textContent,nt:document.querySelectorAll("#rl-nota .nt").length,sk:document.querySelectorAll("#rl-strip .sk").length,
      steps:[...document.querySelectorAll("#view-rud h2.sh")].map(h=>h.textContent),aud:RudDebug.audible,
      ow:document.documentElement.scrollWidth<=innerWidth,drill:document.querySelectorAll(".drill li").length,
      music:document.querySelectorAll("#rm-phr .pc").length}`);
    ok(v.h1 === r.name, `${r.name} title`);
    ok(v.nt === r.notes, `${r.name} notation notes ${v.nt}/${r.notes}`);
    ok(v.sk === r.strokes, `${r.name} strip strokes ${v.sk}/${r.strokes}`);
    ok(['1See it', '2Hear it', '3Break it down', '4Play it', '5Try it in music'].every(t => v.steps.includes(t)), `${r.name} lesson flow`);
    ok(v.aud === 0, `${r.name}: previous lesson's audio stopped on switch (${v.aud})`);
    ok(v.ow, `${r.name} no horizontal scroll`);
    ok(v.drill >= 2 && v.music > 0, `${r.name} drill and music`);
    await setCheck('#rl-count', false);
    await setRange('#rl-bpm', 160);
    const before = await js('return RudDebug.fired');
    await click('#rl-play');
    await sleep(700);
    const p = await js('return {st:RudDebug.state(),on:document.querySelectorAll("#rl-strip .sk.on").length,non:document.querySelectorAll("#rl-nota .nt.on").length,fired:RudDebug.fired,late:RudDebug.late,aud:RudDebug.audible,label:document.getElementById("rl-play").textContent}');
    ok(p.st.playing && p.st.mode === 'main', `${r.name} is playing`);
    ok(p.fired > before && p.on === 1 && p.non === 1, `${r.name} highlights in sync (strip ${p.on}, notation ${p.non})`);
    ok(p.late === 0, `${r.name} no late events`);
    ok(p.aud === 1 && p.label === 'Pause', `${r.name} one audible player, Pause shown`);
  }
  ok(await js('return RudDebug.maxAudible') === 1, 'never more than one rudiment player audible');

  // Tempo changes during playback: exact spacing within a tempo, nothing late.
  await go('r-single-paradiddle');
  await setCheck('#rl-count', false);
  await setRange('#rl-bpm', 60);
  await js('RudDebug.log.length=0;RudDebug.late=0;return 1');
  await click('#rl-play');
  await sleep(900); await setRange('#rl-bpm', 120);
  await sleep(1300); await setRange('#rl-bpm', 45);
  await sleep(1500); await setRange('#rl-bpm', 90);
  await sleep(1200);
  const log = await js('return RudDebug.log.filter(e=>e.k==="ev"||e.k==="pass")');
  let exact = 0, crossings = 0, bad = 0;
  for (let i = 1; i < log.length; i++) {
    const a = log[i - 1], b = log[i], d = b.abs - a.abs;
    if (Math.abs(a.spb - b.spb) < 1e-9) { exact++; if (Math.abs(b.t - a.t - d * a.spb) > 1e-6) bad++; }
    else { crossings++; const lo = d * Math.min(a.spb, b.spb), hi = d * Math.max(a.spb, b.spb); if (b.t - a.t < lo - 1e-6 || b.t - a.t > hi + 1e-6) bad++; }
  }
  ok(bad === 0 && exact > 30 && crossings >= 3, `tempo changes: ${exact} exact gaps, ${crossings} tempo crossings, ${bad} bad`);
  ok(await js('return RudDebug.late') === 0, 'tempo changes cause no late events');
  ok(await js('return RudDebug.log.filter(e=>e.k==="pass").length') >= 3, 'loop repeats the pattern');

  // Pause and resume.
  await click('#rl-play'); await sleep(100);
  let st = await state();
  ok(!st.playing && await js('return document.getElementById("rl-play").textContent') === (st.resume != null ? 'Resume' : 'Play'), 'pause');
  await click('#rl-play'); await sleep(300);
  ok((await state()).playing, 'resume plays');

  // Loop off: one pass then stop.
  await click('#rl-play'); await sleep(50);
  await click('#rl-restart').catch(() => {});
  await setCheck('#rl-loop', false); await setRange('#rl-bpm', 160);
  await js('RudDebug.state().playing||document.getElementById("rl-play").click();return 1');
  await sleep(1400);
  ok(!(await state()).playing, 'loop off stops after one pass');
  await setCheck('#rl-loop', true);

  // Count-in clicks before the pattern.
  await setCheck('#rl-count', true); await setRange('#rl-bpm', 160);
  await js('RudDebug.log.length=0;return 1');
  await click('#rl-play'); await sleep(1600);
  const kinds = await js('return RudDebug.log.map(e=>e.k).slice(0,6).join()');
  ok(kinds.startsWith('count,count,count,count'), `count-in first (${kinds})`);
  await click('#rl-play');

  // Break it down: step by stroke and group, loop a part.
  await click('#rl-next'); await click('#rl-next'); await sleep(50);
  ok(/^Stroke 2 of 8/.test(await js('return document.getElementById("rl-status").textContent')), 'step by stroke');
  await js('document.querySelector(\'#rl-sm [data-v="part"]\').click();return 1');
  await click('#rl-next'); await sleep(50);
  ok(/^Group 1 of 2/.test(await js('return document.getElementById("rl-status").textContent')) && await js('return document.querySelectorAll("#rl-strip .sk.sel").length') === 4, 'step by group');
  await click('#rl-tricky'); await sleep(400);
  ok((await state()).playing && await js('return document.getElementById("rl-part").value') === '1-1', 'loop the tricky part');
  // Lead switch uses the mirrored sticking.
  await js('document.querySelector(\'#rl-lead [data-v="L"]\').click();return 1'); await sleep(100);
  ok(await js('return [...document.querySelectorAll("#rl-strip .sk b")].map(b=>b.textContent).join("")') === 'LRLLRLRR', 'left lead mirrors the paradiddle');
  await js('document.querySelector(\'#rl-lead [data-v="R"]\').click();return 1');
  // Paradiddle accents on the toms.
  await js('const s=document.getElementById("rk-0");s.value="t2";s.dispatchEvent(new Event("change",{bubbles:true}));return 1');
  await click('#rk-go'); await sleep(600);
  ok((await state()).mode === 'kit', 'paradiddle kit demo plays');
  await click('#rk-go');
  // Music phrase, pad and kit.
  await click('#rm-play'); await sleep(500);
  ok((await state()).mode === 'music' && await js('return document.querySelectorAll("#rm-phr .pc.on").length') <= 1, 'music phrase plays on pad');
  await js('document.querySelector(\'#rm-kit [data-v="kit"]\').click();return 1'); await sleep(300);
  ok((await state()).mode === 'music' && await js('return document.querySelectorAll("#rm-phr small").length') > 0, 'music phrase switches to kit');
  await click('#rm-play');

  // Rolls: open-closed-open climb changes tempo pass by pass.
  await go('r-five-stroke-roll');
  await setCheck('#rl-count', false); await setRange('#rl-bpm', 120);
  await js('document.querySelector(\'#rf-rise [data-v="20"]\').click();RudDebug.log.length=0;return 1');
  await click('#rf-go'); await sleep(4500);
  const spbs = await js('return [...new Set(RudDebug.log.filter(e=>e.k==="ev").map(e=>Math.round(60/e.spb)))]');
  ok(spbs.length >= 3 && spbs[0] === 120 && spbs.includes(125), `roll climb steps tempo (${spbs})`);
  await click('#rf-go');

  // Flams: spread setting.
  await go('r-flam-tap');
  for (const v of ['wide', 'flat', 'normal']) {
    await js(`document.querySelector('#rf-spread [data-v="${v}"]').click();return 1`);
    await click('#rf-one'); await sleep(450);
  }
  ok(/fl-AM/.test(await js('return document.getElementById("rf-txt").textContent')), 'flam spread text');

  // Drags: isolate grace pairs.
  await go('r-single-drag-tap');
  await setCheck('#rl-count', false); await setRange('#rl-bpm', 120);
  await js('document.querySelector(\'#rf-iso [data-v="graces"]\').click();RudDebug.lv={};RudDebug.skipped=0;return 1');
  await click('#rf-go'); await sleep(1200); await click('#rf-go');
  const lv = await js('return {lv:RudDebug.lv,sk:RudDebug.skipped}');
  ok(lv.lv.grace > 0 && !lv.lv.accent && !lv.lv.tap && lv.sk > 0, `drag isolate plays only grace pairs ${JSON.stringify(lv)}`);

  // Progress is saved locally.
  await go('r-flam');
  await click('#rl-done');
  await load('#rudiments');
  ok(/1 of 40 practiced/.test(await js('return document.querySelector(".prog").textContent')), 'progress survives a reload');
  ok(await js('return document.querySelector(\'li[data-id="flam"] .rd\').textContent.includes("✓")'), 'practiced mark in library');
  await go('r-flam'); await click('#rl-done');

  // Back to the beginner page.
  await go('sticking');
  ok(await js('return !document.getElementById("view-basics").hidden&&document.getElementById("view-rud").hidden&&document.getElementById("view-rud").innerHTML===""'), 'returning to the beginner lessons');

  // Screens: one rudiment per family on desktop and phone, light and dark.
  const pick = ['five-stroke-roll', 'single-paradiddle', 'flam-tap', 'single-ratamacue'];
  for (const [w, h, mobile, tag] of [[1280, 900, false, 'desktop'], [390, 844, true, 'phone']]) {
    await viewport(w, h, mobile);
    for (const dark of [false, true]) {
      await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      for (const id of pick) {
        await load('#r-' + id);
        const m = await js(`const n=document.getElementById("rl-nota"),s=n.querySelector("svg");return {ow:document.documentElement.scrollWidth<=innerWidth,fit:s.getBoundingClientRect().width<=n.clientWidth+1,font:parseFloat(getComputedStyle(s.querySelector(".lt:not(.g)")).fontSize)*s.getBoundingClientRect().width/s.viewBox.baseVal.width,lines:new Set([...s.querySelectorAll(".st")].map(l=>l.getAttribute("y1"))).size}`);
        ok(m.ow, `${id} ${tag} no horizontal scroll`);
        ok(m.fit, `${id} ${tag} notation fits its box`);
        ok(m.font >= 11, `${id} ${tag} sticking letters readable (${m.font.toFixed(1)}px)`);
        if (!dark || id === 'single-paradiddle') await shot(`${id}-${tag}${dark ? '-dark' : ''}`);
      }
    }
    await load('#rudiments');
    ok(await js('return document.documentElement.scrollWidth<=innerWidth'), `library ${tag} no horizontal scroll`);
    await shot(`library-${tag}`);
  }
  // Longest patterns on a phone.
  await cmd('Emulation.setEmulatedMedia', { features: [] });
  for (const id of ['seventeen-stroke-roll', 'triple-ratamacue', 'triple-paradiddle', 'flam-paradiddle-diddle']) {
    await load('#r-' + id);
    const m = await js('const n=document.getElementById("rl-nota"),s=n.querySelector("svg");return {ow:document.documentElement.scrollWidth<=innerWidth,fit:s.getBoundingClientRect().width<=n.clientWidth+1}');
    ok(m.ow && m.fit, `${id} phone layout`);
    if (id === 'triple-ratamacue') await shot('triple-ratamacue-phone');
  }
  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
} catch (e) {
  fails++; console.error('FAIL (exception)', e.stack || e);
} finally {
  try { await send('Browser.close'); } catch {}
  chrome.kill();
  server.close();
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
console.log(`${checks - fails}/${checks} browser checks passed`);
process.exit(fails ? 1 : 0);

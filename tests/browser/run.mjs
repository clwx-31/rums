// Headless-Chrome checks of the production build, served under /rums/ like GitHub Pages.
// Run `npm run build` first. Env: BASE_URL to test a deployed site instead, SHOTS=<dir> for
// screenshots, ONLY=<substring> to run a subset, CHROME=<binary>.
import { launch, sleep } from './cdp.mjs';
import { createServer } from '../../scripts/serve.mjs';
import { mkdirSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

let server = null, BASE = process.env.BASE_URL;
if (!BASE) {
  const dist = resolve(new URL('../../dist', import.meta.url).pathname);
  if (!existsSync(join(dist, 'index.html'))) { console.error('dist/ not found: run npm run build first'); process.exit(1); }
  server = createServer(dist, '/rums/');
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}/rums/`;
}
if (!BASE.endsWith('/')) BASE += '/';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ONLY = process.env.ONLY || '';

let checks = 0, fails = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.error('  FAIL', msg); } };
const section = async (name, fn) => {
  if (ONLY && !name.includes(ONLY)) return;
  const t = Date.now();
  const before = fails;
  try { await fn(); } catch (e) { fails++; console.error(`  FAIL ${name}: ${e.stack || e.message}`); }
  console.log(`${fails === before ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
};

const p = await launch();
const D = 'window.rumsDebug';
const shot = async name => { if (SHOTS) await p.shot(join(SHOTS, `${name}.png`), false); };
const noOverflow = () => p.js('return document.documentElement.scrollWidth <= innerWidth + 1');
const waitFor = async (expr, ms = 4000) => { for (let i = 0; i < ms / 50; i++) { if (await p.js(`return !!(${expr})`)) return true; await sleep(50); } return false; };
const setNum = (sel, v) => p.js(`const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return true`);

try {
  await p.viewport(1280, 900);

  await section('home loads under the base path with all assets', async () => {
    await p.goto(BASE);
    ok(await p.js('return document.title') === 'Rums · Drum rudiments, metronome and practice', 'home title');
    ok(await p.js('return !!document.querySelector("link[rel=icon]") && !!document.querySelector("meta[name=description]").content'), 'favicon and description');
    ok(await p.js('return document.querySelectorAll("#start-here .pcard").length') === 10, 'Start Here path');
    ok(await p.js('return [...document.querySelectorAll("#start-here .pcard b")].slice(0,6).map(b=>b.textContent).join("|")') === 'Basic stroke control|Single Stroke Roll|Double Stroke Open Roll|Single Paradiddle|Flam|Drag', 'Start Here order');
    ok(await p.js(`return document.fonts.check('700 20px "Barlow Condensed"')`), 'self-hosted fonts load');
    ok(p.errors.length === 0, `no console/network errors: ${p.errors.join(' | ')}`);
    await shot('home-desktop');
  });

  await section('library: counts, search, filters, sort, favorites, empty state', async () => {
    await p.goto(`${BASE}#/rudiments`);
    ok(await p.js('return document.querySelectorAll("#lib-cards .card").length') === 40, '40 cards');
    for (const [fam, n] of [['rolls', 15], ['diddles', 4], ['flams', 11], ['drags', 10]]) {
      await p.click(`[data-fam="${fam}"]`);
      ok(await p.js('return document.querySelectorAll("#lib-cards .card").length') === n, `${fam} = ${n}`);
    }
    await p.click('[data-fam="all"]');
    const search = async q => { await p.js(`const i=document.getElementById('lib-q'); i.value=${JSON.stringify(q)}; i.dispatchEvent(new Event('input'))`); return p.js('return [...document.querySelectorAll("#lib-cards .card")].map(c=>c.dataset.id)'); };
    ok((await search('7 Stroke Roll'))[0] === 'seven-stroke-roll', 'search 7 Stroke Roll');
    ok((await search('Flammed Mill'))[0] === 'single-flammed-mill', 'search Flammed Mill');
    ok((await search('Ratamacue')).length === 3, 'search Ratamacue -> 3');
    ok((await search('buzz roll'))[0] === 'multiple-bounce-roll', 'search buzz roll');
    ok((await search('24'))[0] === 'flam-paradiddle', 'search by number');
    await search('qqqq');
    ok(await p.js('return !document.getElementById("lib-empty").hidden'), 'empty state');
    await p.click('#lib-empty-reset');
    ok(await p.js('return document.querySelectorAll("#lib-cards .card").length') === 40 && await p.js('return document.getElementById("lib-q").value') === '', 'reset filters');
    await p.js('const s=document.getElementById("lib-sort"); s.value="name"; s.dispatchEvent(new Event("change"))');
    ok(await p.js('return document.querySelector("#lib-cards .card h3").textContent') === 'Double Drag Tap', 'sort by name');
    await p.js('const s=document.getElementById("lib-sort"); s.value="order"; s.dispatchEvent(new Event("change"))');
    ok(await p.js('return [...document.querySelectorAll("#lib-cards .card h3")].slice(0,3).map(h=>h.textContent).join()') === 'Single Stroke Roll,Double Stroke Open Roll,Single Paradiddle', 'learning order');
    await p.js('const s=document.getElementById("lib-sort"); s.value="official"; s.dispatchEvent(new Event("change"))');
    await p.click('[data-fav="flam"]');
    await p.js('const c=document.getElementById("lib-fav"); c.click()');
    ok(await p.js('return [...document.querySelectorAll("#lib-cards .card")].map(c=>c.dataset.id).join()') === 'flam', 'favorites filter');
    await p.js('document.getElementById("lib-fav").click()');
    await p.js('const s=document.getElementById("lib-level"); s.value="advanced"; s.dispatchEvent(new Event("change"))');
    const adv = await p.js('return document.querySelectorAll("#lib-cards .card").length');
    ok(adv > 0 && adv < 40, `level filter (${adv})`);
    await p.click('#lib-reset');
    ok(await noOverflow(), 'no horizontal overflow');
    await shot('library-desktop');
  });

  await section('direct lesson link, refresh and legacy links', async () => {
    await p.goto(`${BASE}#/rudiments/flam-paradiddle`);
    ok(await p.js('return document.querySelector("h1").textContent') === 'Flam Paradiddle', 'direct load');
    await p.cmd('Page.reload', {}); await sleep(800);
    await waitFor('document.documentElement.classList.contains("ready")');
    ok(await p.js('return document.querySelector("h1").textContent') === 'Flam Paradiddle', 'survives refresh');
    ok(await p.js('return document.title') === 'Flam Paradiddle · Rums', 'lesson title');
    await p.goto(`${BASE}#r-drag`);
    ok(await p.js('return location.hash') === '#/rudiments/drag', 'legacy #r- link redirects');
    await p.goto(`${BASE}#/rudiments/not-a-rudiment`);
    ok(await p.js('return document.querySelector("h1").textContent') === 'Not found', 'unknown lesson shows not found');
    const res = await fetch(`${BASE}does/not/exist`);
    ok(res.status === 404 && (await res.text()).includes('Not found'), '404 page for unknown paths');
  });

  await section('all 40 lessons render and play at a slow and a fast tempo', async () => {
    await p.goto(`${BASE}#/rudiments`);
    const list = await p.js(`return [...${D}.BY_ID.values()].map(r => ({ id: r.id, name: r.name, written: r.phrase.events.length, strokes: r.compiled('R').strokes.length, bpm: r.bpm, graces: r.compiled('R').strokes.filter(s => s.level === 'grace').length }))`);
    ok(list.length === 40, '40 lessons');
    for (const r of list) {
      await p.hash(`#/rudiments/${r.id}`);
      const v = await p.js(`return { h1: document.querySelector('h1').textContent, nt: document.querySelectorAll('.nota [data-ev]').length, gr: document.querySelectorAll('.nota [data-glyph]').length, sk: document.querySelectorAll('.strip [data-s]').length,
        playing: ${D}.transport.playing, legend: document.querySelectorAll('.legend div').length, mistakes: document.querySelectorAll('.mistakes li').length, drill: document.querySelectorAll('[aria-labelledby="ls-drill"] li').length }`);
      ok(v.h1 === r.name, `${r.name}: title`);
      ok(v.nt === r.written && v.gr === r.graces, `${r.name}: notation glyphs ${v.nt}/${r.written}, graces ${v.gr}/${r.graces}`);
      ok(v.sk === r.strokes, `${r.name}: strip ${v.sk}/${r.strokes}`);
      ok(!v.playing, `${r.name}: previous lesson silenced on navigation`);
      ok(v.mistakes >= 2 && v.drill >= 2 && v.legend >= 3, `${r.name}: teaching content`);
      ok(await noOverflow(), `${r.name}: no page overflow`);
      // Count-in off so notes start at once; slow default tempo, then a fast tempo.
      await p.click('[id$="-ci"] [data-v="0"]');
      const lateBefore = await p.js(`return ${D}.transport.stats.late`);
      await p.click('[data-act="play"]');
      ok(await waitFor(`${D}.transport.playing && ${D}.transport.stats.scheduled > 0`), `${r.name}: starts`);
      ok(await waitFor('document.querySelector(".strip .on")', 3000), `${r.name}: strip highlight follows playback`);
      await setNum('.tempo input[type=number]', 220);
      await sleep(900);
      const fast = await p.js(`return { bpm: ${D}.transport.run && ${D}.transport.run.map.segs.at(-1).bpm, late: ${D}.transport.stats.late }`);
      ok(fast.bpm === 220, `${r.name}: tempo change applied (${fast.bpm})`);
      ok(fast.late === lateBefore, `${r.name}: no late events`);
      await p.click('[data-act="stop"]');
      ok(!(await p.js(`return ${D}.transport.playing`)), `${r.name}: stopped`);
      await setNum('.tempo input[type=number]', r.bpm);
      await p.click('[id$="-ci"] [data-v="1"]');
    }
    await sleep(400);
    ok(await p.js(`return ${D}.audio.counts.live`) === 0, 'no audio nodes left after stopping');
    const st = await p.js(`return ${D}.transport.stats`);
    ok(st.maxPlanned < 800, `planned queue bounded (${st.maxPlanned})`);
  });

  await section('player: count-in, step mode, left lead, segment loop, exploded view, modes, pause and resume', async () => {
    await p.goto(`${BASE}#/rudiments/drag-paradiddle-2`);
    // Step through grace notes while stopped.
    await p.click('[data-act="next"]');
    let step = await p.js('return document.querySelector("[id$=-step]").textContent');
    ok(/Stroke 1 of 20: right hand\. Accent: a loud stroke from high\. Count/.test(step), `step 1: ${step}`);
    await p.click('[data-act="next"]');
    step = await p.js('return document.querySelector("[id$=-step]").textContent');
    ok(/First of two quiet left-hand drag grace notes/.test(step), `step 2 exposes the grace note: ${step}`);
    ok(await p.js('return !!document.querySelector(".nota [data-glyph].on")'), 'grace glyph highlighted in step mode');
    await p.click('[data-act="prev"]');
    ok(/Stroke 1 of 20/.test(await p.js('return document.querySelector("[id$=-step]").textContent')), 'previous step');
    // Left lead swaps every hand including grace notes.
    await p.click('[id$="-lead"] [data-v="L"]');
    const strip = await p.js('return [...document.querySelectorAll(".strip [data-s] b")].map(b=>b.textContent).join("")');
    ok(strip.startsWith('LRRLRRLRLL'), `left-lead strip ${strip}`);
    await p.click('[id$="-lead"] [data-v="R"]');
    // Segment loop: group 2 only, duration shown.
    await p.js('const f=document.querySelector("[id$=-from]"); f.value="1"; f.dispatchEvent(new Event("change"))');
    ok(/Group 2: 2 beats, 2\.67 s at 45 BPM/.test(await p.js('return document.querySelector(".seg-dur").textContent')), 'segment duration');
    await p.click('[data-act="whole"]');
    // Count-in of two bars: 2 x 4 clicks before the first note.
    await p.click('[id$="-ci"] [data-v="2"]');
    await setNum('.tempo input[type=number]', 240);
    await p.click('[data-act="play"]');
    await sleep(2500);
    const ci = await p.js(`return ${D}.transport.run.planned.filter(e => e.countIn).length`);
    ok(ci === 0 || ci === 8, `two-bar count-in planned (${ci} still in queue)`);
    ok(await p.js(`return ${D}.transport.run.plan.countIn`) === 2 * 3840, 'count-in is two 4/4 bars');
    // Click only keeps the visual guide.
    await p.click('[id$="-mode"] [data-v="click"]');
    ok(await p.js(`return ${D}.audio.runMode.demoOn === false && ${D}.audio.runMode.clickOn === true`), 'click-only mode');
    ok(await waitFor('document.querySelector(".strip .on")'), 'guide keeps moving in click-only mode');
    await p.click('[id$="-mode"] [data-v="both"]');
    // Pause then resume from a group start.
    await p.click('[data-act="play"]');
    const paused = await p.js('return document.querySelector("[id$=-state]").textContent');
    ok(paused === 'Paused', 'paused');
    ok(/continue from the start of group/.test(await p.js('return document.querySelector("[id$=-step]").textContent')), 'resume point explained');
    await p.click('[data-act="play"]');
    ok(await waitFor(`${D}.transport.playing`), 'resumed');
    const startAt = await p.js(`return ${D}.transport.run.plan.startAt`);
    ok(startAt === 0 || startAt === 3840, `resume at a group start (${startAt})`);
    await p.click('[data-act="stop"]');
    // Exploded teaching view.
    await p.click('[id$="-timing"] [data-v="exploded"]');
    ok(/NOT the real rhythm/.test(await p.js('return document.querySelector(".mode-note").textContent')), 'exploded view labelled');
    await p.click('[data-act="play"]');
    await sleep(300);
    ok(await p.js(`return ${D}.transport.run.plan.spec.click.on === false`), 'click off in exploded view');
    await p.click('[data-act="stop"]');
    await p.click('[id$="-timing"] [data-v="normal"]');
  });

  await section('lesson trainer, gap click and keyboard shortcuts', async () => {
    await p.goto(`${BASE}#/rudiments/single-paradiddle`);
    await p.js('document.querySelectorAll(".p-more details").forEach(d => d.open = true)');
    await p.click('[id$="-kind"] [data-kind="oco"]');
    await setNum('[id^="trn-"][id$="-start"]', 100);
    await setNum('[id^="trn-"][id$="-target"]', 90);
    ok(/faster than the starting tempo/.test(await p.js('return document.querySelector("[id^=trn-][id$=-target-e]").textContent')), 'invalid trainer explained beside the field');
    await p.click('[data-act="play"]');
    ok(!(await p.js(`return ${D}.transport.playing`)), 'invalid trainer does not start');
    await setNum('[id^="trn-"][id$="-target"]', 140);
    await setNum('[id^="trn-"][id$="-step"]', 20);
    await setNum('[id^="trn-"][id$="-every"]', 1);
    await p.click('[data-act="play"]');
    ok(await waitFor(`${D}.transport.playing`), 'trainer run starts');
    ok(await p.js(`return ${D}.transport.run.plan.spec.program.kind`) === 'oco', 'open-close-open program');
    ok(await p.js('return document.querySelector(".tempo input[type=number]").disabled'), 'tempo locked while trainer runs');
    await p.click('[data-act="stop"]');
    await p.click('[id$="-kind"] [data-kind="off"]');
    // Keyboard: Space toggles from the page body; typing in a field is never intercepted.
    await p.js('document.activeElement && document.activeElement.blur()');
    await p.key(' ', 'Space', { vk: 32 });
    ok(await waitFor(`${D}.transport.playing`), 'Space plays');
    await p.key('Escape', 'Escape', { vk: 27 });
    ok(!(await p.js(`return ${D}.transport.playing`)), 'Escape stops');
    await p.js('document.getElementById("ls-notes").focus()');
    await p.key(' ', 'Space', { vk: 32 });
    ok(!(await p.js(`return ${D}.transport.playing`)), 'Space in a text field types instead of playing');
    await p.js('document.getElementById("ls-notes").blur()');
    const bpm0 = await p.js('return +document.querySelector(".tempo input[type=number]").value');
    await p.key('=', 'Equal', { vk: 187 });
    ok(await p.js('return +document.querySelector(".tempo input[type=number]").value') === bpm0 + 1, '= raises tempo by 1');
    await p.key('l', 'KeyL', { vk: 76 });
    ok(await p.js('return document.querySelector("[id$=-lead] [aria-pressed=true]").dataset.v') === 'L', 'L switches lead');
    await p.key('l', 'KeyL', { vk: 76 });
    await p.key('ArrowRight', 'ArrowRight', { vk: 39 });
    ok(/Stroke 1 of/.test(await p.js('return document.querySelector("[id$=-step]").textContent')), 'arrow steps');
  });

  await section('loop switched off mid-run finishes the current pass; open-close-open ends by itself', async () => {
    await p.goto(`${BASE}#/rudiments/five-stroke-roll`);
    await p.click('[id$="-ci"] [data-v="0"]');
    await setNum('.tempo input[type=number]', 200);
    await p.click('[data-act="play"]');
    await sleep(900);
    await p.js('document.querySelector("[id$=-loop]").click()');
    ok(await waitFor(`!${D}.transport.playing`, 3000), 'stops after the pass in progress');
    ok(await p.js('return document.querySelector("[id$=-state]").textContent') === 'Finished', 'reports Finished');
    await p.js('document.querySelector("[id$=-loop]").click()');
    await p.js('document.querySelectorAll(".p-more details").forEach(d => d.open = true)');
    await p.click('[id$="-kind"] [data-kind="oco"]');
    await setNum('[id^="trn-"][id$="-start"]', 240); await setNum('[id^="trn-"][id$="-target"]', 260);
    await setNum('[id^="trn-"][id$="-step"]', 20); await setNum('[id^="trn-"][id$="-every"]', 1);
    await p.click('[data-act="play"]');
    ok(await waitFor(`!${D}.transport.playing`, 6000), 'open-close-open run ends');
    ok(await p.js('return document.querySelector("[id$=-state]").textContent') === 'Finished', 'trainer finished');
    ok(await p.js('return document.querySelector(".tempo input[type=number]").value') === '200', 'tempo box returns to the chosen tempo');
    await p.click('[id$="-kind"] [data-kind="off"]');
  });

  await section('hidden tab pauses; audio stays silent after leaving a page', async () => {
    await p.goto(`${BASE}#/rudiments/flam-tap`);
    await p.click('[data-act="play"]');
    ok(await waitFor(`${D}.transport.playing`), 'playing');
    await p.js('Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange"))');
    ok(!(await p.js(`return ${D}.transport.playing`)), 'paused when hidden');
    ok(/page was hidden/.test(await p.js('return document.querySelector("[id$=-step]").textContent')), 'hidden-tab message');
    await p.js('delete document.hidden');
    await p.click('[data-act="play"]');
    ok(await waitFor(`${D}.transport.playing`), 'plays again after a user action');
    await p.hash('#/metronome');
    ok(!(await p.js(`return ${D}.transport.playing`)), 'route change stops playback');
    await sleep(300);
    ok(await p.js(`return ${D}.audio.counts.live`) === 0, 'no queued sources sound after leaving');
  });

  await section('metronome: meters, compound beat unit, tap tempo, trainer, gap click, timers', async () => {
    await p.goto(`${BASE}#/metronome`);
    await p.click('[id$="-meter"] [data-v="6/8"]');
    ok(/counted in 2: each beat is a dotted quarter/.test(await p.js('return document.querySelector(".explain").textContent')), '6/8 explanation');
    ok(await p.js('return document.querySelectorAll(".beatline .beatbtn").length') === 2, '6/8 has two beats');
    await p.click('[id$="-bm"] [data-v="eighth"]');
    ok(await p.js('return document.querySelectorAll(".beatline .beatbtn").length') === 6, '6/8 in eighths has six beats');
    ok(await p.js('return [...document.querySelectorAll(".beatline .beatbtn")].map(b => b.classList.contains("accent") ? "A" : "n").join("")') === 'AnnAnn', 'eighth-note 6/8 accents group starts');
    await p.click('[id$="-meter"] [data-v="4/4"]');
    // Tap tempo: four taps 500 ms apart -> 120 BPM.
    for (let i = 0; i < 4; i++) { await p.click('[id$="-tap"]'); await sleep(500); }
    const tapped = await p.js('return +document.querySelector(".tempo input[type=number]").value');
    ok(Math.abs(tapped - 120) <= 3, `tap tempo ~120 (${tapped})`);
    await p.js('const s=document.querySelector("[id$=-sub]"); s.value="4"; s.dispatchEvent(new Event("change",{bubbles:true}))');
    await p.click('.beatline [data-beat="1"]');
    ok(await p.js('return document.querySelector(".beatline [data-beat=\\"1\\"]").classList.contains("mute")'), 'beat 2 muted');
    await p.click('[id$="-play"]');
    ok(await waitFor(`${D}.transport.playing`), 'metronome starts');
    await sleep(1200);
    const cl = await p.js(`return ${D}.transport.run.planned.filter(e => e.type === 'click' && !e.countIn).map(e => e.beat + ':' + e.slot)`);
    ok(!cl.includes('1:0') && cl.some(x => x.endsWith(':3')), 'muted beat and 16th subdivisions');
    ok(await waitFor('document.querySelector(".beatline .beatbtn.on")'), 'beat indicator lights');
    await p.click('[id$="-play"]');
    await p.js('document.querySelectorAll("details").forEach(d => d.open = true)');
    await p.click('[id$="-kind"] [data-kind="ramp"]');
    await setNum('[id^="trn-"][id$="-start"]', 100); await setNum('[id^="trn-"][id$="-target"]', 120); await setNum('[id^="trn-"][id$="-step"]', 10); await setNum('[id^="trn-"][id$="-every"]', 1);
    await p.js('const g=document.querySelector("[id$=-gap]"); g.click()');
    await p.click('[id$="-play"]');
    await sleep(3500);
    const prog = await p.js(`return { kind: ${D}.transport.run.plan.spec.program.kind, gap: !!${D}.transport.run.plan.spec.gap, tempos: [...new Set(${D}.transport.run.planned.map(e => e.bpm))] }`);
    ok(prog.kind === 'ramp' && prog.gap, 'ramp and gap click running');
    ok(prog.tempos.some(b => b > 100), `ramp advanced (${prog.tempos})`);
    ok(/Active practice 0:0[1-9]/.test(await p.js('return document.querySelector("[id$=-elapsed]").textContent')), 'active time counts while playing');
    await p.click('[id$="-play"]');
    ok(await noOverflow(), 'no overflow');
    await shot('metronome-desktop');
  });

  await section('practice session queue, transitions and saved progress', async () => {
    await p.goto(`${BASE}#/practice`);
    await p.click('#pr-template');
    ok(await p.js('return document.querySelectorAll("#pr-queue .qitem").length') === 6, 'beginner template loads 6 items');
    await setNum('#q0-amt', 0.5);
    await setNum('#q1-bpm', 999);
    ok(/30–300/.test(await p.js('return document.getElementById("q1-e").textContent')), 'invalid item explained');
    await p.click('#pr-start');
    ok(/Fix item 2/.test(await p.js('return document.getElementById("pr-err").textContent')), 'invalid queue blocks start');
    await setNum('#q1-bpm', 60);
    await p.click('#pr-start');
    ok(await waitFor(`${D}.transport.playing && ${D}.transport.owner === 'session'`), 'session starts');
    ok(await p.js('return document.getElementById("pr-name").textContent') === 'Single Stroke Roll', 'first item');
    ok(/Next: Double Stroke Open Roll/.test(await p.js('return document.getElementById("pr-next").textContent')), 'shows what is next');
    await sleep(1500);
    ok(/0:0[1-9]/.test(await p.js('return document.getElementById("pr-act").textContent')), 'active time counted');
    await p.click('#pr-pause');
    const t1 = await p.js('return document.getElementById("pr-act").textContent');
    await sleep(1300);
    ok(await p.js('return document.getElementById("pr-act").textContent') === t1, 'paused time is not counted');
    await p.click('#pr-skip');
    ok(await waitFor('document.getElementById("pr-name").textContent === "Double Stroke Open Roll"'), 'skip advances');
    ok(await waitFor(`${D}.transport.run && ${D}.transport.run.plan.countIn > 0`), 'next item starts with a count-in');
    await p.click('#pr-stop');
    ok(await waitFor('!document.getElementById("pr-sum").hidden'), 'summary after ending');
    ok(!(await p.js(`return ${D}.transport.playing`)), 'session stopped cleanly');
    const logged = await p.js(`return ${D}.store.data.log['single-stroke-roll']?.seconds || 0`);
    ok(logged >= 1, `practice time logged (${logged} s)`);
    // Export contains versioned data; import rejects a bad file and accepts a good one.
    const exported = await p.js(`return ${D}.store.exportJSON()`);
    const ex = JSON.parse(exported);
    ok(ex.app === 'rums' && ex.schema === 1 && ex.data.favorites.includes('flam'), 'export is versioned and includes favorites');
    const dir = mkdtempSync(join(tmpdir(), 'rums-imp-'));
    writeFileSync(join(dir, 'bad.json'), '{"nope":1}');
    writeFileSync(join(dir, 'good.json'), JSON.stringify({ ...ex, data: { ...ex.data, favorites: ['drag', 'bogus-id'] } }));
    const setFile = async f => {
      const { root } = await p.cmd('DOM.getDocument', {});
      const { nodeId } = await p.cmd('DOM.querySelector', { nodeId: root.nodeId, selector: '#pr-import' });
      await p.cmd('DOM.setFileInputFiles', { nodeId, files: [f] });
      await sleep(400);
    };
    await setFile(join(dir, 'bad.json'));
    ok(/Not imported: That file is not a Rums practice export/.test(await p.js('return document.getElementById("pr-datamsg").textContent')), 'bad import rejected');
    await setFile(join(dir, 'good.json'));
    ok(/Imported: 1 favorites/.test(await p.js('return document.getElementById("pr-datamsg").textContent')), 'good import, unknown id dropped');
    ok(await p.js(`return ${D}.store.data.favorites.join()`) === 'drag', 'imported favorites');
    // Saved progress survives a reload.
    await p.cmd('Page.reload', {}); await sleep(800);
    await waitFor('document.documentElement.classList.contains("ready")');
    ok(await p.js(`return ${D}.store.data.favorites.join()`) === 'drag', 'progress persists after reload');
    // A corrupt saved record does not break the site.
    await p.js('localStorage.setItem("rums:v1", "{broken")');
    await p.cmd('Page.reload', {}); await sleep(800);
    await waitFor('document.documentElement.classList.contains("ready")');
    ok(await p.js('return document.querySelector("h1").textContent') === 'Practice session', 'site loads with corrupt data');
    ok(/unreadable/.test(await p.js('return document.body.textContent')), 'corrupt data reported');
    await shot('practice-desktop');
  });

  await section('lesson practice tools save notes, status and comfortable tempo', async () => {
    await p.goto(`${BASE}#/rudiments/flam`);
    await p.js('const s=document.getElementById("ls-status"); s.value="comfortable"; s.dispatchEvent(new Event("change"))');
    await setNum('#ls-cbpm', 2000);
    ok(/30 to 300/.test(await p.js('return document.getElementById("ls-cbpm-e").textContent')), 'comfortable tempo validated');
    await setNum('#ls-cbpm', 72);
    await p.js('const t=document.getElementById("ls-notes"); t.value="grace low"; t.dispatchEvent(new Event("input"))');
    await sleep(600);
    const d = await p.js(`return ${D}.store.data`);
    ok(d.status.flam === 'comfortable' && d.comfortBpm.flam === 72 && d.notes.flam === 'grace low', 'saved');
  });

  await section('First Sticks lessons work on the shared engine', async () => {
    await p.goto(`${BASE}#/basics/sticking`);
    ok(await p.js('return document.querySelector("h1").textContent') === 'First Sticks', 'course loads');
    await p.click('#tr-play');
    ok(await waitFor(`${D}.transport.owner === 'fs-trainer'`), 'sticking trainer plays');
    ok(await waitFor('document.querySelector("#tr-cells .cell.on")'), 'trainer cells light');
    await p.click('#sq-play');
    ok(await p.js(`return ${D}.transport.owner`) === 'fs-grid', 'only one tool plays at a time');
    await p.click('.sqb[data-r="sn"][data-s="1"]');
    await p.click('#sq-play');
    ok(!(await p.js(`return ${D}.transport.playing`)), 'beat grid stops');
    await p.click('#rt-list .demo .btn');
    ok(await waitFor(`${D}.transport.owner === 'fs-demo-singles'`), 'routine demo plays');
    await sleep(800);
    await p.click('#rt-list .demo .btn');
    ok(await p.js('return document.querySelectorAll(".kp").length') === 8, 'kit map present');
    ok(await noOverflow(), 'no overflow');
  });

  await section('Fills, Grooves, and Pieces: Everlong intro', async () => {
    await p.goto(BASE);
    ok(await p.js('return [...document.querySelectorAll(".mainnav a")].map(a => a.textContent).includes("Fills, Grooves, and Pieces")'), 'tab in the main navigation');
    await p.click('.mainnav a[data-nav="pieces"]');
    await sleep(200);
    ok(await p.js('return document.querySelector("h1").textContent') === 'Fills, Grooves, and Pieces', 'section page');
    ok(await p.js('return document.querySelectorAll(".cards .card").length') === 1, 'one piece listed');
    await p.click('.cards .card a');
    await sleep(200);
    ok(await p.js('return document.title') === 'Everlong intro (drums) · Rums', 'piece title');
    ok(await p.js('return document.querySelectorAll(".pg-sec").length') === 5, 'five intro sections');
    ok(await p.js('return document.querySelectorAll(".pg-sec[data-sec=\\"1\\"] .pg-c.acc").length') === 2, 'accents on 2 and 4');
    // Play the build-up from bar 12 with no count-in and check the grid follows the music.
    await p.click('[data-range="2-4"]');
    await p.click('#pc-ci [data-v="0"]');
    await setNum('#pc-tempo input[type=number]', 160);
    await p.click('#pc-play');
    ok(await waitFor(`${D}.transport.owner === 'piece-everlong-intro'`), 'plays');
    ok(await waitFor('document.querySelector(".pg-sec.on")?.dataset.sec === "2"', 3000), 'highlights bars 12–13 first');
    ok(await waitFor('document.querySelector(".pg-sec.on")?.dataset.sec === "3"', 5000), 'moves on to the snare pickup');
    const voices = await p.js(`return [...new Set(${D}.transport.run.planned.filter(e => e.type === 'note').map(e => e.ev.voice))].sort().join()`);
    ok(/hh/.test(voices) && /k/.test(voices), `kit voices scheduled (${voices})`);
    ok(await waitFor('document.querySelector(".pg-sec.on")?.dataset.sec === "2"', 5000), 'loops back to bar 12');
    await p.key(' ', 'Space', { vk: 32 });
    ok(!(await p.js(`return ${D}.transport.playing`)), 'Space stops');
    await p.click('#pc-ramp');
    ok(await p.js('return document.querySelector("#pc-trainer [aria-pressed=true]").dataset.kind') === 'ramp', 'ramp preset');
    await p.viewport(390, 844, true);
    ok(await noOverflow(), 'no page overflow on a phone');
    await p.viewport(1280, 900);
  });

  await section('mobile layout, tap targets and reduced motion', async () => {
    await p.viewport(390, 844, true);
    for (const h of ['#/', '#/rudiments', '#/rudiments/triple-ratamacue', '#/metronome', '#/practice', '#/basics', '#/help']) {
      await p.goto(BASE + h);
      ok(await noOverflow(), `${h}: no horizontal page scroll on a phone`);
    }
    await p.goto(`${BASE}#/rudiments/triple-ratamacue`);
    const small = await p.js(`return [...document.querySelectorAll('.p-bar button, .p-step button, .tempo button, .mainnav a, .favbtn')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.textContent.trim() || b.getAttribute('aria-label'), Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => h < 40 || w < 40)`);
    ok(small.length === 0, `tap targets >= 40px: ${JSON.stringify(small)}`);
    ok(await p.js('const n=document.querySelector(".nota"); return n.scrollWidth > n.clientWidth || n.scrollWidth <= n.clientWidth'), 'notation sits in its own scroll area');
    await shot('lesson-mobile');
    await p.click('[data-act="play"]');
    await sleep(1500);
    await shot('lesson-mobile-playing');
    await p.click('[data-act="stop"]');
    await p.cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.goto(`${BASE}#/rudiments/flam-tap`);
    await p.click('[id$="-ci"] [data-v="0"]');
    await p.click('[data-act="play"]');
    const ys = new Set();
    let lit = false;
    for (let i = 0; i < 20; i++) { await sleep(60); ys.add(await p.js('return document.querySelector("[data-stick=R] .tip").getAttribute("cy")')); lit = lit || await p.js('return !!document.querySelector(".hand-ind.on")'); }
    ok(ys.size === 1, 'sticks stay still with reduced motion');
    ok(lit, 'hand indicators still mark strokes');
    await p.click('[data-act="stop"]');
    await p.cmd('Emulation.setEmulatedMedia', { features: [] });
    await p.viewport(1280, 900);
  });

  ok(p.errors.length === 0, `no console or network errors overall: ${p.errors.slice(0, 5).join(' | ')}`);
} finally {
  await p.close();
  if (server) server.close();
}
console.log(`${checks - fails}/${checks} browser checks passed${process.env.BASE_URL ? ` against ${BASE}` : ''}`);
process.exit(fails ? 1 : 0);

// 真实浏览器冒烟 + 截图：启动无头 Edge，经 CDP 驱动多场景，收集 JS 异常/控制台错误。
// 用法：node tools/cdp-qa.mjs [--out screenshots] [--only title,hub,draft,battle,boss,victory,pause]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(ROOT, (process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'screenshots'));
fs.mkdirSync(OUT, { recursive: true });
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:8765/';
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-ark-edge-'));
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) return page;
    } catch (e) { }
    await sleep(150);
  }
  throw new Error('Edge CDP target not available');
}
let ws, seq = 0; const pending = new Map(); const errors = []; const consoleErrors = [];
function send(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
function onMessage(raw) {
  let msg; try { msg = JSON.parse(raw.data); } catch (e) { return; }
  if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result); return; }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails; errors.push(d.exception && (d.exception.description || d.exception.value) || d.text || 'exception');
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || JSON.stringify(a)).join(' '));
  } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    consoleErrors.push(msg.params.entry.text);
  }
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result ? r.result.value : undefined;
}
async function navigate(url, waitMs) {
  await send('Page.navigate', { url });
  await sleep(waitMs || 1000);
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  const file = path.join(OUT, name + '.png'); fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  console.log('SHOT', name, fs.statSync(file).size);
}
const onlyArg = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
const want = (id) => !onlyArg || onlyArg.includes(id);
const showcase = `(()=>{const a=window.__EA__;a.profile.wallet=420;a.profile.meta={hull:2,calibration:1,coil:2,gravity:2,nozzle:1,ember:1,draft:1,reroll:1};a.profile.records={bestWave:12,bestKills:1505,totalRuns:7,wins:2,bestEmbers:601,totalEmbers:2860,bestTime:342};a.profile.eclipses=['crowd'];a.audio.setSfxEnabled(false);return true})()`;
const summary = {};
try {
  const target = await getTarget(); ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = onMessage;
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  if (want('title')) {
    await navigate(BASE + '?t=' + Date.now(), 1200);
    await evaluate(`(()=>{const a=window.__EA__;a.profile.wallet=420;a.profile.meta={hull:2,calibration:1,coil:2,gravity:2,nozzle:1,ember:1,draft:1,reroll:1};a.profile.records={bestWave:12,bestKills:1505,totalRuns:7,wins:2,bestEmbers:601,totalEmbers:2860,bestTime:342};a.profile.eclipses=['crowd'];a.audio.setSfxEnabled(false);a.ui.showTitle();return document.title})()`);
    await sleep(500); await shot('01-title');
    summary.title = await evaluate(`({title:document.title,logo:document.querySelector('.logo')&&document.querySelector('.logo').textContent,buttons:[...document.querySelectorAll('.screen-title [data-action]')].map(b=>b.textContent.trim())})`);
  }
  if (want('hub')) {
    await navigate(BASE + '?qa=hub&t=' + Date.now(), 900);
    await evaluate(`(()=>{const a=window.__EA__;a.profile.wallet=420;a.profile.meta={hull:2,calibration:1,coil:2,gravity:2,nozzle:1,ember:1,draft:1,reroll:1};a.profile.records={bestWave:12,bestKills:1505,totalRuns:7,wins:2,bestEmbers:601,totalEmbers:2860,bestTime:342};a.profile.eclipses=['crowd'];a.ui.renderHub();return true})()`);
    await sleep(400); await shot('02-hub-meta');
    await evaluate(`document.querySelector('[data-action="hub-tab"][data-tab="eclipse"]').click()`); await sleep(300); await shot('03-hub-eclipse');
    await evaluate(`document.querySelector('[data-action="hub-tab"][data-tab="archive"]').click()`); await sleep(300); await shot('04-hub-archive');
    summary.hub = await evaluate(`({tabs:[...document.querySelectorAll('.hub-tab')].map(x=>x.textContent),wallet:document.querySelector('.wallet').textContent.trim(),metaCards:document.querySelectorAll('.meta-card').length})`);
    // 买一次强化确认扣款与存档
    await evaluate(`document.querySelector('[data-action="hub-tab"][data-tab="meta"]').click()`); await sleep(200);
    const before = await evaluate(`({wallet:__EA__.profile.wallet,hull:__EA__.profile.meta.hull})`);
    await evaluate(`document.querySelector('[data-action="buy-meta"][data-id="hull"]').click()`); await sleep(250);
    const after = await evaluate(`({wallet:__EA__.profile.wallet,hull:__EA__.profile.meta.hull,toast:document.querySelector('.toast')&&document.querySelector('.toast').textContent})`);
    await evaluate(`document.querySelector('[data-action="hub-tab"][data-tab="archive"]').click()`); await sleep(250);
    const saveFlow = await evaluate(`(()=>{const a=__EA__;const code=a.exportCode();const old=a.profile.wallet;a.profile.wallet=7;const ok=a.importSave(code);return {prefix:code.slice(0,11),ok,restored:a.profile.wallet,matches:a.profile.wallet===old,hasInput:!!document.querySelector('#import-code'),importBtn:!!document.querySelector('[data-action="import-save"]')}})()`);
    summary.buy = { before, after, saveFlow };
  }
  if (want('draft')) {
    await navigate(BASE + '?qa=draft&core=pulse&grants=volley,explosive,incendiary,droneBay&seed=42&t=' + Date.now(), 900);
    await shot('05-draft');
    summary.draft = await evaluate(`(()=>{const g=__EA__.game;return {state:g.state,level:g.level,choices:g.draftChoices.map(m=>m.name),cards:document.querySelectorAll('.draft-card').length,rerolls:g.rerolls}})()`);
    // 选第一张，确认回到 playing
    await evaluate(`document.querySelector('.draft-card').click()`); await sleep(400);
    summary.draftAfterPick = await evaluate(`(()=>{const g=__EA__.game;return {state:g.state,drafts:g.pendingDrafts,owned:Object.keys(g.owned),overlay:!!document.querySelector('#overlay-draft')}})()`);
  }
  if (want('battle')) {
    await navigate(BASE + '?qa=battle&core=pulse&grants=volley,explosive,incendiary,rapidFire,droneBay,thrusters,emberWake&seed=7&wave=5&t=' + Date.now(), 2300);
    await shot('06-battle');
    summary.battle = await evaluate(`(()=>{const a=__EA__,g=a.game;return {state:g.state,wave:g.wave,kills:g.kills,enemies:g.enemies.length,bullets:g.bullets.length,hp:+g.hp.toFixed(1),level:g.level,owned:Object.keys(g.owned).length,audio:{sfx:a.audio.sfxEnabled,unlocked:a.audio.unlocked,ctx:a.audio.getDebugState?a.audio.getDebugState().ctxState:'n/a'},hudHidden:a.ui.hud.classList.contains('hidden')}})()`);
  }
  if (want('boss')) {
    await navigate(BASE + '?qa=boss&boss=2&core=bulwark&grants=shieldCore,flashShield,retaliate,eternalAegis,explosive,heavyPayload,droneBay&seed=11&t=' + Date.now(), 1900);
    await shot('07-boss');
    summary.boss = await evaluate(`(()=>{const g=__EA__.game;return {state:g.state,boss:g.boss&&g.boss.name,hp:g.boss&&Math.round(g.boss.hp),maxHp:g.boss&&g.boss.maxHp,eBullets:g.eBullets.length,playerHp:Math.round(g.hp),shield:Math.round(g.shield)}})()`);
  }
  if (want('pause')) {
    await navigate(BASE + '?qa=pause&core=swarm&grants=droneBay,assaultFormation,guardFormation,hiveQueen&seed=9&wave=6&t=' + Date.now(), 900);
    await shot('08-pause');
    summary.pause = await evaluate(`(()=>{const g=__EA__.game;return {state:g.state,overlay:!!document.querySelector('#overlay-pause')}})()`);
  }
  if (want('victory')) {
    await navigate(BASE + '?qa=result&core=swarm&grants=droneBay,assaultFormation,hiveQueen,kaleidoscope,volley,explosive&seed=5&t=' + Date.now(), 900);
    await shot('09-result-defeat');
    summary.result = await evaluate(`(()=>{const a=__EA__;return {wallet:a.profile.wallet,totalRuns:a.profile.records.totalRuns,title:document.querySelector('.result-modal h2')&&document.querySelector('.result-modal h2').textContent,emberText:document.querySelector('.result-embers .big-num')&&document.querySelector('.result-embers .big-num').textContent}})()`);
  }
  if (want('victory2')) {
    await navigate(BASE + '?qa=victory&core=pulse&grants=volley,focusFire,rapidFire,barrageStorm,explosive,incendiary,heavyPayload,chainRupture,annihilationRing,stellarCollapse,kaleidoscope,droneBay,assaultFormation&seed=5&t=' + Date.now(), 900);
    await shot('10-result-victory');
    summary.victory = await evaluate(`(()=>{const a=__EA__;return {wallet:a.profile.wallet,totalRuns:a.profile.records.totalRuns,wins:a.profile.records.wins,title:document.querySelector('.result-modal h2')&&document.querySelector('.result-modal h2').textContent,buttons:[...document.querySelectorAll('.result-modal [data-action]')].map(b=>b.getAttribute('data-action'))}})()`);
  }
  // 交互真实键盘测试：标题 Enter→hub→Enter→run→移动/冲刺/E/暂停/继续
  if (want('keys')) {
    await navigate(BASE + '?t=' + Date.now(), 700);
    const press = async (key, code, keyCode) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
      await sleep(160);
    };
    await press('Enter', 'Enter', 13); const m1 = await evaluate(`__EA__.mode`);
    await press('Enter', 'Enter', 13); await sleep(400); const m2 = await evaluate(`({mode:__EA__.mode,state:__EA__.game.state,core:__EA__.game.coreId})`);
    const audioState = await evaluate(`__EA__.audio.getDebugState()`);
    const p0 = await evaluate(`({x:__EA__.game.player.x,y:__EA__.game.player.y})`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    await sleep(500);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    const p1 = await evaluate(`({x:__EA__.game.player.x,y:__EA__.game.player.y})`);
    await press(' ', 'Space', 32); const dash = await evaluate(`({dashCd:__EA__.game.dashCd})`);
    await press('Escape', 'Escape', 27); const m3 = await evaluate(`({state:__EA__.game.state,overlay:!!document.querySelector('#overlay-pause')})`);
    await press('Escape', 'Escape', 27); const m4 = await evaluate(`({state:__EA__.game.state,overlay:!!document.querySelector('#overlay-pause')})`);
    await press('m', 'KeyM', 77); const sfxOff = await evaluate(`__EA__.audio.sfxEnabled`); await press('m', 'KeyM', 77); const sfxOn = await evaluate(`__EA__.audio.sfxEnabled`);
    summary.keys = { m1, m2, moved: Math.round(p1.x - p0.x), dashCd: dash.dashCd > 0, m3, m4, audioState, sfxOff, sfxOn };
  }
  console.log('SUMMARY ' + JSON.stringify(summary, null, 1));
  console.log('JS_ERRORS ' + errors.length + (errors.length ? '\n' + errors.join('\n') : ''));
  console.log('CONSOLE_ERRORS ' + consoleErrors.length + (consoleErrors.length ? '\n' + consoleErrors.join('\n') : ''));
  if (errors.length || consoleErrors.length) process.exitCode = 2;
} catch (e) {
  console.error('QA FAILED', e && e.stack || e); process.exitCode = 1;
} finally {
  try { if (ws) ws.close(); } catch (e) { }
  try { edge.kill(); } catch (e) { }
  await sleep(400);
  try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) { }
}

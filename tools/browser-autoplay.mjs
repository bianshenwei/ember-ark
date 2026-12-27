// 浏览器内自动游玩冒烟（真实 rAF + 真实 UI/渲染/音频路径）：node tools/browser-autoplay.mjs [--seconds 35]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(__dirname, '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9600 + Math.floor(Math.random() * 200); const BASE = 'http://127.0.0.1:8765/';
const seconds = Number(process.argv.includes('--seconds') ? process.argv[process.argv.indexOf('--seconds') + 1] : 30);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-play-edge-'));
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function target() { for (let i = 0; i < 80; i++) { try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p && p.webSocketDebuggerUrl) return p; } catch (e) { } await sleep(150); } throw new Error('no target'); }
let ws, seq = 0; const pending = new Map(); const errors = [], consoleErrors = [];
function send(method, params) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
async function ev(expression) { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result ? r.result.value : undefined; }
try {
  const t = await target(); ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (raw) => { let m; try { m = JSON.parse(raw.data); } catch (e) { return; } if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); return; } if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push(d.exception && (d.exception.description || d.exception.value) || d.text); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push(m.params.args.map((a) => a.value || a.description).join(' ')); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE + '?qa=battle&core=pulse&seed=123&t=' + Date.now() }); await sleep(1000);
  // 真实按键手势解锁音频
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
  await sleep(300); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
  // 页面内自动游玩脚本：简单走位/吸球/选牌
  await ev(`(()=>{
    const a=__EA__,g=a.game;
    window.__playLog={frames:0,drafts:0,draftNames:[]};
    window.__bot=setInterval(()=>{
      if(a.mode!=='run') return;
      if(g.state==='draft'){ const card=document.querySelector('.draft-card'); if(card){ window.__playLog.drafts++; const nom=card.querySelector('.card-name'); if(nom) window.__playLog.draftNames.push(nom.textContent); card.click(); } else { const skip=document.querySelector('[data-action="skip-draft"]'); if(skip) skip.click(); } return; }
      if(g.state!=='playing') return;
      const p=g.player; let fx=0,fy=0; const keys=g.keys; keys.clear();
      for(const e of g.enemies){ if(e.dead)continue; const dx=p.x-e.x,dy=p.y-e.y; const d=Math.hypot(dx,dy)||1; const range=e.isBoss?280:160+e.r; if(d<range){ const w=1-d/range; fx+=dx/d*w*(e.isBoss?5:2.8); fy+=dy/d*w*(e.isBoss?5:2.8);} }
      for(const b of g.eBullets){ const dx=p.x-b.x,dy=p.y-b.y; const d=Math.hypot(dx,dy)||1; if(d<130){ const w=1-d/130; fx+=dx/d*w*3.8; fy+=dy/d*w*3.8; } }
      let near=null,nd=480; for(const o of g.orbs){ const d=Math.hypot(o.x-p.x,o.y-p.y); if((o.type==='heal'&&g.hp<g.derived.maxHp*0.75)||(d<nd&&Math.hypot(o.x,o.y)<EA.Util.ARENA_R-100)){near=o; if(o.type==='heal'&&g.hp<g.derived.maxHp*0.75)break; nd=d; } }
      if(near){ const dx=near.x-p.x,dy=near.y-p.y; const d=Math.hypot(dx,dy)||1; fx+=dx/d*1.5; fy+=dy/d*1.5; }
      const pr=Math.hypot(p.x,p.y); if(pr>900){fx+=-p.x/pr*3;fy+=-p.y/pr*3;}
      if(!near){ const ang=Math.atan2(p.y,p.x)+0.55; const tx=Math.cos(ang)*520, ty=Math.sin(ang)*520; fx+=(tx-p.x)*0.002; fy+=(ty-p.y)*0.002; }
      const fl=Math.hypot(fx,fy); if(fl>.05){const nx=fx/fl,ny=fy/fl; if(nx>.3)keys.add('KeyD'); if(nx<-.3)keys.add('KeyA'); if(ny>.3)keys.add('KeyS'); if(ny<-.3)keys.add('KeyW');}
      if(window.__playLog.frames%10===0){ g.trySkill(); }
      let danger=false; for(const e of g.enemies){ if(!e.dead&&Math.hypot(e.x-p.x,e.y-p.y)<p.r+e.r+28){danger=true;break;} }
      if(!danger) for(const b of g.eBullets){ if(Math.hypot(b.x-p.x,b.y-p.y)<30){danger=true;break;} }
      if(danger&&g.dashCd<=0) g.tryDash();
      window.__playLog.frames++;
    },40);
    return true;
  })()`);
  const t0 = Date.now(); let midShot = false;
  while (Date.now() - t0 < seconds * 1000) {
    await sleep(1000);
    const st = await ev(`(()=>{const g=__EA__.game;return {state:g.state,wave:g.wave,level:g.level,kills:g.kills,hp:Math.round(g.hp),enemies:g.enemies.length,particles:g.particles.length,floaters:g.floaters.length,owned:Object.keys(g.owned).length,log:window.__playLog}})()`);
    const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
    console.log(elapsed + 's', JSON.stringify(st));
    if (!midShot && st.wave >= 2 && st.enemies >= 12) { midShot = true; const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(ROOT, 'screenshots', '11-autoplay.png'), Buffer.from(r.data, 'base64')); console.log('SHOT 11-autoplay'); }
    if (st.state === 'gameover') break;
  }
  const final = await ev(`(()=>{clearInterval(window.__bot);const a=__EA__,g=a.game;return {state:g.state,wave:g.wave,level:g.level,kills:g.kills,bosses:g.bossesDefeated,hp:Math.round(g.hp),owned:g.acquiredOrder.map(id=>id+':'+(g.owned[id]||0)),audio:a.audio.getDebugState(),wallet:a.profile.wallet,overlay:a.ui.currentOverlay,log:window.__playLog,fpsHint:window.__playLog.frames}})()`);
  console.log('FINAL', JSON.stringify(final, null, 1));
  console.log('JS_ERRORS', errors.length, errors.join('\n')); console.log('CONSOLE_ERRORS', consoleErrors.length, consoleErrors.join('\n'));
  if (errors.length || consoleErrors.length) process.exitCode = 2;
} catch (e) { console.error('AUTOPLAY FAILED', e && e.stack || e); process.exitCode = 1; }
finally { try { if (ws) ws.close(); } catch (e) { } try { edge.kill(); } catch (e) { } await sleep(300); try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (e) { } }

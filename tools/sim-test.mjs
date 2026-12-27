// 无头平衡/回归模拟：node tools/sim-test.mjs [--cores pulse,bulwark,swarm] [--seeds 1,2,3] [--eclipses crowd] [--verbose]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
require(path.join(__dirname, '..', 'js', 'data.js'));
require(path.join(__dirname, '..', 'js', 'engine.js'));
const EA = globalThis.EA; const D = EA.Data;

function arg(name, def) { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; }
const cores = String(arg('cores', 'pulse,bulwark,swarm')).split(',');
const seeds = String(arg('seeds', '1,2,3')).split(',').map(Number);
const eclipses = String(arg('eclipses', '')).split(',').filter(Boolean);
const verbose = process.argv.includes('--verbose');
const maxSeconds = Number(arg('seconds', '1200'));
const priority = {
  pulse: { barrage: 5, drift: 4, blast: 4, aegis: 3, swarm: 3, utility: 2, resonance: 9, risk: 1 },
  bulwark: { aegis: 5, blast: 4, swarm: 3, barrage: 3, drift: 3, utility: 2, resonance: 9, risk: 1 },
  swarm: { swarm: 5, barrage: 4, blast: 3, drift: 3, aegis: 3, utility: 2, resonance: 9, risk: 1 }
};

function simulate(coreId, seed, metaLevels, opts) {
  const g = new EA.Game(); let deaths = 0;
  g.onEvent = (n) => {
    if (n === 'draft') {
      // 简单构筑 AI：优先已开启流派的后续、共鸣；禁忌在低血量时不选
      let best = -1, bs = -Infinity;
      for (let i = 0; i < g.draftChoices.length; i++) {
        const m = g.draftChoices[i]; let s = priority[coreId][m.school] || 2;
        if (m.school === 'resonance') s += 12;
        if (m.school === 'risk') { s = g.hp / g.derived.maxHp > 0.65 ? 2.2 : -5; }
        if (m.rarity === 'legend') s += 2.5; if (m.rarity === 'epic') s += 1.2;
        if (g.owned[m.id]) s += 2; // 升级已有件
        if (g.acquiredOrder.length === 0 && m.tier === 1) s += 3;
        s += Math.random() * 0.2;
        if (s > bs) { bs = s; best = i; }
      }
      if (best >= 0) g.chooseDraft(best); else g.skipDraft();
    }
  };
  g.startRun(coreId, { metaLevels: metaLevels || {}, eclipses, seed });
  const dt = 1 / 60; let frames = 0;
  let skillTimer = 0, dashTimer = 0;
  while (g.state !== 'gameover' && g.time < maxSeconds) {
    if (g.state === 'draft') { // event handler should have resolved; safety
      if (g.draftChoices.length) g.chooseDraft(0); else g.skipDraft(); continue;
    }
    if (g.state !== 'playing') break;
    const p = g.player;
    const keys = g.keys; keys.clear();
    let fx = 0, fy = 0;
    // 威胁躲避（敌人 + 敌弹）
    for (const e of g.enemies) {
      if (e.dead) continue;
      const dx = p.x - e.x, dy = p.y - e.y; const d = Math.hypot(dx, dy) || 1; const range = e.isBoss ? 260 : 150 + e.r;
      if (d < range) { const w = (1 - d / range); fx += dx / d * w * (e.isBoss ? 5 : 2.8); fy += dy / d * w * (e.isBoss ? 5 : 2.8); }
    }
    for (const b of g.eBullets) {
      const dx = p.x - b.x, dy = p.y - b.y; const d = Math.hypot(dx, dy) || 1;
      if (d < 120) { const w = (1 - d / 120); fx += dx / d * w * 3.5; fy += dy / d * w * 3.5; }
    }
    // 吸光尘：找最近且未被危险覆盖的球
    let near = null, nd = 420;
    for (const o of g.orbs) { if (o.type === 'heal' && g.hp < g.derived.maxHp * 0.7) { near = o; break; } const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < nd && Math.hypot(o.x, o.y) < EA.Util.ARENA_R - 80) { nd = d; near = o; } }
    if (near) { const dx = near.x - p.x, dy = near.y - p.y; const d = Math.hypot(dx, dy) || 1; fx += dx / d * 1.5; fy += dy / d * 1.5; }
    // 绕场中心缓慢巡航，避免贴边
    const pr = Math.hypot(p.x, p.y);
    if (pr > 1050) { fx += -p.x / pr * 3; fy += -p.y / pr * 3; }
    if (!near) {
      const a = Math.atan2(p.y, p.x) + 0.5; const tx = Math.cos(a) * 560, ty = Math.sin(a) * 560;
      fx += (tx - p.x) * 0.002; fy += (ty - p.y) * 0.002;
    }
    const fl = Math.hypot(fx, fy);
    if (fl > 0.05) { const nx = fx / fl, ny = fy / fl; if (nx > 0.3) keys.add('KeyD'); if (nx < -0.3) keys.add('KeyA'); if (ny > 0.3) keys.add('KeyS'); if (ny < -0.3) keys.add('KeyW'); }
    // 技能
    skillTimer -= dt; if (skillTimer <= 0) { g.trySkill(); skillTimer = 0.4; }
    // 危险时冲刺
    dashTimer -= dt;
    let danger = false;
    for (const e of g.enemies) { if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < p.r + e.r + 26) { danger = true; break; } }
    if (!danger) for (const b of g.eBullets) { if (Math.hypot(b.x - p.x, b.y - p.y) < 28) { danger = true; break; } }
    if (danger && dashTimer <= 0 && g.dashCd <= 0) { g.tryDash(); dashTimer = 0.25; }
    g.update(dt); frames++;
  }
  const sum = g.getSummary();
  const owned = Object.keys(g.owned).map((id) => D.MODULE_MAP[id].name + (g.owned[id] > 1 ? g.owned[id] : '')).join('/');
  return { core: coreId, seed, state: g.state, won: sum.won, wave: sum.wave, time: Math.round(sum.time), level: sum.level, kills: sum.kills, bosses: sum.bosses, elite: sum.eliteKills, embers: sum.totalEmbers, hp: Math.round(g.hp), modules: owned };
}

const metas = [{}, { hull: 2, calibration: 2, coil: 2, gravity: 2, nozzle: 2, ember: 1, draft: 1, reroll: 1 }, { hull: 5, calibration: 5, coil: 5, gravity: 5, nozzle: 5, ember: 5, draft: 2, reroll: 2, revive: 1 }];
for (const core of cores) {
  for (const seed of seeds) {
    const r = simulate(core, seed, metas[0], {});
    console.log(JSON.stringify(r));
  }
}
if (process.argv.includes('--meta')) {
  console.log('--- meta test ' + JSON.stringify(metas[2]));
  for (const core of cores) { const r = simulate(core, seeds[0], metas[2], {}); console.log(JSON.stringify(r)); }
}

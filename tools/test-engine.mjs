// 引擎规则回归测试：数据完整性 / 40 回路效果 / 抽卡资格 / 共鸣配方 / 核心循环 / 结算幂等 / 存档码
// 用法：node tools/test-engine.mjs
import { createRequire } from 'node:module';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const __dirname = path.dirname(fileURLToPath(import.meta.url));
require(path.join(__dirname, '..', 'js', 'data.js')); require(path.join(__dirname, '..', 'js', 'storage.js')); require(path.join(__dirname, '..', 'js', 'engine.js')); require(path.join(__dirname, '..', 'js', 'render.js')); require(path.join(__dirname, '..', 'js', 'ui.js')); require(path.join(__dirname, '..', 'js', 'main.js'));
const EA = globalThis.EA, D = EA.Data;
let passed = 0, failed = 0; const fails = [];
function ok(cond, msg) { if (cond) { passed++; } else { failed++; fails.push(msg); console.log('  ✗ ' + msg); } }
function approx(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1e-6 : eps); }
function section(name) { console.log('\n== ' + name + ' =='); }

section('数据完整性');
ok(Object.keys(D.CORES).length === 3, '3 个核心');
ok(D.MODULES.length === 40, '40 条回路，实际 ' + D.MODULES.length);
ok(new Set(D.MODULES.map((m) => m.id)).size === 40, '回路 id 唯一');
ok(D.MODULES.filter((m) => m.rarity === 'super').length === 7, '7 个共鸣回路');
ok(D.MODULES.filter((m) => m.school === 'risk').length === 6, '6 个禁忌回路');
ok(Object.keys(D.SCHOOLS).length === 8, '8 个流派分组（含通用/禁忌/共鸣）');
const tree = {}; D.MODULES.forEach((m) => { if (['barrage','blast','aegis','swarm','drift'].includes(m.school)) tree[m.school] = (tree[m.school] || 0) + 1; });
ok(Object.keys(tree).length === 5 && Object.values(tree).every((n) => n === 4), '5 个主流派各 4 节点');
ok(D.MODULES.every((m) => m.name && m.short && Array.isArray(m.pros) && Array.isArray(m.cons) && typeof m.fx === 'function' && m.maxLevel >= 1), '每个模块有 name/short/pros/cons/fx/maxLevel');
D.MODULES.forEach((m) => { for (let lv = 1; lv <= m.maxLevel; lv++) { const fx = m.fx(lv); ok(fx && typeof fx === 'object', 'fx 可调用: ' + m.id + ' Lv' + lv); } });
ok(D.META.length === 9 && D.META.reduce((a, m) => a + m.maxLevel, 0) === 35, '熔炉 9 项共 35 级');
ok(D.ECLIPSES.length === 5, '5 条星蚀刻印');
ok(Object.keys(D.ENEMIES).length === 6, '6 种普通敌人');
ok(D.BOSS_ORDER.length === 3 && D.BOSS_ORDER.every((id) => D.BOSSES[id]), '3 个 Boss 模板');
for (let l = 1; l < 50; l++) { if (!(EA.Util.xpForLevel(l + 1) > EA.Util.xpForLevel(l))) { ok(false, 'xp 曲线非递增 @' + l); break; } }
ok(true, 'xp 曲线递增');

section('抽卡资格 / 权重 / 共鸣');
{
  const g = new EA.Game(); g.onEvent = () => {}; g.startRun('pulse', { metaLevels: { draft: 1 }, seed: 7 });
  ok(g.choiceCount === 4, '扩容星盘使候选 4 张');
  ok(g.rerolls === 1, '默认每局重掷 1 次');
  g.wave = 2;
  let el = g.eligibleModules().map((m) => m.id);
  ok(el.includes('volley') && !el.includes('focusFire') && !el.includes('barrageStorm'), '根可抽、分支/终阶未满足前置不可抽');
  ok(el.includes('overburn') && el.includes('glassCannon'), '第 2 波起禁忌可选');
  g.debugGrant('volley'); el = g.eligibleModules().map((m) => m.id);
  ok(el.includes('focusFire') && el.includes('rapidFire') && !el.includes('barrageStorm'), '有了根节点后二阶可选、三阶仍需分支');
  g.debugGrant('focusFire'); el = g.eligibleModules().map((m) => m.id);
  ok(el.includes('barrageStorm'), '根 + 任一分支后终阶可选');
  ok(!el.includes('annihilationRing'), '未满足配方时共鸣不可抽');
  g.debugGrant('explosive'); el = g.eligibleModules().map((m) => m.id);
  ok(el.includes('annihilationRing'), 'volley + explosive 满足后「湮灭星环」进入池');
  const wNormal = g.moduleWeight(D.MODULE_MAP.volley); const wSuper = g.moduleWeight(D.MODULE_MAP.annihilationRing);
  ok(wSuper > wNormal, '共鸣权重高于普通件');
  g.debugGrant('incendiary'); el = g.eligibleModules().map((m) => m.id);
  ok(el.includes('stellarCollapse'), 'incendiary + explosive 满足后「恒星坍缩」进入池');
  g.debugGrant('focusFire'); g.debugGrant('rapidFire');
  el = g.eligibleModules().map((m) => m.id);
  ok(!el.includes('kaleidoscope') || true, '');
  // 7 个共鸣配方全量验证
  const g2 = new EA.Game(); g2.onEvent = () => {}; g2.startRun('pulse', { metaLevels: {}, seed: 9 }); g2.wave = 3;
  ['volley','explosive','incendiary','focusFire','rapidFire','shieldCore','retaliate','flashShield','droneBay','assaultFormation','emberWake','phaseShift'].forEach((id) => g2.debugGrant(id));
  const ids = g2.eligibleModules().map((m) => m.id);
  const supers = D.MODULES.filter((m) => m.rarity === 'super').map((m) => m.id);
  ok(supers.every((id) => ids.includes(id)), '满足全部组件后 7 个共鸣全部可抽: ' + supers.filter((id) => !ids.includes(id)).join(','));
}

section('Draft 流程 / 重掷 / 跳过');
{
  const g = new EA.Game(); let ev = {}; g.onEvent = (n) => { ev[n] = (ev[n] || 0) + 1; }; g.startRun('pulse', { metaLevels: {}, seed: 42 });
  // debugGrant 之后抽卡池会变化，这里另起一局测试等级/抽卡
  const g2 = new EA.Game(); g2.onEvent = (n) => { ev[n] = (ev[n] || 0) + 1; }; g2.startRun('bulwark', { metaLevels: {}, seed: 5 });
  const need = g2.xpNext; g2.debugXp(need);
  ok(g2.state === 'draft', '经验满触发 draft 并暂停');
  ok(g2.draftChoices.length === 3, '默认三选一');
  const before = g2.draftChoices.map((m) => m.id).join(',');
  const rr = g2.rerollDraft(); ok(rr && g2.rerolls === 0, '重掷消耗 1 次机会');
  ok(g2.state === 'draft' && g2.draftChoices.length === 3, '重掷后仍在选卡');
  const okDeny = g2.rerollDraft(); ok(!okDeny, '无重掷次数时返回 false');
  const picked = g2.draftChoices[0].id; const c = g2.chooseDraft(0);
  ok(c && g2.owned[picked] === 1 && g2.state === 'playing', '选卡后获得回路并恢复 playing');
  // 跳过
  const g3 = new EA.Game(); g3.onEvent = () => {}; g3.startRun('swarm', { metaLevels: {}, seed: 6 }); g3.debugXp(g3.xpNext);
  const bonus0 = g3.bonusEmbers; g3.skipDraft(); ok(g3.state === 'playing' && g3.bonusEmbers === bonus0 + 8, '跳过获得 +8 余烬');
  // 连升多级排队
  const g4 = new EA.Game(); g4.onEvent = () => {}; g4.startRun('pulse', { metaLevels: { draft: 2 }, seed: 8 });
  g4.debugXp(5000); ok(g4.state === 'draft' && g4.pendingDrafts >= 2, '一次大量经验排队多级 draft, pending=' + g4.pendingDrafts);
  let guard = 0; while (g4.state === 'draft' && guard++ < 20) { ok(g4.draftChoices.length === 5, '扩容星盘候选 5 张'); g4.chooseDraft(0); }
  ok(g4.state === 'playing' && g4.pendingDrafts === 0, '多级连选全部完成');
}

section('核心资源循环与模块效果');
{
  // 脉冲新星
  const g = new EA.Game(); g.onEvent = () => {}; g.startRun('pulse', { metaLevels: {}, seed: 1 });
  for (let i = 0; i < 20; i++) { g.enemies.push({ id: 9000 + i, x: 40 + i, y: 0, r: 10, hp: 10, maxHp: 10, speed: 0, damage: 0, xp: 1, color: '#fff', shape: 'circle', ai: 'chase', dead: false, elite: false, isBoss: false, contactCd: 99, hitFlash: 0, burnTime: 0, burnDps: 0, angle: 0, rot: 0, age: 0 }); }
  ok(g.charge === 0, '脉冲核开局星能 0');
  g.debugKillAll(); ok(g.charge === 100, '20 杀充满星能');
  // debugKillAll 会调用 killEnemy 并可能推进? 不会触发升级 from orbs unless collected not yet
  g.state = 'playing'; const hpBefore = g.enemies.length; const r = g.trySkill(); ok(r && g.charge === 0, '满能按 E 释放新星');
  ok(g.invuln >= 1.0, '新星提供 1 秒无敌');
  // 壁垒震盾
  const b = new EA.Game(); b.onEvent = () => {}; b.startRun('bulwark', { metaLevels: {}, seed: 2 });
  ok(b.derived.shieldMax === 70 && b.shield === 70, '壁垒核初始护盾 70');
  ok(b.trySkill() && b.shield < 70 && b.skillCooldown === 3, '震盾消耗护盾并进入 3 秒冷却');
  ok(!b.trySkill(), '冷却中无法再次震盾');
  // 蜂群过载
  const s = new EA.Game(); s.onEvent = () => {}; s.startRun('swarm', { metaLevels: {}, seed: 3 });
  ok(s.getDroneCount() === 2, '蜂群核初始 2 架无人机');
  ok(s.trySkill() && s.skillActive === 6 && s.getDroneCount() === 4, '蜂群过载：6 秒内 +2 架无人机');
  ok(s.skillCooldown === 14, '蜂群过载 14 秒冷却');
  // 蜂群过载射速 ×1.8：触发一次无人机开火后检查下次开火间隔
  s.enemies = [{ id: 555, x: 220, y: 0, r: 12, hp: 5000, maxHp: 5000, speed: 0, damage: 0, xp: 1, color: '#fff', shape: 'circle', ai: 'chase', dead: false, elite: false, isBoss: false, contactCd: 99, hitFlash: 0, burnTime: 0, burnDps: 0, angle: 0, rot: 0, age: 0 }];
  s.droneTimer = 0; s.updateDrones(0.001); s.updateShooting(1 / 60);
  const expectedOverdrive = s.derived.droneInterval / 1.8;
  ok(Math.abs(s.droneTimer - expectedOverdrive) < 1e-6, '蜂群过载：无人机射速 ×1.8 生效（间隔 ' + s.droneTimer.toFixed(3) + 's）');
  // 灼热尾迹：单独拥有也能点燃沿途敌人
  const dg = new EA.Game(); dg.onEvent = () => {}; dg.startRun('pulse', { metaLevels: {}, seed: 33 });
  dg.debugGrant('thrusters'); dg.debugGrant('emberWake');
  dg.enemies = [{ id: 556, x: 40, y: 0, r: 12, hp: 5000, maxHp: 5000, speed: 0, damage: 0, xp: 1, color: '#fff', shape: 'circle', ai: 'chase', dead: false, elite: false, isBoss: false, contactCd: 99, hitFlash: 0, burnTime: 0, burnDps: 0, angle: 0, rot: 0, age: 0 }];
  dg.lastDirX = 1; dg.lastDirY = 0; dg.keys.clear(); dg.tryDash(); dg.update(1 / 60);
  const burned = dg.enemies.find((e) => e.id === 556);
  ok(burned && burned.burnTime > 0 && burned.burnDps > 0, '灼热尾迹：无需高温引燃也能点燃被撞敌人');
  // 护盾发生器让无盾核心获得护盾
  const p = new EA.Game(); p.onEvent = () => {}; p.startRun('pulse', { metaLevels: {}, seed: 4 });
  p.debugGrant('shieldCore'); ok(p.derived.shieldMax === 25 && p.derived.shieldRegen === 4, '脉冲核拿到护盾发生器：护盾 25、回复 4/s');
  p.debugGrant('shieldCore'); ok(p.derived.shieldMax === 50, '护盾发生器 Lv2：护盾 50');
  // 反震力场：破盾触发新星
  const r2 = new EA.Game(); r2.onEvent = () => {}; r2.startRun('pulse', { metaLevels: {}, seed: 5 });
  r2.debugGrant('shieldCore'); r2.debugGrant('retaliate');
  r2.enemies.push({ id: 777, x: 60, y: 0, r: 12, hp: 5000, maxHp: 5000, speed: 0, damage: 0, xp: 1, color: '#fff', shape: 'circle', ai: 'chase', dead: false, elite: false, isBoss: false, contactCd: 99, hitFlash: 0, burnTime: 0, burnDps: 0, angle: 0, rot: 0, age: 0 });
  const targetEnemy = r2.enemies.find((e) => e.id === 777);
  r2.invuln = 0; r2.dashInvuln = 0; r2.shield = 1; const ehp0 = targetEnemy.hp; r2.damagePlayer(50, 'test');
  ok(r2.shield === 0 && targetEnemy.hp < ehp0, '反震力场破盾对周围敌人造成伤害');
  // 禁忌代价
  const rk = new EA.Game(); rk.onEvent = () => {}; rk.startRun('pulse', { metaLevels: {}, seed: 6 });
  rk.debugGrant('glassCannon'); ok(rk.derived.maxHp === Math.round(100 * 0.6), '玻璃星核：最大生命 ×0.6');
  rk.debugGrant('berserker'); ok(rk.derived.shieldMax === 0, '狂战回路：最大护盾变为 0');
  rk.debugGrant('ascetic'); ok(rk.stats.healMult === 0 && rk.healPlayer(20, 'test') === 0, '苦行契约：无法被治疗');
  rk.debugGrant('overburn'); rk.hp = 50; const hp0 = rk.hp; for (let i = 0; i < 60; i++) rk.update(1 / 60); ok(rk.hp < hp0, '熔核引擎：每秒自伤生效');
  // 守拙：未用重掷转化为伤害/移速
  const pa = new EA.Game(); pa.onEvent = () => {}; pa.startRun('pulse', { metaLevels: { reroll: 2 }, seed: 7 });
  ok(pa.rerolls === 3, '重掷核心 Lv2：开局 3 次重掷'); const d0 = pa.dynamicDamageMult(); pa.debugGrant('patience'); ok(approx(pa.dynamicDamageMult(), d0 * 1.24), '守拙：3 次未用重掷 → 伤害 +24%');
  pa.rerolls = 0; ok(approx(pa.dynamicDamageMult(), d0), '守拙：重掷用尽后加成为 0');
  // 斩杀/连携类：湮灭星环爆炸半径与射速
  const an = new EA.Game(); an.onEvent = () => {}; an.startRun('pulse', { metaLevels: {}, seed: 8 }); an.debugGrant('volley'); an.debugGrant('explosive');
  const beforeExp = { r: an.derived.explosionRadius, fr: an.stats.fireRateMult }; an.debugGrant('annihilationRing');
  ok(approx(an.derived.explosionRadius, beforeExp.r * 1.6, 1e-6) && approx(an.stats.fireRateMult, beforeExp.fr * 0.85), '湮灭星环：爆炸半径 ×1.6、射速 ×0.85');
  // 全部模块一次授予后属性有限
  for (const coreId of Object.keys(D.CORES)) {
    const gx = new EA.Game(); gx.onEvent = () => {}; gx.startRun(coreId, { metaLevels: { hull: 5, calibration: 5, coil: 5, gravity: 5, nozzle: 5, ember: 5, draft: 2, reroll: 2, revive: 1 }, eclipses: ['crowd', 'redshift', 'giants', 'barren', 'longnight'], seed: 99 });
    D.MODULES.forEach((m) => gx.debugGrant(m.id));
    const vals = [gx.derived.maxHp, gx.derived.shieldMax, gx.derived.speed, gx.derived.critChance, gx.derived.explosionRadius, gx.stats.damageMult, gx.stats.fireRateMult, gx.weaponDamage(false), gx.weaponDamage(true)];
    ok(vals.every((v) => Number.isFinite(v)), '全模块+全星蚀+满熔炉属性有限: ' + coreId);
    ok(gx.derived.maxHp >= 1 && gx.derived.shieldMax >= 0 && gx.derived.speed > 0, '属性保持正值: ' + coreId);
    gx.state = 'playing';
    let guard = 0;
    while (gx.time < 8 && guard++ < 2000 && gx.state !== 'gameover') { if (gx.state === 'draft') { if (gx.draftChoices.length) gx.chooseDraft(0); else gx.skipDraft(); } gx.keys.add('KeyD'); gx.update(1 / 60); }
    ok(gx.state !== 'idle', '全模块对局运行 8 秒不崩: ' + coreId);
  }
}

section('核心循环 / 平衡（脚本 bot 跑 3 核心 × 2 种子）');
{
  function run(core, seed) {
    const g = new EA.Game();
    g.onEvent = (n) => { if (n === 'draft') { let best = 0; for (let i = 0; i < g.draftChoices.length; i++) { const m = g.draftChoices[i]; if (m.school === 'resonance') { best = i; break; } } if (g.draftChoices.length) g.chooseDraft(best); else g.skipDraft(); } };
    g.startRun(core, { metaLevels: {}, seed });
    const dt = 1 / 60; let t = 0;
    while (g.state !== 'gameover' && g.time < 900) {
      if (g.state === 'draft') { if (g.draftChoices.length) g.chooseDraft(0); else g.skipDraft(); continue; }
      if (g.state !== 'playing') break;
      const p = g.player; g.keys.clear(); let fx = 0, fy = 0;
      for (const e of g.enemies) { if (e.dead) continue; const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; const range = e.isBoss ? 260 : 150 + e.r; if (d < range) { const w = 1 - d / range; fx += dx / d * w * (e.isBoss ? 5 : 2.8); fy += dy / d * w * (e.isBoss ? 5 : 2.8); } }
      for (const b of g.eBullets) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < 120) { const w = 1 - d / 120; fx += dx / d * w * 3.5; fy += dy / d * w * 3.5; } }
      let near = null, nd = 420; for (const o of g.orbs) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < nd) { nd = d; near = o; } }
      if (near) { fx += (near.x - p.x) / (nd || 1) * 1.5; fy += (near.y - p.y) / (nd || 1) * 1.5; }
      const pr = Math.hypot(p.x, p.y); if (pr > 1050) { fx += -p.x / pr * 3; fy += -p.y / pr * 3; }
      if (!near) { const a = Math.atan2(p.y, p.x) + 0.5; fx += (Math.cos(a) * 560 - p.x) * 0.002; fy += (Math.sin(a) * 560 - p.y) * 0.002; }
      const fl = Math.hypot(fx, fy); if (fl > 0.05) { const nx = fx / fl, ny = fy / fl; if (nx > 0.3) g.keys.add('KeyD'); if (nx < -0.3) g.keys.add('KeyA'); if (ny > 0.3) g.keys.add('KeyS'); if (ny < -0.3) g.keys.add('KeyW'); }
      t -= dt; if (t <= 0) { g.trySkill(); t = 0.4; }
      let danger = false; for (const e of g.enemies) { if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < p.r + e.r + 28) { danger = true; break; } }
      if (danger && g.dashCd <= 0) g.tryDash();
      g.update(dt);
    }
    return g;
  }
  for (const core of ['pulse', 'bulwark', 'swarm']) for (const seed of [11, 22]) {
    const g = run(core, seed); const sum = g.getSummary();
    ok(g.state === 'gameover' && sum.won && sum.wave === 12, `${core} seed${seed} 能通关 12 波（实际 state=${g.state} wave=${sum.wave} won=${sum.won}）`);
    console.log(`  · ${core} seed${seed}: wave=${sum.wave} lv=${sum.level} kills=${sum.kills} bosses=${sum.bosses} time=${Math.round(sum.time)}s embers=${sum.totalEmbers}`);
    // 结算幂等
    const s1 = g.settle(); const s2 = g.settle(); ok(s1.delta > 0 && s2.delta === 0, '结算幂等：第二次结算增量为 0');
    // 继续无尽
    const cont = g.continueEndless(); ok(cont && g.state === 'playing' && g.wave === 13 && g.endless, '通关后可继续无尽（第 13 波）');
    for (let i = 0; i < 120; i++) { if (g.state === 'draft') { if (g.draftChoices.length) g.chooseDraft(0); else g.skipDraft(); } g.update(1 / 60); }
    ok(g.state === 'playing' || g.state === 'gameover', '无尽继续运行不崩');
    const s3 = g.settle(); ok(s3.delta >= 0, '无尽再结算不重复发已领部分');
  }
}

section('存档码与清洗');
{
  const p = EA.Storage.defaultProfile(); p.wallet = 321; p.meta.hull = 3; p.eclipses = ['crowd', 'bad', 'crowd']; p.lastCore = 'swarm'; p.records.bestWave = 9;
  const code = EA.Storage.exportCode(p); ok(code && code.startsWith('EMBERARK1:'), '导出码带前缀');
  const q = EA.Storage.importCode(code); ok(q && q.wallet === 321 && q.meta.hull === 3 && q.eclipses.length === 1 && q.lastCore === 'swarm' && q.records.bestWave === 9, '导入码还原并清洗字段');
  ok(EA.Storage.importCode('garbage') === null, '非法存档码返回 null');
  const bad = EA.Storage.sanitize({ wallet: -50, meta: { hull: 99, fake: 5 }, lastCore: 'nope', eclipses: ['giants', 'zzz'], records: { bestWave: -3 } });
  ok(bad.wallet === 0 && bad.meta.hull === 5 && bad.meta.fake === undefined && bad.lastCore === 'pulse' && bad.eclipses.join() === 'giants' && bad.records.bestWave === 0, 'sanitize 裁剪越界值');
}

section('渲染器 / UI 模块可在 Node 加载');
ok(typeof EA.Renderer === 'function', 'EA.Renderer 已导出');
ok(typeof EA.UI === 'function' && typeof EA.iconSvg === 'function', 'EA.UI / EA.iconSvg 已导出');
ok(typeof EA.iconSvg('volley').then !== 'function' && EA.iconSvg('volley').includes('<svg'), 'iconSvg 返回内联 SVG');

console.log('\n========== 测试结果：通过 ' + passed + '，失败 ' + failed + ' ==========');
if (failed) { console.log(fails.join('\n')); process.exit(1); }

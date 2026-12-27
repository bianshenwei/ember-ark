/* 余烬方舟 Ember Ark — 纯逻辑引擎（不碰 DOM / Audio / Canvas）
 * 可在浏览器或 Node（vm）中运行；所有随机性来自可设种子的 mulberry32，便于回归测试。
 * 设计映射：核心=几何竞技场职业资源循环；回路树/共鸣/红字代价=新星漂移；
 * 加权抽卡/余烬实时预估/重掷=棱镜狂潮；数值护栏/保底=摸鱼问道。 */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};
  const D = EA.Data;
  const ARENA_R = 1500;
  const TAU = Math.PI * 2;
  const PENTA = [1, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245];
  const RPG = [1, 1.26, 1.5, 1.78, 2.0, 2.24, 2.52, 2.67];

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  function xpForLevel(level) {
    // 从 level 升到 level+1 所需光尘：前期平缓、后期平滑增长
    return Math.round(70 + level * 26 + Math.pow(level, 1.55) * 5.2);
  }

  class Game {
    constructor() {
      this.onEvent = null;
      this.state = 'idle';
      this.version = D.VERSION;
      this.reset();
    }

    reset() {
      this.state = 'idle';
      this.enemies = []; this.bullets = []; this.eBullets = []; this.orbs = [];
      this.particles = []; this.floaters = []; this.rings = []; this.drones = [];
      this.boss = null; this.bossNumber = 0; this.keys = new Set();
      this.cam = { x: 0, y: 0 }; this.trauma = 0; this.hitFlash = 0;
      this.wave = 1; this.time = 0; this.kills = 0; this.bossesDefeated = 0;
      this.level = 1; this.xp = 0; this.xpNext = xpForLevel(1); this.pendingDrafts = 0;
      this.owned = {}; this.acquiredOrder = []; this.draftChoices = []; this.claimedEmbers = 0;
      this.nextEnemyId = 1;
    }

    emit(name, payload) {
      if (typeof this.onEvent === 'function') {
        try { this.onEvent(name, payload || {}); } catch (e) { /* UI/audio errors must never break sim */ }
      }
    }

    /* ------------------------------ 随机 ------------------------------ */
    nextRand() { return this.rng(); }
    rand(a, b) { return a + (b - a) * this.rng(); }
    randInt(a, b) { return Math.floor(a + (b - a + 1) * this.rng()); }
    chance(p) { return this.rng() < p; }
    pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }

    /* ------------------------------ 开局 ------------------------------ */
    startRun(coreId, opts) {
      opts = opts || {};
      this.reset();
      this.core = D.CORES[coreId] || D.CORES.pulse;
      this.coreId = this.core.id;
      this.metaLevels = Object.assign({}, opts.metaLevels || {});
      this.meta = {};
      D.META.forEach((mi) => { this.meta[mi.id] = clamp(Math.floor(Number(this.metaLevels[mi.id]) || 0), 0, mi.maxLevel); });
      this.eclipseIds = (opts.eclipses || []).filter((id) => D.ECLIPSE_MAP[id]);
      this.seed = (opts.seed === undefined ? (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0 : opts.seed) >>> 0;
      this.rng = mulberry32(this.seed);
      this.rule = {
        spawnRateMult: 1, waveDurationMult: 1, enemySpeedMult: 1, enemyDamageMult: 1,
        eliteHpMult: 1, bossHpMult: 1, pickupRadiusMult: 1, healMult: 1
      };
      this.eclipseBonus = 0;
      this.eclipseIds.forEach((id) => {
        this.eclipseBonus += D.ECLIPSE_MAP[id].bonus;
        if (id === 'crowd') this.rule.spawnRateMult *= 1.30;
        if (id === 'redshift') { this.rule.enemySpeedMult *= 1.15; this.rule.enemyDamageMult *= 1.10; }
        if (id === 'giants') { this.rule.eliteHpMult *= 1.35; this.rule.bossHpMult *= 1.35; }
        if (id === 'barren') { this.rule.pickupRadiusMult *= 0.70; this.rule.healMult *= 0.70; }
        if (id === 'longnight') { this.rule.waveDurationMult *= 1.25; this.rule.spawnRateMult *= 1.15; }
      });
      this.eclipseMult = 1 + this.eclipseBonus;

      this.wave = 1; this.time = 0; this.kills = 0; this.bossesDefeated = 0; this.eliteKills = 0;
      this.runWon = false; this.endless = false; this.bonusEmbers = 0;
      this.totalDrafts = 0;
      this.choiceCount = 3 + this.meta.draft;
      this.rerolls = 1 + this.meta.reroll;
      this.reviveLeft = this.meta.revive > 0 ? 1 : 0;
      this.level = 1; this.xp = 0; this.xpNext = xpForLevel(1); this.pendingDrafts = 0;
      this.owned = {}; this.acquiredOrder = []; this.draftChoices = [];
      this.claimedEmbers = 0;
      this.player = { x: 0, y: 0, r: 15, angle: 0 };
      this.cam.x = 0; this.cam.y = 0; this.trauma = 0; this.hitFlash = 0;
      this.shootTimer = 0; this.droneTimer = 0.3;
      this.charge = 0; this.skillCooldown = 0; this.skillActive = 0;
      this.dashCd = 0; this.dashTime = 0; this.dashInvuln = 0; this.dashDirX = 1; this.dashDirY = 0; this.dashHit = new Set();
      this.invuln = 0; this.sinceDamage = 99; this.dashCount = 0;
      this.lastDirX = 0; this.lastDirY = -1;
      this.momentumStacks = 0; this.momentumTimer = 0;
      this.barrageStacks = 0; this.barrageTimer = 0;
      this.pickupCombo = 0; this.pickupComboTimer = 0;
      this._chargeReadyNotified = false;
      this.selfDmgAcc = 0; this.regenTick = 0;
      this.spawnTimer = 0; this.waveTime = 0; this.waveKills = 0; this.waveQuota = 0;
      this.waveMinTime = 0; this.waveMaxTime = 0; this.waveIsBoss = false;
      this.boss = null; this.bossNumber = 0;
      this.stats = {};
      this.derived = { maxHp: this.core.hp, shieldMax: this.core.shield, speed: this.core.speed, pickupRadius: 100, shieldDelay: 2.6 };
      this.recomputeStats(true);
      this.hp = this.derived.maxHp;
      this.shield = this.derived.shieldMax;
      this.state = 'playing';
      this.emit('runStart', { coreId: this.coreId });
      this.beginWave();
    }

    /* ------------------------------ 属性计算（带来源可追溯） ------------------------------ */
    recomputeStats(initial) {
      const old = this.derived || {};
      const s = {
        maxHpAdd: 0, maxHpMult: 1, shieldMaxAdd: 0, shieldRegenAdd: 0, regenAdd: 0,
        damageMult: 1, fireRateMult: 1, projectileAdd: 0, spreadAdd: 0, pierceAdd: 0,
        critChanceAdd: 0, critMultAdd: 0, projectileSpeedMult: 1, projectileSizeMult: 1, areaMult: 1,
        explodeRadiusAdd: 0, explodeRadiusMult: 1, explodeDmgMult: 0,
        burnDpsAdd: 0, droneAdd: 0, droneDamageMult: 1, droneRateMult: 1, droneVolleyAdd: 0, dronePierceAdd: 0,
        damageReductionAdd: 0, moveSpeedMult: 1, dashCooldownMult: 1, dashInvulnAdd: 0,
        dashDurationMult: 1, dashDamageAdd: 0, shieldNovaMult: 1, shieldRegenMult: 1, shieldDelayMult: 1,
        pickupRadiusMult: 1, xpMult: 1, emberMult: 1, enemySpeedMult: 1, healMult: 1, selfDamagePerSec: 0,
        flags: {}, sources: {}
      };
      const add = (key, val, src) => { s[key] = (s[key] || 0) + val; if (src) (s.sources[key] = s.sources[key] || []).push({ src, val }); };
      const mul = (key, val) => { s[key] = (s[key] === undefined ? val : s[key] * val); };
      const meta = this.meta || {};
      const core = this.core;
      // 熔炉永久强化
      mul('maxHpMult', 1 + 0.07 * (meta.hull || 0));
      mul('damageMult', 1 + 0.07 * (meta.calibration || 0));
      mul('fireRateMult', 1 + 0.06 * (meta.coil || 0));
      mul('pickupRadiusMult', 1 + 0.15 * (meta.gravity || 0));
      mul('xpMult', 1 + 0.08 * (meta.gravity || 0));
      mul('moveSpeedMult', 1 + 0.05 * (meta.nozzle || 0));
      mul('dashCooldownMult', Math.pow(0.92, meta.nozzle || 0));
      mul('emberMult', 1 + 0.10 * (meta.ember || 0));
      // 星蚀规则
      mul('pickupRadiusMult', this.rule.pickupRadiusMult);
      mul('healMult', this.rule.healMult);
      // 已拥有的回路（来源可查：s.sources）
      this.acquiredOrder.forEach((id) => {
        const mod = D.MODULE_MAP[id]; const lv = this.owned[id] || 0;
        if (!mod || lv <= 0) return;
        const fx = mod.fx(lv) || {};
        if (fx.mult) Object.keys(fx.mult).forEach((k) => { mul(k, fx.mult[k]); if (k === 'damageMult' || k === 'fireRateMult' || k === 'moveSpeedMult') (s.sources[k] = s.sources[k] || []).push({ src: mod.name + (lv > 1 ? ' Lv' + lv : ''), val: '×' + (Number(fx.mult[k]).toFixed(3)) }); });
        if (fx.add) Object.keys(fx.add).forEach((k) => add(k, fx.add[k], mod.name + (lv > 1 ? ' Lv' + lv : '')));
        if (fx.flags) Object.keys(fx.flags).forEach((k) => { s.flags[k] = fx.flags[k]; });
      });
      if (s.flags.noShield) { s.shieldMaxAdd = 0; s.shieldRegenAdd = 0; }
      const flags = s.flags;
      const maxHp = Math.max(1, Math.round((core.hp + s.maxHpAdd) * s.maxHpMult));
      const shieldMax = flags.noShield ? 0 : Math.max(0, Math.round(core.shield + s.shieldMaxAdd));
      const shieldRegen = flags.noShield ? 0 : Math.max(0, core.shieldRegen + s.shieldRegenAdd);
      const speed = core.speed * s.moveSpeedMult;
      const droneBase = core.drones + s.droneAdd;
      const droneInterval = (core.droneInterval || 0.75) / Math.max(0.2, s.droneRateMult);
      const pickupRadius = 150 * s.pickupRadiusMult;
      const critChance = clamp(core.critChance + s.critChanceAdd, 0, 0.85);
      const critMult = core.critMult + s.critMultAdd;
      this.stats = s;
      this.derived = {
        maxHp, shieldMax, shieldRegen, speed, pickupRadius, critChance, critMult,
        shootIntervalBase: core.shootInterval, droneBase, droneInterval,
        droneBaseDamage: core.droneDamage || 9,
        shieldDelayBase: 2.6,
        shieldDelay: 2.6 * s.shieldDelayMult,
        explosionRadius: (core.explosion + s.explodeRadiusAdd) * s.explodeRadiusMult * s.areaMult,
        explosionFrac: core.explosion > 0 ? (core.explosionDmg + s.explodeDmgMult) : s.explodeDmgMult,
        regenPerSec: s.regenAdd || 0
      };
      if (!initial) {
        const dhp = this.derived.maxHp - (old.maxHp || this.derived.maxHp);
        this.hp = clamp(this.hp + Math.max(0, dhp), 0, this.derived.maxHp);
        const dsh = this.derived.shieldMax - (old.shieldMax || this.derived.shieldMax);
        this.shield = clamp((this.shield || 0) + Math.max(0, dsh), 0, this.derived.shieldMax);
      }
    }

    getDroneCount() {
      let n = this.derived.droneBase + ((this.core.skill === 'hiveOverdrive' && this.skillActive > 0) ? 2 : 0);
      return Math.max(0, Math.min(12, n));
    }
    getShieldDamageReduction() {
      let dr = this.stats.damageReductionAdd || 0;
      if (this.stats.flags.guardDrones) dr += Math.min(0.30, 0.06 * this.getDroneCount());
      return Math.min(0.65, dr);
    }
    dynamicDamageMult() {
      const f = this.stats.flags; let m = 1;
      if (f.eternalAegis && this.shield > 0) m *= 1.25;
      if (f.momentum) m *= 1 + 0.015 * this.momentumStacks;
      if (f.berserker) m *= 1 + 0.8 * clamp(1 - this.hp / this.derived.maxHp, 0, 1);
      if (f.patience) m *= 1 + 0.08 * this.rerolls;
      return m;
    }
    dynamicFireRateMult() {
      const f = this.stats.flags; let r = 1;
      if (f.barrageStorm && this.barrageStacks > 0) r *= 1 + 0.04 * this.barrageStacks;
      if (f.eternalAegis && this.shield > 0) r *= 1.15;
      return r;
    }
    effectiveSpeed() {
      let sp = this.derived.speed;
      if (this.stats.flags.patience) sp *= 1 + 0.04 * this.rerolls;
      return sp;
    }
    weaponDamage(crit) {
      let dmg = this.core.damage * this.stats.damageMult * this.dynamicDamageMult();
      if (crit) dmg *= this.derived.critMult;
      return dmg;
    }

    /* ------------------------------ 波次 ------------------------------ */
    beginWave() {
      this.waveTime = 0; this.waveKills = 0; this.spawnTimer = 0;
      this.waveIsBoss = this.wave % D.WAVES.bossEvery === 0;
      const w = this.wave;
      if (this.waveIsBoss) {
        this.waveMinTime = 0; this.waveMaxTime = 0; this.waveQuota = 0;
        this.clearMinionsForBoss();
        this.bossNumber = Math.floor(w / D.WAVES.bossEvery);
        this.emit('waveStart', { wave: w, isBoss: true, bossNumber: this.bossNumber });
        this.spawnBoss(this.bossNumber);
      } else {
        const durMult = this.rule.waveDurationMult;
        this.waveMinTime = Math.min(D.WAVES.maxDuration * 0.6, D.WAVES.minDuration + w * 0.45) * durMult;
        this.waveMaxTime = Math.min(D.WAVES.maxDuration, D.WAVES.baseDuration + w * D.WAVES.durationPerWave) * durMult;
        this.waveQuota = Math.round(D.WAVES.baseQuota + w * D.WAVES.quotaPerWave);
        this.emit('waveStart', { wave: w, isBoss: false });
        const burst = Math.min(12, 4 + Math.floor(w * 0.7));
        for (let i = 0; i < burst; i++) this.spawnEnemy();
      }
    }
    waveProgress() {
      if (this.waveIsBoss) return this.boss ? clamp(1 - this.boss.hp / this.boss.maxHp, 0, 1) : 1;
      return clamp(Math.max(this.waveKills / Math.max(1, this.waveQuota), this.waveTime / Math.max(1, this.waveMaxTime)), 0, 1);
    }
    clearMinionsForBoss() {
      this.enemies.forEach((e) => {
        if (!e.dead && !e.isBoss) {
          e.dead = true;
          if (!e.isChild) this.spawnOrb(e.x, e.y, Math.max(1, Math.round(e.xp * 0.5)), 'xp', true);
          this.burst(e.x, e.y, 4, e.color, 3);
        }
      });
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.eBullets.length = 0;
    }
    completeWave() {
      this.emit('waveClear', { wave: this.wave });
      this.rings.push({ x: this.player.x, y: this.player.y, r: 30, maxR: 260, life: 0.5, maxLife: 0.5, color: '#4de8e0', width: 4 });
      this.bonusEmbers += 2;
      this.wave++;
      this.beginWave();
    }
    bossHpFor(bossNumber, model) {
      if (bossNumber <= 3) return model.hp;
      return Math.round(25000 * Math.pow(1.75, bossNumber - 3));
    }
    spawnBoss(bossNumber) {
      const idx = (bossNumber - 1) % D.BOSS_ORDER.length;
      const model = D.BOSSES[D.BOSS_ORDER[idx]];
      const hp = Math.round(this.bossHpFor(bossNumber, model) * this.rule.bossHpMult);
      const ang = this.rand(0, TAU);
      let x = this.player.x + Math.cos(ang) * 330, y = this.player.y + Math.sin(ang) * 330;
      const rr = Math.hypot(x, y); if (rr > ARENA_R - 90) { x = x / rr * (ARENA_R - 90); y = y / rr * (ARENA_R - 90); }
      const b = {
        id: this.nextEnemyId++, type: 'boss', model: model.id, isBoss: true, name: model.name, title: model.title,
        phases: model.phases,
        x, y, r: model.radius, hp, maxHp: hp, speed: model.speed, damage: model.damage * (1 + 0.08 * Math.max(0, bossNumber - 3)),
        xp: model.xp, color: model.color, shape: model.shape, dead: false, elite: false,
        angle: 0, rot: 0, phaseIdx: 0, contactCd: 0, hitFlash: 0, telegraph: 0, aimAngle: ang + Math.PI,
        ringTimer: 2.1, spiralTimer: 0.6, aimTimer: 1.4, summonTimer: 3.4, spiralSpin: 0, ringSpin: 0,
        burnTime: 0, burnDps: 0, burnTick: 0
      };
      this.enemies.push(b); this.boss = b; this.bossNumber = bossNumber;
      this.rings.push({ x, y, r: 20, maxR: 260, life: 0.7, maxLife: 0.7, color: model.color, width: 5 });
      this.trauma = Math.max(this.trauma, 0.45);
      this.emit('bossWarn', { name: model.name, title: model.title });
    }

    /* ------------------------------ 生成敌人 ------------------------------ */
    pickEnemyType() {
      const w = this.wave;
      const opts = [['mote', Math.max(26, 58 - w * 1.8)]];
      if (w >= 2) { opts.push(['dart', 14 + w * 1.2]); opts.push(['lancer', 6 + w * 0.9]); }
      if (w >= 3) opts.push(['brute', 5 + w * 1.1]);
      if (w >= 4) opts.push(['splitter', 6 + w * 0.9]);
      if (w > 12 && w >= 16) opts.push(['brute', 4]);
      let total = 0; opts.forEach((o) => { total += o[1]; });
      let r = this.rng() * total;
      for (let i = 0; i < opts.length; i++) { r -= opts[i][1]; if (r <= 0) return opts[i][0]; }
      return 'mote';
    }
    spawnPoint(minD, maxD) {
      for (let tries = 0; tries < 10; tries++) {
        const a = this.rand(0, TAU), d = this.rand(minD, maxD);
        const x = this.player.x + Math.cos(a) * d, y = this.player.y + Math.sin(a) * d;
        const rr = Math.hypot(x, y);
        if (rr <= ARENA_R - 50) return { x, y };
        if (tries === 9) { const k = (ARENA_R - 60) / rr; return { x: x * k, y: y * k }; }
      }
      return { x: this.player.x + minD, y: this.player.y };
    }
    spawnEnemy(typeId, x, y, opts) {
      opts = opts || {};
      const m = D.ENEMIES[typeId || this.pickEnemyType()];
      if (!m) return null;
      if (this.enemies.length >= 260) return null;
      if (x === undefined) { const p = this.spawnPoint(640, 800); x = p.x; y = p.y; }
      const k = Math.max(0, this.wave - 1);
      let hpScale = 1 + 0.20 * k + 0.012 * Math.pow(k, 1.75);
      let dmgScale = 1 + 0.045 * k;
      if (this.wave > 12) { hpScale *= Math.pow(1.18, this.wave - 12); dmgScale *= Math.pow(1.08, this.wave - 12); }
      const elite = !!opts.elite;
      let hp = m.hp * hpScale * (elite ? 3.0 * this.rule.eliteHpMult : 1);
      const e = {
        id: this.nextEnemyId++, type: m.id, x, y, r: m.radius * (elite ? 1.25 : 1) * (opts.scale || 1),
        hp, maxHp: hp, speed: m.speed * (elite ? 1.05 : 1) * (opts.speedScale || 1), damage: m.damage * dmgScale * (elite ? 1.3 : 1) * this.rule.enemyDamageMult,
        xp: Math.round(m.xp * (elite ? 4 : 1) * (1 + 0.04 * k)), color: elite ? '#ffd166' : m.color, shape: elite ? 'star' : m.shape, ai: elite ? 'chase' : m.ai,
        dead: false, elite, isBoss: false, isChild: !!opts.isChild, angle: this.rand(0, TAU), rot: this.rand(-0.6, 0.6), age: 0,
        contactCd: 0, hitFlash: 0, burnTime: 0, burnDps: 0, burnTick: 0, burnShow: 0,
        shotTimer: this.rand(0.8, 2.2), telegraph: 0, aimAngle: 0, dashCd: this.rand(0.8, 2.0), dashTime: 0, wobble: this.rand(0, TAU)
      };
      this.enemies.push(e);
      return e;
    }

    /* ------------------------------ 玩家动作 ------------------------------ */
    inputVector() {
      let dx = 0, dy = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
      const l = Math.hypot(dx, dy);
      if (l > 0) { dx /= l; dy /= l; this.lastDirX = dx; this.lastDirY = dy; }
      return { x: dx, y: dy, moving: l > 0 };
    }
    tryDash() {
      if (this.state !== 'playing' || this.dashCd > 0 || this.dashTime > 0) return false;
      const v0 = this.inputVector();
      let dx = v0.moving ? v0.x : this.lastDirX, dy = v0.moving ? v0.y : this.lastDirY;
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      this.dashDirX = dx; this.dashDirY = dy;
      const dur = 0.18 * this.stats.dashDurationMult;
      this.dashTime = dur; this.dashTotal = dur;
      this.dashCd = 2.2 * this.stats.dashCooldownMult;
      this.dashInvuln = 0.32 + this.stats.dashInvulnAdd;
      this.dashHit = new Set();
      this.emit('dash');
      return true;
    }
    trySkill() {
      if (this.state !== 'playing') return false;
      const sk = this.core.skill;
      if (sk === 'nova') {
        if (this.charge < 100) { this.emit('deny', { reason: 'charge' }); return false; }
        this.charge = 0;
        this._chargeReadyNotified = false;
        const radius = 300 * this.stats.areaMult;
        const dmg = (90 + 5 * this.level) * this.stats.damageMult * this.dynamicDamageMult();
        this.aoeDamage(this.player.x, this.player.y, radius, dmg, { cause: 'skill', knock: 260 });
        this.clearEnemyBullets(this.player.x, this.player.y, radius);
        this.invuln = Math.max(this.invuln, 1.0);
        this.rings.push({ x: this.player.x, y: this.player.y, r: 20, maxR: radius, life: 0.55, maxLife: 0.55, color: '#4de8e0', width: 8 });
        this.trauma = Math.max(this.trauma, 0.65);
        this.burst(this.player.x, this.player.y, 40, '#4de8e0', 6);
        this.emit('novaCast');
        return true;
      }
      if (sk === 'quakearmor') {
        if (this.skillCooldown > 0) { this.emit('deny', { reason: 'cooldown' }); return false; }
        if (this.shield < 20) { this.emit('deny', { reason: 'shield' }); return false; }
        const cost = Math.min(this.shield, Math.max(20, this.derived.shieldMax * 0.35));
        this.shield -= cost; this.skillCooldown = 3; this.sinceDamage = 0;
        const radius = 190 * this.stats.areaMult;
        const dmg = (25 + 2.2 * cost) * this.stats.damageMult * this.dynamicDamageMult();
        this.aoeDamage(this.player.x, this.player.y, radius, dmg, { cause: 'skill', knock: 300 });
        this.clearEnemyBullets(this.player.x, this.player.y, radius);
        this.invuln = Math.max(this.invuln, 0.35);
        this.rings.push({ x: this.player.x, y: this.player.y, r: 20, maxR: radius, life: 0.42, maxLife: 0.42, color: '#5aa9ff', width: 7 });
        this.trauma = Math.max(this.trauma, 0.5);
        this.burst(this.player.x, this.player.y, 24, '#5aa9ff', 5);
        this.emit('skillCast', { core: 'bulwark' });
        return true;
      }
      if (sk === 'hiveOverdrive') {
        if (this.skillCooldown > 0) { this.emit('deny', { reason: 'cooldown' }); return false; }
        this.skillActive = 6; this.skillCooldown = 14;
        this.rings.push({ x: this.player.x, y: this.player.y, r: 20, maxR: 170, life: 0.45, maxLife: 0.45, color: '#b388ff', width: 5 });
        this.burst(this.player.x, this.player.y, 20, '#b388ff', 4);
        this.emit('skillCast', { core: 'swarm' });
        return true;
      }
      return false;
    }

    /* ------------------------------ 更新主循环 ------------------------------ */
    update(dtRaw) {
      if (this.state !== 'playing') return;
      const dt = Math.min(dtRaw || 0, 0.05);
      if (dt <= 0) return;
      this.time += dt;
      this.updatePlayer(dt);
      if (this.state !== 'playing') return;
      this.updateDrones(dt);
      this.updateShooting(dt);
      this.updateBullets(dt);
      this.updateEnemies(dt);
      if (this.state !== 'playing') return;
      this.updateEnemyBullets(dt);
      if (this.state !== 'playing') return;
      this.updateOrbs(dt);
      if (this.state !== 'playing') return;
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.updateWave(dt);
      if (this.state !== 'playing') return;
      this.updateEffects(dt);
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
      this.hitFlash = Math.max(0, this.hitFlash - dt * 2.2);
    }

    updatePlayer(dt) {
      const p = this.player, s = this.stats, f = s.flags;
      const v = this.inputVector();
      const speed = this.effectiveSpeed();
      if (this.dashTime > 0) {
        const dashSpeed = 900 * (this.dashTotal > 0 ? (0.18 * s.dashDurationMult) / this.dashTotal : 1);
        p.x += this.dashDirX * dashSpeed * dt; p.y += this.dashDirY * dashSpeed * dt;
        this.dashTime -= dt;
        if (this.rng() < 0.8) this.particles.push({ x: p.x, y: p.y, vx: -this.dashDirX * 40 + this.rand(-20, 20), vy: -this.dashDirY * 40 + this.rand(-20, 20), life: 0.32, maxLife: 0.32, size: this.rand(3, 6), color: this.core.color, shape: 'circle' });
        // 冲刺路径伤害
        const dashDmgBase = 18 + s.dashDamageAdd;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i]; if (e.dead) continue;
          const rr = p.r + e.r + 22;
          if (dist2(p.x, p.y, e.x, e.y) < rr * rr && !this.dashHit.has(e.id)) {
            this.dashHit.add(e.id);
            const dmg = dashDmgBase * s.damageMult * this.dynamicDamageMult();
            this.damageEnemy(e, dmg, { cause: 'dash', crit: false, applyBurn: f.dashIgnite ? { dps: 8 * s.damageMult, time: 2.5 } : null, knock: 120 });
          }
        }
        if (this.dashTime <= 0 && f.dashEndNova) {
          const radius = 150 * s.areaMult;
          const dmg = 1.8 * this.weaponDamage(false);
          this.explodeAt(p.x, p.y, radius, dmg, { cause: 'dashNova', depth: 0, color: '#7dffb2' });
          this.clearEnemyBullets(p.x, p.y, radius * 0.8);
        }
      } else {
        p.x += v.x * speed * dt; p.y += v.y * speed * dt;
      }
      const pr = Math.hypot(p.x, p.y), maxR = ARENA_R - p.r;
      if (pr > maxR) { p.x = p.x / pr * maxR; p.y = p.y / pr * maxR; }
      // 朝向最近的敌人（用于绘制）
      if (this.enemies.length) {
        const t = this.findTarget(p.x, p.y, 1200);
        if (t) p.angle = Math.atan2(t.y - p.y, t.x - p.x);
      }
      // 动量
      if (f.momentum) {
        if (v.moving && this.dashTime <= 0) {
          this.momentumTimer += dt;
          while (this.momentumTimer >= 0.18) { this.momentumTimer -= 0.18; if (this.momentumStacks < 20) this.momentumStacks++; }
          if (this.rng() < dt * 12) this.particles.push({ x: p.x - v.x * 18, y: p.y - v.y * 18, vx: -v.x * 30, vy: -v.y * 30, life: 0.35, maxLife: 0.35, size: this.rand(2, 4), color: '#7dffb2', shape: 'circle' });
        } else if (this.dashTime > 0) {
          this.momentumTimer += dt; while (this.momentumTimer >= 0.18) { this.momentumTimer -= 0.18; if (this.momentumStacks < 20) this.momentumStacks++; }
        } else this.momentumTimer = 0;
      }
      // 计时器
      this.invuln = Math.max(0, this.invuln - dt);
      this.dashInvuln = Math.max(0, this.dashInvuln - dt);
      this.dashCd = Math.max(0, this.dashCd - dt);
      this.skillCooldown = Math.max(0, this.skillCooldown - dt);
      if (this.skillActive > 0) { this.skillActive -= dt; if (this.skillActive <= 0) { this.skillActive = 0; this.rings.push({ x: p.x, y: p.y, r: 20, maxR: 140, life: 0.3, maxLife: 0.3, color: '#b388ff', width: 3 }); } }
      this.sinceDamage += dt;
      if (this.barrageStacks > 0) { this.barrageTimer -= dt; if (this.barrageTimer <= 0) { this.barrageStacks = 0; this.barrageTimer = 0; } }
      if (this.pickupComboTimer > 0) { this.pickupComboTimer -= dt; if (this.pickupComboTimer <= 0) this.pickupCombo = 0; }
      // 自然回复
      if (this.derived.regenPerSec > 0 && this.hp < this.derived.maxHp) { this.regenTick += this.derived.regenPerSec * dt * s.healMult; if (this.regenTick >= 1) { const h = Math.floor(this.regenTick); this.regenTick -= h; this.hp = Math.min(this.derived.maxHp, this.hp + h); } }
      // 护盾回复
      if (this.derived.shieldMax > 0 && this.shield < this.derived.shieldMax && this.sinceDamage >= this.derived.shieldDelay) {
        this.shield = Math.min(this.derived.shieldMax, this.shield + this.derived.shieldRegen * s.shieldRegenMult * dt);
      }
      // 熔核引擎自伤（无视护盾，不致死）
      if (s.selfDamagePerSec > 0) {
        this.hp -= s.selfDamagePerSec * dt;
        if (this.hp < 1) this.hp = 1;
      }
      // 镜头跟随
      this.cam.x += (p.x - this.cam.x) * Math.min(1, dt * 7);
      this.cam.y += (p.y - this.cam.y) * Math.min(1, dt * 7);
      // 玩家拖尾小粒子（低概率）
      if (v.moving && this.rng() < dt * 6) this.particles.push({ x: p.x + this.rand(-6, 6), y: p.y + this.rand(-6, 6), vx: 0, vy: 0, life: 0.35, maxLife: 0.35, size: this.rand(1.5, 3), color: this.core.color, shape: 'circle' });
    }

    updateDrones(dt) {
      const n = this.getDroneCount();
      if (this.drones.length !== n) {
        const arr = [];
        for (let i = 0; i < n; i++) arr.push({ angle: (TAU * i) / Math.max(1, n), x: this.player.x, y: this.player.y });
        this.drones = arr;
      }
      const p = this.player; const orbitR = 64 + Math.min(14, n * 2.2); const angSpeed = 2.1;
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i]; d.angle += angSpeed * dt;
        const a = d.angle + (TAU * i) / Math.max(1, this.drones.length);
        d.x += (p.x + Math.cos(a) * orbitR - d.x) * Math.min(1, dt * 12);
        d.y += (p.y + Math.sin(a) * orbitR * 0.86 - d.y) * Math.min(1, dt * 12);
      }
    }
    findTarget(x, y, maxDist) {
      let best = null, bd = (maxDist || 9999) * (maxDist || 9999);
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]; if (e.dead) continue;
        const d = dist2(x, y, e.x, e.y);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }
    updateShooting(dt) {
      const target = this.findTarget(this.player.x, this.player.y, 950);
      // 主武器
      this.shootTimer -= dt;
      if (target && this.shootTimer <= 0) {
        const interval = Math.max(0.045, this.derived.shootIntervalBase / (this.stats.fireRateMult * this.dynamicFireRateMult()));
        this.shootTimer = interval;
        this.firePrimary(target);
      }
      if (!target) this.shootTimer = Math.max(this.shootTimer, 0);
      // 无人机
      const drones = this.drones.length;
      if (drones > 0 && target) {
        this.droneTimer -= dt;
        if (this.droneTimer <= 0) {
          const droneOverdrive = (this.core.skill === 'hiveOverdrive' && this.skillActive > 0) ? 1.8 : 1;
          const di = Math.max(0.08, this.derived.droneInterval / (this.dynamicFireRateMult() * droneOverdrive));
          this.droneTimer = di;
          this.fireDrones(target);
        }
      }
    }
    firePrimary(target) {
      const c = this.core, s = this.stats, p = this.player;
      const count = Math.max(1, c.projectileCount + s.projectileAdd);
      const spreadTotal = (s.spreadAdd || (count > 1 ? 6 * (count - 1) : 0)) * Math.PI / 180;
      const baseAngle = Math.atan2(target.y - p.y, target.x - p.x);
      const speed = c.projectileSpeed * s.projectileSpeedMult;
      const radius = c.projectileRadius * s.projectileSizeMult * (1 + 0.04 * Math.min(4, count - 1));
      const crit = this.chance(this.derived.critChance);
      const dmg = this.weaponDamage(crit);
      const explodeRadius = (c.explosion > 0 || s.explodeRadiusAdd > 0) ? Math.max(0, this.derived.explosionRadius) : 0;
      const explodeFrac = this.derived.explosionFrac;
      for (let i = 0; i < count; i++) {
        const a = baseAngle + (count === 1 ? 0 : (i / (count - 1) - 0.5) * spreadTotal);
        this.bullets.push({
          x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
          r: radius, damage: dmg, crit, life: 1.45, maxLife: 1.45, pierce: s.pierceAdd || 0, hitSet: new Set(),
          explosive: explodeRadius > 0, explodeRadius, explodeFrac, source: 'primary', color: c.color, homing: false
        });
      }
      // 枪口粒子
      for (let k = 0; k < 2; k++) this.particles.push({ x: p.x + Math.cos(baseAngle) * 20, y: p.y + Math.sin(baseAngle) * 20, vx: Math.cos(baseAngle + this.rand(-0.5, 0.5)) * 120, vy: Math.sin(baseAngle + this.rand(-0.5, 0.5)) * 120, life: 0.14, maxLife: 0.14, size: this.rand(2, 4), color: c.color, shape: 'circle' });
      this.emit('shoot', { core: c.id, crit });
    }
    fireDrones(target) {
      const s = this.stats, p = this.player;
      const interval = this.derived.droneInterval;
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        let t = target;
        if (this.rng() < 0.35) { const alt = this.findTarget(d.x, d.y, 900); if (alt) t = alt; }
        const baseAngle = Math.atan2(t.y - d.y, t.x - d.x);
        const volley = 1 + (s.droneVolleyAdd || 0);
        const crit = this.chance(this.derived.critChance);
        const dmg = this.derived.droneBaseDamage * s.droneDamageMult * s.damageMult * this.dynamicDamageMult() * (crit ? this.derived.critMult : 1);
        for (let k = 0; k < volley; k++) {
          const a = baseAngle + (k - (volley - 1) / 2) * 0.12;
          this.bullets.push({
            x: d.x, y: d.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, r: 3.6, damage: dmg, crit, life: 1.5, maxLife: 1.5,
            pierce: s.dronePierceAdd || 0, hitSet: new Set(), explosive: !!s.flags.droneExplode,
            explodeRadius: s.flags.droneExplode ? 50 * s.explodeRadiusMult * s.areaMult : 0, explodeFrac: 0.5,
            source: 'drone', color: '#c9a6ff', homing: true, turnRate: 5.0
          });
        }
      }
      this.emit('droneShot');
    }

    /* ------------------------------ 子弹 ------------------------------ */
    updateBullets(dt) {
      const bs = this.bullets;
      for (let i = bs.length - 1; i >= 0; i--) {
        const b = bs[i];
        if (b.homing) {
          const t = this.findTarget(b.x, b.y, 700);
          if (t) {
            const want = Math.atan2(t.y - b.y, t.x - b.x);
            const cur = Math.atan2(b.vy, b.vx);
            let diff = want - cur; while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
            const sp = Math.hypot(b.vx, b.vy);
            const na = cur + clamp(diff, -b.turnRate * dt, b.turnRate * dt);
            b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
          }
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        let remove = b.life <= 0;
        if (!remove) {
          for (let j = 0; j < this.enemies.length; j++) {
            const e = this.enemies[j]; if (e.dead || b.hitSet.has(e.id)) continue;
            const rr = b.r + e.r * 0.86;
            if (dist2(b.x, b.y, e.x, e.y) <= rr * rr) {
              b.hitSet.add(e.id);
              const opts = { cause: 'bullet', crit: b.crit, bullet: b };
              if (this.stats.burnDpsAdd > 0) opts.applyBurn = { dps: this.stats.burnDpsAdd * this.stats.damageMult, time: 3 };
              if (b.explosive) {
                const exR = b.explodeRadius, exDmg = b.damage * b.explodeFrac;
                this.damageEnemy(e, b.damage, opts);
                this.explodeAt(b.x, b.y, exR, exDmg, { cause: 'explosion', depth: 0, color: b.color, fromBullet: true });
              } else {
                this.damageEnemy(e, b.damage, opts);
                this.burst(b.x, b.y, b.crit ? 4 : 2, b.color, 2.4);
              }
              this.emit(b.crit ? 'crit' : 'hit', {});
              if (b.pierce > 0) { b.pierce--; } else { remove = true; }
              if (remove) break;
            }
          }
        }
        if (remove) { bs[i] = bs[bs.length - 1]; bs.pop(); }
      }
    }
    explodeAt(x, y, radius, damage, opts) {
      opts = opts || {};
      if (radius <= 0 || damage <= 0) return;
      const color = opts.color || '#ff9642';
      this.rings.push({ x, y, r: Math.min(radius * 0.35, 40), maxR: radius, life: 0.28, maxLife: 0.28, color, width: 3 });
      this.burst(x, y, 6, color, 3);
      this.emit('explode', { x, y });
      const depth = opts.depth || 0;
      // 复制一份，避免递归修改造成遍历问题
      const list = this.enemies.slice();
      for (let i = 0; i < list.length; i++) {
        const e = list[i]; if (e.dead) continue;
        const rr = radius + e.r;
        if (dist2(x, y, e.x, e.y) <= rr * rr) {
          const o = { cause: 'explosion', crit: false, fromExplosion: true, depth, explodeData: { radius, damage, depth } };
          if (this.stats.burnDpsAdd > 0 && opts.fromBullet) o.applyBurn = { dps: this.stats.burnDpsAdd * this.stats.damageMult, time: 3 };
          this.damageEnemy(e, damage, o);
        }
      }
    }
    aoeDamage(x, y, radius, damage, opts) {
      opts = opts || {};
      const list = this.enemies.slice();
      for (let i = 0; i < list.length; i++) {
        const e = list[i]; if (e.dead) continue;
        const rr = radius + e.r;
        if (dist2(x, y, e.x, e.y) <= rr * rr) this.damageEnemy(e, damage, { cause: opts.cause || 'aoe', crit: false, knock: opts.knock || 0 });
      }
    }
    clearEnemyBullets(x, y, radius) {
      const r2 = radius * radius;
      for (let i = this.eBullets.length - 1; i >= 0; i--) {
        const b = this.eBullets[i];
        if (dist2(x, y, b.x, b.y) <= r2) {
          for (let k = 0; k < 2; k++) this.particles.push({ x: b.x, y: b.y, vx: this.rand(-80, 80), vy: this.rand(-80, 80), life: 0.25, maxLife: 0.25, size: 2.5, color: '#ffd166', shape: 'spark' });
          this.eBullets[i] = this.eBullets[this.eBullets.length - 1]; this.eBullets.pop();
        }
      }
    }

    /* ------------------------------ 敌人 ------------------------------ */
    updateEnemies(dt) {
      const p = this.player; const px = p.x, py = p.y;
      const speedRule = this.rule.enemySpeedMult * this.stats.enemySpeedMult;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]; if (e.dead) continue;
        e.age += dt; e.hitFlash = Math.max(0, e.hitFlash - dt * 6); e.angle += e.rot * dt; e.contactCd = Math.max(0, e.contactCd - dt);
        // 灼烧
        if (e.burnTime > 0) {
          e.burnTime -= dt;
          const dmg = e.burnDps * dt;
          e.hp -= dmg; e.burnShow += dmg;
          if (e.burnShow >= Math.max(6, e.maxHp * 0.03) || this.rng() < dt * 2.5) {
            if (e.burnShow >= 1) this.addFloater(e.x + this.rand(-6, 6), e.y - e.r - 4, Math.round(e.burnShow), '#ff9642', 12, false);
            e.burnShow = 0;
          }
          if (e.hp <= 0) { this.killEnemy(e, { cause: 'burn' }); continue; }
          if (this.rng() < dt * 10) this.particles.push({ x: e.x + this.rand(-e.r * 0.5, e.r * 0.5), y: e.y + this.rand(-e.r * 0.5, e.r * 0.5), vx: this.rand(-15, 15), vy: this.rand(-50, -20), life: 0.35, maxLife: 0.35, size: this.rand(2, 3.5), color: '#ff9642', shape: 'circle' });
        }
        if (e.isBoss) { this.updateBoss(e, dt, px, py, speedRule); }
        else if (e.ai === 'ranged') {
          const dx = px - e.x, dy = py - e.y; const d = Math.hypot(dx, dy) || 1;
          let mx = 0, my = 0;
          if (d > 360) { mx = dx / d; my = dy / d; }
          else if (d < 240) { mx = -dx / d; my = -dy / d; }
          else { mx = -dy / d * 0.6; my = dx / d * 0.6; }
          e.x += mx * e.speed * speedRule * dt; e.y += my * e.speed * speedRule * dt;
          e.shotTimer -= dt;
          if (e.shotTimer <= 0 && e.telegraph <= 0) { e.telegraph = 0.45; e.aimAngle = Math.atan2(dy, dx); }
          if (e.telegraph > 0) {
            e.telegraph -= dt;
            // 跟踪瞄准前段，最后 0.2 秒锁定
            if (e.telegraph > 0.2) e.aimAngle = Math.atan2(py - e.y, px - e.x);
            if (e.telegraph <= 0) {
              e.shotTimer = this.rand(1.9, 3.0);
              this.spawnEnemyBullet(e.x, e.y, e.aimAngle, 230, e.damage + 2, 5.5, '#ff9b4a', 'aimed');
              this.emit('enemyShoot', { kind: 'aimed' });
            }
          }
        } else if (e.ai === 'dart') {
          const dx = px - e.x, dy = py - e.y; const d = Math.hypot(dx, dy) || 1;
          e.dashCd -= dt;
          if (e.dashTime > 0) { e.dashTime -= dt; } else if (e.dashCd <= 0 && d < 520 && d > 80) { e.dashTime = 0.34; e.dashCd = this.rand(1.6, 2.8); }
          const sp = e.speed * speedRule * (e.dashTime > 0 ? 2.25 : 0.72);
          e.x += dx / d * sp * dt; e.y += dy / d * sp * dt;
        } else if (e.ai === 'splitter') {
          const dx = px - e.x, dy = py - e.y; const d = Math.hypot(dx, dy) || 1;
          const wob = Math.sin(e.age * 3 + e.wobble) * 0.6;
          const nx = dx / d, ny = dy / d;
          e.x += (nx + -ny * wob) * e.speed * speedRule * dt; e.y += (ny + nx * wob) * e.speed * speedRule * dt;
        } else { // chase / brute / mite / elite
          const dx = px - e.x, dy = py - e.y; const d = Math.hypot(dx, dy) || 1;
          e.x += dx / d * e.speed * speedRule * dt; e.y += dy / d * e.speed * speedRule * dt;
        }
        // 限制在竞技场
        const rr = Math.hypot(e.x, e.y), lim = ARENA_R - e.r - 4;
        if (rr > lim) { e.x = e.x / rr * lim; e.y = e.y / rr * lim; }
        // 接触伤害
        const cr = p.r * 0.85 + e.r * 0.82;
        if (e.contactCd <= 0 && dist2(e.x, e.y, px, py) <= cr * cr) {
          e.contactCd = 0.75;
          const hit = this.damagePlayer(e.damage, 'contact');
          if (hit) {
            const dx = e.x - px, dy = e.y - py; const d = Math.hypot(dx, dy) || 1;
            e.x += dx / d * 24; e.y += dy / d * 24;
          }
        }
      }
      // 轻量分离（仅普通敌人之间，隔帧执行降低开销）
      this.sepFrame = ((this.sepFrame || 0) + 1) % 2;
      if (this.sepFrame === 0) {
        const es = this.enemies;
        for (let i = 0; i < es.length; i++) {
          const a = es[i]; if (a.dead || a.isBoss) continue;
          for (let j = i + 1; j < es.length; j++) {
            const b = es[j]; if (b.dead || b.isBoss) continue;
            const dx = b.x - a.x, dy = b.y - a.y; const min = (a.r + b.r) * 0.8;
            const d2 = dx * dx + dy * dy;
            if (d2 > 0.001 && d2 < min * min) {
              const d = Math.sqrt(d2), push = (min - d) * 0.5;
              const nx = dx / d, ny = dy / d;
              a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
            }
          }
        }
      }
    }

    updateBoss(b, dt, px, py, speedRule) {
      const dx = px - b.x, dy = py - b.y; const d = Math.hypot(dx, dy) || 1;
      // 阶段
      let idx = 0; for (let i = 0; i < b.phases.length; i++) { if (b.hp / b.maxHp <= b.phases[i]) idx = i + 1; }
      if (idx > b.phaseIdx) {
        b.phaseIdx = idx;
        this.emit('bossPhase', { idx });
        this.rings.push({ x: b.x, y: b.y, r: 20, maxR: 240, life: 0.5, maxLife: 0.5, color: b.color, width: 5 });
        this.clearEnemyBullets(b.x, b.y, 9999);
        this.trauma = Math.max(this.trauma, 0.5);
        for (let k = 0; k < 26; k++) this.particles.push({ x: b.x, y: b.y, vx: this.rand(-260, 260), vy: this.rand(-260, 260), life: this.rand(0.4, 0.8), maxLife: 0.8, size: this.rand(2, 5), color: b.color, shape: 'spark' });
      }
      const phase = b.phaseIdx;
      const model = b.model;
      const wantDist = model === 'prism' ? 300 : 230;
      let mvx = 0, mvy = 0;
      if (d > wantDist) { mvx = dx / d; mvy = dy / d; }
      else if (d < wantDist * 0.65) { mvx = -dx / d; mvy = -dy / d; }
      if (model === 'prism') { mvx += -dy / d * 0.55; mvy += dx / d * 0.55; }
      const sp = b.speed * speedRule * (1 + 0.14 * phase) * dt;
      b.x += mvx * sp; b.y += mvy * sp;
      const rr = Math.hypot(b.x, b.y), lim = ARENA_R - b.r - 10; if (rr > lim) { b.x = b.x / rr * lim; b.y = b.y / rr * lim; }
      const emitBullet = (angle, speed, dmg, r, color) => this.spawnEnemyBullet(b.x + Math.cos(angle) * (b.r * 0.6), b.y + Math.sin(angle) * (b.r * 0.6), angle, speed, dmg, r, color || b.color, 'boss');
      if (model === 'warden') {
        b.ringTimer -= dt;
        if (b.ringTimer <= 0) {
          b.ringTimer = Math.max(1.1, 2.6 - 0.38 * phase);
          const n = 12 + phase * 2; b.ringSpin += 0.31;
          for (let i = 0; i < n; i++) emitBullet(b.ringSpin + i * TAU / n, 155 + phase * 18, 9 + phase * 3 + Math.floor(this.wave * 0.4), 6.2, '#ffb24d');
          this.emit('enemyShoot', { kind: 'ring' });
        }
        if (phase >= 1) {
          b.summonTimer -= dt;
          if (b.summonTimer <= 0) {
            b.summonTimer = Math.max(3.2, 5.6 - phase * 0.8);
            for (let i = 0; i < 1 + phase; i++) { const a = this.rand(0, TAU); this.spawnEnemy('mote', b.x + Math.cos(a) * (b.r + 40), b.y + Math.sin(a) * (b.r + 40), { isChild: true }); }
          }
        }
      } else if (model === 'prism') {
        b.spiralTimer -= dt; b.aimTimer -= dt;
        if (b.spiralTimer <= 0) {
          b.spiralTimer = Math.max(0.085, 0.2 - 0.03 * phase);
          b.spiralSpin += 0.22 + phase * 0.04;
          for (let k = 0; k < 2; k++) emitBullet(b.spiralSpin + k * Math.PI, 145 + phase * 16, 7 + phase * 2 + Math.floor(this.wave * 0.25), 5.4, '#ff6b9a');
        }
        if (b.aimTimer <= 0) {
          b.aimTimer = Math.max(1.05, 1.9 - 0.28 * phase);
          const base = Math.atan2(py - b.y, px - b.x); const n = 3 + phase * 2;
          for (let i = 0; i < n; i++) emitBullet(base + (i - (n - 1) / 2) * 0.13, 325, 11 + phase * 2 + Math.floor(this.wave * 0.4), 5.5, '#ffd166');
          this.emit('enemyShoot', { kind: 'aimed' });
        }
        if (phase >= 1) {
          b.summonTimer -= dt;
          if (b.summonTimer <= 0) { b.summonTimer = 6.2 - phase * 1.0; for (let i = 0; i < 2 + phase; i++) { const a = this.rand(0, TAU); this.spawnEnemy('dart', b.x + Math.cos(a) * (b.r + 35), b.y + Math.sin(a) * (b.r + 35), { isChild: true }); } }
        }
      } else { // abyss
        b.ringTimer -= dt; b.spiralTimer -= dt; b.aimTimer -= dt; b.summonTimer -= dt;
        if (b.ringTimer <= 0) {
          b.ringTimer = Math.max(1.7, 2.9 - 0.28 * phase);
          const n = 16 + phase * 2; b.ringSpin += 0.27;
          for (let i = 0; i < n; i++) emitBullet(b.ringSpin + i * TAU / n, 150 + phase * 14, 10 + phase * 3 + Math.floor(this.wave * 0.3), 6.4, '#c08bff');
          this.emit('enemyShoot', { kind: 'ring' });
        }
        if (b.spiralTimer <= 0) {
          b.spiralTimer = Math.max(0.11, 0.23 - 0.03 * phase);
          b.spiralSpin += 0.17 + 0.03 * phase;
          for (let k = 0; k < 3; k++) emitBullet(b.spiralSpin + k * TAU / 3, 130 + phase * 15, 7 + phase * 2, 5.2, '#ff8fa3');
        }
        if (b.aimTimer <= 0) {
          b.aimTimer = Math.max(1.2, 2.2 - 0.25 * phase);
          const base = Math.atan2(py - b.y, px - b.x); const n = 5 + phase;
          for (let i = 0; i < n; i++) emitBullet(base + (i - (n - 1) / 2) * 0.11, 320, 12 + phase * 2 + Math.floor(this.wave * 0.35), 5.8, '#ffd166');
          this.emit('enemyShoot', { kind: 'aimed' });
        }
        if (b.summonTimer <= 0) {
          b.summonTimer = Math.max(3.8, 6.4 - 0.6 * phase);
          const kinds = ['mote', 'dart', 'mote', 'dart', 'lancer'];
          for (let i = 0; i < 2 + phase; i++) { const a = this.rand(0, TAU); this.spawnEnemy(kinds[i % kinds.length], b.x + Math.cos(a) * (b.r + 45), b.y + Math.sin(a) * (b.r + 45), { isChild: true }); }
        }
      }
      // 接触伤害
      const cr = this.player.r + b.r * 0.78;
      if (b.contactCd <= 0 && dist2(b.x, b.y, px, py) <= cr * cr) {
        b.contactCd = 0.75;
        this.damagePlayer(b.damage, 'boss');
      }
    }

    spawnEnemyBullet(x, y, angle, speed, damage, r, color, kind) {
      if (this.eBullets.length >= 700) return;
      this.eBullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r: r || 6, damage: damage || 8, life: 6.5, maxLife: 6.5, color: color || '#ff6b9a', kind: kind || 'boss' });
    }
    updateEnemyBullets(dt) {
      const p = this.player; const bs = this.eBullets;
      for (let i = bs.length - 1; i >= 0; i--) {
        const b = bs[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        let hit = false;
        if (b.life > 0) {
          const rr = b.r + p.r * 0.72;
          if (dist2(b.x, b.y, p.x, p.y) <= rr * rr) { hit = this.damagePlayer(b.damage, 'bullet'); if (hit) { for (let k = 0; k < 3; k++) this.particles.push({ x: b.x, y: b.y, vx: this.rand(-90, 90), vy: this.rand(-90, 90), life: 0.25, maxLife: 0.25, size: 2.5, color: b.color, shape: 'spark' }); } }
          const rr2 = Math.hypot(b.x, b.y);
          if (rr2 > ARENA_R + 180) b.life = 0;
        }
        if (b.life <= 0) { bs[i] = bs[bs.length - 1]; bs.pop(); }
        else if (hit) { bs[i] = bs[bs.length - 1]; bs.pop(); }
      }
    }

    /* ------------------------------ 伤害与死亡 ------------------------------ */
    damageEnemy(e, amount, opts) {
      opts = opts || {};
      if (e.dead || amount <= 0) return;
      let dmg = amount;
      e.hp -= dmg; e.hitFlash = 1;
      if (opts.crit) { /* 暴击数字由调用处传 crit */ }
      if (opts.applyBurn) {
        e.burnDps = Math.max(e.burnDps || 0, opts.applyBurn.dps);
        e.burnTime = Math.max(e.burnTime || 0, opts.applyBurn.time || 3);
      }
      // 击退
      if (opts.knock && !e.isBoss) {
        const dx = e.x - this.player.x, dy = e.y - this.player.y; const d = Math.hypot(dx, dy) || 1;
        const k = opts.knock * (e.elite ? 0.5 : 1) * Math.min(1, 30 / Math.max(10, e.r));
        e.x += dx / d * k * 0.12; e.y += dy / d * k * 0.12;
      }
      // 伤害数字
      if (opts.cause !== 'burn' && (opts.cause !== 'explosion' || this.rng() < 0.45)) {
        if (this.floaters.length < 70) this.addFloater(e.x + this.rand(-8, 8), e.y - e.r - 4, Math.max(1, Math.round(dmg)), opts.crit ? '#ffd166' : (opts.cause === 'burn' ? '#ff9642' : '#eef4ff'), opts.crit ? 20 : 13, !!opts.crit);
      }
      if (e.hp <= 0) this.killEnemy(e, opts);
    }
    killEnemy(e, opts) {
      if (e.dead) return;
      e.dead = true;
      opts = opts || {};
      if (e.isBoss) { this.killBoss(e, opts); return; }
      this.kills++; this.waveKills++;
      const s = this.stats, f = s.flags;
      // 掉落
      if (e.elite) { this.eliteKills++; this.spawnOrb(e.x, e.y, e.xp, 'xp'); this.spawnOrb(e.x + 10, e.y, Math.ceil(e.xp * 0.5), 'xp'); this.spawnOrb(e.x - 10, e.y, Math.ceil(e.xp * 0.5), 'xp'); if (this.chance(0.25)) this.spawnOrb(e.x, e.y + 8, 8, 'heal'); this.burst(e.x, e.y, 18, '#ffd166', 5); this.emit('eliteKill'); }
      else {
        this.spawnOrb(e.x, e.y, e.xp, 'xp');
        if (this.chance(0.035)) this.spawnOrb(e.x + 8, e.y, 6, 'heal');
        this.burst(e.x, e.y, e.r > 16 ? 10 : 6, e.color, e.r > 16 ? 4 : 3); this.emit('kill', { elite: false });
      }
      if (e.type === 'splitter' && !opts.noSplit) {
        for (let i = 0; i < 2; i++) {
          const a = this.rand(0, TAU);
          this.spawnEnemy('mite', e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18, { isChild: true });
        }
      }
      // 随机小反馈：击杀粒子
      if (this.rng() < 0.4) this.particles.push({ x: e.x, y: e.y, vx: this.rand(-60, 60), vy: this.rand(-60, 60), life: 0.35, maxLife: 0.35, size: 2.5, color: e.color, shape: 'spark' });
      // 弹幕风暴叠层
      if (f.barrageStorm) { this.barrageStacks = Math.min(10, this.barrageStacks + 1); this.barrageTimer = 4; }
      // 脉冲充能
      if (this.core.skill === 'nova') { this.charge = Math.min(100, this.charge + 5); if (this.charge >= 100 && !this._chargeReadyNotified) { this._chargeReadyNotified = true; this.emit('skillReady'); } }
      // 连锁爆裂：被爆炸击杀触发再次爆炸
      if (opts.fromExplosion && f.explodeChain && opts.explodeData) {
        const ed = opts.explodeData; const depth = ed.depth || 0;
        if (depth < 3) {
          const r2 = ed.radius * 0.7, d2 = ed.damage * 0.6;
          if (r2 > 8 && d2 > 0.5) this.explodeAt(e.x, e.y, r2, d2, { cause: 'explosion', depth: depth + 1, color: '#ffb24d' });
        }
      }
      // 恒星坍缩：被点燃的敌人死亡时引发新星
      if (f.burnDeathNova && opts.cause === 'burn' && !opts.novaDone) {
        const radius = (100 + Math.max(0, this.derived.explosionRadius)) * 1.0;
        const dmg = 1.6 * this.weaponDamage(false);
        this.explodeAt(e.x, e.y, radius, dmg, { cause: 'burnNova', depth: 0, color: '#ff9642' });
      }
    }
    killBoss(b, opts) {
      if (this.boss !== b) return;
      this.boss = null; this.bossesDefeated++; this.kills++;
      const healed = this.healPlayer(this.derived.maxHp * 0.2, 'bossHeal', true);
      // 掉落大量光尘，自动吸附
      const orbs = 14; for (let i = 0; i < orbs; i++) { const a = this.rand(0, TAU), d = this.rand(10, 70); const o = this.spawnOrb(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, Math.max(1, Math.round(b.xp / orbs)), 'xp', true); if (o) o.vx = Math.cos(a) * 90, o.vy = Math.sin(a) * 90; }
      this.eBullets.length = 0;
      this.rings.push({ x: b.x, y: b.y, r: 30, maxR: 460, life: 0.85, maxLife: 0.85, color: b.color, width: 10 });
      this.rings.push({ x: b.x, y: b.y, r: 10, maxR: 220, life: 0.55, maxLife: 0.55, color: '#ffd166', width: 6 });
      this.burst(b.x, b.y, 80, b.color, 10); this.burst(b.x, b.y, 30, '#ffd166', 7);
      this.trauma = Math.max(this.trauma, 0.95);
      this.rerolls += 1; // 击破首领奖励 1 次重掷
      this.bonusEmbers += 5;
      this.emit('bossDie', { name: b.name });
      if (this.wave >= D.WAVES.total && this.wave % D.WAVES.bossEvery === 0) {
        this.runWon = true;
        if (!this.endless) {
          this.state = 'gameover';
          this.emit('victory', { summary: this.getSummary() });
          return;
        }
      }
      this.wave++; this.beginWave();
    }
    damagePlayer(amount, source) {
      if (this.state !== 'playing' || this.invuln > 0 || this.dashInvuln > 0) return false;
      const dr = this.getShieldDamageReduction();
      let remaining = amount * (1 - dr);
      if (remaining <= 0) return false;
      this.sinceDamage = 0;
      let hpLost = 0;
      if (this.shield > 0) {
        const absorbed = Math.min(this.shield, remaining);
        this.shield -= absorbed; remaining -= absorbed;
        if (remaining <= 0.001) { this.emit('shieldHit'); this.hitFlash = Math.max(this.hitFlash, 0.18); this.trauma = Math.max(this.trauma, 0.18); }
        if (this.shield <= 0.001) { this.shield = 0; this.onShieldBreak(); }
      }
      if (remaining > 0) {
        hpLost = remaining; this.hp -= remaining;
        if (this.stats.flags.momentum) this.momentumStacks = Math.max(0, this.momentumStacks - 5);
        this.hitFlash = 0.42; this.trauma = Math.min(1, this.trauma + 0.32);
        this.addFloater(this.player.x + this.rand(-6, 6), this.player.y - 24, '-' + Math.max(1, Math.round(hpLost)), '#ff5d73', 18, true);
        this.emit('playerHit', { source });
      } else if (this.stats.flags.momentum) { this.momentumStacks = Math.max(0, this.momentumStacks - 5); }
      this.invuln = 0.55;
      if (this.hp <= 0) {
        this.hp = 0;
        this.handleDeath();
      }
      return true;
    }
    onShieldBreak() {
      this.emit('shieldBreak');
      const f = this.stats.flags;
      this.rings.push({ x: this.player.x, y: this.player.y, r: 8, maxR: 80, life: 0.3, maxLife: 0.3, color: '#5aa9ff', width: 4 });
      if (f.shieldNova) {
        const radius = 190 * this.stats.areaMult;
        const dmg = (30 + 2 * this.derived.shieldMax) * this.stats.shieldNovaMult * this.stats.damageMult;
        this.aoeDamage(this.player.x, this.player.y, radius, dmg, { cause: 'shieldNova', knock: 260 });
        this.clearEnemyBullets(this.player.x, this.player.y, radius);
        this.rings.push({ x: this.player.x, y: this.player.y, r: 20, maxR: radius, life: 0.45, maxLife: 0.45, color: '#5aa9ff', width: 6 });
        this.trauma = Math.max(this.trauma, 0.4);
        this.emit('novaCast', { shield: true });
      }
    }
    handleDeath() {
      if (this.reviveLeft > 0) {
        this.reviveLeft--;
        this.hp = Math.max(1, Math.round(this.derived.maxHp * 0.5));
        this.shield = this.derived.shieldMax;
        this.invuln = 1.8; this.sinceDamage = 0;
        this.momentumStacks = 0; this.barrageStacks = 0;
        this.eBullets.length = 0;
        this.rings.push({ x: this.player.x, y: this.player.y, r: 20, maxR: 360, life: 0.75, maxLife: 0.75, color: '#ffd166', width: 8 });
        this.burst(this.player.x, this.player.y, 60, '#ffd166', 8);
        this.trauma = Math.max(this.trauma, 0.7);
        // 清场：对周围敌人造成伤害并击退
        const list = this.enemies.slice();
        for (let i = 0; i < list.length; i++) { const e = list[i]; if (e.dead) continue; const d = Math.dist ? Math.hypot(e.x - this.player.x, e.y - this.player.y) : 0; if (d < 380) { if (!e.isBoss) this.damageEnemy(e, 120, { cause: 'revive', knock: 500 }); } }
        this.emit('reviving');
        return;
      }
      this.state = 'gameover';
      this.emit('gameover', { summary: this.getSummary() });
    }
    healPlayer(amount, source, fromBoss) {
      const mult = this.stats.healMult === undefined ? 1 : this.stats.healMult;
      const eff = amount * (fromBoss ? mult : mult) * (fromBoss ? 1 : 1);
      if (eff <= 0 || this.hp >= this.derived.maxHp) return 0;
      const before = this.hp; this.hp = Math.min(this.derived.maxHp, this.hp + eff);
      const got = this.hp - before;
      if (got >= 1 && !fromBoss) this.addFloater(this.player.x + this.rand(-5, 5), this.player.y - 26, '+' + Math.round(got), '#7dffb2', 14, false);
      return got;
    }

    /* ------------------------------ 拾取 / 经验 ------------------------------ */
    spawnOrb(x, y, value, type, magnet) {
      if (this.orbs.length >= 420) {
        // 合并到最近的同类型球，避免溢出
        let best = null, bd = Infinity;
        for (let i = 0; i < this.orbs.length; i++) { const o = this.orbs[i]; if (o.type !== type) continue; const d = dist2(o.x, o.y, x, y); if (d < bd) { bd = d; best = o; } }
        if (best) { best.value += value; return null; }
      }
      const o = { x, y, vx: this.rand(-30, 30), vy: this.rand(-30, 30), value, type: type || 'xp', magnet: !!magnet, life: 45, r: type === 'heal' ? 7 : 5.5, phase: this.rand(0, TAU) };
      this.orbs.push(o); return o;
    }
    updateOrbs(dt) {
      const p = this.player, pr = this.derived.pickupRadius;
      for (let i = this.orbs.length - 1; i >= 0; i--) {
        const o = this.orbs[i]; o.life -= dt; o.phase += dt * 3;
        const dx = p.x - o.x, dy = p.y - o.y; const d = Math.hypot(dx, dy) || 1;
        if (!o.magnet && d < pr) o.magnet = true;
        if (o.magnet) {
          const sp = Math.min(950, 320 + (pr - Math.min(d, pr)) * 4 + this.time * 8);
          o.vx += dx / d * 2400 * dt; o.vy += dy / d * 2400 * dt;
          const v = Math.hypot(o.vx, o.vy); if (v > sp) { o.vx = o.vx / v * sp; o.vy = o.vy / v * sp; }
        } else { o.vx *= Math.max(0, 1 - dt * 2); o.vy *= Math.max(0, 1 - dt * 2); }
        o.x += o.vx * dt; o.y += o.vy * dt;
        const rr = o.r + p.r + 4;
        if (dist2(o.x, o.y, p.x, p.y) <= rr * rr) {
          if (o.type === 'heal') {
            const got = this.healPlayer(o.value, 'orb'); if (got > 0) this.emit('heal'); else this.emit('deny', { soft: true });
          } else {
            const val = o.value * this.stats.xpMult;
            this.pickupCombo = Math.min(20, this.pickupCombo + 1); this.pickupComboTimer = 0.65;
            const pitch = PENTA[(this.pickupCombo + 3) % PENTA.length] / 2;
            this.emit('pickup', { pitch });
            this.addXp(val);
          }
          this.orbs[i] = this.orbs[this.orbs.length - 1]; this.orbs.pop();
          if (this.state !== 'playing') return; // 升级弹窗打开，暂停剩余拾取
        } else if (o.life <= 0) {
          // 超时自动入账 60%，防漏
          if (o.type === 'xp') this.addXp(o.value * 0.6 * this.stats.xpMult);
          this.orbs[i] = this.orbs[this.orbs.length - 1]; this.orbs.pop();
          if (this.state !== 'playing') return;
        }
      }
    }
    addXp(amount) {
      if (amount <= 0) return;
      this.xp += amount;
      let leveled = false;
      while (this.xp >= this.xpNext) {
        this.xp -= this.xpNext; this.level++;
        this.xpNext = xpForLevel(this.level);
        this.pendingDrafts++; leveled = true;
      }
      if (leveled) {
        this.totalDrafts += this.pendingDrafts;
        this.emit('levelUp', { level: this.level });
        if (this.state === 'playing' && this.pendingDrafts > 0) this.openDraft();
      }
    }
    /* ------------------------------ 抽卡（加权三选一） ------------------------------ */
    eligibleModules() {
      const out = [];
      for (let i = 0; i < D.MODULES.length; i++) {
        const mod = D.MODULES[i]; const lv = this.owned[mod.id] || 0;
        if (lv >= mod.maxLevel) continue;
        if (mod.recipe && !mod.recipe.every((id) => (this.owned[id] || 0) >= 1)) continue;
        if (mod.req && !mod.req.every((id) => (this.owned[id] || 0) >= 1)) continue;
        if (mod.reqAll && !mod.reqAll.every((id) => (this.owned[id] || 0) >= 1)) continue;
        if (mod.reqAny && !mod.reqAny.some((id) => (this.owned[id] || 0) >= 1)) continue;
        if (mod.minWave && this.wave < mod.minWave) continue;
        out.push(mod);
      }
      return out;
    }
    moduleWeight(mod) {
      let w = 1.6;
      const rarity = mod.rarity;
      if (rarity === 'super') w = 5.0;
      else if (rarity === 'legend') w = 1.45;
      else if (rarity === 'epic') w = 1.8;
      else if (rarity === 'rare') w = 2.0;
      else if (rarity === 'risk') w = 1.25;
      else w = 1.65;
      const normalSchools = ['barrage', 'blast', 'aegis', 'swarm', 'drift'];
      if (normalSchools.indexOf(mod.school) >= 0) {
        let same = 0, roots = 0, branches = 0;
        this.acquiredOrder.forEach((id) => { const m = D.MODULE_MAP[id]; if (m && m.school === mod.school) { same++; if (m.tier === 1) roots++; if (m.tier === 2) branches++; } });
        w *= 1 + Math.min(0.75, 0.22 * same); // 流派亲和
        if (mod.tier === 1 && same === 0) w *= 1.35; // 引导开启新流派
        if (mod.tier === 3) w *= 1.5;
      }
      // 共鸣引导：若该模块是某个已满足一半配方的组件，加权
      for (let i = 0; i < D.MODULES.length; i++) {
        const sm = D.MODULES[i];
        if (!sm.recipe || sm.recipe.indexOf(mod.id) < 0) continue;
        if ((this.owned[sm.id] || 0) >= 1) continue;
        const other = sm.recipe.filter((id) => id !== mod.id);
        if (other.every((id) => (this.owned[id] || 0) >= 1)) w *= 1.55;
      }
      if (mod.rarity === 'risk') {
        const nRisk = this.acquiredOrder.filter((id) => D.MODULE_MAP[id] && D.MODULE_MAP[id].school === 'risk').length;
        w *= Math.max(0.5, 1 - 0.12 * nRisk);
      }
      return Math.max(0.05, w);
    }
    rollDraftChoices() {
      let pool = this.eligibleModules();
      const count = Math.min(this.choiceCount, pool.length);
      const picked = [];
      for (let n = 0; n < count; n++) {
        let total = 0; const ws = [];
        for (let i = 0; i < pool.length; i++) { const w = this.moduleWeight(pool[i]); ws.push(w); total += w; }
        let r = this.rng() * total; let idx = 0;
        for (let i = 0; i < pool.length; i++) { r -= ws[i]; if (r <= 0) { idx = i; break; } idx = i; }
        picked.push(pool[idx]); pool.splice(idx, 1);
      }
      this.draftChoices = picked;
    }
    openDraft() {
      this.state = 'draft';
      this.rollDraftChoices();
      this.emit('draft', { choices: this.draftChoices.map((m) => m.id), level: this.level, rerolls: this.rerolls });
    }
    chooseDraft(index) {
      if (this.state !== 'draft') return false;
      const mod = this.draftChoices[index]; if (!mod) return false;
      const before = this.owned[mod.id] || 0;
      if (before >= mod.maxLevel) return false;
      this.owned[mod.id] = before + 1;
      if (before === 0) this.acquiredOrder.push(mod.id);
      this.recomputeStats(false);
      this.pendingDrafts = Math.max(0, this.pendingDrafts - 1);
      this.emit('cardSelect', { id: mod.id, level: this.owned[mod.id] });
      if (mod.rarity === 'super') this.emit('fusion', { id: mod.id, name: mod.name });
      if (this.pendingDrafts > 0) { this.openDraft(); }
      else { this.state = 'playing'; this.draftChoices = []; this.emit('draftClosed', {}); }
      return true;
    }
    rerollDraft() {
      if (this.state !== 'draft') return false;
      if (this.rerolls <= 0) { this.emit('deny', { reason: 'rerolls' }); return false; }
      this.rerolls--; this.emit('reroll', { left: this.rerolls });
      this.rollDraftChoices();
      this.emit('draftUpdate', { choices: this.draftChoices.map((m) => m.id), rerolls: this.rerolls });
      return true;
    }
    skipDraft() {
      if (this.state !== 'draft') return false;
      this.pendingDrafts = Math.max(0, this.pendingDrafts - 1);
      this.bonusEmbers += 8;
      this.emit('skip', {});
      if (this.pendingDrafts > 0) { this.openDraft(); }
      else { this.state = 'playing'; this.draftChoices = []; this.emit('draftClosed', {}); }
      return true;
    }

    /* ------------------------------ 波次更新 / 刷怪 ------------------------------ */
    updateWave(dt) {
      if (this.waveIsBoss) return; // 首领波由 Boss 死亡推进
      this.waveTime += dt;
      const w = this.wave;
      const rate = Math.min(17, (3.4 + w * 0.82)) * this.rule.spawnRateMult;
      const cap = Math.min(230, 70 + w * 11);
      this.spawnTimer += rate * dt;
      while (this.spawnTimer >= 1) {
        this.spawnTimer -= 1;
        const normalCount = this.enemies.length;
        if (normalCount < cap) {
          const eliteChance = w >= 2 ? Math.min(0.18, 0.025 + w * 0.007) : 0;
          this.spawnEnemy(undefined, undefined, undefined, { elite: this.chance(eliteChance) });
        }
      }
      if ((this.waveTime >= this.waveMinTime && this.waveKills >= this.waveQuota) || this.waveTime >= this.waveMaxTime) {
        this.completeWave();
      }
    }

    /* ------------------------------ 特效 ------------------------------ */
    burst(x, y, n, color, spd) {
      for (let i = 0; i < n; i++) {
        if (this.particles.length >= 520) break;
        const a = this.rand(0, TAU), v = this.rand(30, 120) * (spd || 3) * 0.5;
        this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: this.rand(0.25, 0.6), maxLife: 0.6, size: this.rand(1.5, 4), color, shape: i % 3 === 0 ? 'square' : 'circle' });
      }
    }
    addFloater(x, y, text, color, size, crit) {
      if (this.floaters.length >= 80) this.floaters.shift();
      this.floaters.push({ x, y, vy: -52, life: crit ? 0.85 : 0.68, maxLife: crit ? 0.85 : 0.68, text: String(text), color: color || '#eef4ff', size: size || 13, crit: !!crit });
    }
    updateEffects(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.max(0, 1 - dt * 3.4); p.vy *= Math.max(0, 1 - dt * 3.4); p.life -= dt;
        if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); }
      }
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i]; f.y += f.vy * dt; f.vy += 60 * dt; f.life -= dt;
        if (f.life <= 0) this.floaters.splice(i, 1);
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i]; r.life -= dt;
        if (r.life <= 0) { this.rings[i] = this.rings[this.rings.length - 1]; this.rings.pop(); }
      }
    }

    /* ------------------------------ 结算 ------------------------------ */
    totalEmbers() {
      if (this.kills === 0 && this.bossesDefeated === 0 && this.wave <= 1) return 0;
      const base = this.wave * 10 + this.bossesDefeated * 40 + Math.floor(this.kills / 8) + this.level * 3 + this.bonusEmbers + (this.runWon ? 80 : 0);
      const mult = (this.stats.emberMult || 1) * (this.eclipseMult || 1);
      return Math.max(6, Math.floor(base * mult));
    }
    emberBreakdown() {
      const baseWave = this.wave * 10, baseBoss = this.bossesDefeated * 40, baseKill = Math.floor(this.kills / 8), baseLevel = this.level * 3, baseWin = this.runWon ? 80 : 0;
      return { wave: baseWave, boss: baseBoss, kills: baseKill, level: baseLevel, bonus: this.bonusEmbers, win: baseWin, mult: (this.stats.emberMult || 1) * (this.eclipseMult || 1), total: this.totalEmbers() };
    }
    getSummary() {
      return {
        won: !!this.runWon, endless: !!this.endless, wave: this.wave, level: this.level, kills: this.kills,
        bosses: this.bossesDefeated, eliteKills: this.eliteKills || 0, time: this.time,
        coreId: this.coreId, totalEmbers: this.totalEmbers(), breakdown: this.emberBreakdown(),
        owned: Object.assign({}, this.owned)
      };
    }
    /* 结算只返回增量；主程序负责把 delta 加到钱包（幂等：重复调用不会重复发） */
    settle() {
      const total = this.totalEmbers();
      const already = this.claimedEmbers || 0;
      const delta = Math.max(0, total - already);
      this.claimedEmbers = Math.max(already, total);
      return { total, delta, claimed: this.claimedEmbers };
    }
    abandon() {
      if (this.state === 'playing' || this.state === 'draft' || this.state === 'paused') {
        this.state = 'gameover';
        return this.settle();
      }
      return this.settle();
    }
    continueEndless() {
      if (this.state !== 'gameover' || !this.runWon || this.endless) return false;
      this.endless = true;
      this.wave = D.WAVES.total + 1;
      this.state = 'playing';
      this.player.x = clamp(this.player.x, -ARENA_R + 200, ARENA_R - 200);
      this.player.y = clamp(this.player.y, -ARENA_R + 200, ARENA_R - 200);
      this.hp = Math.min(this.derived.maxHp, Math.max(this.hp, this.derived.maxHp * 0.5));
      this.shield = this.derived.shieldMax;
      this.invuln = 1.5; this.eBullets.length = 0;
      this.enemies = []; this.boss = null;
      this.beginWave();
      this.emit('waveStart', { wave: this.wave, isBoss: false, endless: true });
      return true;
    }

    /* ------------------------------ QA / 测试钩子（不影响正常玩法） ------------------------------ */
    debugGrant(id) {
      const mod = D.MODULE_MAP[id]; if (!mod) return false;
      this.owned[id] = Math.min(mod.maxLevel, (this.owned[id] || 0) + 1);
      if (this.acquiredOrder.indexOf(id) < 0) this.acquiredOrder.push(id);
      this.recomputeStats(false); return true;
    }
    debugXp(amount) { this.addXp(amount); }
    debugSpawnBoss(bossNumber) { this.clearMinionsForBoss(); this.bossNumber = bossNumber || 1; this.spawnBoss(this.bossNumber); }
    debugKillAll() { this.enemies.slice().forEach((e) => { if (!e.isBoss && !e.dead) this.killEnemy(e, { cause: 'debug' }); }); }
  }

  EA.Game = Game;
  EA.Util = { xpForLevel: xpForLevel, mulberry32: mulberry32, ARENA_R: ARENA_R, clamp: clamp, TAU: TAU, PENTA: PENTA, RPG: RPG };
})(typeof window !== 'undefined' ? window : globalThis);

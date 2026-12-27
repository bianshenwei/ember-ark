/* 余烬方舟 Ember Ark — 数据定义（核心 / 回路 / 熔炉 / 星蚀 / 敌人）
 * 经典脚本，挂载到全局 EA.Data；所有平衡数值集中在此，方便后续调参。 */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};

  const VERSION = '0.1.0';
  const SAVE_KEY = 'emberark_save_v1';

  const PALETTE = {
    bg0: '#060812', bg1: '#0b1024', panel: 'rgba(13,19,38,.86)', line: 'rgba(150,180,255,.16)',
    text: '#eef4ff', muted: '#8ea3c4', gold: '#ffd166', ember: '#ff9b4a', cyan: '#4de8e0',
    violet: '#b388ff', danger: '#ff5d73', green: '#7dffb2', blue: '#5aa9ff'
  };

  /* ============================== 核心（职业） ============================== */
  const CORES = {
    pulse: {
      id: 'pulse', name: '脉冲核', en: 'PULSAR', tag: '均衡 · 远程', color: '#4de8e0', shape: 'diamond',
      desc: '攻守均衡的远征标准核心。击杀敌人累积「星能」，蓄满后释放大范围新星脉冲。',
      hp: 100, speed: 300, shield: 0, shieldRegen: 0,
      shootInterval: 0.23, damage: 14, projectileCount: 1, projectileSpeed: 760, projectileRadius: 4.5,
      critChance: 0.05, critMult: 1.6, explosion: 0, explosionDmg: 0,
      drones: 0, droneDamage: 0, droneInterval: 0.75,
      skill: 'nova', skillName: '新星脉冲', skillDesc: '击杀充能（每杀 +5）。满 100 后按 E 释放半径 300 的新星，伤害 = 90 + 5×等级，清除范围内敌弹并获得 1 秒无敌。',
      skillColor: '#4de8e0'
    },
    bulwark: {
      id: 'bulwark', name: '壁垒核', en: 'BASTION', tag: '重装 · 反击', color: '#5aa9ff', shape: 'hex',
      desc: '以护盾为生命的重装核心。护盾先于生命承伤，脱战后自动回充；将护盾转化为冲击波反制敌群。',
      hp: 150, speed: 272, shield: 70, shieldRegen: 11,
      shootInterval: 0.62, damage: 30, projectileCount: 1, projectileSpeed: 580, projectileRadius: 8,
      critChance: 0.05, critMult: 1.6, explosion: 42, explosionDmg: 0.45,
      drones: 0, droneDamage: 0, droneInterval: 0.75,
      skill: 'quakearmor', skillName: '震盾', skillDesc: '消耗至少 20 点护盾：释放半径 190 的冲击波，伤害 = 25 + 2.2×消耗护盾，击退并清除范围内敌弹。冷却 3 秒。',
      skillColor: '#5aa9ff'
    },
    swarm: {
      id: 'swarm', name: '蜂群核', en: 'HIVE', tag: '召唤 · 机动', color: '#b388ff', shape: 'triangle',
      desc: '脆弱但灵巧的指挥核心。两架伴飞无人机自动追踪射击；核心技让机群短时间过载。',
      hp: 94, speed: 322, shield: 0, shieldRegen: 0,
      shootInterval: 0.30, damage: 11, projectileCount: 1, projectileSpeed: 730, projectileRadius: 4,
      critChance: 0.05, critMult: 1.6, explosion: 0, explosionDmg: 0,
      drones: 2, droneDamage: 10, droneInterval: 0.68,
      skill: 'hiveOverdrive', skillName: '蜂群过载', skillDesc: '6 秒内临时 +2 架无人机，无人机射速 ×1.8。冷却 14 秒。',
      skillColor: '#b388ff'
    }
  };

  /* ============================== 流派 ============================== */
  const SCHOOLS = {
    barrage: { id: 'barrage', name: '弹幕', color: '#4de8e0', desc: '更多弹丸、更快射速、连杀越打越快' },
    blast: { id: 'blast', name: '爆裂', color: '#ff9642', desc: '爆炸、点燃与连锁殉爆' },
    aegis: { id: 'aegis', name: '护壁', color: '#5aa9ff', desc: '护盾、反击与防御转输出' },
    swarm: { id: 'swarm', name: '蜂群', color: '#b388ff', desc: '环绕无人机与编队增益' },
    drift: { id: 'drift', name: '跃迁', color: '#7dffb2', desc: '移速、冲刺与动量' },
    utility: { id: 'utility', name: '通用', color: '#a9b8c8', desc: '稳定基础属性与资源经济' },
    risk: { id: 'risk', name: '禁忌', color: '#ff5d73', desc: '以代价换取超额力量' },
    resonance: { id: 'resonance', name: '共鸣', color: '#ffc247', desc: '满足配方后才出现的规则改写' }
  };

  const RARITY = {
    common: { name: '普通', color: '#a9b8c8' },
    rare: { name: '稀有', color: '#4de8e0' },
    epic: { name: '史诗', color: '#b388ff' },
    legend: { name: '传说', color: '#ffd166' },
    risk: { name: '禁忌', color: '#ff5d73' },
    super: { name: '共鸣', color: '#ffc247' }
  };

  /* fx(level) 返回属性增量；mult 为乘区(默认1)，add 为加区(默认0)，flags 为规则标记。
   * 所有乘区集中由引擎 recomputeStats() 处理，来源可追溯到每个回路。 */
  function m(v) { return { mult: v }; }
  function a(v) { return { add: v }; }

  const MODULES = [
    /* ---------------- 弹幕 BARRAGE ---------------- */
    {
      id: 'volley', name: '分裂弹匣', school: 'barrage', tier: 1, rarity: 'rare', maxLevel: 2, icon: 'volley',
      short: '额外发射 1 枚子弹，但每枚伤害降低。',
      pros: ['弹丸 +1', '每级弹丸 +1'], cons: ['每级每发伤害 ×0.82', '散射 +7°'],
      fx: function (lv) { let o = { add: { projectileAdd: 0, spreadAdd: 0 }, mult: { damageMult: 1 } }; for (let i = 0; i < lv; i++) { o.add.projectileAdd += 1; o.add.spreadAdd += 7; o.mult.damageMult *= 0.82; } return o; }
    },
    {
      id: 'focusFire', name: '聚焦火力', school: 'barrage', tier: 2, rarity: 'epic', maxLevel: 1, req: ['volley'], icon: 'focus',
      short: '收束弹道，伤害与暴击率提高。',
      pros: ['伤害 ×1.22', '暴击率 +5%', '散射 -4°'], cons: [],
      fx: function () { return { mult: { damageMult: 1.22 }, add: { critChanceAdd: 0.05, spreadAdd: -4 } }; }
    },
    {
      id: 'rapidFire', name: '高频击发', school: 'barrage', tier: 2, rarity: 'rare', maxLevel: 1, req: ['volley'], icon: 'rapid',
      short: '以更快的节奏倾泻弹幕。',
      pros: ['射速 ×1.22', '弹速 ×1.10'], cons: [],
      fx: function () { return { mult: { fireRateMult: 1.22, projectileSpeedMult: 1.10 } }; }
    },
    {
      id: 'barrageStorm', name: '弹幕风暴', school: 'barrage', tier: 3, rarity: 'legend', maxLevel: 1, reqAll: ['volley'], reqAny: ['focusFire', 'rapidFire'], icon: 'storm',
      short: '每次击杀叠 1 层弹幕，越杀越快。',
      pros: ['弹幕最多 10 层', '每层射速 +4%，持续 4 秒'], cons: [],
      fx: function () { return { flags: { barrageStorm: true } }; }
    },
    /* ---------------- 爆裂 BLAST ---------------- */
    {
      id: 'explosive', name: '爆裂弹头', school: 'blast', tier: 1, rarity: 'rare', maxLevel: 2, icon: 'explosive',
      short: '子弹命中时爆炸，对周围敌人造成范围伤害。',
      pros: ['爆炸半径 +30 / 级', '爆炸伤害 +40% 武器伤害 / 级'], cons: [],
      fx: function (lv) { return { add: { explodeRadiusAdd: 30 * lv, explodeDmgMult: 0.40 * lv } }; }
    },
    {
      id: 'incendiary', name: '高温引燃', school: 'blast', tier: 2, rarity: 'epic', maxLevel: 2, req: ['explosive'], icon: 'burn',
      short: '命中点燃敌人，造成持续灼烧。',
      pros: ['点燃伤害 6/秒 / 级', '持续 3 秒，重复命中刷新'], cons: [],
      fx: function (lv) { return { add: { burnDpsAdd: 6 * lv } }; }
    },
    {
      id: 'heavyPayload', name: '重型载荷', school: 'blast', tier: 2, rarity: 'rare', maxLevel: 1, req: ['explosive'], icon: 'heavy',
      short: '更大更重的弹头，换来更慢的弹速。',
      pros: ['弹体 ×1.35', '爆炸半径 ×1.25', '伤害 ×1.15'], cons: ['弹速 ×0.88'],
      fx: function () { return { mult: { projectileSizeMult: 1.35, explodeRadiusMult: 1.25, damageMult: 1.15, projectileSpeedMult: 0.88 } }; }
    },
    {
      id: 'chainRupture', name: '连锁爆裂', school: 'blast', tier: 3, rarity: 'legend', maxLevel: 1, reqAll: ['explosive'], reqAny: ['incendiary', 'heavyPayload'], icon: 'chain',
      short: '被爆炸击杀的敌人会再次爆炸。',
      pros: ['再次爆炸半径 70%、伤害 60%', '最多连锁 3 层'], cons: [],
      fx: function () { return { flags: { explodeChain: true } }; }
    },
    /* ---------------- 护壁 AEGIS ---------------- */
    {
      id: 'shieldCore', name: '护盾发生器', school: 'aegis', tier: 1, rarity: 'rare', maxLevel: 2, icon: 'shield',
      short: '获得可再生的护盾，替你先承受伤害。',
      pros: ['最大护盾 +25 / 级', '护盾回复 +4/秒 / 级', '脱战 2.6 秒后开始回充'], cons: [],
      fx: function (lv) { return { add: { shieldMaxAdd: 25 * lv, shieldRegenAdd: 4 * lv } }; }
    },
    {
      id: 'retaliate', name: '反震力场', school: 'aegis', tier: 2, rarity: 'epic', maxLevel: 1, req: ['shieldCore'], icon: 'retaliate',
      short: '护盾被击破时释放反击新星。',
      pros: ['半径 190', '伤害 = 30 + 2×最大护盾', '击退敌人并清除范围内敌弹'], cons: [],
      fx: function () { return { flags: { shieldNova: true } }; }
    },
    {
      id: 'flashShield', name: '快速充能', school: 'aegis', tier: 2, rarity: 'rare', maxLevel: 1, req: ['shieldCore'], icon: 'flash',
      short: '护盾更快脱离冷却并回充。',
      pros: ['恢复延迟 ×0.65', '回复速度 ×1.30'], cons: [],
      fx: function () { return { mult: { shieldDelayMult: 0.65, shieldRegenMult: 1.30 } }; }
    },
    {
      id: 'eternalAegis', name: '永续护壁', school: 'aegis', tier: 3, rarity: 'legend', maxLevel: 1, reqAll: ['shieldCore'], reqAny: ['retaliate', 'flashShield'], icon: 'eternal',
      short: '护盾尚存时，攻防一体。',
      pros: ['护盾值大于 0 时：伤害 ×1.25', '护盾值大于 0 时：射速 ×1.15'], cons: [],
      fx: function () { return { flags: { eternalAegis: true } }; }
    },
    /* ---------------- 蜂群 SWARM ---------------- */
    {
      id: 'droneBay', name: '伴飞无人机', school: 'swarm', tier: 1, rarity: 'rare', maxLevel: 2, icon: 'drone',
      short: '获得环绕你的自动攻击无人机。',
      pros: ['每级 +1 架无人机', '每 0.75 秒自动追踪射击'], cons: [],
      fx: function (lv) { return { add: { droneAdd: lv } }; }
    },
    {
      id: 'assaultFormation', name: '突击编队', school: 'swarm', tier: 2, rarity: 'epic', maxLevel: 1, req: ['droneBay'], icon: 'assault',
      short: '把无人机调成高输出模式。',
      pros: ['无人机伤害 ×1.45', '无人机射速 ×1.15'], cons: [],
      fx: function () { return { mult: { droneDamageMult: 1.45, droneRateMult: 1.15 } }; }
    },
    {
      id: 'guardFormation', name: '护卫编队', school: 'swarm', tier: 2, rarity: 'rare', maxLevel: 1, req: ['droneBay'], icon: 'guard',
      short: '每架无人机替你分担伤害。',
      pros: ['每架无人机使受到伤害 -6%', '最多 -30%'], cons: [],
      fx: function () { return { flags: { guardDrones: true } }; }
    },
    {
      id: 'hiveQueen', name: '蜂群女皇', school: 'swarm', tier: 3, rarity: 'legend', maxLevel: 1, reqAll: ['droneBay'], reqAny: ['assaultFormation', 'guardFormation'], icon: 'queen',
      short: '扩张机群，并让无人机弹丸穿透敌人。',
      pros: ['额外 +2 架无人机', '无人机弹丸穿透 +2'], cons: [],
      fx: function () { return { add: { droneAdd: 2, dronePierceAdd: 2 } }; }
    },
    /* ---------------- 跃迁 DRIFT ---------------- */
    {
      id: 'thrusters', name: '矢量推进', school: 'drift', tier: 1, rarity: 'rare', maxLevel: 2, icon: 'thrusters',
      short: '更快的移动与更短的冲刺冷却。',
      pros: ['移速 ×1.12 / 级', '冲刺冷却 ×0.88 / 级'], cons: [],
      fx: function (lv) { let o = { mult: { moveSpeedMult: 1, dashCooldownMult: 1 } }; for (let i = 0; i < lv; i++) { o.mult.moveSpeedMult *= 1.12; o.mult.dashCooldownMult *= 0.88; } return o; }
    },
    {
      id: 'emberWake', name: '灼热尾迹', school: 'drift', tier: 2, rarity: 'epic', maxLevel: 1, req: ['thrusters'], icon: 'wake',
      short: '冲刺本身变成武器，灼烧沿途敌人。',
      pros: ['冲刺撞击伤害 +28', '被撞敌人点燃（8/秒，持续 2.5 秒）'], cons: [],
      fx: function () { return { add: { dashDamageAdd: 28 }, flags: { dashIgnite: true } }; }
    },
    {
      id: 'phaseShift', name: '相位折跃', school: 'drift', tier: 2, rarity: 'rare', maxLevel: 1, req: ['thrusters'], icon: 'phase',
      short: '冲刺更长、无敌更久、冷却更短。',
      pros: ['冲刺无敌 +0.20 秒', '冲刺距离 ×1.15', '冲刺冷却 ×0.82'], cons: [],
      fx: function () { return { mult: { dashCooldownMult: 0.82, dashDurationMult: 1.15 }, add: { dashInvulnAdd: 0.20 } }; }
    },
    {
      id: 'starGlide', name: '星轨滑行', school: 'drift', tier: 3, rarity: 'legend', maxLevel: 1, reqAll: ['thrusters'], reqAny: ['emberWake', 'phaseShift'], icon: 'momentum',
      short: '持续移动会叠加动量，越跑越强。',
      pros: ['移动每 0.18 秒叠 1 层动量（最多 20 层）', '每层伤害 +1.5%'], cons: ['受到伤害会失去 5 层动量'],
      fx: function () { return { flags: { momentum: true } }; }
    },
    /* ---------------- 通用 UTILITY ---------------- */
    {
      id: 'toughFrame', name: '坚韧框架', school: 'utility', tier: 0, rarity: 'common', maxLevel: 4, icon: 'frame',
      short: '加固船体结构，直接提高生命上限。',
      pros: ['最大生命 +25 / 级'], cons: [],
      fx: function (lv) { return { add: { maxHpAdd: 25 * lv } }; }
    },
    {
      id: 'targeting', name: '瞄准校准', school: 'utility', tier: 0, rarity: 'common', maxLevel: 4, icon: 'target',
      short: '校准火控，提高暴击率。',
      pros: ['暴击率 +6% / 级'], cons: [],
      fx: function (lv) { return { add: { critChanceAdd: 0.06 * lv } }; }
    },
    {
      id: 'magnet', name: '掠夺磁场', school: 'utility', tier: 0, rarity: 'common', maxLevel: 3, icon: 'magnet',
      short: '扩大光尘与修复晶的拾取范围。',
      pros: ['拾取范围 ×1.20 / 级'], cons: [],
      fx: function (lv) { return { mult: { pickupRadiusMult: Math.pow(1.20, lv) } }; }
    },
    {
      id: 'xpBoost', name: '星尘萃取', school: 'utility', tier: 0, rarity: 'common', maxLevel: 3, icon: 'xp',
      short: '从光尘中提取更多经验。',
      pros: ['经验获取 ×1.12 / 级'], cons: [],
      fx: function (lv) { return { mult: { xpMult: Math.pow(1.12, lv) } }; }
    },
    {
      id: 'damageCore', name: '高能聚焦', school: 'utility', tier: 0, rarity: 'rare', maxLevel: 4, icon: 'power',
      short: '稳定提升所有来源的伤害。',
      pros: ['伤害 ×1.10 / 级'], cons: [],
      fx: function (lv) { return { mult: { damageMult: Math.pow(1.10, lv) } }; }
    },
    {
      id: 'coolant', name: '冷却回路', school: 'utility', tier: 0, rarity: 'rare', maxLevel: 4, icon: 'coolant',
      short: '提升主武器与无人机的攻击频率。',
      pros: ['射速 ×1.08 / 级'], cons: [],
      fx: function (lv) { return { mult: { fireRateMult: Math.pow(1.08, lv) } }; }
    },
    {
      id: 'patience', name: '守拙', school: 'utility', tier: 0, rarity: 'epic', maxLevel: 1, icon: 'patience',
      short: '把未使用的重掷机会转化为力量。',
      pros: ['每有 1 次未使用的重掷：伤害 +8%', '每有 1 次未使用的重掷：移速 +4%'], cons: [],
      fx: function () { return { flags: { patience: true } }; }
    },
    /* ---------------- 禁忌 RISK ---------------- */
    {
      id: 'overburn', name: '熔核引擎', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'overburn', risk: true, minWave: 2,
      short: '让核心持续燃烧，以生命换取火力。',
      pros: ['伤害 ×1.45', '射速 ×1.25'], cons: ['每秒损失 1.5 生命（无视护盾，不会致死）'],
      fx: function () { return { mult: { damageMult: 1.45, fireRateMult: 1.25 }, add: { selfDamagePerSec: 1.5 } }; }
    },
    {
      id: 'glassCannon', name: '玻璃星核', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'glass', risk: true, minWave: 2,
      short: '把自己变得脆弱，换取极致的输出。',
      pros: ['伤害 ×1.50', '暴击率 +15%'], cons: ['最大生命 ×0.6'], fx: function () { return { mult: { damageMult: 1.50, maxHpMult: 0.6 }, add: { critChanceAdd: 0.15 } }; }
    },
    {
      id: 'greedyGravity', name: '贪婪引力', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'greed', risk: true, minWave: 2,
      short: '吸引更多战利品，也吸引更危险的敌人。',
      pros: ['拾取范围 ×1.6', '余烬获取 ×1.3'], cons: ['敌人移速 ×1.18'], fx: function () { return { mult: { pickupRadiusMult: 1.6, emberMult: 1.3, enemySpeedMult: 1.18 } }; }
    },
    {
      id: 'ascetic', name: '苦行契约', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'ascetic', risk: true, minWave: 2,
      short: '放弃一切治疗，只留下纯粹的毁灭。',
      pros: ['伤害 ×1.40', '射速 ×1.20'], cons: ['无法通过任何方式恢复生命（复活除外）'], fx: function () { return { mult: { damageMult: 1.40, fireRateMult: 1.20, healMult: 0 } }; }
    },
    {
      id: 'berserker', name: '狂战回路', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'berserk', risk: true, minWave: 2,
      short: '失去的每一滴血都会化为怒火。',
      pros: ['已损失生命每 1% 使伤害 +0.8%（最高 +80%）'], cons: ['最大护盾变为 0（护盾类效果失效）'], fx: function () { return { flags: { berserker: true, noShield: true } }; }
    },
    {
      id: 'shortStar', name: '短命星火', school: 'risk', tier: 0, rarity: 'risk', maxLevel: 1, icon: 'shortstar', risk: true, minWave: 2,
      short: '燃烧得更快，也熄灭得更早。',
      pros: ['伤害 ×1.25', '射速 ×1.30'], cons: ['最大生命 ×0.75'], fx: function () { return { mult: { damageMult: 1.25, fireRateMult: 1.30, maxHpMult: 0.75 } }; }
    },
    /* ---------------- 共鸣 SUPER（配方触发） ---------------- */
    {
      id: 'annihilationRing', name: '湮灭星环', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'ring', risk: true,
      recipe: ['volley', 'explosive'], short: '弹丸与爆炸融为一体，化作毁灭星环。',
      pros: ['爆炸半径 ×1.6', '爆炸伤害 +120% 武器伤害', '与分裂弹匣、爆裂弹头产生共鸣'], cons: ['射速 ×0.85'],
      fx: function () { return { mult: { explodeRadiusMult: 1.6, fireRateMult: 0.85 }, add: { explodeDmgMult: 1.2 }, flags: { super: 'annihilationRing' } }; }
    },
    {
      id: 'stellarCollapse', name: '恒星坍缩', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'collapse',
      recipe: ['incendiary', 'explosive'], short: '被点燃的敌人倒下时，会坍缩成一颗新星。',
      pros: ['被点燃的敌人死亡时引发新星', '半径 = 100 + 当前爆炸半径', '伤害 = 160% 武器伤害'], cons: [],
      fx: function () { return { flags: { burnDeathNova: true, super: 'stellarCollapse' } }; }
    },
    {
      id: 'perpetualAegis', name: '永动壁垒', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'loop',
      recipe: ['retaliate', 'flashShield'], short: '破盾不再只是防御，而是循环不绝的进攻。',
      pros: ['破盾新星伤害 ×2', '护盾回复速度 ×1.6', '护盾恢复延迟 ×0.7'], cons: [],
      fx: function () { return { mult: { shieldNovaMult: 2, shieldRegenMult: 1.6, shieldDelayMult: 0.7 }, flags: { shieldNova: true, super: 'perpetualAegis' } }; }
    },
    {
      id: 'hiveOverlord', name: '蜂群之主', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'overlord',
      recipe: ['droneBay', 'assaultFormation'], short: '机群进化：更多、更快、每架一次射出两发。',
      pros: ['额外 +1 架无人机', '每架无人机一次发射 2 发弹丸', '无人机伤害 ×1.25、射速 ×1.30'], cons: [],
      fx: function () { return { add: { droneAdd: 1, droneVolleyAdd: 1 }, mult: { droneDamageMult: 1.25, droneRateMult: 1.30 }, flags: { super: 'hiveOverlord' } }; }
    },
    {
      id: 'hyperNova', name: '超新星尾迹', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'hyper',
      recipe: ['emberWake', 'phaseShift'], short: '冲刺不再只是位移，终点即是爆发点。',
      pros: ['冲刺结束时释放新星：半径 150', '伤害 = 180% 武器伤害', '冲刺冷却 ×0.75'], cons: [],
      fx: function () { return { mult: { dashCooldownMult: 0.75 }, flags: { dashEndNova: true, super: 'hyperNova' } }; }
    },
    {
      id: 'kaleidoscope', name: '万华镜', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'kaleido', risk: true,
      recipe: ['focusFire', 'rapidFire'], short: '聚能与高频合二为一，代价是脆弱的镜面。',
      pros: ['弹丸 +1', '伤害 ×1.25', '射速 ×1.15', '与聚焦火力、高频击发产生共鸣'], cons: ['最大生命 ×0.8'],
      fx: function () { return { add: { projectileAdd: 1 }, mult: { damageMult: 1.25, fireRateMult: 1.15, maxHpMult: 0.8 }, flags: { super: 'kaleidoscope' } }; }
    },
    {
      id: 'sacrificialSwarm', name: '殉爆蜂群', school: 'resonance', tier: 4, rarity: 'super', maxLevel: 1, icon: 'sacrifice',
      recipe: ['droneBay', 'explosive'], short: '无人机弹丸命中时殉爆，把火力铺满星野。',
      pros: ['无人机弹丸命中时爆炸（半径 50，伤害 50%）', '无人机伤害 ×1.20'], cons: [],
      fx: function () { return { mult: { droneDamageMult: 1.20 }, flags: { droneExplode: true, super: 'sacrificialSwarm' } }; }
    }
  ];

  const MODULE_MAP = {};
  MODULES.forEach(function (mod) { MODULE_MAP[mod.id] = mod; });

  /* ============================== 熔炉（局外成长） ============================== */
  const META = [
    { id: 'hull', name: '星核装甲', category: '生存', color: '#7dffb2', maxLevel: 5, costs: [30, 55, 90, 140, 210], desc: '最大生命 +7% / 级' },
    { id: 'calibration', name: '星火校准', category: '输出', color: '#ff9642', maxLevel: 5, costs: [35, 65, 105, 160, 240], desc: '所有伤害 +7% / 级' },
    { id: 'coil', name: '超频线圈', category: '输出', color: '#ffd166', maxLevel: 5, costs: [35, 65, 105, 160, 240], desc: '射速 +6% / 级' },
    { id: 'gravity', name: '引力磁场', category: '功能', color: '#4de8e0', maxLevel: 5, costs: [25, 50, 80, 125, 180], desc: '拾取范围 +15%、经验 +8% / 级' },
    { id: 'nozzle', name: '矢量喷口', category: '机动', color: '#7dffb2', maxLevel: 5, costs: [30, 55, 90, 140, 210], desc: '移速 +5%、冲刺冷却 -8% / 级' },
    { id: 'ember', name: '余烬共鸣', category: '收益', color: '#ff9b4a', maxLevel: 5, costs: [40, 75, 120, 180, 260], desc: '余烬获取 +10% / 级' },
    { id: 'draft', name: '扩容星盘', category: '体验', color: '#b388ff', maxLevel: 2, costs: [150, 350], desc: '升级时多 1 张回路候选（3→5 张）' },
    { id: 'reroll', name: '重掷核心', category: '体验', color: '#5aa9ff', maxLevel: 2, costs: [100, 240], desc: '每局初始重掷次数 +1' },
    { id: 'revive', name: '不灭火种', category: '体验', color: '#ffd166', maxLevel: 1, costs: [450], desc: '每局第一次致命伤害时以 50% 生命复活并清场' }
  ];
  const META_MAP = {};
  META.forEach(function (mi) { META_MAP[mi.id] = mi; });

  /* ============================== 星蚀（规则型难度） ============================== */
  const ECLIPSES = [
    { id: 'crowd', name: '群星蜂拥', desc: '敌潮生成速度 +30%', bonus: 0.20, color: '#4de8e0' },
    { id: 'redshift', name: '红移风暴', desc: '敌人移速 +15%，造成伤害 +10%', bonus: 0.25, color: '#ff5d73' },
    { id: 'giants', name: '巨像纪元', desc: '精英与首领生命 +35%', bonus: 0.30, color: '#ff9642' },
    { id: 'barren', name: '贫瘠星域', desc: '拾取范围 -30%，受到的治疗 -30%', bonus: 0.20, color: '#b388ff' },
    { id: 'longnight', name: '长夜', desc: '每波持续时间 +25%，敌人更多', bonus: 0.30, color: '#5aa9ff' }
  ];
  const ECLIPSE_MAP = {};
  ECLIPSES.forEach(function (e) { ECLIPSE_MAP[e.id] = e; });

  /* ============================== 敌人 ============================== */
  const ENEMIES = {
    mote: { id: 'mote', name: '游尘', hp: 14, speed: 86, radius: 11, damage: 7, xp: 3, shape: 'triangle', color: '#7de3ff', ai: 'chase' },
    dart: { id: 'dart', name: '疾锋', hp: 9, speed: 168, radius: 8, damage: 9, xp: 3, shape: 'diamond', color: '#ff8fa3', ai: 'dart' },
    lancer: { id: 'lancer', name: '棱眼', hp: 22, speed: 66, radius: 13, damage: 7, xp: 6, shape: 'hex', color: '#ffb86b', ai: 'ranged' },
    brute: { id: 'brute', name: '重壳', hp: 76, speed: 50, radius: 21, damage: 14, xp: 10, shape: 'square', color: '#9a8cff', ai: 'chase' },
    splitter: { id: 'splitter', name: '裂核', hp: 34, speed: 82, radius: 15, damage: 9, xp: 7, shape: 'circle', color: '#ff7ad9', ai: 'splitter' },
    mite: { id: 'mite', name: '碎屑', hp: 6, speed: 155, radius: 6, damage: 4, xp: 1, shape: 'triangle', color: '#ffe38a', ai: 'chase' }
  };

  const BOSSES = {
    warden: {
      id: 'warden', name: '蚀环守卫', title: '第一星环', hp: 2800, speed: 54, radius: 46, damage: 18, xp: 180, color: '#ffb24d', shape: 'ring',
      desc: '缓慢逼近的环形巨构，周期性释放环弹并在残血时召唤游尘。',
      phases: [0.66, 0.33]
    },
    prism: {
      id: 'prism', name: '棱面暴君', title: '折光之主', hp: 9200, speed: 72, radius: 44, damage: 20, xp: 300, color: '#ff6b9a', shape: 'star',
      desc: '高速旋射与瞄准齐射交替，越残血越快。',
      phases: [0.66, 0.33]
    },
    abyss: {
      id: 'abyss', name: '吞星者', title: '终焉', hp: 25000, speed: 60, radius: 58, damage: 24, xp: 600, color: '#c08bff', shape: 'vortex',
      desc: '终焉之兽：环弹、双螺旋、追踪齐射与召唤阵列轮番上阵。',
      phases: [0.75, 0.5, 0.25]
    }
  };
  const BOSS_ORDER = ['warden', 'prism', 'abyss'];

  /* ============================== 波次与全局 ============================== */
  const WAVES = {
    total: 12,
    bossEvery: 4,
    baseDuration: 24,
    durationPerWave: 0.8,
    maxDuration: 38,
    minDuration: 14,
    baseQuota: 14,
    quotaPerWave: 6.5
  };

  /* 帮助文本 / 术语表 */
  const GLOSSARY = [
    { term: '核心', desc: '你的机体，决定初始属性、主武器与核心技（E）。三枚核心对应三种资源循环。' },
    { term: '回路', desc: '升级时三选一的构筑单位。分为弹幕、爆裂、护壁、蜂群、跃迁五个流派，以及通用、禁忌、共鸣。' },
    { term: '品阶', desc: '树状回路：一阶根节点 → 二阶两个分支（二选一）→ 三阶终阶（需根节点与任一分支）。买根不会自动送分支。' },
    { term: '共鸣', desc: '同时拥有指定两个回路时，金色「共鸣回路」才会进入抽卡池。它们改写规则，通常带红字代价或强力组合。' },
    { term: '红字', desc: '「代价 / 风险」提示，不等于纯负面：例如狂战回路失去护盾，但能把失血转成伤害。' },
    { term: '重掷', desc: '每次升级可消耗 1 次重掷机会刷新全部候选；每局初始次数 = 1 + 熔炉重掷核心等级。' },
    { term: '余烬', desc: '局外货币。战斗中的实时预估 = 当前波次 + 首领 + 击杀 + 等级；结算时入账，可交给熔炉永久强化。' },
    { term: '星蚀', desc: '规则型难度：只改一条规则并提高余烬倍率，可在熔炉界面自由勾选。' },
    { term: '光尘', desc: '击杀敌人掉落的经验结晶。靠近会自动吸附，拾取范围由「掠夺磁场」与熔炉「引力磁场」决定。' },
    { term: '脉冲 / 伤害来源', desc: '伤害数字金色为暴击；红字代价只写在卡面，不做隐藏扣血。' }
  ];

  const HELP = {
    controls: [
      ['WASD / 方向键', '移动'],
      ['自动', '自动瞄准并射击最近的敌人'],
      ['Space / 鼠标右键', '冲刺（短暂无敌，可穿过敌弹）'],
      ['E', '释放核心技（脉冲核需充能；壁垒核消耗护盾；蜂群核有冷却）'],
      ['1 ~ 5 / 点击', '升级时选择回路'],
      ['R', '升级时重掷候选'],
      ['Esc / P', '暂停'],
      ['M', '音效开关']
    ],
    loop: '走位 → 自动射击清剿 → 拾取光尘升级 → 选回路变强 → 每 4 波首领战 → 12 波终局后可继续无尽。死亡或通关后余烬入账，回熔炉永久强化再来一局。'
  };

  EA.Data = {
    VERSION: VERSION, SAVE_KEY: SAVE_KEY, PALETTE: PALETTE,
    CORES: CORES, SCHOOLS: SCHOOLS, RARITY: RARITY, MODULES: MODULES, MODULE_MAP: MODULE_MAP,
    META: META, META_MAP: META_MAP, ECLIPSES: ECLIPSES, ECLIPSE_MAP: ECLIPSE_MAP,
    ENEMIES: ENEMIES, BOSSES: BOSSES, BOSS_ORDER: BOSS_ORDER, WAVES: WAVES,
    GLOSSARY: GLOSSARY, HELP: HELP
  };
})(typeof window !== 'undefined' ? window : globalThis);

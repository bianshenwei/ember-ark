/*
 * 余烬方舟 Ember Ark v0.1 — audio.js
 * 零素材、纯 Web Audio API 的程序化音效 + 动态配乐模块（经典脚本，无依赖）。
 * 总线：source → gain → [BiquadFilter] → [StereoPanner] → sfxGain/musicGain → Compressor → masterGain → destination
 */
(function (global) {
  'use strict';
  const EA = (global.EA = global.EA || {});
  const MAX_VOICES = 28;          // 同时发声上限（含配乐），超出时丢弃新音效
  const LOOKAHEAD = 0.1;          // 配乐前瞻（秒）
  const TICK_MS = 25;             // 调度器间隔（毫秒）
  const EPS = 0.0001;             // 指数衰减终点，绝不 ramp 到 0
  const MASTER = 0.5;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const rnd = (a, b) => a + Math.random() * (b - a);
  // ───────────────────────── 配乐素材：D 小调进行 Dm–Bb–F–C ─────────────────────────
  const CHORDS = [
    { root: 73.42, tones: [146.83, 174.61, 220.00] },   // Dm
    { root: 58.27, tones: [116.54, 146.83, 174.61] },   // Bb
    { root: 87.31, tones: [174.61, 220.00, 261.63] },   // F
    { root: 65.41, tones: [130.81, 164.81, 196.00] }    // C
  ];
  const ARP_SEQ = [0, 1, 2, 1, 0, 2, 1, 2];
  // 每个模式的声部/节奏/音色配置。bpm 以 16 分音符为一格（每小节 16 格）。
  const MODES = {
    title: {
      bpm: 76, level: 0.12, prog: [0, 1, 2, 3],
      pad: { gain: 0.10, atk: 0.8, lpf: 850, wave: 'triangle' },
      bass: { steps: [0, 10], gain: 0.20, dur: 1.5, wave: 'triangle' },
      arp: { gain: 0.07, dur: 0.6, wave: 'triangle', oddOnly: true, steps: [4, 8, 12, 14] },
      hat: null, rim: null, kick: null
    },
    hub: {
      bpm: 82, level: 0.13, prog: [0, 1, 2, 3],
      pad: { gain: 0.10, atk: 0.7, lpf: 950, wave: 'triangle' },
      bass: { steps: [0, 8, 12], gain: 0.19, dur: 1.0, wave: 'triangle' },
      arp: { gain: 0.075, dur: 0.5, wave: 'triangle', oddOnly: true, steps: [2, 6, 10, 14] },
      hat: null, rim: null, kick: null
    },
    battle: {
      bpm: 100, level: 0.12, prog: [0, 1, 2, 3],
      pad: { gain: 0.08, atk: 0.35, lpf: 1200, wave: 'triangle' },
      bass: { steps: [0, 4, 8, 12], gain: 0.15, dur: 0.30, wave: 'sawtooth', lpf: 300, mult: { 12: 1.5 } },
      arp: { gain: 0.08, dur: 0.28, wave: 'triangle', steps: [0, 2, 4, 6, 8, 10, 12, 14] },
      hat: { steps: [2, 6, 10, 14], gain: 0.028 },
      rim: { steps: [4, 12], gain: 0.04 },
      kick: { steps: [0, 8], gain: 0.20 }
    },
    boss: {
      bpm: 124, level: 0.125, prog: [0, 0, 1, 3],
      pad: { gain: 0.075, atk: 0.22, lpf: 1000, wave: 'triangle' },
      bass: { steps: [0, 2, 4, 6, 8, 10, 12, 14], gain: 0.15, dur: 0.14, wave: 'sawtooth', lpf: 340, mult: { 4: 1.5, 10: 1.5, 12: 2, 14: 1.5 } },
      arp: { gain: 0.06, dur: 0.14, wave: 'triangle', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
      hat: { steps: [2, 6, 10, 14], gain: 0.034, soft: [0, 4, 8, 12], softGain: 0.018 },
      rim: { steps: [4, 12], gain: 0.045 },
      kick: { steps: [0, 4, 8, 12], gain: 0.19 }
    },
    victory: {
      bpm: 84, level: 0.14, prog: [0, 1, 2, 3], fanfare: true,
      pad: { gain: 0.095, atk: 0.5, lpf: 1400, wave: 'triangle' },
      bass: { steps: [0, 8], gain: 0.19, dur: 1.1, wave: 'triangle' },
      arp: { gain: 0.075, dur: 0.45, wave: 'triangle', steps: [2, 6, 10, 14] },
      hat: null, rim: null, kick: null
    },
    gameover: {
      bpm: 60, level: 0.12, prog: [0, 1, 3, 0], dark: true,
      pad: { gain: 0.12, atk: 1.4, lpf: 460, wave: 'sawtooth' },
      bass: { steps: [0], gain: 0.24, dur: 2.8, wave: 'triangle' },
      arp: { gain: 0.055, dur: 1.4, wave: 'triangle', steps: [0, 8] },
      hat: null, rim: null, kick: null
    }
  };
  // ───────────────────────── 音效表 ─────────────────────────
  // 每项：[冷却毫秒, 随机音高抖动, 合成函数(T=音调层, N=噪声层)]；T/N 已自动套用 pitch/gain/pan。
  const SFX = {
    shoot: { cd: 60, j: 0.05, f(T) {                                   // 普攻：柔和水晶 blip
      T({ wave: 'sine', freq: 1320, freqEnd: 1760, dur: 0.09, gain: 0.055, attack: 0.004, pan: 0.15 });
      T({ wave: 'triangle', freq: 880, freqEnd: 1320, dur: 0.07, gain: 0.035, attack: 0.004 });
      T({ wave: 'sine', freq: 2640, dur: 0.04, gain: 0.012, delay: 0.008 }); } },
    shootHeavy: { cd: 150, j: 0.04, f(T, N) {                           // 重炮：低频三角/方波 punch
      T({ wave: 'triangle', freq: 170, freqEnd: 48, dur: 0.24, gain: 0.13, attack: 0.004 });
      T({ wave: 'square', freq: 110, freqEnd: 42, dur: 0.16, gain: 0.04, attack: 0.004 });
      N({ dur: 0.16, gain: 0.045, filterType: 'lowpass', freq: 900, freqEnd: 180 }); } },
    droneShot: { cd: 55, j: 0.06, f(T) {                                // 无人机小激光
      T({ wave: 'square', freq: 1500, freqEnd: 900, dur: 0.05, gain: 0.018, attack: 0.003, pan: -0.2 });
      T({ wave: 'sine', freq: 2200, freqEnd: 1400, dur: 0.06, gain: 0.016, attack: 0.003 }); } },
    hit: { cd: 35, j: 0.06, f(T, N) {                                   // 命中 tick
      T({ wave: 'square', freq: 340, freqEnd: 180, dur: 0.035, gain: 0.03, attack: 0.002 });
      N({ dur: 0.025, gain: 0.02, filterType: 'highpass', freq: 2600 }); } },
    crit: { cd: 70, j: 0.05, f(T) {                                     // 暴击：更亮更高
      T({ wave: 'triangle', freq: 1200, freqEnd: 2200, dur: 0.1, gain: 0.05, attack: 0.003 });
      T({ wave: 'sine', freq: 3000, freqEnd: 3800, dur: 0.07, gain: 0.016, delay: 0.015 });
      T({ wave: 'square', freq: 700, dur: 0.04, gain: 0.02, attack: 0.002 }); } },
    kill: { cd: 70, j: 0.05, f(T, N) {                                  // 击杀 pop + 短下降
      T({ wave: 'sine', freq: 680, freqEnd: 180, dur: 0.18, gain: 0.09, attack: 0.003 });
      T({ wave: 'triangle', freq: 320, freqEnd: 90, dur: 0.12, gain: 0.045 });
      N({ dur: 0.1, gain: 0.04, filterType: 'lowpass', freq: 2200, freqEnd: 400 }); } },
    eliteKill: { cd: 140, j: 0.04, f(T, N) {                            // 精英击杀：更厚
      T({ wave: 'triangle', freq: 220, freqEnd: 55, dur: 0.38, gain: 0.12, attack: 0.005 });
      T({ wave: 'sine', freq: 110, freqEnd: 42, dur: 0.42, gain: 0.09 });
      N({ dur: 0.4, gain: 0.06, filterType: 'lowpass', freq: 1500, freqEnd: 120 });
      T({ wave: 'triangle', freq: 1300, freqEnd: 1800, dur: 0.14, gain: 0.02, delay: 0.05, pan: 0.3 }); } },
    explode: { cd: 120, j: 0.05, f(T, N) {                              // 爆炸
      N({ dur: 0.6, gain: 0.11, filterType: 'lowpass', freq: 1600, freqEnd: 80 });
      T({ wave: 'sine', freq: 95, freqEnd: 30, dur: 0.55, gain: 0.14, attack: 0.004 });
      T({ wave: 'square', freq: 70, freqEnd: 32, dur: 0.3, gain: 0.028 });
      N({ dur: 0.3, gain: 0.04, filterType: 'bandpass', freq: 500, freqEnd: 150, q: 0.8 }); } },
    burn: { cd: 90, j: 0.07, f(T, N) {                                  // 点燃轻嘶
      N({ dur: 0.24, gain: 0.03, filterType: 'bandpass', freq: 3200, freqEnd: 2500, q: 1.4, attack: 0.04 });
      T({ wave: 'sine', freq: 900, freqEnd: 1400, dur: 0.18, gain: 0.012, attack: 0.05, delay: 0.02 }); } },
    enemyShoot: { cd: 110, j: 0.05, f(T, N) {                           // 敌人发射：低沉危险
      T({ wave: 'triangle', freq: 240, freqEnd: 120, dur: 0.18, gain: 0.07, attack: 0.005 });
      T({ wave: 'square', freq: 150, freqEnd: 85, dur: 0.15, gain: 0.025, attack: 0.004 });
      N({ dur: 0.1, gain: 0.03, filterType: 'bandpass', freq: 600, freqEnd: 300, q: 1.5 }); } },
    pickup: { cd: 45, j: 0.06, f(T) {                                   // 经验拾取
      T({ wave: 'sine', freq: 1046, freqEnd: 1568, dur: 0.07, gain: 0.04, attack: 0.003 });
      T({ wave: 'triangle', freq: 1568, freqEnd: 2093, dur: 0.06, gain: 0.018, delay: 0.025 }); } },
    heal: { cd: 140, j: 0.04, f(T) {                                    // 上行两音疗愈
      T({ wave: 'sine', freq: 523.25, dur: 0.16, gain: 0.05, attack: 0.01 });
      T({ wave: 'sine', freq: 783.99, dur: 0.26, gain: 0.055, attack: 0.02, delay: 0.1 });
      T({ wave: 'triangle', freq: 1046.5, dur: 0.2, gain: 0.018, delay: 0.1 });
      T({ wave: 'sine', freq: 392, dur: 0.3, gain: 0.025, attack: 0.03 }); } },
    levelUp: { cd: 250, j: 0.03, f(T) {                                 // 三音上行琶音
      [587.33, 880, 1174.66].forEach((f, i) => {
        T({ wave: 'triangle', freq: f, dur: 0.22, gain: 0.05, delay: i * 0.085 });
        T({ wave: 'sine', freq: f / 2, dur: 0.22, gain: 0.03, delay: i * 0.085 });
      });
    } },
    cardHover: { cd: 40, j: 0.05, f(T) {                                // 极轻 UI tick
      T({ wave: 'sine', freq: 1250, freqEnd: 1350, dur: 0.03, gain: 0.014, attack: 0.002 });
      T({ wave: 'triangle', freq: 2100, dur: 0.02, gain: 0.006, delay: 0.005 }); } },
    cardSelect: { cd: 90, j: 0.04, f(T) {                               // 确认中音
      T({ wave: 'triangle', freq: 520, freqEnd: 660, dur: 0.1, gain: 0.055, attack: 0.004 });
      T({ wave: 'sine', freq: 784, dur: 0.14, gain: 0.03, delay: 0.035 });
      T({ wave: 'sine', freq: 1046, dur: 0.1, gain: 0.015, delay: 0.06 }); } },
    reroll: { cd: 120, j: 0.03, f(T, N) {                               // 洗牌抖动
      for (let i = 0; i < 5; i++) {
        const d = i * 0.035 + rnd(0, 0.01);
        N({ dur: 0.03, gain: 0.035, filterType: 'bandpass', freq: rnd(1800, 3300), q: 4, delay: d, pan: rnd(-0.4, 0.4) });
        T({ wave: 'triangle', freq: rnd(420, 720), dur: 0.04, gain: 0.025, delay: d, pan: rnd(-0.3, 0.3) });
      }
    } },
    skip: { cd: 110, j: 0.04, f(T, N) {                                 // 跳过：下行
      T({ wave: 'triangle', freq: 520, freqEnd: 300, dur: 0.14, gain: 0.05 });
      T({ wave: 'sine', freq: 390, freqEnd: 210, dur: 0.18, gain: 0.04, delay: 0.07 });
      N({ dur: 0.12, gain: 0.015, filterType: 'lowpass', freq: 900, freqEnd: 300 }); } },
    fusion: { cd: 400, j: 0.02, f(T, N) {                               // 金色和弦琶音（稀有奖励）
      [587.33, 880, 1174.66, 1479.98, 1760].forEach((f, i) => {
        T({ wave: 'triangle', freq: f, dur: 0.7, gain: 0.05, delay: i * 0.07, hold: 0.12, pan: (i - 2) * 0.18 });
        T({ wave: 'sine', freq: f, dur: 0.6, gain: 0.022, delay: i * 0.07 });
      });
      T({ wave: 'sine', freq: 293.66, dur: 1.1, gain: 0.04, hold: 0.4, attack: 0.03 });
      N({ dur: 0.6, gain: 0.014, filterType: 'highpass', freq: 6000, attack: 0.15, delay: 0.1 }); } },
    skillCast: { cd: 220, j: 0.03, f(T, N) {                            // 核心技：充能上扬
      T({ wave: 'triangle', freq: 180, freqEnd: 720, dur: 0.36, gain: 0.06, attack: 0.03 });
      T({ wave: 'sine', freq: 360, freqEnd: 1440, dur: 0.32, gain: 0.035, attack: 0.03, delay: 0.03 });
      N({ dur: 0.32, gain: 0.03, filterType: 'bandpass', freq: 600, freqEnd: 3200, q: 1.2, attack: 0.08 });
      T({ wave: 'sine', freq: 720, dur: 0.25, gain: 0.03, delay: 0.28, hold: 0.06 }); } },
    novaCast: { cd: 300, j: 0.03, f(T, N) {                             // 新星：扫频 + 噪声尾
      T({ wave: 'sine', freq: 200, freqEnd: 2400, dur: 0.42, gain: 0.05, attack: 0.02 });
      N({ dur: 0.6, gain: 0.05, filterType: 'bandpass', freq: 700, freqEnd: 6000, q: 0.9, attack: 0.05 });
      T({ wave: 'triangle', freq: 130, freqEnd: 34, dur: 0.55, gain: 0.09 });
      T({ wave: 'sine', freq: 1200, freqEnd: 2400, dur: 0.35, gain: 0.02, delay: 0.12 }); } },
    dash: { cd: 140, j: 0.05, f(T, N) {                                 // whoosh
      N({ dur: 0.24, gain: 0.07, filterType: 'bandpass', freq: 300, freqEnd: 2400, q: 1.4, attack: 0.05 });
      T({ wave: 'sine', freq: 180, freqEnd: 420, dur: 0.2, gain: 0.02, attack: 0.04 }); } },
    playerHit: { cd: 130, j: 0.04, f(T, N) {                            // 受击：低频重击 + 噪声
      T({ wave: 'sine', freq: 130, freqEnd: 42, dur: 0.3, gain: 0.14, attack: 0.003 });
      T({ wave: 'square', freq: 90, freqEnd: 48, dur: 0.17, gain: 0.035, attack: 0.003 });
      N({ dur: 0.24, gain: 0.07, filterType: 'lowpass', freq: 1500, freqEnd: 180 }); } },
    shieldHit: { cd: 70, j: 0.04, f(T, N) {                             // 护盾 ping
      T({ wave: 'square', freq: 1320, freqEnd: 1100, dur: 0.1, gain: 0.02, attack: 0.003 });
      T({ wave: 'sine', freq: 1760, freqEnd: 1640, dur: 0.2, gain: 0.028, attack: 0.004 });
      T({ wave: 'sine', freq: 2637, dur: 0.12, gain: 0.01, delay: 0.01 });
      N({ dur: 0.05, gain: 0.012, filterType: 'highpass', freq: 3500 }); } },
    shieldBreak: { cd: 220, j: 0.04, f(T, N) {                          // 玻璃碎 + 下降
      N({ dur: 0.32, gain: 0.055, filterType: 'highpass', freq: 3000, freqEnd: 1200 });
      T({ wave: 'triangle', freq: 1400, freqEnd: 300, dur: 0.34, gain: 0.045 });
      T({ wave: 'sine', freq: 320, freqEnd: 90, dur: 0.3, gain: 0.06, delay: 0.04 });
      for (let i = 0; i < 4; i++) {
        const d = rnd(0, 0.2);
        N({ dur: 0.025, gain: 0.03, filterType: 'bandpass', freq: rnd(2500, 5000), q: 6, delay: d, pan: rnd(-0.5, 0.5) });
        T({ wave: 'sine', freq: rnd(1800, 2400), dur: 0.08, gain: 0.012, delay: d, pan: rnd(-0.4, 0.4) });
      }
    } },
    bossWarn: { cd: 900, j: 0, f(T) {                                   // 两声低鸣警报
      [0, 0.42].forEach(d => {
        T({ wave: 'sawtooth', freq: 73.4, dur: 0.34, gain: 0.04, attack: 0.04, delay: d });
        T({ wave: 'triangle', freq: 146.8, freqEnd: 155, dur: 0.32, gain: 0.045, attack: 0.04, delay: d });
        T({ wave: 'sine', freq: 98, dur: 0.3, gain: 0.03, attack: 0.03, delay: d });
      });
    } },
    bossPhase: { cd: 500, j: 0, f(T, N) {                               // 阶段转换：重击 + 上升
      T({ wave: 'sine', freq: 75, freqEnd: 26, dur: 0.95, gain: 0.15, attack: 0.004 });
      N({ dur: 0.85, gain: 0.075, filterType: 'lowpass', freq: 2400, freqEnd: 120 });
      T({ wave: 'sawtooth', freq: 55, freqEnd: 220, dur: 0.75, gain: 0.035, attack: 0.15, delay: 0.05 });
      T({ wave: 'triangle', freq: 110, freqEnd: 440, dur: 0.7, gain: 0.045, delay: 0.12 });
      T({ wave: 'sine', freq: 440, freqEnd: 880, dur: 0.5, gain: 0.025, delay: 0.35 }); } },
    bossDie: { cd: 1400, j: 0, f(T, N) {                                // 长爆炸 + 下行后上行和弦
      N({ dur: 1.9, gain: 0.11, filterType: 'lowpass', freq: 1800, freqEnd: 60 });
      T({ wave: 'sine', freq: 85, freqEnd: 24, dur: 1.3, gain: 0.14, attack: 0.004 });
      T({ wave: 'sawtooth', freq: 160, freqEnd: 40, dur: 0.9, gain: 0.03 });
      T({ wave: 'triangle', freq: 440, freqEnd: 110, dur: 0.8, gain: 0.04, delay: 0.35 });
      [293.66, 440, 587.33, 880, 1174.66].forEach((f, i) => {
        T({ wave: 'triangle', freq: f, dur: 1.0, gain: 0.04, attack: 0.02, hold: 0.35, delay: 1.05 + i * 0.06, pan: (i - 2) * 0.18 });
        T({ wave: 'sine', freq: f / 2, dur: 1.0, gain: 0.02, attack: 0.03, delay: 1.05 + i * 0.06 });
      });
    } },
    waveClear: { cd: 400, j: 0.03, f(T) {                               // 双音上行
      T({ wave: 'triangle', freq: 659.25, dur: 0.16, gain: 0.055 });
      T({ wave: 'triangle', freq: 880, dur: 0.26, gain: 0.055, delay: 0.11 });
      T({ wave: 'sine', freq: 1318.5, dur: 0.2, gain: 0.02, delay: 0.11 }); } },
    victory: { cd: 1500, j: 0, f(T) {                                   // 胜利小旋律 5 音
      [587.33, 698.46, 880, 1046.5, 1318.5].forEach((f, i) => {
        T({ wave: 'triangle', freq: f, dur: 0.3, gain: 0.055, delay: i * (i === 4 ? 0.16 : 0.13), hold: 0.06 });
        T({ wave: 'sine', freq: f / 2, dur: 0.3, gain: 0.03, delay: i * (i === 4 ? 0.16 : 0.13) });
      });
    } },
    gameover: { cd: 1500, j: 0, f(T) {                                  // 失败下行 4 音
      [440, 349.23, 293.66, 220].forEach((f, i) => {
        const d = [0, 0.22, 0.46, 0.74][i];
        T({ wave: 'triangle', freq: f, dur: 0.5, gain: 0.055, delay: d, hold: 0.1 });
        T({ wave: 'sine', freq: f / 2, dur: 0.5, gain: 0.035, delay: d });
      });
      T({ wave: 'sine', freq: 110, dur: 1.6, gain: 0.05, attack: 0.05, hold: 0.5 }); } },
    reviving: { cd: 1500, j: 0, f(T, N) {                               // 复活上升和弦
      [220, 293.66, 369.99, 440, 587.33].forEach((f, i) => {
        T({ wave: 'triangle', freq: f, dur: 1.0, gain: 0.04, attack: 0.05, hold: 0.3, delay: i * 0.09, pan: (i - 2) * 0.16 });
      });
      T({ wave: 'sine', freq: 110, dur: 1.1, gain: 0.05, attack: 0.08, hold: 0.3 });
      N({ dur: 0.8, gain: 0.012, filterType: 'highpass', freq: 5000, attack: 0.2, delay: 0.1 }); } },
    uiClick: { cd: 45, j: 0.04, f(T) {                                  // UI 确认
      T({ wave: 'sine', freq: 900, freqEnd: 1150, dur: 0.045, gain: 0.035, attack: 0.003 });
      T({ wave: 'triangle', freq: 1800, dur: 0.03, gain: 0.012, delay: 0.005 }); } },
    uiBack: { cd: 55, j: 0.04, f(T) {                                   // UI 返回
      T({ wave: 'sine', freq: 640, freqEnd: 400, dur: 0.08, gain: 0.035, attack: 0.003 });
      T({ wave: 'triangle', freq: 320, dur: 0.05, gain: 0.02, delay: 0.02 }); } },
    deny: { cd: 180, j: 0.03, f(T) {                                    // 操作被拒
      T({ wave: 'triangle', freq: 196, freqEnd: 174, dur: 0.11, gain: 0.055 });
      T({ wave: 'triangle', freq: 174, freqEnd: 146, dur: 0.14, gain: 0.05, delay: 0.11 });
      T({ wave: 'square', freq: 98, dur: 0.08, gain: 0.018, delay: 0.11 });
    } }
  };
  // ───────────────────────── 引擎 ─────────────────────────
  class AudioEngine {
    constructor() {
      this.sfxEnabled = true;
      this.musicEnabled = true;
      this.unlocked = false;
      this._ctx = null;
      this._master = null;
      this._comp = null;
      this._sfxGain = null;
      this._musicGain = null;
      this._noiseBuf = null;
      this._mode = 'title';
      this._musicLevel = MODES.title.level;
      this._victoryPending = false;
      this._voices = new Map();      // source → 预计结束时间
      this._last = {};               // 各音效上次触发时刻（ms）
      this._timer = null;
      this._step = 0;
      this._stepDur = 0.2;
      this._nextStepTime = 0;
      this._barMode = 'title';
    }
    // ── 公开接口 ──
    unlock() {
      try {
        if (!this._ctx) this._init();
        if (!this._ctx) return false;
        this.unlocked = true;
        if (this._ctx.state === 'suspended' && this._ctx.resume) {
          const p = this._ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
        this._startScheduler();
        return true;
      } catch (e) {
        this.unlocked = false;
        return false;
      }
    }
    play(name, opts) {
      try {
        if (!this.sfxEnabled || !this.unlocked || !this._ctx) return false;
        const def = SFX[name];
        if (!def) return false;
        const ctx = this._ctx;
        const nowMs = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        this._sweep(ctx.currentTime);
        if (this._voices.size >= MAX_VOICES) return false;
        if (nowMs - (this._last[name] || -1e9) < def.cd) return false;
        this._last[name] = nowMs;
        if (ctx.state === 'suspended' && ctx.resume) {
          try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e2) {}
        }
        opts = opts || {};
        let pitch = clamp(num(opts.pitch, 1), 0.5, 2);
        pitch *= 1 + rnd(-1, 1) * def.j;
        const gain = clamp(num(opts.gain, 1), 0, 2.5);
        const pan = clamp(num(opts.pan, 0), -1, 1);
        const T = o => {
          const m = { wave: 'sine', bus: 'sfx' };
          for (const k in o) m[k] = o[k];
          m.freq = o.freq * pitch;
          if (o.freqEnd) m.freqEnd = o.freqEnd * pitch;
          m.gain = o.gain * gain;
          m.pan = clamp(pan + (o.pan || 0), -1, 1);
          this._tone(m);
        };
        const N = o => {
          const m = { bus: 'sfx' };
          for (const k in o) m[k] = o[k];
          if (o.freq) m.freq = o.freq * pitch;
          if (o.freqEnd) m.freqEnd = o.freqEnd * pitch;
          m.gain = o.gain * gain;
          m.pan = clamp(pan + (o.pan || 0), -1, 1);
          this._noise(m);
        };
        def.f(T, N);
        return true;
      } catch (e) {
        return false;
      }
    }
    setSfxEnabled(on) {
      try {
        this.sfxEnabled = !!on;
        if (this._sfxGain) this._sfxGain.gain.setTargetAtTime(this.sfxEnabled ? 1 : EPS, this._ctx.currentTime, 0.04);
      } catch (e) {}
    }
    setMusicEnabled(on) {
      try {
        this.musicEnabled = !!on;
        if (this._musicGain) this._musicGain.gain.setTargetAtTime(this.musicEnabled ? this._musicLevel : EPS, this._ctx.currentTime, 0.12);
      } catch (e) {}
    }
    setMusicMode(mode) {
      try {
        if (typeof mode !== 'string' || !Object.prototype.hasOwnProperty.call(MODES, mode)) return;
        this._mode = mode;
        this._musicLevel = MODES[mode].level;
        this._victoryPending = mode === 'victory';   // 进入胜利模式后，下一个整小节奏响华彩
        if (this._musicGain) {
          this._musicGain.gain.setTargetAtTime(this.musicEnabled ? this._musicLevel : EPS, this._ctx.currentTime, 0.12);
        }
      } catch (e) {}
    }
    getDebugState() {
      return { unlocked: this.unlocked, ctxState: this._ctx ? this._ctx.state : 'none', mode: this._mode, barMode: this._barMode,
        sfxEnabled: this.sfxEnabled, musicEnabled: this.musicEnabled, activeVoices: this._voices.size, sfxCount: Object.keys(SFX).length };
    }
    // ── 图构建（仅在 unlock 内调用） ──
    _init() {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) throw new Error('AudioContext unavailable');
      const ctx = new AC();
      this._ctx = ctx;
      this._master = ctx.createGain();
      this._master.gain.value = MASTER;
      this._master.connect(ctx.destination);
      this._comp = ctx.createDynamicsCompressor();
      this._comp.threshold.value = -18;
      this._comp.knee.value = 24;
      this._comp.ratio.value = 6;
      this._comp.attack.value = 0.004;
      this._comp.release.value = 0.22;
      this._comp.connect(this._master);
      this._sfxGain = ctx.createGain();
      this._sfxGain.gain.value = this.sfxEnabled ? 1 : EPS;
      this._sfxGain.connect(this._comp);
      this._musicGain = ctx.createGain();
      this._musicGain.gain.value = this.musicEnabled ? this._musicLevel : EPS;
      this._musicGain.connect(this._comp);
      // 预生成 2 秒白噪声，所有噪声层循环取片段
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuf = buf;
    }
    _track(src, end) {
      this._voices.set(src, end);
      src.onended = () => {
        this._voices.delete(src);
        try { src.disconnect(); } catch (e) {}
      };
    }
    _sweep(now) {
      this._voices.forEach((end, src) => { if (end < now - 0.25) this._voices.delete(src); });
    }
    // ── 合成基础层：振荡器 ──
    _tone(o) {
      const ctx = this._ctx;
      if (!ctx) return;
      try {
        const t0 = (o.at == null ? ctx.currentTime : o.at) + (o.delay || 0);
        const dur = Math.max(0.02, o.dur || 0.1);
        const peak = Math.max(EPS, o.gain || 0.05);
        const atk = clamp(o.attack == null ? 0.006 : o.attack, 0.001, dur * 0.9);
        const f0 = Math.max(20, o.freq);
        const f1 = Math.max(20, o.freqEnd || f0);
        const osc = ctx.createOscillator();
        osc.type = o.wave || 'sine';
        osc.frequency.setValueAtTime(f0, t0);
        if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(f1, t0 + (o.glide || dur * 0.9));
        if (o.detune) osc.detune.setValueAtTime(o.detune, t0);
        const g = ctx.createGain();
        g.gain.setValueAtTime(EPS, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + atk);
        const hold = clamp(o.hold || 0, 0, dur * 0.8);
        if (hold > atk) g.gain.setValueAtTime(peak, t0 + hold);
        g.gain.exponentialRampToValueAtTime(EPS, t0 + dur);
        let node = osc;
        node.connect(g);
        node = g;
        if (o.lpf) {
          const flt = ctx.createBiquadFilter();
          flt.type = 'lowpass';
          flt.frequency.setValueAtTime(Math.max(40, o.lpf), t0);
          flt.Q.value = 0.7;
          node.connect(flt);
          node = flt;
        }
        if (ctx.createStereoPanner) {
          const p = ctx.createStereoPanner();
          p.pan.value = clamp(o.pan || 0, -1, 1);
          node.connect(p);
          node = p;
        }
        node.connect(o.bus === 'music' ? this._musicGain : this._sfxGain);
        this._track(osc, t0 + dur + 0.05);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      } catch (e) {}
    }
    // ── 合成基础层：预生成噪声 + 滤波塑形 ──
    _noise(o) {
      const ctx = this._ctx;
      if (!ctx || !this._noiseBuf) return;
      try {
        const t0 = (o.at == null ? ctx.currentTime : o.at) + (o.delay || 0);
        const dur = Math.max(0.02, o.dur || 0.1);
        const peak = Math.max(EPS, o.gain || 0.03);
        const atk = clamp(o.attack == null ? 0.005 : o.attack, 0.001, dur * 0.9);
        const src = ctx.createBufferSource();
        src.buffer = this._noiseBuf;
        src.loop = true;
        const flt = ctx.createBiquadFilter();
        flt.type = o.filterType || 'lowpass';
        flt.frequency.setValueAtTime(Math.max(30, o.freq || 1200), t0);
        if (o.freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(30, o.freqEnd), t0 + dur);
        flt.Q.value = o.q == null ? 0.8 : o.q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(EPS, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + atk);
        const hold = clamp(o.hold || 0, 0, dur * 0.8);
        if (hold > atk) g.gain.setValueAtTime(peak, t0 + hold);
        g.gain.exponentialRampToValueAtTime(EPS, t0 + dur);
        src.connect(flt);
        flt.connect(g);
        let node = g;
        if (ctx.createStereoPanner) {
          const p = ctx.createStereoPanner();
          p.pan.value = clamp(o.pan || 0, -1, 1);
          node.connect(p);
          node = p;
        }
        node.connect(o.bus === 'music' ? this._musicGain : this._sfxGain);
        this._track(src, t0 + dur + 0.06);
        src.start(t0, Math.random() * 1.5);
        src.stop(t0 + dur + 0.03);
      } catch (e) {}
    }
    // ── 配乐调度器 ──
    _startScheduler() {
      if (this._timer || !this._ctx) return;
      this._nextStepTime = this._ctx.currentTime + 0.08;
      this._step = 0;
      this._barMode = this._mode;
      this._victoryPending = this._mode === 'victory';
      this._stepDur = 60 / MODES[this._barMode].bpm / 4;
      this._timer = setInterval(() => this._tick(), TICK_MS);
      // Node 环境下（例如带 mock 的测试）不阻止进程退出
      if (this._timer && typeof this._timer.unref === 'function') this._timer.unref();
    }
    _tick() {
      try {
        const ctx = this._ctx;
        if (!ctx || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        if (this._nextStepTime < now - 0.25) this._nextStepTime = now + 0.05;   // 长时间挂起后重新对齐，避免补发风暴
        let guard = 0;
        while (this._nextStepTime < now + LOOKAHEAD && guard++ < 32) {
          const step = this._step;
          if (step % 16 === 0) {
            this._barMode = this._mode;                     // 模式在小节线切换，旧音符自然结束
            this._stepDur = 60 / MODES[this._barMode].bpm / 4;
            this._sweep(now);
          }
          this._scheduleStep(step % 16, Math.floor(step / 16), this._nextStepTime, this._barMode);
          this._step++;
          this._nextStepTime += this._stepDur;
        }
      } catch (e) {}
    }
    _scheduleStep(step, bar, t, mode) {
      if (!this.musicEnabled) return;                        // 静音时调度器空转，重新打开即恢复
      const cfg = MODES[mode];
      if (!cfg) return;
      const chord = CHORDS[cfg.prog[bar % cfg.prog.length]];
      const barLen = this._stepDur * 16;
      // 1) pad 长音 + 小节头特殊事件
      if (step === 0) {
        if (mode === 'victory' && this._victoryPending) {
          this._victoryPending = false;
          this._fanfare(t);
        }
        const tr = cfg.dark ? 0.5 : 1;
        for (let i = 0; i < 3; i++) {
          this._tone({
            at: t, wave: cfg.pad.wave, freq: chord.tones[i] * tr, dur: barLen * 1.25, gain: cfg.pad.gain,
            attack: cfg.pad.atk, hold: barLen * 0.55, lpf: cfg.pad.lpf, detune: (i - 1) * 5,
            pan: (i - 1) * 0.3, bus: 'music'
          });
        }
      }
      // 2) bass / drone
      const bs = cfg.bass;
      if (bs.steps.indexOf(step) !== -1) {
        const mult = (bs.mult && bs.mult[step]) || 1;
        const saw = bs.wave === 'sawtooth';
        this._tone({
          at: t, wave: bs.wave, freq: chord.root * mult, dur: bs.dur, gain: bs.gain,
          attack: saw ? 0.012 : 0.03, hold: bs.dur * (saw ? 0.3 : 0.25), lpf: bs.lpf || 0, bus: 'music'
        });
        if (mode === 'boss' || mode === 'battle') {
          this._tone({ at: t, wave: 'square', freq: chord.root * mult, dur: bs.dur * 0.8, gain: 0.03, attack: 0.01, lpf: 180, bus: 'music' });
        }
      }
      // 3) arp 琶音
      const arp = cfg.arp;
      if (arp) {
        const idx = arp.steps.indexOf(step);
        if (idx !== -1 && (!arp.oddOnly || bar % 2 === 1)) {
          let ti = cfg.dark ? 2 - (idx % 3) : ARP_SEQ[idx % 8];
          let f = chord.tones[ti] * (cfg.dark ? 1 : 2);
          if (mode === 'boss' && idx % 4 === 3) f *= 2;
          const pan = (idx + bar) % 2 ? 0.3 : -0.3;
          this._tone({ at: t, wave: arp.wave, freq: f, dur: arp.dur, gain: arp.gain, attack: 0.008, hold: arp.dur * 0.25, pan, bus: 'music' });
          if (!cfg.dark && mode !== 'battle' && mode !== 'boss') {
            // 安静模式：轻微高八度回声，营造空灵感
            this._tone({ at: t, wave: 'sine', freq: f * 2, dur: arp.dur * 0.7, gain: arp.gain * 0.22, delay: this._stepDur * 1.5, attack: 0.01, pan: -pan, bus: 'music' });
          }
        }
      }
      // 4) 轻节拍（仅高压模式配置了 hat / rim / kick）
      if (cfg.hat) {
        if (cfg.hat.steps.indexOf(step) !== -1) {
          this._noise({ at: t, dur: 0.035, gain: cfg.hat.gain, filterType: 'highpass', freq: 7000, q: 0.7, pan: step % 4 === 2 ? 0.25 : -0.25, bus: 'music' });
        }
        if (cfg.hat.soft && cfg.hat.soft.indexOf(step) !== -1) {
          this._noise({ at: t, dur: 0.03, gain: cfg.hat.softGain, filterType: 'highpass', freq: 8000, q: 0.7, pan: 0.3, bus: 'music' });
        }
      }
      if (cfg.rim && cfg.rim.steps.indexOf(step) !== -1) {
        this._noise({ at: t, dur: 0.055, gain: cfg.rim.gain, filterType: 'bandpass', freq: 1800, q: 3, pan: -0.15, bus: 'music' });
      }
      if (cfg.kick && cfg.kick.steps.indexOf(step) !== -1) {
        this._tone({ at: t, wave: 'sine', freq: 120, freqEnd: 42, glide: 0.12, dur: 0.2, gain: cfg.kick.gain, attack: 0.004, bus: 'music' });
      }
    }
    _fanfare(t) {
      const notes = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0]; // D 大调上行，明亮但不刺耳
      notes.forEach((f, i) => {
        const d = i * this._stepDur * 1.6;
        this._tone({ at: t, wave: 'triangle', freq: f, dur: 1.0, gain: 0.10, attack: 0.01, hold: 0.3, delay: d, pan: (i - 2) * 0.15, bus: 'music' });
        this._tone({ at: t, wave: 'sine', freq: f / 2, dur: 0.9, gain: 0.05, attack: 0.02, hold: 0.25, delay: d, bus: 'music' });
        this._tone({ at: t, wave: 'sine', freq: f * 2, dur: 0.7, gain: 0.03, attack: 0.012, delay: d, pan: (2 - i) * 0.15, bus: 'music' });
      });
      // 收束到持续 D 大调铺底
      const d0 = this._stepDur * 9;
      [293.66, 369.99, 440.0, 587.33].forEach((f, i) => {
        this._tone({ at: t, wave: 'triangle', freq: f, dur: this._stepDur * 8, gain: 0.065, attack: 0.04, hold: this._stepDur * 4, lpf: 2200, delay: d0, pan: (i - 1.5) * 0.2, bus: 'music' });
      });
    }
  }
  EA.Audio = AudioEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = AudioEngine;
})(typeof window !== 'undefined' ? window : globalThis);

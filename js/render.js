/* 余烬方舟 Ember Ark — Canvas2D 渲染器（纯绘制，只读 game，不碰逻辑 / DOM 事件 / 音频）
 * 经典脚本 IIFE，挂载 EA.Renderer。零贴图、零外部库：所有画面由几何路径 + 加色发光( lighter )构成。
 * 坐标约定：viewW/viewH 为 CSS 像素；ctx.setTransform(dpr,0,0,dpr,0,0) 后一切按 CSS 像素绘制。
 * 世界坐标 → 屏幕：viewW/2 + (worldX - cam.x)，viewH/2 + (worldY - cam.y)，再叠加 trauma² 的屏震偏移。 */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};
  const TAU = Math.PI * 2;
  const ARENA_R = 1500;
  const BG0 = '#05070f', BG1 = '#0b1024';
  const INK = {
    cyan: '#4de8e0', violet: '#b388ff', blue: '#5aa9ff', green: '#7dffb2', gold: '#ffd166',
    orange: '#ff9b4a', danger: '#ff5d73', white: '#eef4ff', drone: '#c9a6ff'
  };

  /* ------------------------------ 小工具 ------------------------------ */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrap(v, m) { return v - Math.floor(v / m) * m; }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

  const RGB = Object.create(null);
  function rgbOf(col) {
    if (typeof col !== 'string') col = '#ffffff';
    let v = RGB[col];
    if (v) return v;
    let hex = col.charAt(0) === '#' ? col.slice(1) : '';
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    let r = 255, g = 255, b = 255;
    if (hex.length >= 6) {
      r = parseInt(hex.slice(0, 2), 16); g = parseInt(hex.slice(2, 4), 16); b = parseInt(hex.slice(4, 6), 16);
      if (isNaN(r)) r = 255; if (isNaN(g)) g = 255; if (isNaN(b)) b = 255;
    }
    v = [r, g, b]; RGB[col] = v; return v;
  }
  function rgba(col, a) {
    const v = rgbOf(col);
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + (Math.round(a * 1000) / 1000) + ')';
  }
  function mixColor(col, k) {
    const v = rgbOf(col);
    const r = Math.round(v[0] + (255 - v[0]) * k), g = Math.round(v[1] + (255 - v[1]) * k), b = Math.round(v[2] + (255 - v[2]) * k);
    const h = (n) => (n < 16 ? '0' : '') + n.toString(16);
    return '#' + h(r) + h(g) + h(b);
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------ 路径 / 发光基元 ------------------------------ */
  function polyPath(c, n, r, rot) {
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + i * TAU / n, x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }
  function starPath(c, points, outer, inner, rot) {
    c.beginPath();
    const step = Math.PI / points;
    for (let i = 0; i < points * 2; i++) {
      const rr = i % 2 === 0 ? outer : inner, a = rot + i * step, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }
  function diamondPath(c, fx, bx, hy) {
    c.beginPath(); c.moveTo(fx, 0); c.lineTo(0, hy); c.lineTo(-bx, 0); c.lineTo(0, -hy); c.closePath();
  }
  function disc(c, x, y, r, style) {
    if (!(r > 0)) return;
    c.fillStyle = style; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  function ringStroke(c, x, y, r, style, lw) {
    if (!(r > 0) || !(lw > 0)) return;
    c.strokeStyle = style; c.lineWidth = lw; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
  }
  function arcStroke(c, x, y, r, a0, a1, style, lw) {
    if (!(r > 0) || !(lw > 0)) return;
    c.strokeStyle = style; c.lineWidth = lw; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke();
  }

  /* ============================== Renderer ============================== */
  class Renderer {
    constructor(canvas) {
      if (!canvas) throw new Error('EA.Renderer requires a canvas element');
      this.canvas = canvas;
      let ctx = null;
      try { ctx = canvas.getContext('2d', { alpha: false }); } catch (e) { ctx = null; }
      if (!ctx) ctx = canvas.getContext('2d');
      this.ctx = ctx;
      this.viewW = 1280; this.viewH = 720; this.dpr = 1;
      this._gw = 0; this._gh = 0;
      this._bg = null; this._nebs = []; this._vig = null; this._danger = null; this._hit = null; this._arenaFloor = null;
      this._breakAt = -1e9;
      this._prevShield = 0;
      this._initSpace();
      this._onResize = () => { this.resize(); };
      if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', this._onResize);
      this.resize();
    }

    /* ------------------------------ 固定随机素材（只生成一次） ------------------------------ */
    _initSpace() {
      const rnd = mulberry32(0xEA0A17);
      const starCols = ['#dfe9ff', '#dfe9ff', '#dfe9ff', '#b9d4ff', '#9fc4ff', '#ffd9a8', '#9ff0ea', '#ffffff'];
      this._stars = [];
      for (let i = 0; i < 240; i++) {
        this._stars.push({
          x: rnd(), y: rnd(), z: 0.25 + rnd() * 0.75, s: 0.45 + rnd() * rnd() * 1.9,
          ph: rnd() * TAU, tw: 0.5 + rnd() * 1.8, col: starCols[(rnd() * starCols.length) | 0]
        });
      }
      const dustCols = ['#ffb86b', '#ff9b4a', '#7ff3ea', '#b388ff', '#9fc4ff', '#4de8e0'];
      this._dust = [];
      for (let i = 0; i < 44; i++) {
        this._dust.push({
          x: rnd(), y: rnd(), z: 0.3 + rnd() * 0.7, vx: (rnd() - 0.5) * 0.006, vy: -0.004 - rnd() * 0.009,
          size: 1.6 + rnd() * 3.4, shape: (rnd() * 3) | 0, rot: rnd() * TAU, vr: (rnd() - 0.5) * 0.9,
          col: dustCols[(rnd() * dustCols.length) | 0], a: 0.10 + rnd() * 0.22, ph: rnd() * TAU
        });
      }
      const kinds = ['triangle', 'hex', 'diamond', 'ring', 'hex', 'triangle', 'ring', 'diamond', 'hex'];
      const layout = [[0.12, 0.22], [0.27, 0.74], [0.87, 0.2], [0.79, 0.79], [0.07, 0.82], [0.93, 0.55], [0.15, 0.5], [0.67, 0.11], [0.37, 0.91]];
      const scol = [INK.cyan, INK.orange, INK.violet, INK.blue, INK.gold, INK.green, INK.cyan, INK.orange, INK.violet];
      this._shapes = [];
      for (let i = 0; i < layout.length; i++) {
        this._shapes.push({
          x: layout[i][0], y: layout[i][1], size: 0.06 + rnd() * 0.07, rot: rnd() * TAU,
          spin: (rnd() < 0.5 ? -1 : 1) * (0.06 + rnd() * 0.16), vx: (rnd() - 0.5) * 0.016, vy: (rnd() - 0.5) * 0.012,
          col: scol[i], a: 0.16 + rnd() * 0.18, kind: kinds[i]
        });
      }
      this._embers = [];
      for (let i = 0; i < 36; i++) {
        const warm = rnd() < 0.55;
        this._embers.push({
          x: rnd(), y: rnd(), sp: 0.012 + rnd() * 0.03, sway: 8 + rnd() * 26, ph: rnd() * TAU,
          size: 1.1 + rnd() * 2.5, col: warm ? '#ff9b4a' : (rnd() < 0.55 ? INK.cyan : INK.gold), a: 0.25 + rnd() * 0.4
        });
      }
    }

    /* ------------------------------ 尺寸 / DPR ------------------------------ */
    resize() {
      const c = this.canvas;
      let w = 0, h = 0;
      if (c) {
        w = c.clientWidth || 0; h = c.clientHeight || 0;
        if ((!w || !h) && typeof c.getBoundingClientRect === 'function') {
          const b = c.getBoundingClientRect(); if (b) { w = w || b.width || 0; h = h || b.height || 0; }
        }
      }
      if ((!w || !h) && typeof window !== 'undefined') { w = w || window.innerWidth || 0; h = h || window.innerHeight || 0; }
      if (!w || !h) { w = 1280; h = 720; }
      let dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      dpr = clamp(dpr, 1, 2);
      this.viewW = Math.max(1, Math.round(w)); this.viewH = Math.max(1, Math.round(h)); this.dpr = dpr;
      if (c) {
        c.width = Math.round(this.viewW * dpr); c.height = Math.round(this.viewH * dpr);
        if (c.style) { c.style.width = this.viewW + 'px'; c.style.height = this.viewH + 'px'; }
      }
      this._buildGrads();
      if (this.ctx && this.ctx.setTransform) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _buildGrads() {
      const c = this.ctx, W = this.viewW, H = this.viewH;
      if (!c) return;
      this._gw = W; this._gh = H;
      const bg = c.createLinearGradient(0, 0, W * 0.12, H);
      bg.addColorStop(0, BG0); bg.addColorStop(0.5, BG1); bg.addColorStop(1, '#070a18');
      this._bg = bg;
      const R = Math.max(W, H);
      const defs = [
        { x: W * 0.18, y: H * 0.26, r: R * 0.62, c0: 'rgba(52,92,210,0.20)', c1: 'rgba(40,60,160,0.07)' },
        { x: W * 0.82, y: H * 0.74, r: R * 0.60, c0: 'rgba(255,120,64,0.10)', c1: 'rgba(200,80,40,0.035)' },
        { x: W * 0.78, y: H * 0.18, r: R * 0.45, c0: 'rgba(60,210,220,0.07)', c1: 'rgba(40,140,170,0.025)' },
        { x: W * 0.22, y: H * 0.82, r: R * 0.50, c0: 'rgba(140,90,255,0.09)', c1: 'rgba(90,60,180,0.03)' }
      ];
      this._nebs = [];
      for (let i = 0; i < defs.length; i++) {
        const n = defs[i], g = c.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
        g.addColorStop(0, n.c0); g.addColorStop(0.5, n.c1); g.addColorStop(1, 'rgba(0,0,0,0)');
        this._nebs.push({ x: n.x, y: n.y, r: n.r, g: g });
      }
      const cx = W / 2, cy = H / 2, mn = Math.min(W, H), hy = Math.hypot(W, H);
      const mk = (r0, r1, s0, s1, s2) => {
        const g = c.createRadialGradient(cx, cy, mn * r0, cx, cy, hy * r1);
        g.addColorStop(0, s0); g.addColorStop(0.62, s1); g.addColorStop(1, s2); return g;
      };
      this._vig = mk(0.38, 0.60, 'rgba(2,4,12,0)', 'rgba(2,4,12,0.26)', 'rgba(1,2,8,0.78)');
      this._danger = mk(0.30, 0.58, 'rgba(255,30,60,0)', 'rgba(255,30,60,0.32)', 'rgba(255,18,48,0.9)');
      this._hit = mk(0.15, 0.58, 'rgba(255,40,70,0.12)', 'rgba(255,30,60,0.52)', 'rgba(255,10,40,0.95)');
      const af = c.createRadialGradient(0, 0, 80, 0, 0, ARENA_R);
      af.addColorStop(0, 'rgba(28,44,90,0.50)'); af.addColorStop(0.55, 'rgba(14,22,48,0.36)');
      af.addColorStop(0.92, 'rgba(8,12,28,0.18)'); af.addColorStop(1, 'rgba(6,8,18,0)');
      this._arenaFloor = af;
    }

    _ensureFrame() {
      const ctx = this.ctx;
      if (!ctx) return;
      if (this._gw !== this.viewW || this._gh !== this.viewH || !this._bg) this._buildGrads();
      if (ctx.setTransform) ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    /* ------------------------------ 深空背景（两种模式共用） ------------------------------ */
    _drawSpace(t, camX, camY) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.fillStyle = this._bg || BG0; ctx.fillRect(0, 0, W, H);
      ctx.save();
      for (let i = 0; i < this._nebs.length; i++) {
        const n = this._nebs[i];
        ctx.globalAlpha = 0.78 + 0.22 * Math.sin(t * 0.31 + i * 1.7);
        ctx.fillStyle = n.g; ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
      }
      ctx.restore();
    }

    _drawStars(t, camX, camY) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH, stars = this._stars;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const x = wrap(s.x * W - camX * s.z * 0.06, W), y = wrap(s.y * H - camY * s.z * 0.06, H);
        const tw = 0.55 + 0.45 * Math.sin(t * s.tw + s.ph);
        const sz = s.s * (0.75 + 0.35 * tw);
        ctx.globalAlpha = clamp((0.22 + 0.58 * s.z) * tw, 0, 1);
        ctx.fillStyle = s.col;
        ctx.fillRect(x - sz * 0.5, y - sz * 0.5, sz, sz);
        if (s.s > 1.65) {
          ctx.globalAlpha *= 0.38;
          ctx.fillRect(x - sz * 2.4, y - 0.4, sz * 4.8, 0.8);
          ctx.fillRect(x - 0.4, y - sz * 2.4, 0.8, sz * 4.8);
        }
      }
      ctx.restore();
    }

    _drawDust(t, camX, camY) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH, ds = this._dust;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i];
        const x = wrap(d.x * W + t * d.vx * W - camX * d.z * 0.16, W), y = wrap(d.y * H + t * d.vy * H - camY * d.z * 0.16, H);
        const a = d.a * (0.6 + 0.4 * Math.sin(t * 0.9 + d.ph));
        ctx.save(); ctx.translate(x, y); ctx.rotate(d.rot + t * d.vr);
        ctx.fillStyle = d.col; ctx.strokeStyle = d.col;
        if (d.shape === 0) {
          ctx.globalAlpha = a * 0.3; ctx.beginPath(); ctx.arc(0, 0, d.size * 2.3, 0, TAU); ctx.fill();
          ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(0, 0, d.size * 0.7, 0, TAU); ctx.fill();
        } else if (d.shape === 1) {
          ctx.globalAlpha = a; ctx.fillRect(-d.size * 0.6, -d.size * 0.6, d.size * 1.2, d.size * 1.2);
        } else {
          ctx.globalAlpha = a; ctx.lineWidth = 1.1; polyPath(ctx, 3, d.size * 1.3, 0); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    /* ============================== 非战斗动态背景 ============================== */
    renderAttract(timeMs) {
      const ctx = this.ctx; if (!ctx) return;
      const t = num(Number(timeMs), 0) / 1000, W = this.viewW, H = this.viewH;
      this._ensureFrame();
      this._drawSpace(t, 0, 0);
      if (this._vig) { ctx.fillStyle = this._vig; ctx.fillRect(0, 0, W, H); }
      this._drawStars(t, 0, 0);
      this._drawDust(t, 0, 0);
      this._drawAttractShapes(t);
      this._drawEmberCore(t);
      this._drawAttractEmbers(t);
    }

    _drawAttractShapes(t) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH, M = Math.min(W, H), list = this._shapes;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const x = wrap(a.x + t * a.vx, 1) * W, y = wrap(a.y + t * a.vy, 1) * H;
        const R = a.size * M * (0.94 + 0.06 * Math.sin(t * 0.5 + a.rot + i));
        ctx.save(); ctx.translate(x, y); ctx.rotate(a.rot + t * a.spin);
        ctx.strokeStyle = rgba(a.col, a.a); ctx.lineWidth = 1.4;
        if (a.kind === 'ring') {
          ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
          ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(0, 0, R * 0.68, 0.4, 0.4 + TAU * 0.72); ctx.stroke();
          ctx.globalAlpha = 1; ctx.setLineDash([R * 0.18, R * 0.24]); ctx.beginPath(); ctx.arc(0, 0, R * 1.3, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        } else {
          const n = a.kind === 'triangle' ? 3 : a.kind === 'hex' ? 6 : 4;
          const rot = a.kind === 'diamond' ? Math.PI / 4 : 0;
          polyPath(ctx, n, R, rot);
          ctx.save(); ctx.globalAlpha = 0.28; ctx.lineWidth = 6; ctx.strokeStyle = rgba(a.col, a.a); ctx.stroke(); ctx.restore();
          ctx.strokeStyle = rgba(a.col, a.a); ctx.lineWidth = 1.4; ctx.stroke();
          polyPath(ctx, n, R * 0.52, a.kind === 'diamond' ? 0 : Math.PI / n);
          ctx.globalAlpha = 0.55; ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    _drawEmberCore(t) {
      const ctx = this.ctx, cx = this.viewW / 2, cy = this.viewH * 0.5, M = Math.min(this.viewW, this.viewH);
      const R = M * 0.2, pulse = 0.5 + 0.5 * Math.sin(t * 1.1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(cx, cy); ctx.lineCap = 'round';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 2.2);
      g.addColorStop(0, 'rgba(255,150,80,' + (0.10 + 0.05 * pulse).toFixed(3) + ')');
      g.addColorStop(0.45, 'rgba(255,110,60,0.035)'); g.addColorStop(1, 'rgba(255,90,50,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 2.2, 0, TAU); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const a0 = t * 0.16 + i * TAU / 3;
        arcStroke(ctx, 0, 0, R, a0, a0 + 1.36, 'rgba(255,155,74,0.10)', 9);
        arcStroke(ctx, 0, 0, R, a0, a0 + 1.36, 'rgba(255,170,96,0.32)', 2.2);
      }
      for (let i = 0; i < 2; i++) {
        const a0 = -t * 0.23 + i * Math.PI + 0.5, rr = R * 0.8;
        arcStroke(ctx, 0, 0, rr, a0, a0 + 1.9, 'rgba(77,232,224,0.08)', 7);
        arcStroke(ctx, 0, 0, rr, a0, a0 + 1.9, 'rgba(100,236,230,0.34)', 1.8);
      }
      ctx.save(); ctx.rotate(t * 0.12);
      polyPath(ctx, 4, R * 0.52 * (1 + 0.04 * pulse), Math.PI / 4);
      ctx.strokeStyle = 'rgba(255,205,150,0.42)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.rotate(-t * 0.3);
      polyPath(ctx, 4, R * 0.34, Math.PI / 4);
      ctx.strokeStyle = 'rgba(120,236,232,0.38)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
      disc(ctx, 0, 0, R * 0.16 * (0.85 + 0.25 * pulse), 'rgba(255,200,140,0.30)');
      disc(ctx, 0, 0, R * 0.07 * (0.8 + 0.3 * pulse), 'rgba(255,245,225,0.75)');
      ctx.restore();
    }

    _drawAttractEmbers(t) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH, es = this._embers;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < es.length; i++) {
        const e = es[i];
        const y = wrap(e.y - t * e.sp, 1) * H, x = e.x * W + Math.sin(t * 0.4 + e.ph) * e.sway;
        const tw = 0.55 + 0.45 * Math.sin(t * 1.6 + e.ph), sz = e.size * (0.8 + 0.4 * tw);
        ctx.fillStyle = e.col;
        ctx.globalAlpha = e.a * tw * 0.24; ctx.beginPath(); ctx.arc(x, y, sz * 3.2, 0, TAU); ctx.fill();
        ctx.globalAlpha = e.a * tw; ctx.beginPath(); ctx.arc(x, y, sz * 0.8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    /* ============================== 战斗主渲染 ============================== */
    render(game, timeMs) {
      const ctx = this.ctx; if (!ctx) return;
      if (!game || !game.player) { this.renderAttract(timeMs); return; }
      const ms = num(Number(timeMs), 0), t = ms / 1000, W = this.viewW, H = this.viewH;
      this._ensureFrame();
      const p = game.player, cam = game.cam || { x: p.x, y: p.y };
      const camX = num(cam.x, num(p.x, 0)), camY = num(cam.y, num(p.y, 0));
      const trauma = clamp(num(game.trauma, 0), 0, 1), amp = trauma * trauma * 16;
      const shx = amp * (Math.sin(t * 97.3 + 1.7) * 0.6 + Math.sin(t * 41.1 + 0.3) * 0.4);
      const shy = amp * (Math.cos(t * 83.7 + 0.4) * 0.6 + Math.sin(t * 57.3 + 2.1) * 0.4);
      this._drawSpace(t, camX, camY);
      if (this._vig) { ctx.fillStyle = this._vig; ctx.fillRect(0, 0, W, H); }
      this._drawStars(t, camX, camY);
      this._drawDust(t, camX, camY);
      ctx.save();
      ctx.translate(W * 0.5 + shx, H * 0.5 + shy);
      const ox = -camX, oy = -camY;
      this._drawArena(t, ox, oy);
      this._drawOrbs(game, ox, oy, t);
      this._drawTelegraphs(game, ox, oy, t);
      this._drawEnemies(game, ox, oy, t);
      this._drawRings(game, ox, oy);
      this._drawEBullets(game, ox, oy);
      this._drawDrones(game, ox, oy, t);
      this._drawPlayer(game, ox, oy, t, ms);
      this._drawBullets(game, ox, oy);
      this._drawParticles(game, ox, oy);
      this._drawFloaters(game, ox, oy);
      ctx.restore();
      this._drawOverlays(game, t);
    }

    /* ------------------------------ 竞技场 ------------------------------ */
    _drawArena(t, ox, oy) {
      const ctx = this.ctx, camX = -ox, camY = -oy;
      ctx.save();
      if (this._arenaFloor) { ctx.fillStyle = this._arenaFloor; ctx.beginPath(); ctx.arc(ox, oy, ARENA_R, 0, TAU); ctx.fill(); }
      ctx.save();
      ctx.beginPath(); ctx.arc(ox, oy, ARENA_R, 0, TAU); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      const step = 150;
      const x0 = Math.floor((camX - 1600) / step) * step, x1 = camX + 1600;
      const y0 = Math.floor((camY - 1600) / step) * step, y1 = camY + 1600;
      ctx.beginPath();
      for (let gx = x0; gx <= x1; gx += step) { const lx = gx + ox; ctx.moveTo(lx, oy - ARENA_R); ctx.lineTo(lx, oy + ARENA_R); }
      for (let gy = y0; gy <= y1; gy += step) { const ly = gy + oy; ctx.moveTo(ox - ARENA_R, ly); ctx.lineTo(ox + ARENA_R, ly); }
      ctx.strokeStyle = 'rgba(96,150,255,0.06)'; ctx.lineWidth = 1; ctx.stroke();
      for (let i = 1; i <= 5; i++) {
        arcStroke(ctx, ox, oy, i * 300, 0, TAU, i === 5 ? 'rgba(77,232,224,0.10)' : 'rgba(110,170,255,0.06)', i === 5 ? 10 : 1.2);
      }
      ctx.setLineDash([28, 42]); ctx.lineDashOffset = -t * 26;
      arcStroke(ctx, ox, oy, 1440, 0, TAU, 'rgba(130,200,255,0.16)', 1.6);
      ctx.setLineDash([6, 22]); ctx.lineDashOffset = t * 18;
      arcStroke(ctx, ox, oy, 1410, 0, TAU, 'rgba(255,155,74,0.11)', 1.2);
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      arcStroke(ctx, ox, oy, ARENA_R, 0, TAU, 'rgba(77,232,224,0.07)', 28);
      arcStroke(ctx, ox, oy, ARENA_R, 0, TAU, 'rgba(120,220,255,0.22)', 6);
      arcStroke(ctx, ox, oy, ARENA_R, 0, TAU, 'rgba(196,246,255,0.72)', 1.6);
      ctx.restore();
      ctx.restore();
    }

    /* ------------------------------ 预警线 ------------------------------ */
    _drawTelegraphs(game, ox, oy, t) {
      const es = game.enemies; if (!es || !es.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < es.length; i++) {
        const e = es[i]; if (e.dead || e.isBoss || !(e.telegraph > 0)) continue;
        const ex = e.x + ox, ey = e.y + oy;
        if (ex < -720 || ex > W + 720 || ey < -720 || ey > H + 720) continue;
        const start = (e.r || 10) * 0.95, len = 650, inten = 0.62 + 0.38 * Math.sin(t * 22 + i);
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(num(e.aimAngle, 0));
        const g = ctx.createLinearGradient(start, 0, len, 0);
        g.addColorStop(0, 'rgba(255,93,115,' + (0.5 * inten + 0.12).toFixed(3) + ')');
        g.addColorStop(0.4, 'rgba(255,93,115,' + (0.22 * inten).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,93,115,0)');
        ctx.fillStyle = g; ctx.fillRect(start, -1.6, len - start, 3.2);
        ctx.strokeStyle = 'rgba(255,205,210,' + (0.38 * inten).toFixed(3) + ')'; ctx.lineWidth = 1;
        ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t * 160;
        ctx.beginPath(); ctx.moveTo(start, 0); ctx.lineTo(len, 0); ctx.stroke(); ctx.setLineDash([]);
        disc(ctx, start + 5, 0, 3.4, 'rgba(255,224,224,' + (0.75 * inten).toFixed(3) + ')');
        ctx.restore();
      }
      ctx.restore();
    }

    /* ------------------------------ 光尘 / 修复晶 ------------------------------ */
    _drawOrbs(game, ox, oy, t) {
      const orbs = game.orbs; if (!orbs || !orbs.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i], x = o.x + ox, y = o.y + oy;
        if (x < -32 || x > W + 32 || y < -32 || y > H + 32) continue;
        const heal = o.type === 'heal', R = o.r || (heal ? 7 : 5.5), ph = num(o.phase, 0), pulse = 0.5 + 0.5 * Math.sin(ph);
        let alpha = 1; if (o.life < 5) alpha = clamp(0.45 + 0.55 * Math.sin(t * 14 + ph), 0, 1);
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
        if (heal) {
          ctx.globalCompositeOperation = 'lighter';
          disc(ctx, 0, 0, R * (2.6 + 0.5 * pulse), 'rgba(125,255,178,' + (0.10 + 0.08 * pulse).toFixed(3) + ')');
          disc(ctx, 0, 0, R * 1.7, 'rgba(125,255,178,0.22)');
          ctx.globalCompositeOperation = 'source-over';
          disc(ctx, 0, 0, R * 0.95, 'rgba(10,40,26,0.9)');
          ringStroke(ctx, 0, 0, R * 0.95, 'rgba(125,255,178,0.9)', 1.6);
          ctx.fillStyle = '#d9ffe9';
          const a = R * 0.56, b = R * 0.2;
          ctx.fillRect(-a, -b, a * 2, b * 2); ctx.fillRect(-b, -a, b * 2, a * 2);
        } else {
          ctx.rotate(t * 1.4 + ph * 0.3);
          const cs = R * (1.0 + 0.12 * pulse), halo = o.magnet ? INK.gold : INK.cyan;
          ctx.globalCompositeOperation = 'lighter';
          disc(ctx, 0, 0, cs * (3.0 + 0.5 * pulse), rgba(halo, 0.09 + 0.06 * pulse));
          disc(ctx, 0, 0, cs * 1.8, rgba(halo, 0.24));
          ctx.beginPath(); ctx.moveTo(0, -cs); ctx.lineTo(cs * 0.78, 0); ctx.lineTo(0, cs); ctx.lineTo(-cs * 0.78, 0); ctx.closePath();
          ctx.fillStyle = 'rgba(214,253,255,0.95)'; ctx.fill();
          ctx.strokeStyle = rgba(halo, 0.95); ctx.lineWidth = 1.4; ctx.stroke();
          disc(ctx, 0, 0, cs * 0.3, 'rgba(255,255,255,0.9)');
        }
        ctx.restore();
      }
    }

    /* ------------------------------ 敌人 ------------------------------ */
    _drawEnemies(game, ox, oy, t) {
      const es = game.enemies; if (!es || !es.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      const plx = game.player.x + ox, ply = game.player.y + oy;
      for (let i = 0; i < es.length; i++) {
        const e = es[i]; if (e.dead) continue;
        const sx = e.x + ox, sy = e.y + oy;
        if (e.isBoss) {
          if (sx < -340 || sx > W + 340 || sy < -340 || sy > H + 340) continue;
          this._drawBoss(e, sx, sy, t);
        } else {
          const m = (e.r || 12) + 36;
          if (sx < -m || sx > W + m || sy < -m || sy > H + m) continue;
          this._drawEnemy(e, sx, sy, t, plx, ply);
        }
      }
    }

    _drawEnemy(e, sx, sy, t, plx, ply) {
      const ctx = this.ctx, r = e.r || 12, color = e.color || '#ff8fa3', hit = clamp(num(e.hitFlash, 0), 0, 1);
      const shape = e.shape || 'circle', elite = !!e.elite, id = num(e.id, 1);
      ctx.save(); ctx.translate(sx, sy);
      /* 外晕（加色） */
      ctx.globalCompositeOperation = 'lighter';
      disc(ctx, 0, 0, r * (2.05 + 0.12 * Math.sin(t * 3 + id)), rgba(elite ? INK.gold : color, elite ? 0.17 : 0.10));
      if (e.burnTime > 0) disc(ctx, 0, 0, r * 1.5, 'rgba(255,140,60,' + (0.10 + 0.06 * Math.sin(t * 18 + id)).toFixed(3) + ')');
      ctx.globalCompositeOperation = 'source-over';
      let rot = num(e.angle, 0);
      const facing = Math.atan2(ply - sy, plx - sx);

      if (shape === 'triangle') {
        rot = facing + Math.sin(t * 2.2 + id) * 0.12;
        ctx.rotate(rot);
        polyPath(ctx, 3, r * 1.28, 0); ctx.fillStyle = rgba(color, 0.26); ctx.fill();
        ctx.strokeStyle = rgba(color, 0.96); ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.stroke();
        polyPath(ctx, 3, r * 0.56, 0); ctx.fillStyle = rgba(mixColor(color, 0.55), 0.62); ctx.fill();
      } else if (shape === 'diamond') {
        ctx.rotate(facing);
        diamondPath(ctx, r * 1.78, r * 1.05, r * 0.82);
        ctx.fillStyle = rgba(color, 0.30); ctx.fill(); ctx.strokeStyle = rgba(color, 0.98); ctx.lineWidth = 1.6; ctx.stroke();
        diamondPath(ctx, r * 1.05, r * 0.4, r * 0.34);
        ctx.fillStyle = 'rgba(255,236,240,0.62)'; ctx.fill();
      } else if (shape === 'hex') {
        ctx.save(); ctx.rotate(t * 0.8 + id);
        ctx.setLineDash([r * 0.55, r * 0.45]);
        ringStroke(ctx, 0, 0, r * 1.42, rgba(color, 0.36), 1.4);
        ctx.setLineDash([]); ctx.restore();
        ctx.rotate(rot);
        polyPath(ctx, 6, r, 0); ctx.fillStyle = rgba(color, 0.2); ctx.fill();
        ctx.strokeStyle = rgba(color, 0.96); ctx.lineWidth = 1.7; ctx.stroke();
        polyPath(ctx, 6, r * 0.62, Math.PI / 6); ctx.fillStyle = rgba(color, 0.3); ctx.fill();
        ctx.strokeStyle = rgba(color, 0.6); ctx.lineWidth = 1; ctx.stroke();
        const charge = e.telegraph > 0 ? clamp(1 - e.telegraph / 0.45, 0, 1) : 0;
        ctx.globalCompositeOperation = 'lighter';
        disc(ctx, 0, 0, r * 0.38 * (1 + 0.3 * charge), rgba(color, 0.55 + 0.35 * charge));
        disc(ctx, 0, 0, r * (0.2 + 0.06 * charge), 'rgba(255,246,232,' + (0.8 + 0.2 * charge).toFixed(3) + ')');
      } else if (shape === 'square') {
        ctx.rotate(rot * 0.6);
        const a = r * 0.84;
        ctx.beginPath(); ctx.rect(-a, -a, a * 2, a * 2);
        ctx.fillStyle = rgba(color, 0.24); ctx.fill(); ctx.strokeStyle = rgba(color, 0.96); ctx.lineWidth = 2.2; ctx.stroke();
        ctx.rotate(-rot * 1.6 + t * 0.5);
        const b = a * 0.56;
        ctx.beginPath(); ctx.rect(-b, -b, b * 2, b * 2);
        ctx.fillStyle = rgba(color, 0.42); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.36)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.rotate(rot); disc(ctx, 0, 0, r * 0.2, rgba(mixColor(color, 0.6), 0.72));
      } else if (shape === 'star') {
        ctx.save(); ctx.rotate(t * 0.4);
        ctx.setLineDash([r * 0.5, r * 0.3]);
        ringStroke(ctx, 0, 0, r * 1.64, 'rgba(255,209,102,0.62)', 1.6);
        ctx.setLineDash([]); ctx.restore();
        ctx.rotate(rot + t * 0.5);
        starPath(ctx, 5, r * 1.32, r * 0.56, -Math.PI / 2);
        ctx.fillStyle = rgba(color, 0.3); ctx.fill(); ctx.strokeStyle = rgba('#ffe9b0', 0.98); ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
        starPath(ctx, 5, r * 0.62, r * 0.26, -Math.PI / 2); ctx.fillStyle = 'rgba(255,246,220,0.62)'; ctx.fill();
      } else { /* circle = 裂核，亦作未知形状兜底 */
        ctx.rotate(rot);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
        ctx.fillStyle = rgba(color, 0.22); ctx.fill(); ctx.strokeStyle = rgba(color, 0.96); ctx.lineWidth = 1.9; ctx.stroke();
        ctx.strokeStyle = rgba(mixColor(color, 0.55), 0.92); ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(-r * 0.72, -r * 0.2); ctx.lineTo(-r * 0.2, 0); ctx.lineTo(r * 0.08, -r * 0.32);
        ctx.lineTo(r * 0.22, r * 0.06); ctx.lineTo(r * 0.74, r * 0.2); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        disc(ctx, r * 0.04, r * 0.04, r * 0.42, rgba(color, 0.42));
        disc(ctx, r * 0.04, r * 0.04, r * 0.2 * (0.9 + 0.2 * Math.sin(t * 6 + id)), 'rgba(255,242,252,0.82)');
      }
      if (hit > 0.01) { ctx.globalCompositeOperation = 'lighter'; disc(ctx, 0, 0, r * 1.14, 'rgba(255,255,255,' + (hit * 0.6).toFixed(3) + ')'); }
      ctx.restore();

      /* 血条（非 Boss） */
      const ratio = clamp(num(e.hp, 0) / Math.max(1, num(e.maxHp, 1)), 0, 1);
      if (ratio < 1 && ratio > 0) {
        const big = elite || r >= 13;
        if (big || ratio < 0.9) {
          const bw = big ? Math.max(28, r * 2.3) : Math.max(14, r * 1.7), bh = big ? 3.2 : 1.6;
          const bx = sx - bw / 2, by = sy - r - (big ? 14 : 9);
          ctx.fillStyle = 'rgba(4,8,18,0.74)'; ctx.fillRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
          ctx.fillStyle = elite ? INK.gold : (ratio < 0.35 ? INK.danger : rgba(mixColor(color, 0.25), 0.95));
          ctx.fillRect(bx, by, bw * ratio, bh);
        }
      }
    }

    /* ------------------------------ Boss 巨构 ------------------------------ */
    _drawBoss(e, sx, sy, t) {
      const ctx = this.ctx, r = e.r || 48, color = e.color || '#ffb24d', hit = clamp(num(e.hitFlash, 0), 0, 1);
      const phase = Math.max(0, e.phaseIdx | 0), model = e.model || 'warden';
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + phase);
      ctx.save(); ctx.translate(sx, sy);
      ctx.globalCompositeOperation = 'lighter';
      disc(ctx, 0, 0, r * (2.75 + 0.15 * pulse), rgba(color, 0.065 + 0.02 * phase + 0.025 * pulse));
      disc(ctx, 0, 0, r * 1.8, rgba(color, 0.08));
      ctx.globalCompositeOperation = 'source-over';
      if (model === 'prism') this._bossPrism(r, t, color, phase);
      else if (model === 'abyss') this._bossAbyss(r, t, color, phase);
      else this._bossWarden(r, t, color, phase);
      if (e.burnTime > 0) {
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 5; k++) {
          const a = t * 2 + k * TAU / 5;
          disc(ctx, Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25, r * 0.22, 'rgba(255,150,70,' + (0.22 + 0.14 * Math.sin(t * 14 + k)).toFixed(3) + ')');
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      this._bossHalos(r, t, color, phase, e.phases ? e.phases.length : 2);
      if (hit > 0.01) { ctx.globalCompositeOperation = 'lighter'; disc(ctx, 0, 0, r * 1.62, 'rgba(255,246,236,' + (hit * 0.42).toFixed(3) + ')'); }
      ctx.restore();
    }

    _bossHalos(r, t, color, phase, maxPhase) {
      const ctx = this.ctx, n = phase + 1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const rr = r * (2.05 + i * 0.2 + 0.035 * Math.sin(t * 2 + i));
        const spin = (i % 2 === 0 ? 1 : -1) * t * (0.38 + i * 0.24);
        const segs = 2 + i, span = (TAU / segs) * 0.6;
        const col = (i === n - 1 && phase > 0) ? mixColor(color, 0.5) : color;
        for (let k = 0; k < segs; k++) {
          const a0 = spin + k * TAU / segs;
          arcStroke(ctx, 0, 0, rr, a0, a0 + span, rgba(col, 0.13), 7);
          arcStroke(ctx, 0, 0, rr, a0, a0 + span, rgba(col, 0.68), 2.2);
        }
      }
      ctx.restore();
    }

    _bossWarden(r, t, color, phase) {
      const ctx = this.ctx, spin = t * (0.35 + 0.08 * phase);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.save(); ctx.rotate(spin);
      ctx.strokeStyle = rgba(color, 0.2); ctx.lineWidth = r * 0.44;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.72, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(color, 0.62); ctx.lineWidth = r * 0.3;
      ctx.setLineDash([r * 0.3, r * 0.24]); ctx.beginPath(); ctx.arc(0, 0, r * 1.72, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
      ctx.save(); ctx.rotate(-spin * 1.6);
      ctx.setLineDash([r * 0.5, r * 0.28]);
      ringStroke(ctx, 0, 0, r * 1.18, rgba(mixColor(color, 0.4), 0.82), 3);
      ctx.setLineDash([]); ctx.restore();
      ctx.restore();
      ringStroke(ctx, 0, 0, r * 1.36, rgba(color, 0.9), 2.4);
      ringStroke(ctx, 0, 0, r * 1.02, rgba(mixColor(color, 0.3), 0.72), 1.6);
      disc(ctx, 0, 0, r * 0.9, 'rgba(24,13,8,0.94)');
      ringStroke(ctx, 0, 0, r * 0.72, rgba(color, 0.5), 1.2);
      ctx.save(); ctx.rotate(spin * 2.2);
      ctx.strokeStyle = rgba(color, 0.42); ctx.lineWidth = 2; ctx.beginPath();
      for (let k = 0; k < 3; k++) { const a = k * TAU / 3; ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); ctx.lineTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); }
      ctx.stroke(); ctx.restore();
      ctx.save(); ctx.rotate(-spin * 2.6); ctx.globalCompositeOperation = 'lighter';
      polyPath(ctx, 3, r * 0.52, 0); ctx.fillStyle = rgba(color, 0.3); ctx.fill();
      ctx.strokeStyle = rgba(mixColor(color, 0.5), 0.95); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
      disc(ctx, 0, 0, r * 0.18, 'rgba(255,246,230,0.92)');
      ctx.restore();
    }

    _bossPrism(r, t, color, phase) {
      const ctx = this.ctx, rot = t * (0.35 + 0.1 * phase);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.rotate(-rot * 0.8);
      ctx.setLineDash([r * 0.16, r * 0.2]);
      ringStroke(ctx, 0, 0, r * 1.95, rgba(color, 0.42), 1.6);
      ctx.setLineDash([]); ctx.restore();
      ringStroke(ctx, 0, 0, r * 1.78, rgba(color, 0.24), 1.0);
      ctx.save(); ctx.rotate(rot);
      const spikes = 8, outer = r * 1.62, inner = r * 0.52, half = Math.PI / spikes, ex = outer * 1.15;
      const traceStar = () => {
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const rr = i % 2 === 0 ? outer * (1 + 0.04 * Math.sin(t * 3 + i)) : inner, a = i * half;
          const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      traceStar();
      ctx.fillStyle = 'rgba(20,8,16,0.92)'; ctx.fill();
      ctx.save(); ctx.clip();
      for (let i = 0; i < spikes * 2; i++) {
        const a = i * half, b = a + half;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * ex, Math.sin(a) * ex); ctx.lineTo(Math.cos(b) * ex, Math.sin(b) * ex); ctx.closePath();
        ctx.fillStyle = rgba(i % 2 === 0 ? mixColor(color, 0.32) : color, i % 2 === 0 ? 0.56 : 0.24); ctx.fill();
      }
      ctx.restore();
      traceStar();
      ctx.strokeStyle = rgba(mixColor(color, 0.5), 0.95); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.rotate(-rot * 1.7);
      starPath(ctx, 6, r * 0.78, r * 0.34, 0);
      ctx.strokeStyle = rgba(mixColor(color, 0.3), 0.82); ctx.lineWidth = 1.6; ctx.stroke();
      ctx.rotate(rot * 2.4);
      disc(ctx, 0, 0, r * 0.34, rgba(color, 0.32));
      diamondPath(ctx, r * 0.36, r * 0.36, r * 0.24);
      ctx.fillStyle = 'rgba(255,240,246,0.92)'; ctx.fill();
      ctx.restore();
    }

    _bossAbyss(r, t, color, phase) {
      const ctx = this.ctx, spin = t * (0.4 + 0.12 * phase);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.save(); ctx.rotate(spin * 0.6);
      ctx.setLineDash([r * 0.9, r * 0.35]);
      ringStroke(ctx, 0, 0, r * 2.1, rgba(color, 0.4), 2.4);
      ctx.setLineDash([]); ctx.restore();
      ctx.save(); ctx.rotate(-spin * 0.9);
      ctx.setLineDash([r * 0.2, r * 0.28]);
      ringStroke(ctx, 0, 0, r * 1.82, 'rgba(255,143,163,0.42)', 1.8);
      ctx.setLineDash([]); ctx.restore();
      ringStroke(ctx, 0, 0, r * 1.5, rgba(color, 0.5), 1.4);
      ctx.lineCap = 'round';
      for (let k = 0; k < 5; k++) {
        const base = spin * 1.5 + k * TAU / 5;
        ctx.beginPath();
        for (let i = 0; i <= 22; i++) {
          const a = base + i * 0.13, rr = r * (0.5 + i * 0.052), x = Math.cos(a) * rr, y = Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(color, 0.12); ctx.lineWidth = 7; ctx.stroke();
        ctx.strokeStyle = rgba(k % 2 === 0 ? color : mixColor(color, 0.35), 0.52); ctx.lineWidth = 2.2; ctx.stroke();
      }
      ctx.restore();
      const bg = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r * 0.74);
      bg.addColorStop(0, 'rgba(0,0,0,0.97)'); bg.addColorStop(0.55, 'rgba(10,4,22,0.95)'); bg.addColorStop(1, rgba(color, 0.36));
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, r * 0.74, 0, TAU); ctx.fill();
      ringStroke(ctx, 0, 0, r * 0.74, rgba(mixColor(color, 0.25), 0.88), 2.2);
      ringStroke(ctx, 0, 0, r * 0.64, 'rgba(255,255,255,0.16)', 1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const pp = 0.5 + 0.5 * Math.sin(t * 4 + phase);
      disc(ctx, 0, 0, r * (0.3 + 0.05 * pp), rgba(color, 0.38));
      disc(ctx, 0, 0, r * 0.16 * (0.9 + 0.2 * pp), 'rgba(250,240,255,0.92)');
      const oa = -t * 2.4;
      disc(ctx, Math.cos(oa) * r * 0.44, Math.sin(oa) * r * 0.44, r * 0.07, 'rgba(255,200,230,0.85)');
      disc(ctx, Math.cos(oa + Math.PI) * r * 0.44, Math.sin(oa + Math.PI) * r * 0.44, r * 0.055, 'rgba(160,235,255,0.85)');
      ctx.restore();
    }

    /* ------------------------------ 扩散环 ------------------------------ */
    _drawRings(game, ox, oy) {
      const rs = game.rings; if (!rs || !rs.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < rs.length; i++) {
        const r = rs[i], maxLife = num(r.maxLife, 0.5);
        const pr = clamp(1 - num(r.life, 0) / Math.max(0.001, maxLife), 0, 1);
        const ease = 1 - (1 - pr) * (1 - pr), rad = lerp(num(r.r, 10), num(r.maxR, 100), ease);
        const alpha = Math.pow(1 - pr, 1.4); if (alpha <= 0.01) continue;
        const x = r.x + ox, y = r.y + oy, m = rad + 30;
        if (x < -m || x > W + m || y < -m || y > H + m) continue;
        const col = r.color || INK.cyan, w = num(r.width, 3) * (1 - 0.55 * pr);
        arcStroke(ctx, x, y, rad, 0, TAU, rgba(col, alpha * 0.16), w * 3.4);
        arcStroke(ctx, x, y, rad, 0, TAU, rgba(col, alpha * 0.92), w);
        arcStroke(ctx, x, y, rad, 0, TAU, rgba('#ffffff', alpha * 0.32), Math.max(0.6, w * 0.3));
      }
      ctx.restore();
    }

    /* ------------------------------ 敌弹（暖色 / 洋红，内核亮白） ------------------------------ */
    _drawEBullets(game, ox, oy) {
      const bs = game.eBullets; if (!bs || !bs.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], x = b.x + ox, y = b.y + oy;
        if (x < -24 || x > W + 24 || y < -24 || y > H + 24) continue;
        const r = b.r || 5.5, col = b.color || '#ff6b9a';
        disc(ctx, x, y, r * 2.9, rgba(col, 0.11));
        disc(ctx, x, y, r * 1.75, rgba(col, 0.27));
        disc(ctx, x, y, r * 1.02, rgba(col, 0.95));
        disc(ctx, x, y, r * 0.5, 'rgba(255,248,240,0.95)');
      }
      ctx.restore();
    }

    /* ------------------------------ 伴飞无人机 ------------------------------ */
    _drawDrones(game, ox, oy, t) {
      const ds = game.drones; if (!ds || !ds.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH, p = game.player;
      const plx = p.x + ox, ply = p.y + oy, active = (game.skillActive || 0) > 0, col = INK.drone;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i], x = d.x + ox, y = d.y + oy;
        if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
        ctx.strokeStyle = rgba(col, active ? 0.26 : 0.11); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(plx, ply); ctx.lineTo(x, y); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(num(d.angle, 0) * 1.5 + t * 1.4);
        disc(ctx, 0, 0, 15, rgba(col, 0.14));
        disc(ctx, 0, 0, 8, rgba(col, 0.28));
        ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(0, 6.5); ctx.lineTo(-8, 0); ctx.lineTo(0, -6.5); ctx.closePath();
        ctx.fillStyle = active ? '#f3e6ff' : '#d9c2ff'; ctx.fill();
        ctx.strokeStyle = rgba(col, 0.95); ctx.lineWidth = 1.4; ctx.stroke();
        disc(ctx, 0, 0, 2.6, 'rgba(255,255,255,0.95)');
        ctx.restore();
      }
      ctx.restore();
    }

    /* ------------------------------ 玩家核心 ------------------------------ */
    _drawPlayer(game, ox, oy, t, ms) {
      const ctx = this.ctx, p = game.player, r = p.r || 15, core = game.core || {};
      const color = core.color || INK.cyan, shape = core.shape || 'diamond';
      const px = p.x + ox, py = p.y + oy, derived = game.derived || {};
      const dash = (game.dashTime || 0) > 0, invuln = (game.invuln || 0) > 0 || (game.dashInvuln || 0) > 0;
      const sh = num(game.shield, 0), smax = num(derived.shieldMax, 0);

      /* 拾取范围提示（极淡） */
      const pr = num(derived.pickupRadius, 0);
      if (pr > 0) {
        ctx.save(); ctx.strokeStyle = rgba(color, 0.075); ctx.lineWidth = 1;
        ctx.setLineDash([5, 16]); ctx.lineDashOffset = -t * 10;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.stroke(); ctx.restore();
      }
      /* 冲刺：残影 + 速度线 */
      if (dash) {
        const dx = num(game.dashDirX, 0), dy = num(game.dashDirY, -1), nx = -dy, ny = dx;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        for (let k = 0; k < 9; k++) {
          const off = (k - 4) * 4.6 + Math.sin(k * 7.3) * 1.5;
          const start = r * 1.2 + ((k * 5) % 4) * 13, len = 34 + ((k * 29) % 23);
          const ax = px - dx * start + nx * off, ay = py - dy * start + ny * off;
          ctx.strokeStyle = rgba(k % 2 ? '#ffffff' : color, 0.34); ctx.lineWidth = k % 2 ? 1.4 : 2;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - dx * len, ay - dy * len); ctx.stroke();
        }
        for (let k = 3; k >= 1; k--) {
          ctx.save(); ctx.translate(px - dx * k * 17, py - dy * k * 17); ctx.rotate(t * 1.2 + k * 0.5);
          ctx.globalAlpha = 0.24 - k * 0.06;
          polyPath(ctx, shape === 'hex' ? 6 : shape === 'triangle' ? 3 : 4, r * 1.15, shape === 'diamond' ? Math.PI / 4 : 0);
          ctx.fillStyle = rgba(color, 0.55); ctx.fill(); ctx.restore();
        }
        ctx.restore();
      }

      ctx.save(); ctx.translate(px, py);
      const breath = 0.5 + 0.5 * Math.sin(t * 3.4);
      if (invuln && !dash) ctx.globalAlpha = 0.36 + 0.64 * (0.5 + 0.5 * Math.sin(t * 34));
      ctx.globalCompositeOperation = 'lighter';
      disc(ctx, 0, 0, r * (3.0 + 0.25 * breath), rgba(color, 0.06 + 0.03 * breath));
      disc(ctx, 0, 0, r * (1.95 + 0.1 * breath), rgba(color, 0.12 + 0.04 * breath));
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.rotate(t * (shape === 'hex' ? 0.35 : 0.75)); ctx.lineJoin = 'round';
      if (shape === 'hex') {
        polyPath(ctx, 6, r * 1.26, 0); ctx.fillStyle = rgba(color, 0.24); ctx.fill();
        ctx.strokeStyle = rgba(color, 0.98); ctx.lineWidth = 2.4; ctx.stroke();
        polyPath(ctx, 6, r * 0.72, Math.PI / 6); ctx.fillStyle = rgba(color, 0.44); ctx.fill();
        ctx.strokeStyle = rgba(mixColor(color, 0.5), 0.85); ctx.lineWidth = 1.6; ctx.stroke();
      } else if (shape === 'triangle') {
        polyPath(ctx, 3, r * 1.42, 0); ctx.fillStyle = rgba(color, 0.26); ctx.fill();
        ctx.strokeStyle = rgba(color, 0.98); ctx.lineWidth = 2.4; ctx.stroke();
        polyPath(ctx, 3, r * 0.74, Math.PI); ctx.fillStyle = rgba(color, 0.46); ctx.fill();
        ctx.strokeStyle = rgba(mixColor(color, 0.5), 0.82); ctx.lineWidth = 1.4; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(0, -r * 1.46); ctx.lineTo(r * 0.96, 0); ctx.lineTo(0, r * 1.46); ctx.lineTo(-r * 0.96, 0); ctx.closePath();
        ctx.fillStyle = rgba(color, 0.26); ctx.fill(); ctx.strokeStyle = rgba(color, 0.98); ctx.lineWidth = 2.4; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(r * 0.5, 0); ctx.lineTo(0, r * 0.8); ctx.lineTo(-r * 0.5, 0); ctx.closePath();
        ctx.fillStyle = rgba(color, 0.5); ctx.fill(); ctx.strokeStyle = rgba(mixColor(color, 0.55), 0.86); ctx.lineWidth = 1.3; ctx.stroke();
      }
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      disc(ctx, 0, 0, r * 0.56, 'rgba(255,255,255,' + (0.2 + 0.08 * breath).toFixed(3) + ')');
      disc(ctx, 0, 0, r * (0.27 + 0.05 * breath), 'rgba(255,252,244,0.95)');
      ctx.rotate(num(p.angle, 0));
      ctx.beginPath(); ctx.moveTo(r * 1.05, -r * 0.28); ctx.lineTo(r * 1.92, 0); ctx.lineTo(r * 1.05, r * 0.28); ctx.closePath();
      ctx.fillStyle = mixColor(color, 0.55); ctx.fill();
      disc(ctx, r * 1.75, 0, r * 0.34, rgba(color, 0.35));
      ctx.restore();

      /* 护盾弧环 + 破裂闪 */
      if (smax > 0.01 && sh > 0.01) {
        const ratio = clamp(sh / smax, 0, 1), rr = r * 2.0 + Math.sin(t * 4.2) * 1.4;
        ctx.save(); ctx.translate(px, py); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        ringStroke(ctx, 0, 0, rr, rgba(INK.blue, 0.14), 4.5);
        for (let i = 0; i < 3; i++) {
          const a0 = t * 1.5 + i * TAU / 3, span = (TAU / 3) * 0.82 * ratio;
          arcStroke(ctx, 0, 0, rr, a0, a0 + span, rgba(INK.blue, 0.2), 8);
          arcStroke(ctx, 0, 0, rr, a0, a0 + span, 'rgba(143,233,255,0.92)', 2.4);
          arcStroke(ctx, 0, 0, rr, a0, a0 + span, 'rgba(255,255,255,0.5)', 0.9);
        }
        if (ratio > 0.99) ringStroke(ctx, 0, 0, rr, 'rgba(143,233,255,' + (0.22 + 0.1 * Math.sin(t * 5)).toFixed(3) + ')', 1.2);
        ctx.restore();
      }
      if (this._prevShield > 0.5 && sh <= 0.01 && smax > 0.01 && game.state === 'playing') this._breakAt = ms;
      this._prevShield = sh;
      const sinceBreak = ms - this._breakAt;
      if (sinceBreak >= 0 && sinceBreak < 260) {
        const k = sinceBreak / 260, rr = r * 2 + k * 36;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        arcStroke(ctx, px, py, rr, 0, TAU, rgba('#bff0ff', (1 - k) * 0.85), 3 * (1 - k) + 0.6);
        arcStroke(ctx, px, py, rr, 0, TAU, rgba(INK.blue, (1 - k) * 0.26), 12 * (1 - k) + 2);
        ctx.restore();
      }
    }

    /* ------------------------------ 玩家子弹 ------------------------------ */
    _drawBullets(game, ox, oy) {
      const bs = game.bullets; if (!bs || !bs.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], x = b.x + ox, y = b.y + oy;
        if (x < -44 || x > W + 44 || y < -44 || y > H + 44) continue;
        const drone = b.source === 'drone', col = b.color || (drone ? INK.drone : INK.cyan), crit = !!b.crit, r = b.r || 4.5;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(b.vy || 0, b.vx || 1)); ctx.globalCompositeOperation = 'lighter';
        if (crit) {
          const R = r * 1.9;
          ctx.fillStyle = rgba(INK.gold, 0.16); ctx.beginPath(); ctx.ellipse(-R * 1.4, 0, R * 3.4, R * 1.5, 0, 0, TAU); ctx.fill();
          disc(ctx, 0, 0, R * 2.1, rgba(INK.gold, 0.3));
          disc(ctx, 0, 0, R * 1.3, 'rgba(255,233,168,0.85)');
          disc(ctx, 0, 0, R * 0.72, 'rgba(255,252,240,1)');
          ringStroke(ctx, 0, 0, R * 1.36, 'rgba(255,243,196,0.95)', 1.6);
        } else if (drone) {
          const R = r * 1.3;
          ctx.fillStyle = rgba(col, 0.2); ctx.beginPath(); ctx.ellipse(-R * 1.6, 0, R * 3.0, R * 1.1, 0, 0, TAU); ctx.fill();
          disc(ctx, 0, 0, R * 2.0, rgba(col, 0.22));
          disc(ctx, 0, 0, R * 1.15, rgba(col, 0.9));
          disc(ctx, 0, 0, R * 0.6, 'rgba(250,240,255,0.95)');
        } else {
          const R = r * 1.35;
          ctx.fillStyle = rgba(col, 0.2); ctx.beginPath(); ctx.ellipse(-R * 1.7, 0, R * 3.2, R * 1.0, 0, 0, TAU); ctx.fill();
          disc(ctx, 0, 0, R * 2.0, rgba(col, 0.24));
          disc(ctx, 0, 0, R * 1.12, rgba(col, 0.92));
          disc(ctx, 0, 0, R * 0.56, 'rgba(245,255,255,0.96)');
          if (b.explosive) ringStroke(ctx, 0, 0, R * 1.62, rgba(INK.gold, 0.5), 1.2);
        }
        ctx.restore();
      }
    }

    /* ------------------------------ 粒子 ------------------------------ */
    _drawParticles(game, ox, oy) {
      const ps = game.particles; if (!ps || !ps.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i], x = p.x + ox, y = p.y + oy;
        if (x < -30 || x > W + 30 || y < -30 || y > H + 30) continue;
        const ratio = clamp(num(p.life, 0) / Math.max(0.001, num(p.maxLife, 1)), 0, 1);
        const col = p.color || '#ffffff', size = p.size || 2, alpha = ratio, shape = p.shape || 'circle';
        if (shape === 'spark') {
          ctx.strokeStyle = rgba(col, alpha * 0.9); ctx.lineWidth = Math.max(0.8, size * 0.75);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - num(p.vx, 0) * 0.045, y - num(p.vy, 0) * 0.045); ctx.stroke();
          disc(ctx, x, y, size * 1.3, rgba(col, alpha * 0.3));
        } else if (shape === 'square') {
          const s = size * (0.5 + 0.6 * ratio);
          ctx.fillStyle = rgba(col, alpha * 0.25); ctx.fillRect(x - s * 1.4, y - s * 1.4, s * 2.8, s * 2.8);
          ctx.fillStyle = rgba(col, alpha * 0.92); ctx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
        } else {
          const s = size * (0.35 + 0.75 * ratio);
          disc(ctx, x, y, s * 2.2, rgba(col, alpha * 0.22));
          disc(ctx, x, y, s * 0.8, rgba(col, alpha * 0.95));
        }
      }
      ctx.restore();
    }

    /* ------------------------------ 伤害 / 治疗飘字 ------------------------------ */
    _drawFloaters(game, ox, oy) {
      const fs = game.floaters; if (!fs || !fs.length) return;
      const ctx = this.ctx, W = this.viewW, H = this.viewH;
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      for (let i = 0; i < fs.length; i++) {
        const f = fs[i], x = f.x + ox, y = f.y + oy;
        if (x < -90 || x > W + 90 || y < -40 || y > H + 40) continue;
        const lr = clamp(num(f.life, 0) / Math.max(0.001, num(f.maxLife, 1)), 0, 1);
        const alpha = Math.min(1, lr * 2.4); if (alpha <= 0.01) continue;
        const crit = !!f.crit, col = f.color || INK.white, txt = f.text === undefined ? '' : String(f.text);
        let size = num(f.size, 13);
        if (crit) size *= 1 + 0.22 * Math.max(0, (lr - 0.72) / 0.28);
        size = Math.round(size);
        ctx.font = (crit ? '800 ' : '700 ') + size + 'px "Trebuchet MS","Segoe UI",system-ui,sans-serif';
        ctx.globalAlpha = alpha;
        if (crit) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rgba(col, 0.5); ctx.fillText(txt, x, y); ctx.globalCompositeOperation = 'source-over'; }
        ctx.lineWidth = crit ? 3.4 : 2.6; ctx.strokeStyle = 'rgba(4,7,18,0.86)'; ctx.strokeText(txt, x, y);
        ctx.fillStyle = crit ? mixColor(col, 0.35) : col; ctx.fillText(txt, x, y);
      }
      ctx.restore();
    }

    /* ------------------------------ 屏幕空间叠加层 ------------------------------ */
    _drawOverlays(game, t) {
      const ctx = this.ctx, W = this.viewW, H = this.viewH, derived = game.derived || {};
      const ratio = clamp(num(game.hp, 1) / Math.max(1, num(derived.maxHp, 100)), 0, 1);
      if (ratio < 0.3 && this._danger) {
        const d = (0.3 - ratio) / 0.3, pulse = 0.7 + 0.3 * Math.sin(t * 6.5);
        ctx.save(); ctx.globalAlpha = clamp(d * pulse, 0, 0.95); ctx.fillStyle = this._danger; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
      const hf = clamp(num(game.hitFlash, 0) / 0.42, 0, 1);
      if (hf > 0.01 && this._hit) {
        ctx.save(); ctx.globalAlpha = hf * 0.85; ctx.fillStyle = this._hit; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
    }
  }

  EA.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);

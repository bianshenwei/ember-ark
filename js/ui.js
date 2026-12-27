/* 余烬方舟 Ember Ark — DOM UI（标题 / 熔炉 / 抽卡 / HUD / 暂停 / 结算 / 帮助）
 * 零外部图标库：所有图标由内联 SVG 程序化绘制（白色线条 + currentColor）。 */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};
  const D = EA.Data;
  const TAU = Math.PI * 2;

  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  function fmtTime(sec) { sec = Math.max(0, Math.floor(sec)); const m = Math.floor(sec / 60), s = sec % 60; return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  /* ------------------------------ 程序化图标 ------------------------------ */
  const GLYPHS = {
    volley: '<circle cx="16" cy="20" r="4" fill="currentColor" stroke="none"/><circle cx="48" cy="20" r="4" fill="currentColor" stroke="none"/><circle cx="32" cy="40" r="4" fill="currentColor" stroke="none"/><path d="M32 46v12M32 6v6"/>',
    focus: '<circle cx="32" cy="32" r="17"/><circle cx="32" cy="32" r="5" fill="currentColor" stroke="none"/><path d="M32 6v10M32 48v10M6 32h10M48 32h10"/>',
    rapid: '<path d="M8 20h18l-7-7M8 32h26l-7-7M8 44h34l-7-7"/>',
    storm: '<path d="M9 44a24 24 0 0 1 46 0M17 46a16 16 0 0 1 30 0M24 48a9 9 0 0 1 16 0"/><circle cx="32" cy="50" r="3" fill="currentColor" stroke="none"/>',
    explosive: '<path d="M32 5l7 19 19 8-19 7-7 20-7-20-19-7 19-8z"/>',
    burn: '<path d="M32 6c4 12 16 17 16 31a16 16 0 0 1-32 0c0-8 6-12 8-20 4 6 6 8 8 12 1-8 2-15 0-23z"/><path d="M32 38c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z"/>',
    heavy: '<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="9" fill="currentColor" stroke="none"/><path d="M32 4v8M32 52v8M4 32h8M52 32h8"/>',
    chain: '<path d="M27 23a10 10 0 0 0-14 14l5 5M37 41a10 10 0 0 0 14-14l-5-5M23 41l18-18"/>',
    shield: '<path d="M32 7l19 7v15c0 13-8 22-19 28-11-6-19-15-19-28V14z"/>',
    retaliate: '<path d="M32 7l19 7v15c0 13-8 22-19 28-11-6-19-15-19-28V14z"/><path d="M32 20v22M23 33l9 9 9-9"/>',
    flash: '<path d="M38 5L17 35h12l-5 24 23-34H34z"/>',
    eternal: '<path d="M32 7l19 7v15c0 13-8 22-19 28-11-6-19-15-19-28V14z"/><circle cx="32" cy="31" r="9"/><circle cx="32" cy="31" r="3" fill="currentColor" stroke="none"/>',
    drone: '<circle cx="32" cy="32" r="7"/><circle cx="12" cy="32" r="4" fill="currentColor" stroke="none"/><circle cx="52" cy="32" r="4" fill="currentColor" stroke="none"/><path d="M16 25a18 18 0 0 0 0 14M48 25a18 18 0 0 1 0 14"/>',
    assault: '<path d="M32 7l10 17H22zM15 30l10 17H5zM49 30l10 17H39z" fill="currentColor" stroke="none"/>',
    guard: '<path d="M32 7l20 8v14c0 13-8 21-20 27-12-6-20-14-20-27V15z"/><path d="M23 32l6 6 12-13"/>',
    queen: '<path d="M12 48h40M14 45l-4-23 12 10 10-19 10 19 12-10-4 23z"/><circle cx="32" cy="38" r="3" fill="currentColor" stroke="none"/>',
    thrusters: '<path d="M18 48l14-16 14 16M18 32l14-16 14 16M32 38v20"/>',
    wake: '<path d="M22 52c-10-8-8-22 2-31 2 8 6 10 8 15 2-11 7-18 13-25 1 14 9 22 9 35 0 11-8 17-16 17-6 0-12-3-16-11z"/><path d="M24 56h20"/>',
    phase: '<path d="M32 7L55 32 32 57 9 32z"/><path d="M22 32l10 10 10-10"/><path d="M22 22h20M22 42h20" opacity=".45"/>',
    momentum: '<ellipse cx="32" cy="35" rx="23" ry="10" transform="rotate(-22 32 35)"/><circle cx="47" cy="19" r="6" fill="currentColor" stroke="none"/><path d="M10 44l-4 8M18 50l-3 7"/>',
    frame: '<rect x="9" y="9" width="46" height="46" rx="11"/><path d="M32 22v20M22 32h20"/>',
    target: '<circle cx="32" cy="32" r="20"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/><path d="M32 4v12M32 48v12M4 32h12M48 32h12"/>',
    magnet: '<path d="M13 10v24a19 19 0 0 0 38 0V10H37v24a5 5 0 0 1-10 0V10z"/><path d="M13 20h14M37 20h14"/>',
    xp: '<path d="M32 6l19 26-19 26L13 32z"/><circle cx="32" cy="32" r="6" fill="currentColor" stroke="none"/>',
    power: '<circle cx="32" cy="32" r="10"/><path d="M32 5v11M32 48v11M5 32h11M48 32h11M13 13l8 8M43 43l8 8M51 13l-8 8M21 43l-8 8"/>',
    coolant: '<path d="M32 5v54M9 18l46 28M55 18L9 46M24 10l8 8 8-8M24 54l8-8 8 8"/>',
    patience: '<path d="M16 7h32M16 57h32M20 7c0 14 9 18 12 25-3 7-12 11-12 25M44 7c0 14-9 18-12 25 3 7 12 11 12 25"/><circle cx="32" cy="36" r="3" fill="currentColor" stroke="none"/>',
    overburn: '<path d="M32 5c3 12 17 18 17 33a17 17 0 0 1-34 0c0-8 5-13 8-20 4 6 5 8 7 12 1-9 3-17 2-25z"/><path d="M32 56v4M20 60l-2 4M44 60l2 4" opacity=".6"/>',
    glass: '<path d="M32 5l19 27-19 27L13 32z"/><path d="M32 5l-4 17 8 8-6 17"/>',
    greed: '<path d="M50 32a18 18 0 1 1-7-14"/><path d="M45 10v10H35"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/>',
    ascetic: '<circle cx="32" cy="32" r="23"/><path d="M16 48L48 16"/>',
    berserk: '<path d="M6 42l15-26 9 15 8-23 8 23 8-15 12 26"/><path d="M20 52h24"/>',
    shortstar: '<path d="M32 6l7 19 20 1-15 13 5 20-17-11-17 11 5-20L5 26l20-1z"/>',
    ring: '<circle cx="32" cy="32" r="23"/><circle cx="32" cy="32" r="13"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/><path d="M32 4v10M32 50v10M4 32h10M50 32h10"/>',
    collapse: '<circle cx="32" cy="32" r="5" fill="currentColor" stroke="none"/><path d="M8 8l16 16M56 8L40 24M8 56l16-16M56 56L40 40"/><path d="M21 24h-10V14M43 24h10V14M21 40h-10v10M43 40h10v10"/>',
    loop: '<path d="M50 32a18 18 0 0 1-31 13M14 32a18 18 0 0 1 31-13"/><path d="M45 9v11H34M19 55V44h11"/>',
    overlord: '<path d="M10 47h44M13 44L8 18l13 11 11-21 11 21 13-11-5 26z"/><circle cx="24" cy="36" r="2.5" fill="currentColor" stroke="none"/><circle cx="40" cy="36" r="2.5" fill="currentColor" stroke="none"/>',
    hyper: '<path d="M7 22l15-13 15 13M7 39l15-13 15 13"/><path d="M47 20l3 8 9 1-7 6 2 10-7-5-8 5 2-10-7-6 9-1z"/>',
    kaleido: '<circle cx="32" cy="32" r="5"/><path d="M32 7l6 15-6 6-6-6zM32 57l6-15-6-6-6 6zM7 32l15-6 6 6-6 6zM57 32l-15-6-6 6 6 6z"/>',
    sacrifice: '<circle cx="32" cy="32" r="5"/><path d="M32 4v11M32 49v11M4 32h11M49 32h11M12 12l8 8M44 44l8 8M52 12l-8 8M20 44l-8 8"/>',
    core_pulse: '<circle cx="32" cy="32" r="23"/><path d="M32 12l15 20-15 20-15-20z"/><circle cx="32" cy="32" r="4" fill="currentColor" stroke="none"/>',
    core_bulwark: '<path d="M32 6l22 12v22L32 58 10 40V18z"/><path d="M32 16l13 7v12L32 47 19 35V23z"/><circle cx="32" cy="31" r="4" fill="currentColor" stroke="none"/>',
    core_swarm: '<path d="M32 14l18 32H14z"/><circle cx="10" cy="14" r="4" fill="currentColor" stroke="none"/><circle cx="54" cy="14" r="4" fill="currentColor" stroke="none"/><path d="M14 22l6-4M50 22l-6-4"/>'
  };
  function iconSvg(name) {
    let key = name;
    if (key === 'pulse') key = 'core_pulse'; else if (key === 'bulwark') key = 'core_bulwark'; else if (key === 'swarm') key = 'core_swarm';
    let body = GLYPHS[key];
    if (!body) {
      const seed = String(name || 'x').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
      body = seed % 2 === 0
        ? '<path d="M32 7l21 13v24L32 57 11 44V20z"/><circle cx="32" cy="32" r="7"/>'
        : '<circle cx="32" cy="32" r="22"/><path d="M32 10l8 22 22 8-22 8-8 22-8-22-22-8 22-8z"/>';
    }
    return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  /* ------------------------------ UI 类 ------------------------------ */
  class UI {
    constructor(app) {
      this.app = app;
      this.overlayRoot = document.getElementById('overlay-root');
      this.hud = document.getElementById('hud');
      this.bannerLayer = document.getElementById('banner-layer');
      this.toastLayer = document.getElementById('toast-layer');
      this.fxVignette = document.getElementById('fx-vignette');
      this.fxHit = document.getElementById('fx-hit');
      this.currentOverlay = 'none';
      this.activeTab = 'meta';
      this.hoverCard = null;
      this._bannerTimer = null;
      this._hudCache = {};
      this._lastOwnedSig = '';
      this.buildHud();
      this.bindEvents();
    }
    get profile() { return this.app.profile; }
    get game() { return this.app.game; }

    /* ---------- 事件委托 ---------- */
    bindEvents() {
      this.overlayRoot.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-action]');
        if (!btn || btn.disabled) return;
        const action = btn.getAttribute('data-action');
        this.app.audio.play('uiClick');
        switch (action) {
          case 'go-hub': this.app.gotoHub(); break;
          case 'back-title': this.app.gotoTitle(); break;
          case 'show-help': this.showHelp(); break;
          case 'close-help': { const h = this.overlayRoot.querySelector('.help-overlay'); if (h) h.remove(); break; }
          case 'hub-tab': this.activeTab = btn.getAttribute('data-tab'); this.renderHub(); break;
          case 'select-core': this.app.selectCore(btn.getAttribute('data-core')); break;
          case 'buy-meta': this.app.buyMeta(btn.getAttribute('data-id')); break;
          case 'toggle-eclipse': this.app.toggleEclipse(btn.getAttribute('data-id')); break;
          case 'start-run': this.app.startRun(); break;
          case 'pick-card': this.app.chooseDraft(Number(btn.getAttribute('data-index'))); break;
          case 'reroll-draft': this.app.rerollDraft(); break;
          case 'skip-draft': this.app.skipDraft(); break;
          case 'resume': this.app.resume(); break;
          case 'abandon': if (window.confirm('确定放弃本次远征并结算余烬吗？本次进度不会保留。')) this.app.abandonRun(); break;
          case 'toggle-sfx': this.app.toggleSfx(); this.refreshSettingsUI(); break;
          case 'toggle-music': this.app.toggleMusic(); this.refreshSettingsUI(); break;
          case 'toggle-mute': this.app.toggleSfx(); break;
          case 'continue-endless': this.app.continueEndless(); break;
          case 'replay': this.app.replay(); break;
          case 'return-hub': this.app.returnHub(); break;
          case 'reset-save': if (window.confirm('确定清空本地存档？所有余烬、熔炉强化与记录都会消失。')) this.app.resetProfile(); break;
          case 'export-save': this.app.exportSave(); break;
          case 'import-save': { const inp = this.overlayRoot.querySelector('#import-code'); this.app.importSave(inp ? inp.value : (this._importValue || '')); break; }
          case 'copy-code': this.app.copyExportCode(); break;
          default: break;
        }
      });
      this.overlayRoot.addEventListener('input', (ev) => {
        if (ev.target && ev.target.id === 'import-code') this._importValue = ev.target.value;
      });
      this.overlayRoot.addEventListener('mouseover', (ev) => {
        const card = ev.target.closest && ev.target.closest('.draft-card');
        if (card && card !== this.hoverCard) { this.hoverCard = card; this.app.audio.play('cardHover'); }
      });
      const pauseBtn = this.hud.querySelector('#btn-hud-pause');
      if (pauseBtn) pauseBtn.addEventListener('click', () => this.app.togglePause());
      const muteBtn = this.hud.querySelector('#btn-hud-mute');
      if (muteBtn) muteBtn.addEventListener('click', () => { this.app.toggleSfx(); this.refreshHudAudio(); });
      const skillBtn = this.hud.querySelector('#hud-skill');
      if (skillBtn) skillBtn.addEventListener('click', () => this.app.useSkill());
    }
    refreshHudAudio() {
      const b = this.hud.querySelector('#btn-hud-mute'); if (!b) return;
      const on = this.app.audio.sfxEnabled !== false;
      b.classList.toggle('off', !on); b.textContent = on ? '♪' : '♪̸'; b.title = on ? '音效：开 (M)' : '音效：关 (M)';
    }

    /* ---------- 标题 ---------- */
    showTitle() {
      this.currentOverlay = 'title';
      this.hud.classList.add('hidden');
      this.fxVignette.style.opacity = '0'; this.fxHit.style.opacity = '0';
      const p = this.profile, r = p.records;
      const s = this.app.audio;
      const feats = [
        ['#4de8e0', '<b>三枚核心，三种资源循环</b>：脉冲核蓄能爆发、壁垒核以盾震击、蜂群核过载机群。'],
        ['#ff9642', '<b>七种流派 · 四十条回路</b>：一阶根 → 二阶分支 → 三阶终阶 → 七道配方触发的金色共鸣。'],
        ['#ffd166', '<b>红字代价不是装饰</b>：熔核引擎以生命换火力，狂战回路失去护盾却把失血变成伤害。'],
        ['#b388ff', '<b>数值护栏 + 星蚀规则</b>：加权三选一、可重掷、可跳过，五条规则型难度只改规则并提高余烬倍率。']
      ];
      this.overlayRoot.innerHTML = `
      <section class="screen screen-title" id="screen-title">
        <div class="title-wrap">
          <div class="title-main">
            <div class="eyebrow">DEEP-SPACE ROGUELITE SURVIVOR · 深空几何肉鸽</div>
            <h1 class="logo">余烬方舟</h1>
            <div class="logo-en">EMBER ARK</div>
            <p class="tagline">驾驭一枚即将熄灭的核心，在坍缩的星海里收集<b>余烬</b>。<br>四十条回路、七道共鸣配方——把每一次升级，拼成只属于你的方舟。</p>
            <div class="title-actions">
              <button class="btn primary big" data-action="go-hub">开始远征</button>
              <button class="btn ghost" data-action="show-help">玩法说明</button>
            </div>
            <div class="title-tags">
              <span class="chip">3 枚核心</span><span class="chip">7 大流派</span><span class="chip">40 条回路</span><span class="chip">7 个共鸣配方</span><span class="chip">3 位首领</span><span class="chip">12 波 · 可无限</span>
            </div>
          </div>
          <aside class="title-side">
            <div class="title-stats glass">
              <h3>远征档案 · EXPEDITION LOG</h3>
              <div class="stat-row"><span>最高波次</span><b>${r.bestWave ? '第 ' + r.bestWave + ' 波' : '—'}</b></div>
              <div class="stat-row"><span>单局最多击破</span><b>${r.bestKills ? fmt(r.bestKills) : '—'}</b></div>
              <div class="stat-row"><span>余烬钱包</span><b class="ember">◈ ${fmt(p.wallet)}</b></div>
              <div class="stat-row"><span>远征次数 / 通关</span><b>${r.totalRuns} / ${r.wins}</b></div>
            </div>
            <div class="feature-list glass">
              ${feats.map((f) => `<div class="feature-item"><span class="feature-dot" style="--c:${f[0]}"></span><div>${f[1]}</div></div>`).join('')}
            </div>
            <div class="title-footer"><span>WORKING TITLE · v${D.VERSION}</span><span>WASD 移动 · 自动射击 · E 核心技</span></div>
          </aside>
        </div>
      </section>`;
    }

    /* ---------- 熔炉 Hub ---------- */
    showHub() { this.currentOverlay = 'hub'; this.hud.classList.add('hidden'); this.renderHub(); }
    renderHub() {
      const p = this.profile, wallet = p.wallet, sel = p.lastCore || 'pulse';
      const tabs = [['meta', '熔炉强化'], ['eclipse', '星蚀刻印'], ['archive', '档案与术语']];
      const coresHtml = Object.values(D.CORES).map((c) => `
        <button class="core-card ${c.id === sel ? 'selected' : ''}" style="--core-color:${c.color}" data-action="select-core" data-core="${c.id}">
          <div class="core-head"><div class="core-glyph">${iconSvg(c.id)}</div><div><div class="core-name">${c.name}</div><div class="core-sub">${c.en} · ${c.tag}</div></div></div>
          <div class="core-desc">${c.desc}</div>
          <div class="core-stats"><span class="core-stat">生命 ${c.hp}</span><span class="core-stat">护盾 ${c.shield || '—'}</span><span class="core-stat">移速 ${c.speed}</span><span class="core-stat">主武器 ${c.shootInterval}s / ${c.damage} 伤</span></div>
          <div class="core-skill"><b>${c.skillName}（E）</b>：${c.skillDesc}</div>
        </button>`).join('');

      let bodyHtml = '';
      if (this.activeTab === 'meta') {
        const cards = D.META.map((mi) => {
          const lv = p.meta[mi.id] || 0; const maxed = lv >= mi.maxLevel; const cost = maxed ? null : mi.costs[lv];
          const can = !maxed && wallet >= cost;
          let pips = ''; for (let i = 0; i < mi.maxLevel; i++) pips += `<span class="pip ${i < lv ? 'on' : ''}"></span>`;
          return `<div class="meta-card ${maxed ? 'maxed' : ''}" style="--meta-color:${mi.color}">
            <div class="meta-head"><span class="meta-name">${mi.name}</span><span class="meta-cat">${mi.category}</span></div>
            <div class="meta-pips">${pips}</div>
            <div class="meta-desc">${mi.desc}<br><span class="muted">永久生效 · 适用于所有核心与主要流派</span></div>
            <div class="meta-foot"><span class="meta-level">${maxed ? '已满级' : 'Lv.' + lv + ' → ' + (lv + 1)}</span>
              <button class="meta-buy" data-action="buy-meta" data-id="${mi.id}" ${can ? '' : 'disabled'}>${maxed ? '✦ 已满级' : '◈ ' + cost}</button></div>
          </div>`;
        }).join('');
        bodyHtml = `<div class="hub-section"><div class="hub-section-title"><h2>天穹熔炉</h2><p>余烬入账后永久生效 · 首级 25~40，先买哪一个由你决定</p></div><div class="meta-grid">${cards}</div>
          <div class="eclipse-summary"><div>当前余烬获取倍率：熔炉「余烬共鸣」×${(1 + 0.1 * (p.meta.ember || 0)).toFixed(2)}<small>结算时与星蚀倍率相乘</small></div><b>◈ ${fmt(wallet)}</b></div></div>`;
      } else if (this.activeTab === 'eclipse') {
        const list = D.ECLIPSES.map((e) => {
          const on = p.eclipses.indexOf(e.id) >= 0;
          return `<button class="eclipse-card ${on ? 'on' : ''}" style="--e-color:${e.color}" data-action="toggle-eclipse" data-id="${e.id}">
            <span class="eclipse-check">✓</span><span class="eclipse-info"><span class="eclipse-name">${e.name}</span><span class="eclipse-desc">${e.desc}</span></span><span class="eclipse-bonus">余烬 +${Math.round(e.bonus * 100)}%</span></button>`;
        }).join('');
        const mult = 1 + p.eclipses.reduce((a, id) => a + (D.ECLIPSE_MAP[id] ? D.ECLIPSE_MAP[id].bonus : 0), 0);
        bodyHtml = `<div class="hub-section"><div class="hub-section-title"><h2>星蚀刻印</h2><p>规则型难度：只改一条规则，不是单纯加血加攻 · 可随时勾选</p></div><div class="eclipse-list">${list}</div>
          <div class="eclipse-summary"><div>已选 ${p.eclipses.length} / ${D.ECLIPSES.length} 道刻印 · 余烬倍率 <b>×${mult.toFixed(2)}</b><small>与熔炉余烬加成相乘；难度越高，单局结算越多</small></div><b>◈ ×${mult.toFixed(2)}</b></div></div>`;
      } else {
        const r = p.records;
        const controls = D.HELP.controls.map((c) => `<div class="control-row"><span>${esc(c[1])}</span><kbd>${esc(c[0])}</kbd></div>`).join('');
        const glossary = D.GLOSSARY.map((g) => `<div class="glossary-item"><b>${esc(g.term)}</b>${esc(g.desc)}</div>`).join('');
        const code = this.app.exportCode ? this.app.exportCode() : '';
        bodyHtml = `<div class="hub-section"><div class="hub-section-title"><h2>远征档案</h2><p>本地存档：自动保存到浏览器 localStorage · 不上传</p></div>
          <div class="archive-top">
            <div class="archive-box"><span>最高波次</span><b>${r.bestWave ? '第 ' + r.bestWave + ' 波' : '—'}</b></div>
            <div class="archive-box"><span>单局最多击破</span><b>${r.bestKills ? fmt(r.bestKills) : '—'}</b></div>
            <div class="archive-box"><span>单局最多余烬</span><b class="ember">${r.bestEmbers ? '◈ ' + fmt(r.bestEmbers) : '—'}</b></div>
            <div class="archive-box"><span>累计出征 / 通关</span><b>${r.totalRuns} / ${r.wins}</b></div>
            <div class="archive-box"><span>累计获得余烬</span><b class="ember">◈ ${fmt(r.totalEmbers)}</b></div>
            <div class="archive-box"><span>最快通关</span><b>${r.bestTime ? fmtTime(r.bestTime) : '—'}</b></div>
          </div>
          <div class="archive-cols"><div class="archive-card"><h3>操作与规则</h3>${controls}<p class="settings-note">${esc(D.HELP.loop)}</p></div><div class="archive-card"><h3>术语表 · GLOSSARY</h3>${glossary}</div></div>
          <div class="archive-card" style="margin-top:14px"><h3>存档管理</h3><div class="setting-row"><button class="btn small" data-action="export-save">复制存档码</button><span class="muted" style="font-size:12px">存档码可在另一台电脑/浏览器导入；请妥善保管，任何拿到码的人都能读取进度。</span><button class="btn small danger" data-action="reset-save" style="margin-left:auto">重置存档</button></div>
          ${this.app.showImport ? `<div class="setting-row"><input id="import-code" type="text" placeholder="粘贴存档码以导入…" style="flex:1;min-width:180px;padding:8px 10px;border-radius:9px;border:1px solid var(--line);background:rgba(5,9,20,.6);color:var(--text);font-size:12px" autocomplete="off"><button class="btn small cyan" data-action="import-save">导入</button></div>` : ''}
          </div></div>`;
      }

      const pSel = D.CORES[sel];
      const eclipseBonus = p.eclipses.reduce((a, id) => a + (D.ECLIPSE_MAP[id] ? D.ECLIPSE_MAP[id].bonus : 0), 0);
      const emberMult = (1 + 0.1 * (p.meta.ember || 0)) * (1 + (this.activeTab === 'eclipse' ? eclipseBonus : p.eclipses.reduce((a, id) => a + D.ECLIPSE_MAP[id].bonus, 0)));
      this.overlayRoot.innerHTML = `
      <section class="screen screen-hub" id="screen-hub">
        <div class="hub-wrap">
          <header class="hub-header">
            <div class="hub-brand"><div class="brand-mark">烬</div><div><div class="hub-brand-name">余烬方舟</div><div class="hub-brand-sub">EMBER ARK · 远征准备</div></div></div>
            <div class="wallet" title="余烬钱包：结算入账，用于熔炉永久强化"><span class="wallet-icon"></span>◈ ${fmt(wallet)} 余烬</div>
            <nav class="hub-tabs" aria-label="熔炉页签">${tabs.map((t) => `<button class="hub-tab ${this.activeTab === t[0] ? 'active' : ''}" data-action="hub-tab" data-tab="${t[0]}">${t[1]}</button>`).join('')}</nav>
            <button class="icon-btn" data-action="show-help" title="玩法说明">?</button>
            <button class="icon-btn" data-action="back-title" title="返回标题">⟵</button>
          </header>
          <div class="hub-body">
            <aside class="panel core-panel">
              <div class="panel-title"><h2>选择核心</h2><small>CORE · 3 选 1</small></div>
              ${coresHtml}
            </aside>
            <div class="hub-content-wrap">
              <div class="panel hub-content">${bodyHtml}</div>
              <div class="hub-bottom">
                <div class="start-summary"><div class="sum-line"><b>${pSel.name} · ${pSel.tag}</b><span>最高单局波次 ${p.records.bestWave ? '第 ' + p.records.bestWave + ' 波' : '尚未出征'}</span></div><div>星蚀已选 ${p.eclipses.length} 道 · 预估余烬倍率 <span class="gold">×${((1 + 0.1 * (p.meta.ember || 0)) * (1 + eclipseBonus)).toFixed(2)}</span> · 首次击破首领后即可回熔炉购买强化</div></div>
                <button class="btn primary big" data-action="start-run">开始远征　▶</button>
              </div>
            </div>
          </div>
        </div>
      </section>`;
    }

    /* ---------- 抽卡 ---------- */
    tierLabel(mod) {
      if (mod.tier === 1) return '一阶 · 根';
      if (mod.tier === 2) return '二阶 · 分支';
      if (mod.tier === 3) return '三阶 · 终阶';
      if (mod.tier === 4) return '共鸣 · 配方';
      if (mod.school === 'risk') return '禁忌 · 代价';
      return '通用 · 稳定';
    }
    showDraft(game) {
      this.currentOverlay = 'draft';
      this.clearBanner();
      const choices = game.draftChoices;
      const cards = choices.map((mod, i) => {
        const school = D.SCHOOLS[mod.school], rarity = D.RARITY[mod.rarity];
        const lv = game.owned[mod.id] || 0;
        const lvText = mod.maxLevel > 1 ? `Lv.${lv} → ${lv + 1} / ${mod.maxLevel}` : (mod.tier === 4 ? '共鸣回路 · 唯一' : (mod.school === 'risk' ? '禁忌回路 · 唯一' : '新回路 · Lv.1'));
        const pros = (mod.pros || []).map((p) => `<div class="card-line pro"><span class="sign">+</span><span>${esc(p)}</span></div>`).join('');
        const cons = (mod.cons || []).map((p) => `<div class="card-line con"><span class="sign">!</span><span>${esc(p)}</span></div>`).join('');
        return `<button class="draft-card rarity-${mod.rarity} ${mod.risk ? 'risk' : ''}" data-action="pick-card" data-index="${i}" style="--school-color:${school.color};--rarity-color:${rarity.color}">
          <div class="card-hotkey">${i + 1}</div>
          <div class="card-top"><span class="school-tag">${school.name}</span><span class="rarity-tag">${rarity.name}</span><span class="tier-label">${this.tierLabel(mod)}</span></div>
          <div class="card-icon">${iconSvg(mod.icon)}</div>
          <div class="card-name">${mod.name}</div>
          <div class="card-level">${lvText}${mod.tier === 4 ? ' · 满足配方' : ''}</div>
          <div class="card-short">${esc(mod.short)}</div>
          <div class="card-details">${pros}${cons}</div>
        </button>`;
      }).join('');
      this.overlayRoot.innerHTML = `
      <div class="overlay draft-overlay" id="overlay-draft">
        <div class="draft-panel">
          <div class="draft-head">
            <div class="draft-eyebrow">CHOOSE A CIRCUIT · 构筑升级</div>
            <h2 class="draft-title">等级提升 · Lv.${game.level}</h2>
            <div class="draft-sub">选择 1 条回路加入构筑（点击卡片或按数字键 1~${Math.max(1, choices.length)}） · 蓝色为收益，红色为代价</div>
          </div>
          <div class="draft-cards">${cards || '<div class="glass" style="padding:24px 30px;text-align:center;color:var(--muted)">所有回路都已到达上限——跳过可获得余烬。</div>'}</div>
          <div class="draft-actions">
            <button class="btn small ghost" data-action="reroll-draft" ${game.rerolls > 0 ? '' : 'disabled'} title="按 R 重掷全部候选">重掷候选（R）· 剩余 ${game.rerolls}</button>
            <button class="btn small ghost" data-action="skip-draft">跳过 · 余烬 +8</button>
          </div>
          <div class="draft-foot">已拥有 ${Object.keys(game.owned).length} 种回路 · 选牌时游戏暂停 · 重掷会刷新全部候选 · 每击破一位首领奖励 1 次重掷</div>
        </div>
      </div>`;
    }
    hideDraft() {
      if (this.currentOverlay === 'draft') { this.overlayRoot.innerHTML = ''; this.currentOverlay = 'run'; }
    }

    /* ---------- HUD ---------- */
    buildHud() {
      this.hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-left hud-block">
          <div class="hud-core-row"><span class="hud-core-name" id="hud-core-name">脉冲核</span><span class="hud-core-tag" id="hud-core-tag">均衡 · 远程</span></div>
          <div class="xp-track"><div class="xp-fill" id="hud-xp-fill"></div></div>
          <div class="xp-label"><span id="hud-level">Lv.1</span><span id="hud-xp-text">0 / 70</span></div>
        </div>
        <div class="hud-center">
          <div class="wave-label" id="hud-wave-label">第 1 波</div>
          <div class="wave-track"><div class="wave-fill" id="hud-wave-fill"></div></div>
          <div class="wave-sub" id="hud-wave-sub">击破 0 / 20</div>
          <div class="boss-bar" id="hud-boss"><div class="boss-title"><span class="boss-name" id="hud-boss-name"></span><span class="boss-phase" id="hud-boss-phase"></span></div><div class="boss-track"><div class="boss-fill" id="hud-boss-fill"></div></div></div>
        </div>
        <div class="hud-right">
          <div class="hud-stat"><span>余烬预估</span><b class="ember" id="hud-embers">+0</b></div>
          <div class="hud-stat"><span>击破</span><b id="hud-kills">0</b></div>
          <button class="hud-icon-btn" id="btn-hud-mute" title="音效开关 (M)">♪</button>
          <button class="hud-icon-btn" id="btn-hud-pause" title="暂停 (Esc / P)">❚❚</button>
        </div>
      </div>
      <div class="hud-bottom">
        <div class="owned-strip" id="hud-owned"></div>
        <div class="vitals-row">
          <div class="hp-panel">
            <div class="hp-labels"><span>机体值 <b id="hud-hp-text">100 / 100</b></span><span id="hud-shield-text">护盾 —</span></div>
            <div class="hp-track"><div class="hp-fill" id="hud-hp-fill"></div></div>
            <div class="shield-track"><div class="shield-fill" id="hud-shield-fill"></div></div>
          </div>
          <div class="skill-cluster">
            <div class="dash-box"><div>冲刺 <span id="hud-dash-state" class="muted">Space / 右键</span></div><div class="mini-track"><div class="mini-fill" id="hud-dash-fill"></div></div></div>
            <button class="skill-btn" id="hud-skill" title="释放核心技 (E)"><div class="skill-name"><span><span class="skill-key">E</span><span id="hud-skill-name">核心技</span></span><span class="skill-state" id="hud-skill-state">就绪</span></div><div class="mini-track"><div class="mini-fill" id="hud-skill-fill"></div></div></button>
          </div>
        </div>
        <div class="telemetry" id="hud-telemetry"></div>
      </div>`;
      const ids = ['hud-core-name','hud-core-tag','hud-xp-fill','hud-level','hud-xp-text','hud-wave-label','hud-wave-fill','hud-wave-sub','hud-boss','hud-boss-name','hud-boss-phase','hud-boss-fill','hud-embers','hud-kills','hud-owned','hud-hp-text','hud-hp-fill','hud-shield-text','hud-shield-fill','hud-dash-state','hud-dash-fill','hud-skill','hud-skill-name','hud-skill-state','hud-skill-fill','hud-telemetry','btn-hud-mute'];
      this.el = {}; ids.forEach((id) => { this.el[id] = this.hud.querySelector('#' + id); });
    }
    showHud() {
      this.hud.classList.remove('hidden'); this._hudCache = {}; this._lastOwnedSig = '';
      this.el['hud-skill'].style.setProperty('--core-color', this.game.core.color);
      this.refreshHudAudio();
    }
    setH(id, val) { if (this._hudCache[id] !== val) { if (this.el[id]) this.el[id].textContent = val; this._hudCache[id] = val; } }
    setW(id, pct) { const val = Math.max(0, Math.min(100, pct)).toFixed(1) + '%'; if (this._hudCache[id] !== val) { this.el[id].style.width = val; this._hudCache[id] = val; } }
    updateHud(game) {
      if (!game || !game.core || this.hud.classList.contains('hidden')) return;
      const d = game.derived, p = this.player || game.player;
      this.setH('hud-core-name', game.core.name); this.setH('hud-core-tag', game.core.tag);
      this.setW('hud-xp-fill', Math.max(0, (game.xp / game.xpNext) * 100));
      this.setH('hud-level', 'Lv.' + game.level); this.setH('hud-xp-text', Math.floor(game.xp) + ' / ' + game.xpNext);
      const wave = game.wave, endless = game.endless;
      let waveLabel = endless ? `无尽 · 第 ${wave} 波` : `第 ${wave} 波 / ${D.WAVES.total}`;
      if (game.waveIsBoss && game.boss) waveLabel = (wave >= D.WAVES.total && !endless ? '终焉之战' : '首领战') + ` · 第 ${wave} 波`;
      this.setH('hud-wave-label', waveLabel);
      this.setW('hud-wave-fill', game.waveProgress() * 100);
      if (game.waveIsBoss && game.boss) this.setH('hud-wave-sub', `击败 ${game.boss.title} · ${game.boss.name} · 阶段 ${game.boss.phaseIdx + 1}/${game.boss.phases.length + 1}`);
      else this.setH('hud-wave-sub', `击破 ${game.waveKills} / ${game.waveQuota} · 剩余 ${Math.max(0, Math.ceil(game.waveMaxTime - game.waveTime))}s`);
      if (game.boss) {
        if (!this.el['hud-boss'].classList.contains('show')) this.el['hud-boss'].classList.add('show');
        this.setH('hud-boss-name', `${game.boss.title} · ${game.boss.name}`);
        this.setH('hud-boss-phase', `阶段 ${game.boss.phaseIdx + 1} / ${game.boss.phases.length + 1}`);
        this.setW('hud-boss-fill', (game.boss.hp / game.boss.maxHp) * 100);
      } else if (this.el['hud-boss'].classList.contains('show')) this.el['hud-boss'].classList.remove('show');
      this.setH('hud-embers', '+' + fmt(game.totalEmbers())); this.setH('hud-kills', fmt(game.kills));
      const ratio = Math.max(0, game.hp / d.maxHp);
      this.setH('hud-hp-text', `${Math.ceil(game.hp)} / ${d.maxHp}`);
      this.setW('hud-hp-fill', ratio * 100);
      if ((ratio < 0.3) !== this.el['hud-hp-fill'].classList.contains('low')) this.el['hud-hp-fill'].classList.toggle('low', ratio < 0.3);
      if (d.shieldMax > 0) {
        this.setH('hud-shield-text', `护盾 ${Math.ceil(game.shield)} / ${d.shieldMax}`);
        this.setW('hud-shield-fill', (game.shield / d.shieldMax) * 100);
      } else { this.setH('hud-shield-text', '护盾 —'); this.setW('hud-shield-fill', 0); }
      // 冲刺 / 技能
      const dashMax = 2.2 * game.stats.dashCooldownMult;
      const dashReady = game.dashCd <= 0;
      this.setH('hud-dash-state', dashReady ? '就绪' : (game.dashCd).toFixed(1) + 's');
      this.setW('hud-dash-fill', dashReady ? 100 : (1 - game.dashCd / dashMax) * 100);
      const sk = game.core.skill; let skState = '就绪', skFill = 100, ready = false;
      if (sk === 'nova') { skFill = game.charge; ready = game.charge >= 100; skState = ready ? '满能 · 按 E' : Math.floor(game.charge) + '%'; }
      else if (sk === 'quakearmor') { ready = game.skillCooldown <= 0 && game.shield >= 20; skFill = game.skillCooldown > 0 ? (1 - game.skillCooldown / 3) * 100 : (game.shield >= 20 ? 100 : (game.shield / 20) * 100); skState = game.skillCooldown > 0 ? '冷却 ' + game.skillCooldown.toFixed(1) + 's' : (ready ? '就绪' : '护盾不足'); }
      else if (sk === 'hiveOverdrive') { if (game.skillActive > 0) { ready = true; skFill = (game.skillActive / 6) * 100; skState = '过载 ' + game.skillActive.toFixed(1) + 's'; } else { ready = game.skillCooldown <= 0; skFill = ready ? 100 : (1 - game.skillCooldown / 14) * 100; skState = ready ? '就绪' : '冷却 ' + Math.ceil(game.skillCooldown) + 's'; } }
      this.setH('hud-skill-name', game.core.skillName); this.setH('hud-skill-state', skState); this.setW('hud-skill-fill', skFill);
      if (ready !== this.el['hud-skill'].classList.contains('ready')) this.el['hud-skill'].classList.toggle('ready', ready);
      // 遥测
      const wd = game.core.damage * game.stats.damageMult * game.dynamicDamageMult();
      const interval = game.derived.shootIntervalBase / (game.stats.fireRateMult * game.dynamicFireRateMult());
      const tele = `伤害 <b>${wd.toFixed(1)}</b> · 射速 <b>${(1 / interval).toFixed(1)}/s</b> · 弹丸 <b>${game.core.projectileCount + game.stats.projectileAdd}</b> · 暴击 <b>${Math.round(game.derived.critChance * 100)}%</b> · 移速 <b>${Math.round(game.effectiveSpeed())}</b> · 无人机 <b>${game.getDroneCount()}</b>` + (game.rerolls > 0 && game.stats.flags.patience ? ` · 守拙 <b>+${Math.round(game.rerolls * 8)}%</b>` : '') + (game.stats.flags.momentum ? ` · 动量 <b>${game.momentumStacks}/20</b>` : '') + (game.stats.flags.barrageStorm ? ` · 弹幕 <b>${game.barrageStacks}/10</b>` : '');
      if (this._hudCache.tele !== tele) { this.el['hud-telemetry'].innerHTML = tele; this._hudCache.tele = tele; }
      // 已拥有回路条
      const sig = Object.keys(game.owned).map((id) => id + ':' + game.owned[id]).join(',');
      if (sig !== this._lastOwnedSig) {
        this._lastOwnedSig = sig;
        this.el['hud-owned'].innerHTML = game.acquiredOrder.map((id) => {
          const mod = D.MODULE_MAP[id], lv = game.owned[id] || 0, color = D.SCHOOLS[mod.school].color;
          return `<div class="owned-chip" style="--c:${color}" title="${mod.name}${lv > 1 ? ' Lv.' + lv : ''}">${iconSvg(mod.icon)}${lv > 1 ? `<span class="lvl">${lv}</span>` : ''}</div>`;
        }).join('');
      }
      // 低血暗角 / 受击红闪
      const vig = Math.max(0, (0.36 - ratio) / 0.36);
      this.fxVignette.style.opacity = vig > 0 ? (vig * 0.9).toFixed(2) : '0';
      this.fxHit.style.opacity = Math.min(0.6, (game.hitFlash || 0) * 1.35).toFixed(2);
    }

    /* ---------- 暂停 ---------- */
    showPause(game) {
      this.currentOverlay = 'pause';
      this.clearBanner();
      const sum = game.getSummary(); const p = this.profile; const s = p.settings;
      this.overlayRoot.innerHTML = `
      <div class="overlay" id="overlay-pause">
        <div class="modal">
          <div class="eyebrow">PAUSED · 远征暂停</div>
          <h2>星海暂歇</h2>
          <p class="modal-sub">${game.core.name} · ${game.core.tag} · 当前构筑 ${Object.keys(game.owned).length} 种回路</p>
          <div class="pause-grid">
            <div class="pause-cell"><span>波次</span><b>第 ${sum.wave} 波</b></div>
            <div class="pause-cell"><span>等级</span><b>Lv.${sum.level}</b></div>
            <div class="pause-cell"><span>击破</span><b>${fmt(sum.kills)}</b></div>
            <div class="pause-cell"><span>余烬预估</span><b class="ember">◈ ${fmt(sum.totalEmbers)}</b></div>
          </div>
          <div class="archive-card">
            <h3>操作提示</h3>
            ${D.HELP.controls.map((c) => `<div class="control-row"><span>${esc(c[1])}</span><kbd>${esc(c[0])}</kbd></div>`).join('')}
          </div>
          <div class="setting-row">
            <button class="btn small ghost" data-action="toggle-sfx">音效：${s.sfx ? '开' : '关'}</button>
            <button class="btn small ghost" data-action="toggle-music">配乐：${s.music ? '开' : '关'}</button>
            <span class="muted" style="font-size:12px">设置会自动保存</span>
          </div>
          <p class="settings-note">放弃远征或返回熔炉时，会按当前进度结算余烬并立即入账；进入暂停本身不会结算。</p>
          <div class="modal-actions"><button class="btn danger" data-action="abandon">放弃并结算</button><span class="spacer"></span><button class="btn primary" data-action="resume">继续远征（Esc）</button></div>
        </div>
      </div>`;
    }
    hidePause() { if (this.currentOverlay === 'pause') { this.overlayRoot.innerHTML = ''; this.currentOverlay = 'run'; } }

    /* ---------- 结算 ---------- */
    showResult(game, summary, delta, opts) {
      this.currentOverlay = 'result';
      opts = opts || {};
      this.clearBanner();
      this.hud.classList.add('hidden');
      this.fxVignette.style.opacity = '0'; this.fxHit.style.opacity = '0';
      const p = this.profile; const won = summary.won; const endless = summary.endless;
      const heading = won ? (endless ? '无尽终结 · 余烬未熄' : '终焉已破 · 航程完成') : '核心熄灭 · 远征终止';
      const sub = won ? (endless ? `你在无尽狂潮中坚持到了第 ${summary.wave} 波。` : '吞星者已被击落。你可以带着余烬返回熔炉，也可以继续潜入无尽狂潮。') : `你在第 ${summary.wave} 波倒下，但每一次远征都会留下余烬。`;
      const b = summary.breakdown;
      const chips = [['波次', b.wave], ['首领', b.boss], ['击破', b.kills], ['等级', b.level], ['跳过/首领奖励', b.bonus], ['通关', b.win]].filter((c) => c[1] > 0).map((c) => `<span class="chip">${c[0]} +${fmt(c[1])}</span>`).join('') + `<span class="chip gold">倍率 ×${b.mult.toFixed(2)}</span>`;
      const ownedKeys = Object.keys(summary.owned || {});
      const build = ownedKeys.map((id) => {
        const mod = D.MODULE_MAP[id]; if (!mod) return '';
        const lv = summary.owned[id]; const color = D.SCHOOLS[mod.school].color;
        return `<span class="build-chip" style="--c:${color}" title="${mod.short}">${iconSvg(mod.icon)}<span>${mod.name}</span>${lv > 1 ? `<small>Lv.${lv}</small>` : ''}</span>`;
      }).join('');
      const canContinue = won && !endless && !summary.endless && game.state === 'gameover';
      this.overlayRoot.innerHTML = `
      <div class="overlay" id="overlay-result">
        <div class="modal result-modal">
          <div class="eyebrow">${won ? 'VICTORY · 远征结算' : 'DEFEAT · 远征结算'}</div>
          <h2>${heading}</h2>
          <p class="modal-sub">${sub}</p>
          <div class="result-embers">
            <div><div class="em-label">本次入账余烬</div><div class="big-num">+${fmt(delta)} ◈</div></div>
            <div class="em-wallet">余烬钱包<b>◈ ${fmt(p.wallet)}</b></div>
          </div>
          <div class="result-grid">
            <div class="result-cell"><span>抵达波次</span><b>第 ${summary.wave} 波</b></div>
            <div class="result-cell"><span>击破敌人</span><b>${fmt(summary.kills)}</b></div>
            <div class="result-cell"><span>击破首领</span><b>${summary.bosses} / 3</b></div>
            <div class="result-cell"><span>等级 / 用时</span><b>Lv.${summary.level} · ${fmtTime(summary.time)}</b></div>
          </div>
          <div class="result-breakdown">${chips}</div>
          <div class="result-build-title">本局构筑 · ${ownedKeys.length} 种回路</div>
          <div class="result-build">${build || '<span class="muted">还没拿到回路。</span>'}</div>
          <p class="settings-note">余烬已自动入账并保存。回熔炉可购买永久强化；下一次远征会更远。</p>
          <div class="modal-actions">
            <button class="btn ghost" data-action="return-hub">返回熔炉</button>
            <span class="spacer"></span>
            ${canContinue ? '<button class="btn ghost" data-action="continue-endless">继续无尽狂潮</button>' : ''}
            <button class="btn primary" data-action="replay">再次出征</button>
          </div>
        </div>
      </div>`;
    }

    /* ---------- 帮助 ---------- */
    showHelp() {
      const existing = this.overlayRoot.querySelector('.help-overlay'); if (existing) existing.remove();
      const div = document.createElement('div');
      div.className = 'overlay help-overlay'; div.style.zIndex = '80';
      div.innerHTML = `<div class="modal wide">
        <div class="eyebrow">FIELD MANUAL · 玩法说明</div><h2>如何在星海活得更久</h2>
        <p class="modal-sub">${esc(D.HELP.loop)}</p>
        <div class="archive-cols">
          <div class="archive-card"><h3>操作</h3>${D.HELP.controls.map((c) => `<div class="control-row"><span>${esc(c[1])}</span><kbd>${esc(c[0])}</kbd></div>`).join('')}</div>
          <div class="archive-card"><h3>术语表</h3>${D.GLOSSARY.slice(0, 8).map((g) => `<div class="glossary-item"><b>${esc(g.term)}</b>${esc(g.desc)}</div>`).join('')}</div>
        </div>
        <p class="settings-note">提示：每局升级时游戏会暂停；数字键直接选卡，R 重掷，E 放核心技，Space/右键冲刺。手机端暂未提供触屏操作。</p>
        <div class="modal-actions"><button class="btn primary" data-action="close-help">明白了</button></div>
      </div>`;
      this.overlayRoot.appendChild(div);
    }

    /* ---------- 设置刷新（暂停弹窗内开关） ---------- */
    refreshSettingsUI() {
      if (this.currentOverlay === 'pause') {
        const btns = this.overlayRoot.querySelectorAll('[data-action="toggle-sfx"]');
        const s = this.profile.settings;
        btns.forEach((b) => { b.textContent = '音效：' + (s.sfx ? '开' : '关'); });
        this.overlayRoot.querySelectorAll('[data-action="toggle-music"]').forEach((b) => { b.textContent = '配乐：' + (s.music ? '开' : '关'); });
      } else if (this.currentOverlay === 'title' || this.currentOverlay === 'hub') {
        // 标题/熔炉目前没有内嵌开关，由 HUD/暂停控制
      }
      this.refreshHudAudio();
    }

    /* ---------- 横幅 / 提示 ---------- */
    showBanner(main, sub, cls, duration) {
      if (this._bannerTimer) clearTimeout(this._bannerTimer);
      const old = this.bannerLayer.querySelector('.banner'); if (old) old.remove();
      const el = document.createElement('div');
      el.className = 'banner ' + (cls || '');
      el.innerHTML = `<div class="banner-main">${main}</div>${sub ? `<div class="banner-sub">${sub}</div>` : ''}`;
      this.bannerLayer.appendChild(el);
      this._bannerTimer = setTimeout(() => {
        el.classList.add('out');
        setTimeout(() => { if (el.parentNode) el.remove(); }, 380);
      }, duration || 1600);
    }
    clearBanner() { if (this._bannerTimer) clearTimeout(this._bannerTimer); this.bannerLayer.innerHTML = ''; }
    toast(text, cls, duration) {
      while (this.toastLayer.children.length >= 4) this.toastLayer.removeChild(this.toastLayer.firstChild);
      const el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = text;
      this.toastLayer.appendChild(el);
      setTimeout(() => { el.classList.add('out'); setTimeout(() => { if (el.parentNode) el.remove(); }, 320); }, duration || 1900);
    }
    clearAll() { this.overlayRoot.innerHTML = ''; this.currentOverlay = 'none'; this.hud.classList.add('hidden'); this.clearBanner(); this.toastLayer.innerHTML = ''; this.fxVignette.style.opacity = '0'; this.fxHit.style.opacity = '0'; }
  }

  EA.UI = UI;
  EA.iconSvg = iconSvg;
})(typeof window !== 'undefined' ? window : globalThis);

/* 余烬方舟 Ember Ark — 应用主控：输入、状态机、存储、事件→音频/UI、主循环 */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};
  const D = EA.Data;

  class App {
    constructor() {
      this.profile = EA.Storage.load();
      this.game = new EA.Game();
      this.audio = new EA.Audio();
      this.audio.setSfxEnabled(this.profile.settings.sfx !== false);
      this.audio.setMusicEnabled(this.profile.settings.music !== false);
      this.canvas = document.getElementById('game-canvas');
      this.renderer = new EA.Renderer(this.canvas);
      this.mode = 'title';
      this.last = performance.now();
      this._runCounted = false; this._winCounted = false;
      this._qa = new URLSearchParams(location.search).get('qa') || '';
      this.showImport = true;
      this.ui = new EA.UI(this);
      this.game.onEvent = (name, payload) => this.handleEvent(name, payload);
      this.bindInput();
      this.audio.setMusicMode('title');
      this.ui.showTitle();
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
      global.__EA__ = this;
      if (this._qa) this.applyQA(this._qa);
    }

    /* ------------------------------ 导航 ------------------------------ */
    gotoTitle() {
      this.mode = 'title';
      this.audio.setMusicMode('title');
      this.ui.clearAll(); this.ui.showTitle();
    }
    gotoHub() {
      this.mode = 'hub';
      this.ui.clearAll();
      this.audio.setMusicMode('hub');
      this.ui.showHub();
    }
    selectCore(id) {
      if (!D.CORES[id]) return;
      this.profile.lastCore = id; EA.Storage.save(this.profile);
      this.ui.renderHub();
    }
    buyMeta(id) {
      const mi = D.META_MAP[id]; if (!mi) return;
      const p = this.profile; const lv = p.meta[id] || 0;
      if (lv >= mi.maxLevel) return;
      const cost = mi.costs[lv];
      if (p.wallet < cost) { this.audio.play('deny'); this.ui.toast('余烬不足 · 再来一局吧', 'red', 1500); return; }
      p.wallet -= cost; p.meta[id] = lv + 1;
      EA.Storage.save(p);
      this.audio.play('levelUp');
      this.ui.renderHub();
      this.ui.toast(`${mi.name} 提升至 Lv.${lv + 1}`, 'cyan', 1500);
    }
    toggleEclipse(id) {
      if (!D.ECLIPSE_MAP[id]) return;
      const p = this.profile; const i = p.eclipses.indexOf(id);
      if (i >= 0) p.eclipses.splice(i, 1); else p.eclipses.push(id);
      EA.Storage.save(p); this.ui.renderHub();
    }
    toggleSfx() {
      this.audio.unlock();
      const p = this.profile; p.settings.sfx = !p.settings.sfx;
      this.audio.setSfxEnabled(p.settings.sfx); EA.Storage.save(p);
      if (p.settings.sfx) this.audio.play('uiClick');
    }
    toggleMusic() {
      this.audio.unlock();
      const p = this.profile; p.settings.music = !p.settings.music;
      this.audio.setMusicEnabled(p.settings.music); EA.Storage.save(p);
    }
    resetProfile() {
      this.profile = EA.Storage.reset();
      this.audio.setSfxEnabled(this.profile.settings.sfx);
      this.audio.setMusicEnabled(this.profile.settings.music);
      EA.Storage.save(this.profile);
      if (this.mode === 'hub') this.ui.renderHub(); else this.ui.showTitle();
      this.ui.toast('存档已重置', '', 1600);
    }
    exportCode() { return EA.Storage.exportCode(this.profile); }
    exportSave() { this.copyExportCode(); }
    importSave(code) {
      const p = EA.Storage.importCode(code == null ? '' : code);
      if (!p) { this.audio.play('deny'); this.ui.toast('存档码无效或已损坏', 'red', 1800); return false; }
      this.profile = p;
      this.audio.setSfxEnabled(p.settings.sfx !== false);
      this.audio.setMusicEnabled(p.settings.music !== false);
      EA.Storage.save(this.profile);
      this.ui.renderHub();
      this.audio.play('fusion');
      this.ui.toast('存档已导入 · 进度与余烬已恢复', 'gold', 2400);
      return true;
    }
    copyExportCode() {
      const code = this.exportCode();
      if (!code) { this.ui.toast('导出失败', 'red'); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => this.ui.toast('存档码已复制到剪贴板', 'cyan', 2200)).catch(() => this.showCodeFallback(code));
      } else this.showCodeFallback(code);
    }
    showCodeFallback(code) { window.prompt('复制以下存档码并妥善保管：', code); }

    /* ------------------------------ 开始 / 暂停 / 结算 ------------------------------ */
    startRun() {
      this.audio.unlock();
      this.mode = 'run';
      const core = this.profile.lastCore || 'pulse';
      this._runCounted = false; this._winCounted = false;
      this.ui.overlayRoot.innerHTML = ''; this.ui.currentOverlay = 'run';
      this.audio.setMusicMode('battle');
      this.game.startRun(core, { metaLevels: this.profile.meta, eclipses: this.profile.eclipses, seed: this._qaSeed });
      this.ui.showHud();
      this.ui.updateHud(this.game);
    }
    replay() { this.startRun(); }
    returnHub() {
      if (this.game.state === 'playing' || this.game.state === 'paused') { /* settlement already happens via events; safety */ }
      this.audio.setMusicMode('hub');
      this.gotoHub();
    }
    useSkill() { this.audio.unlock(); if (this.mode === 'run' && this.game.state === 'playing') this.game.trySkill(); }
    togglePause() {
      if (this.mode !== 'run') return;
      if (this.game.state === 'playing') {
        this.game.state = 'paused';
        this.game.keys.clear();
        this.audio.setMusicMode('hub');
        this.ui.showPause(this.game);
      } else if (this.game.state === 'paused') this.resume();
    }
    resume() {
      if (this.mode !== 'run' || this.game.state !== 'paused') return;
      this.game.state = 'playing';
      this.ui.hidePause();
      this.audio.setMusicMode(this.game.waveIsBoss ? 'boss' : 'battle');
    }
    abandonRun() {
      if (this.mode !== 'run') return;
      const summary = this.game.getSummary();
      const res = this.game.abandon();
      const delta = this.credit(summary, res.delta);
      this.audio.setMusicMode('hub');
      this.gotoHub();
      if (delta > 0) this.ui.toast(`远征已结算 · 余烬 +${delta}`, 'gold', 2400);
    }
    /* 统一入账：幂等由 engine.settle() + _runCounted 双保险 */
    credit(summary, delta, opts) {
      opts = opts || {};
      const p = this.profile, r = p.records;
      if (delta > 0) { p.wallet += delta; r.totalEmbers += delta; }
      r.bestWave = Math.max(r.bestWave || 0, summary.wave || 0);
      r.bestKills = Math.max(r.bestKills || 0, summary.kills || 0);
      r.bestEmbers = Math.max(r.bestEmbers || 0, summary.totalEmbers || 0);
      if (!this._runCounted) {
        this._runCounted = true; r.totalRuns++;
        if (summary.won) { r.wins++; this._winCounted = true; }
      }
      if (summary.won && !this._winCounted) { r.wins++; this._winCounted = true; }
      if (summary.won && !summary.endless && opts.victoryEvent) {
        r.bestTime = r.bestTime ? Math.min(r.bestTime, summary.time) : summary.time;
      }
      EA.Storage.save(p);
      return delta;
    }
    onVictory() {
      const summary = this.game.getSummary();
      const res = this.game.settle();
      const delta = this.credit(summary, res.delta, { victoryEvent: true });
      this.audio.setMusicMode('victory');
      this.ui.showResult(this.game, summary, delta, { victory: true });
    }
    onGameover() {
      const summary = this.game.getSummary();
      const res = this.game.settle();
      const delta = this.credit(summary, res.delta, {});
      this.audio.setMusicMode('gameover');
      this.ui.showResult(this.game, summary, delta, {});
    }
    continueEndless() {
      if (this.mode !== 'run') return;
      if (this.game.continueEndless()) {
        this.ui.overlayRoot.innerHTML = ''; this.ui.currentOverlay = 'run';
        this.audio.setMusicMode('battle');
        this.ui.showHud();
      }
    }

    /* ------------------------------ 抽卡代理 ------------------------------ */
    chooseDraft(index) {
      if (this.mode !== 'run' || this.game.state !== 'draft') return;
      this.audio.unlock();
      this.game.chooseDraft(index);
    }
    rerollDraft() {
      if (this.mode !== 'run' || this.game.state !== 'draft') return;
      this.audio.unlock();
      this.game.rerollDraft();
    }
    skipDraft() {
      if (this.mode !== 'run' || this.game.state !== 'draft') return;
      this.audio.unlock();
      this.game.skipDraft();
    }

    /* ------------------------------ 引擎事件 → 音频 / UI ------------------------------ */
    handleEvent(name, payload) {
      const a = this.audio, ui = this.ui, g = this.game;
      switch (name) {
        case 'shoot': a.play(g.coreId === 'bulwark' ? 'shootHeavy' : 'shoot'); break;
        case 'droneShot': a.play('droneShot'); break;
        case 'hit': a.play('hit'); break;
        case 'crit': a.play('crit'); break;
        case 'kill': a.play('kill'); break;
        case 'eliteKill': a.play('eliteKill'); break;
        case 'explode': a.play('explode'); break;
        case 'enemyShoot': a.play('enemyShoot'); break;
        case 'pickup': a.play('pickup', payload); break;
        case 'heal': a.play('heal'); break;
        case 'levelUp': a.play('levelUp'); break;
        case 'cardHover': a.play('cardHover'); break;
        case 'cardSelect': a.play('cardSelect'); break;
        case 'reroll': a.play('reroll'); break;
        case 'skip': a.play('skip'); break;
        case 'fusion': a.play('fusion'); ui.showBanner('共鸣形成 · ' + payload.name, '金色回路已加入构筑', 'gold', 2300); ui.toast('共鸣形成：' + payload.name, 'gold', 2600); break;
        case 'dash': a.play('dash'); break;
        case 'playerHit': a.play('playerHit'); break;
        case 'shieldHit': a.play('shieldHit'); break;
        case 'shieldBreak': a.play('shieldBreak'); break;
        case 'bossWarn': a.play('bossWarn'); ui.showBanner('警告 · ' + payload.name, payload.title + ' 降临', 'boss', 2400); break;
        case 'bossPhase': a.play('bossPhase'); ui.showBanner('阶段转换', '首领进入第 ' + (payload.idx + 1) + ' 阶段', 'boss', 1500); break;
        case 'bossDie': a.play('bossDie'); ui.showBanner('首领击破', payload.name + ' 已陨落 · 重掷 +1', 'gold', 2200); break;
        case 'waveClear': a.play('waveClear'); break;
        case 'skillCast': a.play('skillCast'); break;
        case 'novaCast': a.play('novaCast'); break;
        case 'skillReady': a.play('cardSelect', { pitch: 1.45 }); ui.toast('新星脉冲已就绪 · 按 E 释放', 'cyan', 1800); break;
        case 'reviving': a.play('reviving'); ui.showBanner('火种重燃', '不灭火种将你从深渊拉回', 'gold', 2200); break;
        case 'deny':
          if (payload && payload.soft) break;
          a.play('deny');
          if (payload && payload.reason === 'rerolls') ui.toast('重掷次数已用尽', 'red', 1300);
          if (payload && payload.reason === 'shield') ui.toast('护盾不足 20，无法震盾', 'red', 1300);
          break;
        case 'waveStart':
          if (payload.isBoss) { a.setMusicMode('boss'); if (!g.boss) { /* spawn follows */ } }
          else {
            a.setMusicMode('battle');
            if (g.wave === 1) ui.showBanner('第 1 波 · 启程', '清剿敌潮，拾取光尘', 'cyan', 1500);
            else if (payload.endless) ui.showBanner('无尽 · 第 ' + payload.wave + ' 波', '终焉之后，星海仍未平息', 'gold', 1800);
            else ui.showBanner('第 ' + payload.wave + ' 波', g.wave % 4 === 3 ? '下一波：首领降临' : '击破 ' + g.waveQuota + ' 名敌人或坚持到计时结束', '', 1400);
          }
          break;
        case 'draft': ui.showDraft(g); break;
        case 'draftUpdate': ui.showDraft(g); break;
        case 'draftClosed': ui.hideDraft(); this.ui._lastOwnedSig = ''; break;
        case 'victory': this.onVictory(); break;
        case 'gameover': this.onGameover(); break;
        case 'runStart': break;
        default: break;
      }
    }

    /* ------------------------------ 输入 ------------------------------ */
    bindInput() {
      const unlock = () => { this.audio.unlock(); };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        unlock();
        const g = this.game, code = e.code;
        if (this.mode === 'run') {
          if (g.state === 'draft') {
            if (/^Digit[1-5]$/.test(code) || /^Numpad[1-5]$/.test(code)) {
              const idx = Number(code.slice(-1)) - 1; e.preventDefault(); this.chooseDraft(idx); return;
            }
            if (code === 'KeyR') { e.preventDefault(); this.rerollDraft(); return; }
            if (code === 'KeyM') { this.toggleSfx(); this.ui.refreshSettingsUI(); return; }
            return;
          }
          if (g.state === 'paused') {
            if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); this.resume(); }
            if (code === 'KeyM') { this.toggleSfx(); this.ui.refreshSettingsUI(); }
            return;
          }
          if (g.state === 'gameover') {
            if (code === 'Enter' && !e.repeat) { e.preventDefault(); this.replay(); }
            return;
          }
          // playing
          if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(code) >= 0) { g.keys.add(code); e.preventDefault(); return; }
          if (code === 'Space') { e.preventDefault(); if (!e.repeat) g.tryDash(); return; }
          if (code === 'KeyE') { e.preventDefault(); if (!e.repeat) g.trySkill(); return; }
          if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); if (!e.repeat) this.togglePause(); return; }
          if (code === 'KeyM') { if (!e.repeat) { this.toggleSfx(); this.ui.refreshHudAudio(); } return; }
          return;
        }
        // 菜单状态
        if (code === 'Escape') {
          const help = this.ui.overlayRoot.querySelector('.help-overlay');
          if (help) { help.remove(); e.preventDefault(); }
          return;
        }
        if (code === 'Enter' && !e.repeat && !this.ui.overlayRoot.querySelector('.help-overlay')) {
          if (this.mode === 'title') { e.preventDefault(); this.gotoHub(); }
          else if (this.mode === 'hub') { e.preventDefault(); this.startRun(); }
        }
        if (code === 'KeyM' && !e.repeat) { this.toggleSfx(); this.ui.refreshSettingsUI(); }
      });
      window.addEventListener('keyup', (e) => { this.game.keys.delete(e.code); });
      window.addEventListener('blur', () => {
        this.game.keys.clear();
        if (this.mode === 'run' && this.game.state === 'playing') this.togglePause();
      });
      window.addEventListener('mousedown', (e) => {
        if (e.button === 2 && this.mode === 'run' && this.game.state === 'playing') { e.preventDefault(); this.audio.unlock(); this.game.tryDash(); }
      });
      window.addEventListener('contextmenu', (e) => { if (this.mode === 'run') e.preventDefault(); });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.mode === 'run' && this.game.state === 'playing') this.togglePause();
      });
    }

    /* ------------------------------ 主循环 ------------------------------ */
    loop(now) {
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (this.mode === 'run') {
        if (this.game.state === 'playing') {
          this.game.update(dt);
          if (this._qaAuto && this.game.state === 'playing') this._qaAuto.update(dt, this);
        }
        if (this.game.state !== 'idle') {
          this.renderer.render(this.game, now);
          this.ui.updateHud(this.game);
        }
      } else {
        this.renderer.renderAttract(now);
      }
      requestAnimationFrame(this.loop);
    }

    /* ------------------------------ QA / 调试参数（正常访问不触发） ------------------------------ */
    applyQA(qa) {
      const qs = new URLSearchParams(location.search);
      const seed = Number(qs.get('seed') || 7);
      this._qaSeed = seed;
      if (qs.get('seed')) { /* 允许截图复现固定种子 */ }
      const grants = (qs.get('grants') || '').split(',').filter(Boolean);
      const metaLevels = {};
      if (qs.get('meta')) qs.get('meta').split(',').forEach((s) => { const [k, v] = s.split(':'); if (D.META_MAP[k]) metaLevels[k] = Math.min(D.META_MAP[k].maxLevel, Number(v) || 0); });
      const start = (core) => {
        this.mode = 'run'; this._runCounted = false; this._winCounted = false;
        this.ui.overlayRoot.innerHTML = ''; this.ui.currentOverlay = 'run';
        this.audio.setMusicMode('battle');
        this.game.startRun(core || qs.get('core') || this.profile.lastCore || 'pulse', { metaLevels, eclipses: this.profile.eclipses, seed });
        grants.forEach((id) => this.game.debugGrant(id));
        this.ui.showHud(); this.ui.updateHud(this.game);
      };
      if (qa === 'hub') { this.gotoHub(); return; }
      if (qa === 'help') { this.ui.showHelp(); return; }
      if (qa === 'battle') { start(); if (qs.get('wave')) { this.game.wave = Math.max(1, Number(qs.get('wave')) || 1); this.game.waveIsBoss = false; this.game.beginWave(); } return; }
      if (qa === 'boss') { start(); const bn = Number(qs.get('boss') || 1); this.game.enemies = []; this.game.eBullets = []; this.game.wave = 4 * bn; this.game.waveTime = 0; this.game.waveIsBoss = true; this.game.bossNumber = bn; this.game.spawnBoss(bn); this.audio.setMusicMode('boss'); return; }
      if (qa === 'draft') { start(); this.game.debugXp(Number(qs.get('xp') || 140)); return; }
      if (qa === 'pause') { start(); this.togglePause(); return; }
      if (qa === 'result' || qa === 'victory') {
        start(); if (qa === 'victory') { this.game.runWon = true; this.game.wave = 12; this.game.bossesDefeated = 3; this.game.kills = 1280; this.game.level = 19; this.game.time = 486; this.game.state = 'gameover'; this.game.onEvent = null; }
        else { this.game.wave = 5; this.game.kills = 312; this.game.level = 8; this.game.time = 153; this.game.state = 'gameover'; this.game.onEvent = null; }
        this.game.onEvent = (name, payload) => this.handleEvent(name, payload);
        this.onGameover(); return;
      }
      if (qa === 'auto') { start(); const sim = EA.QA_SIM; if (sim) this._qaAuto = sim; return; }
    }
  }

  EA.App = App;
  if (typeof document !== 'undefined' && document.getElementById && document.getElementById('game-canvas')) {
    window.addEventListener('DOMContentLoaded', () => { if (!global.__EA__) new App(); });
  }
})(typeof window !== 'undefined' ? window : globalThis);

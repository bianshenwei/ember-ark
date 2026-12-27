/* 余烬方舟 Ember Ark — 本地存档（localStorage + 版本号 + 逐字段清洗 + 导出码） */
(function (global) {
  'use strict';
  const EA = global.EA = global.EA || {};
  const D = EA.Data;
  const PREFIX = 'EMBERARK1:';

  function defaultProfile() {
    return {
      version: 1, wallet: 0, meta: {}, eclipses: [], lastCore: 'pulse',
      records: { bestWave: 0, bestKills: 0, totalRuns: 0, wins: 0, bestEmbers: 0, totalEmbers: 0, bestTime: 0 },
      settings: { sfx: true, music: true },
      createdAt: Date.now()
    };
  }
  function sanitize(raw) {
    const base = defaultProfile();
    if (!raw || typeof raw !== 'object') return base;
    base.wallet = Math.max(0, Math.floor(Number(raw.wallet) || 0));
    base.meta = {};
    D.META.forEach((m) => { const lv = Math.floor(Number(raw.meta && raw.meta[m.id]) || 0); base.meta[m.id] = Math.max(0, Math.min(m.maxLevel, lv)); });
    base.eclipses = Array.isArray(raw.eclipses) ? raw.eclipses.filter((id, i, a) => D.ECLIPSE_MAP[id] && a.indexOf(id) === i) : [];
    base.lastCore = D.CORES[raw.lastCore] ? raw.lastCore : 'pulse';
    base.records = base.records || {};
    ['bestWave', 'bestKills', 'totalRuns', 'wins', 'bestEmbers', 'totalEmbers', 'bestTime'].forEach((k) => {
      const v = Number(raw.records && raw.records[k]); base.records[k] = isFinite(v) && v > 0 ? Math.floor(v) : 0;
    });
    base.settings.sfx = raw.settings ? raw.settings.sfx !== false : true;
    base.settings.music = raw.settings ? raw.settings.music !== false : true;
    base.createdAt = Number(raw.createdAt) || Date.now();
    return base;
  }
  const Storage = {
    prefix: PREFIX,
    defaultProfile: defaultProfile,
    sanitize: sanitize,
    load: function () {
      try {
        if (typeof localStorage === 'undefined') return defaultProfile();
        const raw = localStorage.getItem(D.SAVE_KEY);
        if (!raw) return defaultProfile();
        return sanitize(JSON.parse(raw));
      } catch (e) { return defaultProfile(); }
    },
    save: function (profile) {
      try {
        if (typeof localStorage === 'undefined') return false;
        localStorage.setItem(D.SAVE_KEY, JSON.stringify(profile));
        return true;
      } catch (e) { return false; }
    },
    reset: function () { try { if (typeof localStorage !== 'undefined') localStorage.removeItem(D.SAVE_KEY); } catch (e) { } return defaultProfile(); },
    exportCode: function (profile) {
      try {
        const json = JSON.stringify(sanitize(profile));
        const bytes = new TextEncoder().encode(json);
        let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return PREFIX + btoa(bin);
      } catch (e) { return ''; }
    },
    importCode: function (code) {
      try {
        code = String(code || '').trim();
        if (code.indexOf(PREFIX) !== 0) return null;
        const bin = atob(code.slice(PREFIX.length));
        const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const json = new TextDecoder().decode(bytes);
        const obj = JSON.parse(json);
        return sanitize(obj);
      } catch (e) { return null; }
    }
  };
  EA.Storage = Storage;
})(typeof window !== 'undefined' ? window : globalThis);

/* Chat button for Boon's claude.ai artifacts (21 Dec 2026).
   A small round button. Tapping it opens claude.ai's comment box on this page ("Send to Claude" there reaches the Claude
   chat that builds the app) and saves a screenshot of the page where Claude can read it: the picture goes to the
   artifact's assets, and its id, with the time and any extra data the page offers, to the database document claude/chat.
   It needs the artifact capabilities comments, db and assets. Outside a claude.ai artifact (an installed app, a local
   test) it does nothing and no button appears.
   Settings, set before this file loads: window.claudeChat = { bottom: '96px', right: '12px', extra: () => anyJSON }. */
(() => {
  'use strict';
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const KEEP = 5; // screenshots kept; older ones are deleted
  const opt = window.claudeChat || {};
  let comments = null, db = null, assets = null, lib = null, started = false;

  const loadLib = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = () => ok(window.html2canvas); s.onerror = () => { lib = null; no(new Error('screenshot tool did not load')); };
    document.head.append(s);
  }));

  function tip(text) {
    let t = document.getElementById('claudeChatTip');
    if (!t) {
      t = document.createElement('div'); t.id = 'claudeChatTip'; t.setAttribute('role', 'status');
      Object.assign(t.style, { position: 'fixed', left: '50%', top: '12px', transform: 'translateX(-50%)', maxWidth: 'calc(100% - 24px)',
        background: '#1d1d1f', color: '#fff', font: '14px/1.35 system-ui,sans-serif', padding: '8px 14px', borderRadius: '12px',
        zIndex: '2147483001', textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,.3)' });
      document.body.append(t);
    }
    t.textContent = text; t.style.display = 'block';
    clearTimeout(tip.t); tip.t = setTimeout(() => { t.style.display = 'none'; }, 4000);
  }

  const pageBg = () => {
    for (const el of [document.body, document.documentElement]) {
      const c = getComputedStyle(el).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '#ffffff';
  };
  async function snap(btn) {
    if (!db) return;
    const doc = { at: new Date().toISOString(), page: document.title || '', w: innerWidth, h: innerHeight };
    try { if (opt.extra) doc.extra = JSON.stringify(opt.extra()); } catch (e) { doc.extraError = String(e).slice(0, 200); }
    let old = [];
    try { const s = await db.doc('claude/chat').get(); if (s.exists) old = (s.data().shots || []).slice(); } catch (e) {}
    try {
      const h2c = await loadLib();
      const cv = await h2c(document.body, {
        scale: Math.min(2, devicePixelRatio || 1), logging: false, useCORS: true, backgroundColor: opt.background || pageBg(),
        x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight,
        ignoreElements: el => el === btn || el.id === 'claudeChatTip'
      });
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
      if (!assets) throw new Error('no picture storage in this view');
      if (!blob) throw new Error('the screenshot came out empty');
      const a = await assets.upload(blob);
      doc.shot = a.id;
      old.unshift({ id: a.id, at: doc.at });
      for (const gone of old.splice(KEEP)) { try { await assets.delete(gone.id); } catch (e) {} }
    } catch (e) { doc.shotError = String((e && (e.code || e.message)) || e).slice(0, 200); }
    doc.shots = old;
    try { await db.doc('claude/chat').set(doc); } catch (e) {}
  }

  function start() {
    if (started || !window.claude || typeof window.claude.use !== 'function') return;
    started = true;
    window.claude.use('comments').then(k => { comments = k; }, () => {});
    window.claude.use('db').then(k => { db = k; }, () => {});
    window.claude.use('assets').then(k => { assets = k; }, () => {});
    setTimeout(() => loadLib().catch(() => {}), 3000); // fetched ahead so the screenshot is quick
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'claudeChatBtn'; b.title = 'Message Claude about this app'; b.setAttribute('aria-label', 'Message Claude');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-4 3v-3H5a1 1 0 01-1-1V6a1 1 0 011-1z"/></svg>';
    Object.assign(b.style, { position: 'fixed', right: opt.right || '12px', bottom: opt.bottom || '96px', width: '40px', height: '40px',
      borderRadius: '50%', border: '0', padding: '0', margin: '0', display: 'grid', placeItems: 'center', background: '#1d1d1f',
      color: '#fff', boxShadow: '0 3px 12px rgba(0,0,0,.3)', zIndex: '2147483000', cursor: 'pointer', opacity: '.9' });
    b.onclick = async () => {
      snap(b); // runs alongside; the comment box opens at once
      let opened = false;
      if (comments) { try { opened = (await comments.openComposer({ element: b })).opened; } catch (e) {} }
      if (!opened) tip('To message Claude, tap the speech-bubble button at the top of the Claude page.');
    };
    document.body.append(b);
  }
  // claude.ai sets window.claude up as the page loads; look again shortly in case it comes late.
  const go = () => { start(); if (!started) setTimeout(start, 1000); if (!started) setTimeout(start, 4000); };
  if (document.body) go(); else addEventListener('DOMContentLoaded', go);
})();

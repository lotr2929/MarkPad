/* Chat with Claude, for Boon's claude.ai artifacts (21 Dec 2026).
   A small round button opens a full-screen chat panel. A message can carry files and pictures, and each time the panel
   opens it takes a screenshot of the page. Pictures and files go to the artifact's assets. The conversation is kept in
   the database document claude/talk as { items: [{ id, who: 'you'|'claude', text, files: [{ id, name, type }], shot?, at }] };
   the screenshot record also goes to claude/chat as before. The message goes to Claude with comments.sendToClaude, in one
   thread kept per device. Claude answers by adding a 'claude' item to claude/talk (and in the thread).
   It needs the artifact capabilities comments (full form), db and assets. Outside a claude.ai artifact it does nothing.
   Settings, set before this file loads: window.claudeChat = { bottom, right, extra: () => anyJSON, background }. */
(() => {
  'use strict';
  const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const KEEP = 5, KEEP_TALK = 60, TALK = 'claude/talk', TKEY = 'claudeChat.thread.' + location.pathname;
  const opt = window.claudeChat || {};
  let comments = null, db = null, assets = null, lib = null, started = false, btn = null, panel = null, shotP = null, anchorP = null;
  let pending = [], items = [];
  const ui = {};
  const $ = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  const ignore = el => el === btn || el === panel || el.id === 'claudeChatTip';

  const loadLib = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = () => ok(window.html2canvas); s.onerror = () => { lib = null; no(new Error('screenshot tool did not load')); };
    document.head.append(s);
  }));
  const pageBg = () => {
    for (const el of [document.body, document.documentElement]) {
      const c = getComputedStyle(el).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return '#ffffff';
  };
  /* Screenshot of the page (the chat panel left out). Resolves the asset id, or '' if it failed. */
  async function snap() {
    if (!db) return '';
    const doc = { at: new Date().toISOString(), page: document.title || '', w: innerWidth, h: innerHeight };
    try { if (opt.extra) doc.extra = JSON.stringify(opt.extra()); } catch (e) { doc.extraError = String(e).slice(0, 200); }
    let old = [];
    try { const s = await db.doc('claude/chat').get(); if (s.exists) old = (s.data().shots || []).slice(); } catch (e) {}
    try {
      const h2c = await loadLib();
      const cv = await h2c(document.body, {
        scale: Math.min(2, devicePixelRatio || 1), logging: false, useCORS: true, backgroundColor: opt.background || pageBg(),
        x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, windowWidth: innerWidth, windowHeight: innerHeight,
        ignoreElements: ignore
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
    return doc.shot || '';
  }

  /* ---- the panel ---- */
  const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', csv: 'text/csv', md: 'text/markdown', json: 'application/json',
    txt: 'text/plain', css: 'text/css', js: 'text/javascript' };
  const typeOf = f => TYPES[(f.name.split('.').pop() || '').toLowerCase()] || (f.type || '').split(';')[0];
  function build() {
    panel = $('div', 'position:fixed;inset:0;z-index:2147483002;display:none;flex-direction:column;background:#fff;color:#1d1d1f;' +
      'font:16px/1.4 system-ui,sans-serif;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)');
    panel.id = 'claudeChatPanel';
    const head = $('div', 'display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e3e3e8');
    head.append($('div', 'flex:1;font-weight:600', 'Chat with Claude'));
    const close = $('button', 'border:0;background:#f0f0f3;border-radius:50%;width:36px;height:36px;font-size:20px;cursor:pointer;color:inherit', '×');
    close.setAttribute('aria-label', 'Close chat'); close.onclick = hide;
    head.append(close);
    ui.list = $('div', 'flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px');
    ui.files = $('div', 'display:flex;flex-wrap:wrap;gap:6px;padding:0 12px');
    ui.note = $('div', 'font-size:13px;color:#6e6e73;padding:4px 12px;min-height:18px');
    const row = $('div', 'display:flex;align-items:flex-end;gap:8px;padding:8px 12px 12px');
    const pick = $('input'); pick.type = 'file'; pick.multiple = true; pick.style.display = 'none';
    pick.accept = 'image/*,video/mp4,video/webm,.pdf,.txt,.md,.csv,.json,.svg';
    pick.onchange = () => { for (const f of pick.files) pending.push(f); pick.value = ''; showFiles(); };
    const clip = $('button', 'border:0;background:#f0f0f3;border-radius:50%;width:44px;height:44px;font-size:20px;cursor:pointer;flex:none', '📎');
    clip.setAttribute('aria-label', 'Add files or pictures'); clip.onclick = () => pick.click();
    ui.text = $('textarea', 'flex:1;resize:none;border:1px solid #d2d2d7;border-radius:20px;padding:10px 14px;font:inherit;max-height:40vh;min-height:44px;box-sizing:border-box');
    ui.text.rows = 1; ui.text.maxLength = 3500; ui.text.placeholder = 'Message Claude';
    ui.text.oninput = () => { ui.text.style.height = 'auto'; ui.text.style.height = ui.text.scrollHeight + 2 + 'px'; };
    ui.send = $('button', 'border:0;background:#1d1d1f;color:#fff;border-radius:22px;height:44px;padding:0 16px;font:inherit;font-weight:600;cursor:pointer;flex:none', 'Send');
    ui.send.onclick = send;
    row.append(pick, clip, ui.text, ui.send);
    panel.append(head, ui.list, ui.files, ui.note, row);
    dragScroll(ui.list);
    document.body.append(panel);
  }
  /* Finger scrolling done by the page itself: while Claude works on a message, claude.ai can hold the phone's own
     scrolling of the panel, but taps and drags still reach the page (Boon, 22 Dec 2026). */
  function dragScroll(el) {
    el.style.touchAction = 'none';
    let d = null, vel = 0, raf = 0;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      cancelAnimationFrame(raf); d = { y: e.clientY, t: performance.now(), moved: false };
    });
    el.addEventListener('pointermove', e => {
      if (!d) return;
      const dy = e.clientY - d.y, now = performance.now();
      if (!d.moved && Math.abs(dy) < 6) return;
      d.moved = true; el.scrollTop -= dy;
      vel = dy / Math.max(1, now - d.t); d.y = e.clientY; d.t = now;
    });
    const end = () => {
      if (!d) return; const moved = d.moved; d = null;
      if (!moved) return;
      let v = vel * 16;
      const step = () => { if (Math.abs(v) < 0.5) return; el.scrollTop -= v; v *= 0.95; raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  function showFiles() {
    ui.files.replaceChildren(...pending.map((f, i) => {
      const c = $('span', 'display:inline-flex;align-items:center;gap:4px;background:#f0f0f3;border-radius:14px;padding:4px 6px 4px 10px;font-size:13px;max-width:100%');
      c.append($('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px', f.name));
      const x = $('button', 'border:0;background:none;font-size:16px;cursor:pointer;padding:0 4px', '×');
      x.setAttribute('aria-label', 'Remove ' + f.name); x.onclick = () => { pending.splice(i, 1); showFiles(); };
      c.append(x); return c;
    }));
  }
  function render() {
    if (!panel) return;
    const atEnd = ui.list.scrollHeight - ui.list.scrollTop - ui.list.clientHeight < 60;
    if (!items.length) {
      ui.list.replaceChildren($('div', 'color:#6e6e73;text-align:center;margin-top:30%;padding:0 20px',
        'Ask Claude anything about this app. A screenshot goes with your message, and 📎 adds files or pictures.'));
      return;
    }
    ui.list.replaceChildren(...items.map(it => {
      const me = it.who !== 'claude';
      const b = $('div', 'max-width:85%;padding:8px 12px;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;' +
        (me ? 'align-self:flex-end;background:#1d1d1f;color:#fff' : 'align-self:flex-start;background:#f0f0f3'), String(it.text || ''));
      for (const f of Array.isArray(it.files) ? it.files : []) {
        if (!f || typeof f.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(f.id)) continue;
        const url = '/_blob/' + f.id;
        if (/^image\//.test(String(f.type))) {
          const im = $('img', 'display:block;max-width:100%;max-height:240px;border-radius:10px;margin-top:6px'); im.src = url; im.alt = String(f.name || ''); b.append(im);
        } else {
          const a = $('a', 'display:block;margin-top:6px;color:inherit', '📄 ' + String(f.name || 'file')); a.href = url; a.target = '_blank'; a.rel = 'noopener'; b.append(a);
        }
      }
      return b;
    }));
    if (atEnd) ui.list.scrollTop = ui.list.scrollHeight;
  }
  function listen() {
    if (!db || listen.on) return;
    listen.on = true;
    db.doc(TALK).onSnapshot(s => { items = s.exists && Array.isArray(s.data().items) ? s.data().items : []; render(); }, () => { listen.on = false; });
  }
  function show() {
    if (!panel) build();
    panel.style.display = 'flex'; btn.style.display = 'none';
    listen(); render(); ui.list.scrollTop = ui.list.scrollHeight;
  }
  function hide() { panel.style.display = 'none'; btn.style.display = 'grid'; }
  const say = t => { ui.note.textContent = t; };

  async function send() {
    const text = ui.text.value.trim();
    if (!text && !pending.length) return;
    ui.send.disabled = true; say('Sending…');
    try {
      const files = [];
      for (const f of pending) {
        if (!assets) throw { code: 'no_assets' };
        const a = await assets.upload(f, { type: typeOf(f) });
        files.push({ id: a.id, name: f.name.slice(0, 120), type: a.contentType });
      }
      const shot = await (shotP || Promise.resolve(''));
      const it = { id: Date.now(), who: 'you', text, files, at: new Date().toISOString() };
      if (shot) it.shot = shot;
      const s = await db.doc(TALK).get();
      const all = (s.exists && Array.isArray(s.data().items) ? s.data().items : []).concat(it).slice(-KEEP_TALK);
      await db.doc(TALK).set({ items: all });
      const msg = (text || '(files only)') + '\n\n[Chat panel: ' + files.length + ' file(s)' + (shot ? ' and a screenshot' : '') + ', in ' + TALK + ' item ' + it.id + '.]';
      let thread = null; try { thread = localStorage.getItem(TKEY); } catch (e) {}
      try {
        if (!thread) throw { code: 'not_found' };
        await comments.sendToClaude({ threadId: thread, text: msg });
      } catch (e) {
        if (!e || (e.code !== 'not_found' && e.code !== 'reply_limit')) throw e;
        const anchor = (await anchorP) || await comments.anchorFor(ui.list);
        const r = await comments.sendToClaude({ anchor, text: msg });
        try { localStorage.setItem(TKEY, r.threadId); } catch (e2) {}
      }
      ui.text.value = ''; ui.text.oninput(); pending = []; showFiles(); shotP = null;
      say('Sent. Claude\'s answer will appear here.');
    } catch (e) {
      const c = e && e.code;
      say(c === 'consent_required' ? 'Allow this page to comment for you (the prompt at the top), then tap Send again.'
        : c === 'too_large' ? 'A file is too big (the limit is 32 MB).'
        : c === 'unsupported_type' ? String(e.message || 'That kind of file cannot be sent.')
        : c === 'claude_unavailable' ? 'Claude can\'t be reached just now. Your message is kept; try again shortly.'
        : 'Not sent (' + (c || (e && e.message) || 'error') + '). Your message is kept; try again.');
    } finally { ui.send.disabled = false; }
  }

  function tip(text) {
    let t = document.getElementById('claudeChatTip');
    if (!t) {
      t = $('div', 'position:fixed;left:50%;top:12px;transform:translateX(-50%);max-width:calc(100% - 24px);background:#1d1d1f;color:#fff;' +
        'font:14px/1.35 system-ui,sans-serif;padding:8px 14px;border-radius:12px;z-index:2147483003;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.3)');
      t.id = 'claudeChatTip'; t.setAttribute('role', 'status'); document.body.append(t);
    }
    t.textContent = text; t.style.display = 'block';
    clearTimeout(tip.t); tip.t = setTimeout(() => { t.style.display = 'none'; }, 4000);
  }

  function start() {
    if (started || !window.claude || typeof window.claude.use !== 'function') return;
    started = true;
    window.claude.use('comments').then(k => { comments = k; }, () => {});
    window.claude.use('db').then(k => { db = k; }, () => {});
    window.claude.use('assets').then(k => { assets = k; }, () => {});
    setTimeout(() => loadLib().catch(() => {}), 3000); // fetched ahead so the screenshot is quick
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'claudeChatBtn'; btn.title = 'Chat with Claude about this app'; btn.setAttribute('aria-label', 'Chat with Claude');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-4 3v-3H5a1 1 0 01-1-1V6a1 1 0 011-1z"/></svg>';
    Object.assign(btn.style, { position: 'fixed', right: opt.right || '12px', bottom: opt.bottom || '96px', width: '40px', height: '40px',
      borderRadius: '50%', border: '0', padding: '0', margin: '0', display: 'grid', placeItems: 'center', background: '#1d1d1f',
      color: '#fff', boxShadow: '0 3px 12px rgba(0,0,0,.3)', zIndex: '2147483000', cursor: 'pointer', opacity: '.9' });
    btn.onclick = () => {
      if (!comments || !db) { tip('The chat is still starting. Try again in a moment.'); return; }
      shotP = snap(); // the page as it was when the chat opened
      anchorP = comments.anchorFor(btn).catch(() => null); // taken while the button is still on screen
      show();
    };
    document.body.append(btn);
  }
  const go = () => { start(); if (!started) setTimeout(start, 1000); if (!started) setTimeout(start, 4000); };
  if (document.body) go(); else addEventListener('DOMContentLoaded', go);
})();

# MarkPad: handover notes

MarkPad is a mobile-first markdown note editor. Boon is replacing Markor (Android) with it. It runs two ways from the same code:

1. **PWA**: static files, hosted over HTTPS (planned: GitHub Pages), installed to the Android home screen. It works offline.
2. **claude.ai artifact**: https://claude.ai/artifact/8NBPXwz4SSuSTAcwxrnJMh (slug `3ba4fdef-910b-4536-a2f1-07de8deb848c`). This version uses Boon's Google Drive connector through `claude.use("mcp")`.

## User preferences
- Keep explanations brief.
- Describe every step, and always say which app to use (e.g. "Chrome on your phone", "Terminal").
- Boon uses an Android phone with Chrome.

## Files
- `index.html`: the whole app. It has the CSS and one script block, with no framework.
- `lib/editor.js`: Toast UI Editor 3.2.3, bundled with esbuild (`npm run build`, entry `build/entry.js`). It exposes `window.ToastEditor`.
- `lib/editor.css` and `lib/editor-dark.css`: Toast UI styles. `index.html` overrides them heavily under `#editor`.
- `lib/serif*.woff2` is Source Serif 4, the default body font, chosen as the nearest free match to Claude's font. `lib/sans*.woff2` is Inter. Both came from `@fontsource-variable`.
- `sw.js`: a cache-first service worker. **Bump `CACHE` on every release.**
- App icon: Boon's MarkPad logo (red upward and blue downward chevrons forming an M, with his Mobius badge bottom right). Sources are in `icons/` (`logo.svg`, `icon.svg` on a white rounded square, `icon-maskable.svg` with the logo inside Android's safe zone). `icon-192.png`, `icon-512.png` and `icon-512-maskable.png` are rendered from them at those sizes.
- The badge is placed by the shared template (File finder repository, `docs/icon-template.md`): in `icon-maskable.svg` it sits outside the logo group at centre (388.6, 365.6), radius 53.2; in `icon.svg` at (404.5, 386.6), radius 61.4. Re-render the PNGs after changing the SVGs (headless Chromium, transparent screenshot).
- `claude-chat.js`: the chat with Claude, shared with Boon's other artifacts (Sketch). Only inside the claude.ai artifact: a round button opens a full-screen chat panel. A message can carry files and pictures (artifact assets), and a screenshot of the page is taken when the panel opens (html2canvas 1.4.1 from cdnjs, loaded only there; record in db `claude/chat`, last 5 kept). The conversation is in db `claude/talk` as `{items:[{id, who:'you'|'claude', text, files:[{id,name,type}], shot?, at}]}`; the message reaches Claude through `comments.sendToClaude` (one thread per device). Claude answers by appending a `who:'claude'` item to `claude/talk` with db_write (and in the thread). In the PWA it does nothing. The artifact declares comments (full form, composer_only false), db (rule: `claude` owner-only) and assets for it.
- `manifest.webmanifest`: includes `share_target` (Android share sheet → new note) and `file_handlers`.

## How it works
- Notes are stored in `localStorage` under `markpad.docs`, as an array of `{id, content, updated, drive?}`. Settings are under `markpad.settings`, as `{theme, font, family, current, mode}`.
- The editor is Toast UI with the `wysiwyg` ("Formatted") and `markdown` ("MD") modes, switched in the header. Its own toolbar is hidden; the app has its own bottom toolbar (`actions`), which calls `editor.exec(...)`.
- `md()` returns the markdown that gets saved. In wysiwyg mode it runs `tidyMd()`, for this reason: Toast writes paragraphs that were split with Enter using a single `\n`, which CommonMark renders as one paragraph, and it writes empty paragraphs as `<br>`. `tidyMd` inserts blank lines between plain-text lines and drops the `<br>`s.
- **Pasting markdown** in wysiwyg mode: Toast normally escapes it (`\#`, `\*\*`). A capture-phase paste handler instead converts it in a hidden second editor (`#conv`) and inserts the ProseMirror slice through `editor.wwEditor.view`. That is an internal API, so check it if you upgrade Toast.
- **Repairing escaped notes:** `fixEscapes()`. The banner `#fixbar` shows automatically when `isEscaped()` matches.
- **Heading menu:** `#hpop` offers H1–H4 and Normal. It blurs the editor so the keyboard hides, and sets `inputmode="none"` while the command runs.

## Google Drive (artifact only)
- The declared capability is `mcp` → server "Google Drive", tools: `search_files`, `download_file_content`, `read_file_content`, `create_file`, `trash_file`. `downloads` is also declared.
- The connector **cannot replace a file's content**. So "Save to Drive" creates a new file with the same name in the same folder, then trashes the *previous MarkPad-created copy*. Originals that MarkPad didn't create are never trashed, and the connector can't trash them anyway. A side effect is that the file ID and link change on every save.
- Artifact sandbox limits: no service worker, `confirm()`, Web Share, plain downloads (it uses the `downloads` capability) or OAuth popups.

## Testing
- Run `python3 -m http.server 8765`, then use Playwright with Chrome at a 412×860 viewport and `service_workers='block'`.
- Test hooks: `window.MP = {editor, actions, docs}`.
- The app hasn't been tested on a real Android keyboard yet. Watch the toolbar's `pointerdown` handling (`preventDefault` keeps focus) and the heading popover.

## Open ideas / next steps
1. **True in-place Drive saving for the PWA:** a Google Cloud OAuth client, Google Identity Services plus the Drive REST API (`files.update` with media upload). Use the `drive.file` scope, plus the Google Picker to open existing files. Boon was offered this as "option 2".
2. Host the PWA on GitHub Pages and walk Boon through installing it from Chrome on his phone.
3. Toast UI 3.x is unmaintained-ish. If its quirks pile up, consider Milkdown or Tiptap with markdown serialization.
4. Typing in Formatted mode puts every Enter-separated line in its own paragraph. If Boon wants tight single-line breaks, emit trailing-backslash hard breaks instead.

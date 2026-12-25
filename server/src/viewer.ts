/** Server-rendered hosted tour viewer (and embed) backed by Pannellum. */

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const VIEWER_CSS = `
:root { color-scheme: dark; --ink:#0d0f0e; --paper:#f6f2e9; --gold:#d8b25a; --teal:#34c6c0; --muted:#a7b0ad; }
* { box-sizing: border-box; }
html, body { margin:0; height:100%; background:var(--ink); color:var(--paper); font-family: Manrope, Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; overflow:hidden; }
#viewer { position:fixed; inset:0; width:100%; height:100%; background:radial-gradient(circle at 50% 40%, #1c2422 0%, #0b0d0c 70%); }
.pc-topbar { position:fixed; top:0; left:0; right:0; z-index:30; display:flex; align-items:center; gap:12px; padding:14px 16px; pointer-events:none; background:linear-gradient(to bottom, rgba(5,8,7,.55), transparent); }
.pc-topbar > * { pointer-events:auto; }
.pc-brand { display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border-radius:999px; background:rgba(11,15,14,.72); border:1px solid rgba(216,178,90,.35); color:var(--paper); text-decoration:none; font-weight:700; letter-spacing:.02em; font-size:13px; backdrop-filter:blur(10px); }
.pc-brand-dot { width:18px; height:18px; border-radius:50%; border:2px solid var(--gold); display:inline-block; position:relative; }
.pc-brand-dot::after { content:""; position:absolute; inset:3px; border-radius:50%; background:radial-gradient(circle at 35% 35%, var(--teal), var(--gold)); }
.pc-title-pill { min-width:0; display:flex; flex-direction:column; gap:1px; padding:7px 14px; border-radius:14px; background:rgba(11,15,14,.6); backdrop-filter:blur(10px); border:1px solid rgba(255,255,255,.08); max-width:min(56vw, 520px); }
.pc-title-pill strong { font-size:13px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pc-title-pill span { font-size:11px; color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pc-spacer { flex:1; }
.pc-action { display:inline-flex; align-items:center; gap:6px; padding:8px 12px; border-radius:999px; border:1px solid rgba(255,255,255,.14); background:rgba(11,15,14,.66); color:var(--paper); font:inherit; font-size:12px; font-weight:600; cursor:pointer; text-decoration:none; backdrop-filter:blur(10px); }
.pc-action:hover { border-color:rgba(216,178,90,.6); }
.pc-loading { position:fixed; inset:0; z-index:20; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; background:radial-gradient(circle at 50% 40%, #1a2321 0%, #0b0d0c 72%); color:var(--muted); font-size:13px; letter-spacing:.04em; text-transform:uppercase; }
.pc-loading[hidden], .pc-gate[hidden], .pc-error[hidden] { display:none !important; }
.pc-spinner { width:34px; height:34px; border-radius:50%; border:2px solid rgba(216,178,90,.2); border-top-color:var(--gold); animation:pc-spin .9s linear infinite; }
@keyframes pc-spin { to { transform:rotate(360deg); } }
.pc-gate, .pc-error { position:fixed; inset:0; z-index:40; display:flex; align-items:center; justify-content:center; padding:20px; background:radial-gradient(circle at 50% 35%, rgba(27,40,37,.96), rgba(8,11,10,.98)); }
.pc-card { width:100%; max-width:400px; padding:28px; border-radius:22px; background:rgba(19,24,22,.92); border:1px solid rgba(255,255,255,.09); box-shadow:0 30px 80px rgba(0,0,0,.45); text-align:center; }
.pc-card .pc-mark { width:44px; height:44px; margin:0 auto 14px; border-radius:50%; border:2px solid var(--gold); display:flex; align-items:center; justify-content:center; color:var(--gold); font-size:18px; }
.pc-card h1 { margin:0 0 6px; font-size:21px; letter-spacing:-.01em; }
.pc-card p { margin:0 0 18px; color:var(--muted); font-size:13px; line-height:1.6; }
.pc-card label { display:block; text-align:left; font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); margin-bottom:6px; }
.pc-card input { width:100%; padding:12px 14px; border-radius:12px; border:1px solid rgba(255,255,255,.14); background:rgba(0,0,0,.3); color:var(--paper); font:inherit; font-size:15px; outline:none; }
.pc-card input:focus { border-color:var(--gold); box-shadow:0 0 0 3px rgba(216,178,90,.18); }
.pc-card button { width:100%; margin-top:12px; padding:12px 16px; border:0; border-radius:12px; background:linear-gradient(135deg, #e3c073, #c79a43); color:#1a1408; font:inherit; font-weight:700; font-size:14px; cursor:pointer; }
.pc-card button[disabled] { opacity:.6; cursor:wait; }
.pc-gate-msg { min-height:18px; margin-top:12px; font-size:12px; color:#ff9c8f; }
.pc-footer-note { position:fixed; right:16px; bottom:14px; z-index:25; font-size:11px; color:rgba(246,242,233,.62); background:rgba(11,15,14,.5); padding:5px 10px; border-radius:999px; backdrop-filter:blur(8px); pointer-events:none; }
.pnlm-controls-container { top:64px !important; left:12px !important; }
.pnlm-about-msg { display:none !important; }
body.is-embed .pc-footer-note { display:none; }
body.is-embed .pc-topbar { padding:10px; }
body.is-embed .pc-brand { display:none; }
body.is-embed .pc-title-pill { background:rgba(11,15,14,.42); border-color:transparent; }
.pnlm-container { font-family:inherit !important; }
.pnlm-hotspot-base.pc-hs { width:auto !important; height:auto !important; border-radius:0 !important; background:none !important; background-image:none !important; }
.pnlm-hotspot-base.pc-hs .pnlm-sprite, .pnlm-hotspot-base.pc-hs:before { display:none !important; }
.pc-pill { display:inline-flex; align-items:center; gap:7px; padding:7px 13px 7px 8px; border-radius:999px; background:rgba(12,16,15,.78); border:1px solid rgba(216,178,90,.6); color:#f6f2e9; font-size:12px; font-weight:600; white-space:nowrap; box-shadow:0 8px 22px rgba(0,0,0,.35); backdrop-filter:blur(6px); transform:translate(-50%, -50%); transition:transform .16s ease, border-color .16s ease, background .16s ease; }
.pc-pill:hover { transform:translate(-50%, -50%) scale(1.06); border-color:var(--gold); background:rgba(20,27,25,.92); }
.pc-pill-glyph { width:20px; height:20px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:linear-gradient(135deg, #e3c073, #c79a43); color:#1a1408; font-size:12px; font-weight:800; line-height:1; }
.pc-pill-link .pc-pill-glyph { background:linear-gradient(135deg, #58d6cf, #2aa6a0); }
@media (max-width: 640px) { .pc-title-pill { max-width:52vw; } .pc-action span.pc-action-label { display:none; } .pc-card { padding:22px; } .pc-pill { font-size:11px; padding:6px 10px 6px 6px; } }
@media (prefers-reduced-motion: reduce) { .pc-spinner { animation:none; } .pc-pill { transition:none; } }
`;

// Written without template literals so it can live safely inside a TS template string.
const VIEWER_JS = `
(function () {
  var state = JSON.parse(document.getElementById('pc-state').textContent);
  var loadingEl = document.getElementById('loading');
  var gateEl = document.getElementById('gate');
  var errorEl = document.getElementById('error');
  var viewerEl = document.getElementById('viewer');
  var started = false;

  function showError(message) {
    loadingEl.hidden = true;
    errorEl.hidden = false;
    document.getElementById('error-text').textContent = message || 'This tour could not be loaded.';
  }
  function showGate(message) {
    loadingEl.hidden = true;
    gateEl.hidden = false;
    document.getElementById('gate-msg').textContent = message || '';
    var input = document.getElementById('gate-password');
    if (input && !message) input.focus();
  }
  function sceneHotspots(scene, sceneIds) {
    var out = [];
    (scene.hotspots || []).forEach(function (h) {
      if (h.action === 'navigate' && h.targetSceneId && sceneIds[h.targetSceneId] && h.targetSceneId !== scene.id) {
        var spot = { pitch: h.pitch, yaw: h.yaw, type: 'scene', sceneId: h.targetSceneId, cssClass: 'pc-hs', createTooltipFunc: makeTip, createTooltipArgs: { label: h.label || 'Continue', kind: 'scene' } };
        if (typeof h.arrivalYaw === 'number') spot.targetYaw = h.arrivalYaw;
        if (typeof h.arrivalPitch === 'number') spot.targetPitch = h.arrivalPitch;
        out.push(spot);
      } else if (h.action === 'url' && h.actionUrl) {
        out.push({ pitch: h.pitch, yaw: h.yaw, type: 'url', URL: h.actionUrl, cssClass: 'pc-hs', createTooltipFunc: makeTip, createTooltipArgs: { label: h.label || 'Open link', kind: 'link' } });
      } else if (h.action === 'info') {
        out.push({ pitch: h.pitch, yaw: h.yaw, type: 'info', text: h.actionInfo || h.label || 'More information', cssClass: 'pc-hs', createTooltipFunc: makeTip, createTooltipArgs: { label: h.label || 'Info', kind: 'info' } });
      }
    });
    return out;
  }
  function makeTip(div, args) {
    div.textContent = '';
    var pill = document.createElement('span');
    pill.className = 'pc-pill' + (args.kind === 'link' ? ' pc-pill-link' : '');
    var glyph = document.createElement('span');
    glyph.className = 'pc-pill-glyph';
    glyph.textContent = args.kind === 'link' ? '\\u2197' : args.kind === 'info' ? 'i' : '\\u203a';
    var label = document.createElement('span');
    label.className = 'pc-pill-label';
    label.textContent = args.label;
    pill.appendChild(glyph);
    pill.appendChild(label);
    div.appendChild(pill);
  }
  function initTour(config) {
    if (started) return;
    started = true;
    var scenes = {};
    var ids = {};
    config.scenes.forEach(function (scene) { ids[scene.id] = true; });
    config.scenes.forEach(function (scene) {
      var yaw = (((Number(scene.heading) || 0) + 180) % 360 + 360) % 360 - 180;
      scenes[scene.id] = {
        title: scene.name || '',
        type: 'equirectangular',
        panorama: scene.imageUrl,
        hfov: 105,
        yaw: yaw,
        pitch: 0,
        hotSpots: sceneHotspots(scene, ids)
      };
    });
    try {
      window.pcViewer = pannellum.viewer('viewer', {
        firstScene: config.startSceneId || config.scenes[0].id,
        sceneFadeDuration: 700,
        autoLoad: true,
        showControls: !(config.settings && config.settings.showControls === false),
        autoRotate: config.settings && config.settings.autoRotate ? -2 : 0,
        compass: false,
        scenes: scenes
      });
    } catch (err) {
      showError('The panorama viewer could not start: ' + (err && err.message ? err.message : 'unknown error'));
      return;
    }
    window.pcViewer.on('load', function () { loadingEl.hidden = true; });
    // Some browsers need a moment before the first load event fires; hide the splash after a short fallback.
    setTimeout(function () { if (gateEl.hidden && errorEl.hidden) loadingEl.hidden = true; }, 2500);
    window.pcViewer.on('scenechange', function (sceneId) {
      var scene = null;
      for (var i = 0; i < config.scenes.length; i++) if (config.scenes[i].id === sceneId) scene = config.scenes[i];
      if (scene) document.title = (scene.name ? scene.name + ' · ' : '') + config.title + ' · Panocraft';
    });
  }
  function load() {
    fetch(state.configUrl, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (response) {
        if (!response.ok) {
          if (response.status === 404) throw new Error('This tour is private, unpublished, or no longer exists.');
          throw new Error('The tour could not be loaded (error ' + response.status + ').');
        }
        return response.json();
      })
      .then(function (data) {
        if (data && data.locked) { viewerEl.style.visibility = 'hidden'; showGate(''); return; }
        initTour(data);
      })
      .catch(function (err) { showError(err && err.message ? err.message : 'Network error.'); });
  }
  var form = document.getElementById('gate-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var input = document.getElementById('gate-password');
      var button = document.getElementById('gate-submit');
      var message = document.getElementById('gate-msg');
      var password = input ? input.value : '';
      if (!password) { message.textContent = 'Enter the tour password.'; return; }
      button.disabled = true; message.textContent = '';
      fetch(state.unlockUrl, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: password }) })
        .then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (body) { return { ok: response.ok, status: response.status, body: body }; });
        })
        .then(function (result) {
          if (result.ok) { window.location.reload(); return; }
          button.disabled = false;
          message.textContent = (result.body && result.body.error && result.body.error.message) || 'That password did not work.';
        })
        .catch(function () { button.disabled = false; message.textContent = 'Network error. Please try again.'; });
    });
  }
  load();
})();
`;

export interface ViewerPageOptions {
  slug: string;
  title: string;
  description: string;
  ownerName: string;
  embed: boolean;
  appBase?: string;
}

export function renderViewerPage(options: ViewerPageOptions): string {
  const title = escapeHtml(options.title);
  const description = escapeHtml(options.description || `A 360° tour by ${options.ownerName} on Panocraft.`);
  const owner = escapeHtml(options.ownerName);
  const stateJson = JSON.stringify({
    configUrl: `/api/public/tours/${encodeURIComponent(options.slug)}/config`,
    unlockUrl: `/api/public/tours/${encodeURIComponent(options.slug)}/unlock`,
  }).replace(/</g, '\\u003c');
  const appHref = `${options.appBase || ''}/#/explore`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title} · Panocraft</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#0d0f0e">
<meta property="og:title" content="${title} · Panocraft">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='%230d0f0e' stroke='%23d8b25a' stroke-width='2'/%3E%3Ccircle cx='14' cy='14' r='6' fill='%2334c6c0'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/pannellum/pannellum.css">
<style>${VIEWER_CSS}</style>
</head>
<body class="${options.embed ? 'is-embed' : 'is-hosted'}">
<div id="viewer" aria-label="360 degree tour viewer"></div>
<header class="pc-topbar">
  ${options.embed ? '' : `<a class="pc-brand" href="${escapeHtml(appHref)}" title="Panocraft — Create. Connect. Explore. Publish."><span class="pc-brand-dot"></span>Panocraft</a>`}
  <div class="pc-title-pill"><strong>${title}</strong><span>360° tour by ${owner}</span></div>
  <div class="pc-spacer"></div>
  <button class="pc-action" id="pc-fullscreen" type="button" title="Fullscreen"><span aria-hidden="true">⛶</span><span class="pc-action-label">Fullscreen</span></button>
  ${options.embed ? '' : `<a class="pc-action" href="https://www.google.com/maps" target="_blank" rel="noreferrer" hidden style="display:none"></a>`}
</header>
<div id="loading" class="pc-loading" role="status"><span class="pc-spinner"></span><p>Loading 360° tour</p></div>
<div id="gate" class="pc-gate" hidden>
  <form id="gate-form" class="pc-card" autocomplete="off">
    <div class="pc-mark" aria-hidden="true">◉</div>
    <h1>${title}</h1>
    <p>This 360° tour is password protected. Enter the password shared by the tour owner to continue.</p>
    <label for="gate-password">Tour password</label>
    <input id="gate-password" name="password" type="password" placeholder="Password" autocomplete="off" required>
    <button id="gate-submit" type="submit">Unlock tour</button>
    <div id="gate-msg" class="pc-gate-msg" role="alert"></div>
  </form>
</div>
<div id="error" class="pc-error" hidden>
  <div class="pc-card">
    <div class="pc-mark" aria-hidden="true">!</div>
    <h1>Unable to open this tour</h1>
    <p id="error-text" role="alert"></p>
    <a class="pc-brand" style="justify-content:center" href="${escapeHtml(appHref)}">Explore other tours on Panocraft</a>
  </div>
</div>
${options.embed ? '' : '<div class="pc-footer-note">360° view · drag to look around · Made with Panocraft</div>'}
<script id="pc-state" type="application/json">${stateJson}</script>
<script src="/pannellum/pannellum.js"></script>
<script>${VIEWER_JS}</script>
<script>
(function () {
  var button = document.getElementById('pc-fullscreen');
  if (!button) return;
  button.addEventListener('click', function () {
    var target = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else target.requestFullscreen && target.requestFullscreen().catch(function () {});
  });
})();
</script>
</body>
</html>`;
}

export function renderMessagePage(title: string, message: string, linkHref = '/', linkLabel = 'Go to Panocraft'): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Panocraft</title>
<meta name="theme-color" content="#0d0f0e">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='%230d0f0e' stroke='%23d8b25a' stroke-width='2'/%3E%3Ccircle cx='14' cy='14' r='6' fill='%2334c6c0'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/pannellum/pannellum.css">
<style>${VIEWER_CSS}</style>
</head>
<body>
<div class="pc-error" style="display:flex">
  <div class="pc-card">
    <div class="pc-mark" aria-hidden="true">◎</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a class="pc-brand" style="justify-content:center" href="${escapeHtml(linkHref)}">${escapeHtml(linkLabel)}</a>
  </div>
</div>
</body>
</html>`;
}

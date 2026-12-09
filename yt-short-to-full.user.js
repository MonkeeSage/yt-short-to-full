// ==UserScript==
// @name         YouTube Shorts → Regular Watch Page
// @namespace    https://github.com/MonkeeSage/yt-short-to-full
// @version      1.2.1
// @description  Opens YouTube Shorts (/shorts/ID) on the regular watch page (/watch?v=ID), or adds seek/speed/fullscreen controls to the Shorts player when YouTube forces /shorts/.
// @author       MonkeeSage
// @homepageURL  https://github.com/MonkeeSage/yt-short-to-full
// @supportURL   https://github.com/MonkeeSage/yt-short-to-full/issues
// @updateURL    https://raw.githubusercontent.com/MonkeeSage/yt-short-to-full/main/yt-short-to-full.user.js
// @downloadURL  https://raw.githubusercontent.com/MonkeeSage/yt-short-to-full/main/yt-short-to-full.user.js
// @match        https://www.youtube.com/*
// @match        https://youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const SHORTS_PATH = /^\/shorts\/([\w-]+)\/?$/;

  /** Return the /watch URL for a Shorts URL, or null if it isn't one. */
  function toWatchUrl(href) {
    let url;
    try {
      url = new URL(href, location.origin);
    } catch {
      return null;
    }
    if (!/(^|\.)youtube\.com$/.test(url.hostname)) return null;

    const m = url.pathname.match(SHORTS_PATH);
    if (!m) return null;

    const out = new URL('/watch', url.origin);
    out.searchParams.set('v', m[1]);
    // Keep any other params (e.g. t=, list=, feature=).
    for (const [k, v] of url.searchParams) {
      if (k !== 'v') out.searchParams.append(k, v);
    }
    out.hash = url.hash;
    return out.href;
  }

  // Since Dec 2026 YouTube answers /watch?v=ID with a 303 to /shorts/ID for
  // some signed-in accounts, so redirecting would loop forever. When we see a
  // redirect come straight back, stop redirecting for BOUNCE_TTL_MS and then
  // try again in case YouTube reverts it.
  const PENDING_KEY = 'yt-short-to-full:pending';
  const BOUNCED_KEY = 'yt-short-to-full:bounced-at';
  const PENDING_TTL_MS = 15 * 1000;
  const BOUNCE_TTL_MS = 12 * 60 * 60 * 1000;

  function storageGet(store, key) {
    try {
      return JSON.parse(store.getItem(key));
    } catch {
      return null;
    }
  }

  function storageSet(store, key, value) {
    try {
      if (value === null) store.removeItem(key);
      else store.setItem(key, JSON.stringify(value));
    } catch {
      // Storage unavailable (privacy settings); carry on without it.
    }
  }

  function shortsId(href) {
    try {
      const m = new URL(href, location.origin).pathname.match(SHORTS_PATH);
      return m ? m[1] : null;
    } catch {
      return null;
    }
  }

  function isBounced() {
    const at = storageGet(localStorage, BOUNCED_KEY);
    return typeof at === 'number' && Date.now() - at < BOUNCE_TTL_MS;
  }

  /** True if we're on a Shorts page we just tried to redirect away from. */
  function detectBounce() {
    const pending = storageGet(sessionStorage, PENDING_KEY);
    if (!pending) return false;
    storageSet(sessionStorage, PENDING_KEY, null);
    const id = shortsId(location.href);
    if (id && pending.id === id && Date.now() - pending.at < PENDING_TTL_MS) {
      storageSet(localStorage, BOUNCED_KEY, Date.now());
      console.info(
        '[yt-short-to-full] YouTube redirected /watch back to /shorts; ' +
          'pausing redirects for this browser for 12 hours.',
      );
      return true;
    }
    return false;
  }

  function redirectIfShorts(href = location.href) {
    if (isBounced()) return false;
    const target = toWatchUrl(href);
    if (!target) return false;
    storageSet(sessionStorage, PENDING_KEY, { id: shortsId(href), at: Date.now() });
    location.replace(target);
    return true;
  }

  // 1. Direct loads / new tabs opened on a /shorts/ URL.
  if (!detectBounce() && redirectIfShorts()) return;

  // 2. Plain left-clicks on Shorts links: go straight to the watch page
  //    before YouTube's SPA router loads the Shorts player. Capture phase
  //    on window runs ahead of YouTube's own handlers. Modified clicks and
  //    middle-clicks open a new tab, which step 1 handles.
  window.addEventListener(
    'click',
    (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (isBounced()) return;
      const a = e.target instanceof Element && e.target.closest('a[href*="/shorts/"]');
      if (!a) return;
      const target = toWatchUrl(a.href);
      if (!target) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      storageSet(sessionStorage, PENDING_KEY, { id: shortsId(a.href), at: Date.now() });
      location.assign(target);
    },
    true,
  );

  // 3. Any other in-app navigation to Shorts (swipes, history, router calls).
  document.addEventListener('yt-navigate-start', (e) => {
    const url = e.detail && e.detail.url;
    if (url) redirectIfShorts(url);
  });
  document.addEventListener('yt-navigate-finish', () => redirectIfShorts());
  window.addEventListener('popstate', () => redirectIfShorts());

  // 4. When we can't leave the Shorts page, give its video real controls:
  //    a seek bar with times, play/pause, speed and fullscreen (which shows
  //    the browser's native controls). The bar lives in its own shadow root
  //    on <html>, outside YouTube's DOM, so YouTube's styles and click
  //    handlers don't interfere. YouTube enforces Trusted Types and a strict
  //    CSP, so it's built with createElement and a constructed stylesheet,
  //    never innerHTML or a <style> tag.
  const RATE_KEY = 'yt-short-to-full:rate';
  const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const BAR_HEIGHT = 36;
  const HIDE_DELAY_MS = 2500;

  const CSS = `
    :host {
      all: initial;
      position: fixed;
      z-index: 2147483000;
      pointer-events: none;
      font: 13px/1 Roboto, Arial, sans-serif;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 8px;
      box-sizing: border-box;
      height: ${BAR_HEIGHT}px;
      padding: 0 10px;
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.75);
      color: #fff;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s;
    }
    .bar.show { opacity: 1; pointer-events: auto; }
    button, select {
      background: transparent;
      color: inherit;
      font: inherit;
      border: 1px solid rgba(255, 255, 255, 0.35);
      border-radius: 4px;
      padding: 3px 6px;
      cursor: pointer;
    }
    button:hover, select:hover { background: rgba(255, 255, 255, 0.15); }
    option { color: #000; background: #fff; }
    .play { width: 30px; }
    .seek { flex: 1; min-width: 60px; margin: 0; accent-color: #f00; cursor: pointer; }
    .time { font-variant-numeric: tabular-nums; white-space: nowrap; }
  `;

  function fmtTime(t) {
    if (!Number.isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  function el(tag, className, props = {}) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return Object.assign(node, props);
  }

  const ui = (() => {
    const host = el('div', '', { id: 'yt-short-to-full-bar' });
    host.style.display = 'none';
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const bar = el('div', 'bar');
    const play = el('button', 'play', { type: 'button', title: 'Play/pause' });
    const cur = el('span', 'time', { textContent: '0:00' });
    const seek = el('input', 'seek', { type: 'range', min: '0', max: '0', step: 'any', value: '0', title: 'Seek' });
    const dur = el('span', 'time', { textContent: '0:00' });
    const rate = el('select', 'rate', { title: 'Playback speed' });
    for (const r of RATES) rate.append(el('option', '', { value: String(r), textContent: `${r}x` }));
    const full = el('button', 'full', { type: 'button', textContent: 'Full', title: 'Fullscreen with native controls' });
    bar.append(play, cur, seek, dur, rate, full);
    root.append(bar);

    // Keep our keys and clicks away from YouTube's shortcut and click handlers
    // (e.g. arrow keys on the seek bar would otherwise scroll to the next Short).
    for (const type of ['keydown', 'keyup', 'keypress', 'click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }
    return { host, bar, play, cur, seek, dur, rate, full };
  })();

  let video = null;
  let unbind = null;
  let seeking = false;
  let hideTimer = 0;
  let weEnabledControls = false;

  function storedRate() {
    const r = storageGet(localStorage, RATE_KEY);
    return RATES.includes(r) ? r : null;
  }

  function render() {
    if (!video) return;
    const d = video.duration;
    ui.play.textContent = video.paused ? '▶︎' : '❚❚';
    ui.cur.textContent = fmtTime(video.currentTime);
    ui.dur.textContent = fmtTime(d);
    ui.seek.max = Number.isFinite(d) ? String(d) : '0';
    if (!seeking) ui.seek.value = String(video.currentTime);
    const r = String(video.playbackRate);
    if ([...ui.rate.options].some((o) => o.value === r)) ui.rate.value = r;
    if (video.paused) showBar();
  }

  function applyStoredRate() {
    const r = storedRate();
    if (video && r !== null && video.playbackRate !== r) video.playbackRate = r;
  }

  function bind(v) {
    if (unbind) unbind();
    unbind = null;
    video = v;
    if (!v) return;
    const ac = new AbortController();
    const opts = { signal: ac.signal };
    for (const type of ['timeupdate', 'durationchange', 'play', 'pause', 'ratechange', 'seeked']) {
      v.addEventListener(type, render, opts);
    }
    v.addEventListener('loadedmetadata', () => { applyStoredRate(); render(); }, opts);
    unbind = () => ac.abort();
    applyStoredRate();
    render();
  }

  ui.play.addEventListener('click', () => {
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });
  ui.seek.addEventListener('input', () => {
    seeking = true;
    if (video) video.currentTime = Number(ui.seek.value);
    ui.cur.textContent = fmtTime(Number(ui.seek.value));
  });
  ui.seek.addEventListener('change', () => {
    seeking = false;
  });
  ui.rate.addEventListener('change', () => {
    const r = Number(ui.rate.value);
    storageSet(localStorage, RATE_KEY, r);
    if (video) video.playbackRate = r;
  });
  ui.full.addEventListener('click', () => {
    if (!video) return;
    if (!video.controls) {
      video.controls = true;
      weEnabledControls = true;
    }
    video.requestFullscreen().catch(restoreControls);
  });
  function restoreControls() {
    if (weEnabledControls && video && document.fullscreenElement !== video) {
      video.controls = false;
      weEnabledControls = false;
    }
  }
  document.addEventListener('fullscreenchange', restoreControls);

  function showBar() {
    ui.bar.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (video && !video.paused && !seeking && !ui.host.matches(':hover')) {
        ui.bar.classList.remove('show');
      }
    }, HIDE_DELAY_MS);
  }

  // Show the bar while the pointer is over the video, like a normal player.
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!video) return;
      const r = video.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        showBar();
      }
    },
    { passive: true, capture: true },
  );

  /** The Short currently on screen: a visible <video>, playing ones first. */
  function findActiveVideo() {
    let best = null;
    let bestScore = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (w <= 0 || h <= 0) continue;
      const score = w * h * (v.paused ? 1 : 10);
      if (score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    return best;
  }

  function position() {
    const r = video.getBoundingClientRect();
    const width = Math.max(r.width - 16, 300);
    const left = r.left + (r.width - width) / 2;
    const top = Math.min(r.bottom, innerHeight) - BAR_HEIGHT - 8;
    Object.assign(ui.host.style, {
      display: 'block',
      left: `${Math.max(left, 0)}px`,
      top: `${Math.max(top, 0)}px`,
      width: `${width}px`,
    });
  }

  function tick() {
    const onShorts = SHORTS_PATH.test(location.pathname);
    const v = onShorts ? findActiveVideo() : null;
    if (v !== video) bind(v);
    if (!video) {
      ui.host.style.display = 'none';
      return;
    }
    if (!ui.host.isConnected && document.documentElement) {
      document.documentElement.append(ui.host);
    }
    position();
  }

  setInterval(tick, 500);
  window.addEventListener('resize', tick);
  document.addEventListener('yt-navigate-finish', tick);
})();

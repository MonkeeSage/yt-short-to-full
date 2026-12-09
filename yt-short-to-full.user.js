// ==UserScript==
// @name         YouTube Shorts → Regular Watch Page
// @namespace    https://github.com/MonkeeSage/yt-short-to-full
// @version      1.0.0
// @description  Opens YouTube Shorts (/shorts/ID) on the regular watch page (/watch?v=ID).
// @author       MonkeeSage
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

  function redirectIfShorts(href = location.href) {
    const target = toWatchUrl(href);
    if (target) {
      location.replace(target);
      return true;
    }
    return false;
  }

  // 1. Direct loads / new tabs opened on a /shorts/ URL.
  if (redirectIfShorts()) return;

  // 2. Plain left-clicks on Shorts links: go straight to the watch page
  //    before YouTube's SPA router loads the Shorts player. Capture phase
  //    on window runs ahead of YouTube's own handlers. Modified clicks and
  //    middle-clicks open a new tab, which step 1 handles.
  window.addEventListener(
    'click',
    (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element && e.target.closest('a[href*="/shorts/"]');
      if (!a) return;
      const target = toWatchUrl(a.href);
      if (!target) return;
      e.preventDefault();
      e.stopImmediatePropagation();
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
})();

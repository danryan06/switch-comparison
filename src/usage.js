/*
 * GoatCounter usage counting. The same file ships on apcomparison.com,
 * antennacomparison.com and switchcomparison.com; tracking.md lists the
 * path scheme and every place it is called from.
 *
 * Privacy: GoatCounter defaults only. No cookies, no user or session IDs,
 * no fingerprinting. Paths are built from catalog data (vendor + model or
 * part number), never from anything a visitor types.
 *
 * If GoatCounter is blocked (ad blocker, network), every function here is a
 * silent no-op and the site behaves exactly as before.
 *
 * Debug: run  localStorage.setItem('gc-debug', '1')  in the console and
 * reload; every path is logged as it fires. Remove the key to stop.
 *
 *   trackView(path, title)  device opened or section expanded (event),
 *                           once per path per page load
 *   trackPage(path, title)  page view with a clean, stable path
 *   slug(...parts)          'Cisco', 'CW9166I' -> 'cisco-cw9166i'
 *
 * Page views are counted only through trackPage(), never from the URL:
 * the GoatCounter tag sets data-goatcounter-settings='{"no_onload":true}'.
 * A page that loads this file with data-site="ap" and data-page="finder"
 * attributes on its script tag counts its page view as 'ap/page/finder'
 * automatically. (This file must never contain a closing script tag: the
 * switch site inlines it into its single HTML page.)
 */
(function () {
  'use strict';

  var counted = new Set(); // device/section paths already counted on this page load
  var queue = []; // calls made before GoatCounter's count.js finished loading
  var lastPage = '';
  var settled = false; // true once the window load event has fired

  function debugOn() {
    try {
      return window.localStorage.getItem('gc-debug') === '1';
    } catch (_) {
      return false;
    }
  }

  function log(kind, path, note) {
    if (debugOn() && window.console) {
      console.info('[goatcounter] ' + kind + ' ' + path + ' (' + note + ')');
    }
  }

  function ready() {
    return !!(window.goatcounter && typeof window.goatcounter.count === 'function');
  }

  function send(vars, kind) {
    if (ready()) {
      try {
        window.goatcounter.count(vars);
        log(kind, vars.path, 'sent');
      } catch (_) {
        /* never let counting break the page */
      }
    } else if (!settled) {
      queue.push([vars, kind]);
      log(kind, vars.path, 'queued until GoatCounter loads');
    } else {
      log(kind, vars.path, 'skipped: GoatCounter not loaded');
    }
  }

  // count.js is loaded async; async scripts finish before the window load
  // event, so by then it has either loaded or been blocked.
  function flush() {
    settled = true;
    var pending = queue;
    queue = [];
    pending.forEach(function (item) {
      send(item[0], item[1]);
    });
  }

  function slug() {
    return Array.prototype.slice.call(arguments)
      .map(function (part) {
        return part == null ? '' : String(part);
      })
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  // Syntax: trackView(path, title)
  // Example: trackView('ap/cisco-cw9166i', 'Cisco CW9166I')
  function trackView(path, title) {
    if (!path || counted.has(path)) return; // once per device/section per page load
    counted.add(path);
    send({ path: path, title: title || '', event: true }, 'event');
  }

  // Syntax: trackPage(path, title)
  // Example: trackPage('switch/page/closet-sizer', 'Size a closet')
  function trackPage(path, title) {
    if (!path || path === lastPage) return; // ignore repeats of the page already counted
    lastPage = path;
    send({ path: path, title: title || '' }, 'page');
  }

  window.trackView = trackView;
  window.trackPage = trackPage;
  window.slug = slug;

  if (document.readyState === 'complete') flush();
  else window.addEventListener('load', flush);

  var me = document.currentScript;
  var site = me && me.getAttribute('data-site');
  var page = me && me.getAttribute('data-page');
  if (site && page) trackPage(site + '/page/' + page, document.title);
})();

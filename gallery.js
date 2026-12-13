// Gallery page: loads data/photos.json, shows thumbnails grouped by month, and opens a full-screen viewer.
// Full-size pictures are only downloaded when a picture is opened or arrowed to. The grid draws its tiles from sprite
// sheets of up to 48 pictures each (made by tools/BuildSheets.cs), so scrolling through it fetches about a hundred
// images rather than one per picture: GitHub Pages answers thousands of requests in a burst with "429 Rate limit
// exceeded" for the whole site for a few minutes.
(() => {
  const $ = id => document.getElementById(id);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const LAUNCH = '2001-06-27';
  const HOW = {
    embedded: 'Date stored inside the image file.',
    path: "Date in the picture's original web address.",
    server: "The original web server's last-modified date, usually the day it was uploaded.",
    forum: 'The day it was first linked on a forum.',
    capture: 'The day the Wayback Machine first saved it.',
    listed: 'The day the Wayback Machine saved a page that already showed it, such as a gallery page.',
    level: "Estimated from the character level shown in the picture, using that character's level history on auno.org.",
    order: "Estimated from the player's own file numbering, between pictures whose dates are known.",
    series: 'Taken from other pictures in the same series by the same player.',
    event: 'The day of the event the picture shows, known from other sources.',
  };
  const DATE_NAMES = { ed: 'Inside the file', pd: 'In the address', sd: 'Server', fd: 'Forum', cd: 'First archived' };

  let all = [], shown = [], current = -1, opener = null, barInView = true, viewTimer = 0, pendingLoad = null, dir = 1;
  // when: a year ("2002") or a month ("2002-03"), matched against the start of each picture's date.
  const filter = { site: '', when: '', q: '' };
  const isFiltered = () => Boolean(filter.site || filter.when || filter.q);
  const whenName = w => w.length > 4 ? `${MONTHS[+w.slice(5, 7) - 1]} ${w.slice(0, 4)}` : w;
  // Names the filters that are on, e.g. "March 2002 · cloudeh.50megs.com · “sgm”".
  const describe = () => [filter.when && whenName(filter.when), filter.site, filter.q && `“${$('q').value.trim()}”`].filter(Boolean).join(' · ');
  const nf = n => n.toLocaleString('en');

  const url = path => path.split('/').map(encodeURIComponent).join('/');
  const longDate = d => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  const shortDate = d => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const howDated = ds => ds.startsWith('copy:')
    ? 'Earliest date of another copy of this picture. ' + (HOW[ds.slice(5)] || '')
    : (HOW[ds] || '');

  const getJson = (path, tries) => fetch(path).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(err => tries > 1 ? new Promise(ok => setTimeout(ok, 2000)).then(() => getJson(path, tries - 1)) : Promise.reject(err));
  // Without the sheet list (tried three times: one thumbnail per tile is the burst the sheets avoid), tiles show each
  // picture's own thumbnail instead.
  Promise.all([getJson('data/photos.json', 1), getJson('data/sheets.json', 3).catch(() => null)])
    .then(([data, sheetList]) => init(data, sheetList))
    .catch(() => { $('grid').innerHTML = '<p class="empty">The picture list could not be loaded.</p>'; })
    // A link to one picture started on the viewer's dark screen (index.html); init() ends that before it opens the
    // picture, and this ends it if the list didn't load.
    .finally(() => document.documentElement.classList.remove('opening'));

  function init(data, sheetList) {
    all = data.photos;
    if (sheetList) placeCells(sheetList);
    // What the search box matches: the date, the original address (site and folders) and the collection's file name,
    // rather than p.f, which can be a renamed copy (see site_names.tsv).
    for (const p of all) p.search = `${p.d} ${p.u} ${p.n || ''}`.toLowerCase();
    const sites = new Map();
    for (const p of all) sites.set(p.s, (sites.get(p.s) || 0) + 1);

    if (data.built) $('built').textContent = `List updated ${longDate(data.built)}`;

    const siteSel = $('site');
    for (const s of [...sites.keys()].sort()) siteSel.append(new Option(`${s} (${sites.get(s)})`, s));
    siteSel.onchange = () => { filter.site = siteSel.value; render(); };
    // Dates by month, not by day: most dates only say a picture existed by then. Each year offers the whole year,
    // then its months. (No counts: they would be wrong as soon as another filter is on.)
    const months = [...new Set(all.map(p => p.d.slice(0, 7)))].sort();
    const whenSel = $('when');
    for (const y of [...new Set(months.map(m => m.slice(0, 4)))]) {
      const group = document.createElement('optgroup');
      group.label = y;
      group.append(new Option(`All of ${y}`, y));
      for (const m of months) if (m.startsWith(y)) group.append(new Option(whenName(m), m));
      whenSel.append(group);
    }
    whenSel.onchange = () => { filter.when = whenSel.value; render(); };
    let timer;
    $('q').oninput = e => { clearTimeout(timer); timer = setTimeout(() => { filter.q = e.target.value.trim().toLowerCase(); render(); }, 150); };
    // Typing in the search box must not move the page. The browser scrolls the caret "into view" at every character,
    // and with the page's scroll-padding-top (there for tiles under the pinned bar) it takes the box, a few pixels from
    // the top inside that bar, to be out of view: the page went up 88px a character, so the place remembered when the
    // search began was a row off, and the results' top slid away as the reader typed on (smoke test of #10). Where the
    // bar is pinned the box can't be out of view, so the page is put back where it was. Not on phones, where the bar
    // scrolls with the page and the browser may need to bring the box out from under the keyboard.
    let typedAt = null;
    $('q').addEventListener('beforeinput', () => { typedAt = scrollY; });
    $('q').addEventListener('input', () => {
      if (typedAt !== null && scrollY !== typedAt && getComputedStyle(document.querySelector('.controls')).position === 'sticky')
        window.scrollTo({ top: typedAt, behavior: 'instant' });
      typedAt = null;
    });
    $('clear').onclick = $('strip-clear').onclick = clearFilters;
    // Opens a random picture from the ones the filters show.
    $('random').onclick = () => { if (shown.length) { opener = $('random'); open(Math.floor(Math.random() * shown.length), true, 0); } };
    // (the reader's place before it takes them to the bar is kept for the filters' next change: render)
    $('strip-filters').onclick = () => { const from = ready ? here() : null; document.querySelector('.controls').scrollIntoView({ block: 'start' }); jump = from; };
    // On phones the filter bar scrolls away with the page, so a strip at the top of the screen takes its place: the way
    // to the front page, the filters in use, and the way back to them (gallery.css)
    new IntersectionObserver(([e]) => { barInView = e.isIntersecting; showNote(); }).observe(document.querySelector('.controls'));
    // with the masthead out of sight, the pinned bar shows the logo that leads to the front page (gallery.css)
    const away = () => document.body.toggleAttribute('data-away', document.querySelector('.top').getBoundingClientRect().bottom <= 1);
    addEventListener('scroll', away, { passive: true }); addEventListener('resize', away); away();

    $('sources').innerHTML = [...sites.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) =>
      `<li><a href="https://web.archive.org/web/*/${esc(s)}/*" target="_blank" rel="noopener">${esc(s)}</a> <small>${n}</small></li>`).join('');

    $('grid').addEventListener('click', e => {
      if (e.target.closest('[data-clear]')) { clearFilters(); return; }
      const tile = e.target.closest('.tile');
      if (!tile || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      opener = tile;
      open(+tile.dataset.i, true);
    });
    $('v-close').onclick = close;
    // The link to the picture shown is its share page, s/<id>.html (tools/BuildSharePages.cs), which sends a reader on
    // to #<id> and gives a chat app the picture's own card: Discord drops the part after "#", so a link to #<id>
    // showed the gallery's card. A click copies it; a right-click or a long press can copy it too. Where the browser
    // has no clipboard API (a page not served over https, some apps' built-in browsers), the older copy command is
    // tried. What happened is shown on the button and read out to a screen reader (v-said).
    const copyText = text => {
      if (navigator.clipboard) return navigator.clipboard.writeText(text);
      const box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.style.cssText = 'position: fixed; top: 0; opacity: 0';
      document.body.append(box);
      box.select();
      let done = false;
      try { done = document.execCommand('copy'); } catch (err) { done = false; }
      box.remove();
      return done ? Promise.resolve() : Promise.reject(new Error('copy'));
    };
    $('v-link').onclick = e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      const a = $('v-link');
      const said = text => {
        a.textContent = $('v-said').textContent = text;
        clearTimeout(a.timer);
        a.timer = setTimeout(() => { a.textContent = 'Copy link'; $('v-said').textContent = ''; }, 1500);
        a.focus({ preventScroll: true });
      };
      copyText(a.href).then(() => said('Link copied'), () => said('Could not copy'));
    };
    $('v-prev').onclick = () => step(-1);
    $('v-next').onclick = () => step(1);
    document.addEventListener('keydown', onKey);
    // Letting go of a held key loads the picture it stopped on.
    document.addEventListener('keyup', () => { if (pendingLoad) { clearTimeout(viewTimer); pendingLoad(); } });
    swipe($('v-stage'));
    window.addEventListener('popstate', fromHash);
    window.addEventListener('resize', () => { if (!$('viewer').hidden) fit(shown[current]); });

    render();
    // the viewer's controls are shown again before a linked picture opens, so open() can put focus on Close
    document.documentElement.classList.remove('opening');
    fromHash();
    ready = true;      // from here a change of filters keeps the reader's place (render)
  }

  // anyWhen: ignore the Date filter (to see which months the other filters leave).
  function matches(p, anyWhen = false) {
    if (filter.site && p.s !== filter.site) return false;
    if (!anyWhen && filter.when && !p.d.startsWith(filter.when)) return false;
    if (filter.q && !p.search.includes(filter.q)) return false;
    return true;
  }

  function clearFilters() {
    filter.site = ''; filter.when = ''; filter.q = '';
    $('site').value = ''; $('when').value = ''; $('q').value = '';
    render();
  }

  // Greys out the years and months that Source and Search leave no pictures in, so the Date list never offers an empty
  // page. The month already chosen stays available, so the list still shows it.
  function greyWhen() {
    const left = new Set();
    for (const p of all) if (matches(p, true)) left.add(p.d.slice(0, 7));
    for (const o of $('when').options)
      o.disabled = Boolean(o.value) && o.value !== filter.when && ![...left].some(m => m.startsWith(o.value));
    for (const g of $('when').querySelectorAll('optgroup')) g.disabled = [...g.children].every(o => o.disabled);
  }

  function showNote() {
    const on = isFiltered();
    $('strip').hidden = barInView;
    $('strip-clear').hidden = !on;
    // (no word "Filtered" in front: the count of the whole says it, in the amber the bar's own count turns; owner, 12 Dec 2026)
    $('strip-text').innerHTML = on ? `<b>${nf(shown.length)} of ${nf(all.length)}</b> · ${esc(describe())}` : '';
  }

  // ---- The reader's place when the filters change what is shown ----
  // The grid is drawn again for every change, as tall as its pictures. The page used to be left wherever that put it:
  // a filter turned on from far down ended below the whole grid, the "About" text in view and not one result; and with
  // a result scrolled to, Clear filters left that picture tens of thousands of pixels away. Now:
  // - a filter turned on shows its results from the top, and where the reader was is remembered;
  // - the last one turned off puts the reader back there, unless they have gone into the results (scrolled, or opened a
  //   picture): then the picture at the top of what they are looking at stays where it is on screen, and the rest
  //   come back around it;
  // - a change meanwhile (another letter, another source or date) keeps that picture where it is if they had gone in
  //   and it is still shown; else the new results from the top.
  // "Gone in" needs something from the reader that scrolls a page (below), not only the page being somewhere else: a
  // window resized or a phone turned moves a short page of results too.
  let wasFiltered = false;   // a filter was on when the grid was last drawn
  let origin = null;         // the reader's place when filtering began: a picture and where it was on screen
  let rest = null;           // where the page was put at the top of the results
  let went = false;          // the reader has opened a picture since then (closing it brings its tile into view)
  let last = null;           // the picture last closed, or the tile the keyboard's focus is on: what the reader is looking at until they scroll on, though it
                             // sits mid-window with other tiles above it. (Until they scroll, not while the page is
                             // where closing left it: going back to the page's own history entry, which is how the
                             // viewer closes, the browser can put the page back where it was after hide() has run)
  let input = false;         // ...or has used the wheel, a touch, the scroll keys or a mouse button outside the filters,
                             // or moved the keyboard's focus onto a tile
  let kept = null;           // a place the reader had gone to that a change of filters could not keep (its picture not
                             // among the new results): tried again at the next change, and when the filters end
  let jump = null;           // the reader's place as the phone strip's Filters button took them from it to the bar
  let ready = false;         // not while the page is first drawn
  // (the reader moving on by themselves lets go of the picture last closed and of both remembered places)
  const byReader = () => { input = true; last = kept = jump = null; };
  const inFilters = e => e.target instanceof Element && !!e.target.closest('.controls, .strip');
  for (const t of ['wheel', 'touchmove']) addEventListener(t, byReader, { passive: true });
  // Not keys or the mouse in the filters themselves: a space or a caret key in the search box, an arrow on the Source
  // list, Space on Clear filters are the reader filtering, not scrolling (code review of #10: a space in "omni tek" let
  // go of the picture just closed, and the next letter threw the page to the top)
  addEventListener('keydown', e => { if (/^(Page(Up|Down)|Home|End|Arrow(Up|Down)| )$/.test(e.key) && !inFilters(e)) byReader(); });
  addEventListener('mousedown', e => { if (!inFilters(e)) byReader(); });
  // Tab from tile to tile scrolls the page with none of those (code review of #10), as assistive technology moving the
  // focus does: the focus coming onto a tile counts, and that tile is the picture the reader is on, as one just closed
  // is, until they scroll on. (The browser's find-in-page scrolls with nothing a page can see, until its bar is closed
  // onto a tile.)
  $('grid').addEventListener('focusin', e => { byReader(); const tile = e.target.closest('.tile'); if (tile) last = tile.getAttribute('href'); });
  // the bottom edge of what covers the top of the window: the filter bar where it stays in view (or, with the page at
  // its top, where it stands), else the phone's strip, else the bar while it is still on screen
  function readY() {
    const bar = document.querySelector('.controls').getBoundingClientRect();
    if (getComputedStyle(document.querySelector('.controls')).position === 'sticky' || $('strip').hidden) return Math.max(0, bar.bottom);
    return $('strip').getBoundingClientRect().bottom;
  }
  // the picture the reader is taken to be looking at, and where it is on screen: the one they last closed, if it is
  // in the window and they haven't scrolled since; else the first showing by more than a sliver under that edge (the tiles run in
  // the grid's order, so the first is found by halving). Only one can stay where it is while the pictures between the
  // results come back. By its id: every tile is made again when the grid is drawn
  function placeNow() {
    const mine = last && $('grid').querySelector(`.tile[href="${last}"]`), at = mine && mine.getBoundingClientRect();
    if (at && at.bottom > readY() && at.top < innerHeight) return { id: last, top: at.top };
    const tiles = $('grid').querySelectorAll('.tile'), y = readY() + 12;
    let lo = 0, hi = tiles.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tiles[mid].getBoundingClientRect().bottom > y) hi = mid; else lo = mid + 1; }
    return lo < tiles.length ? { id: tiles[lo].getAttribute('href'), top: tiles[lo].getBoundingClientRect().top } : null;
  }
  // put that picture back where it was on screen; false if it is no longer shown
  function hold(p) {
    const tile = p && $('grid').querySelector(`.tile[href="${p.id}"]`);
    if (!tile) return false;
    window.scrollBy({ top: tile.getBoundingClientRect().top - p.top, behavior: 'instant' });
    return true;
  }
  // the filter bar at the top of the window and the first results under it (a reader above that, the masthead still in
  // view, is left there: by where they were before the grid was drawn, sy, as a short grid has by now pulled the page up)
  function toTop(sy) {
    const y = document.querySelector('.top').offsetHeight;
    if (Math.max(scrollY, sy) > y) window.scrollTo({ top: y, behavior: 'instant' });
    rest = scrollY; went = false; input = false; last = null;
  }
  // where the reader is: whether they have gone into the results, the picture they are looking at, the page's place
  const here = () => ({ moved: went || (rest !== null && input && Math.abs(scrollY - rest) > 2), p: placeNow(), sy: scrollY });
  function render() {
    // The place the filters' beginning and end go by is where the reader was before the strip's Filters button took
    // them to the bar, if it did: on a phone that button is the way to the filters from deep in the grid, and by the
    // time one changes the page is at the bar (code review of #10: Clear filters then went to the top of the grid, not
    // to the picture they had been at). A change in between goes by where they are now, at the filters.
    const now = ready ? here() : null, from = jump || now, before = wasFiltered;
    jump = null;
    draw();
    const filtered = isFiltered();
    wasFiltered = filtered;
    if (!now || (!before && !filtered)) return;
    if (!before) { origin = { ...from.p, sy: from.sy }; kept = null; toTop(now.sy); return; }    // (now: at the bar already, the page stays under the reader's typing)
    if (!filtered) {
      // (no results, so no picture to keep: back to the place a change could not keep, else to where the filtering
      // began; without even that, its place in pixels)
      if (!(from.moved && hold(from.p)) && !hold(kept) && !hold(origin) && origin) window.scrollTo({ top: origin.sy, behavior: 'instant' });
      origin = kept = null; rest = null; went = false; input = false; last = null;
      return;
    }
    // A change that can't keep the reader's picture (it is not among the new results, or there are none) remembers
    // it, and the next change tries it again before starting from the top: a search mistyped and put right ("omnix",
    // then "omni") brought the same results back from the top and forgot the reader had gone in (code review of #10).
    if ((now.moved && hold(now.p)) || hold(kept)) { went = true; kept = null; return; }
    const lost = now.moved && now.p ? now.p : kept;
    toTop(now.sy);
    kept = lost;
  }

  function draw() {
    shown = all.filter(p => matches(p));
    greyWhen();
    const filtered = isFiltered();
    $('count').textContent = filtered ? `${nf(shown.length)} of ${nf(all.length)} images` : `${nf(all.length)} images`;
    $('count').classList.toggle('on', filtered);
    $('clear').classList.toggle('off', !filtered);
    $('site').classList.toggle('on', Boolean(filter.site));
    $('when').classList.toggle('on', Boolean(filter.when));
    $('q').classList.toggle('on', Boolean(filter.q));
    showNote();
    if (!shown.length) {
      $('grid').innerHTML = '<p class="empty">No pictures match these filters. <button type="button" class="clear" data-clear>Clear filters</button></p>';
      return;
    }
    const parts = [];
    let month = '';
    shown.forEach((p, i) => {
      const m = p.d.slice(0, 7);
      if (m !== month) {
        if (month) parts.push('</div></section>');
        month = m;
        const n = shown.filter(x => x.d.startsWith(m)).length;
        const tag = m < LAUNCH.slice(0, 7) ? '<span class="tag">Before launch</span>' : m === LAUNCH.slice(0, 7) ? '<span class="tag">Launch month</span>' : '';
        parts.push(`<section class="month"><h2>${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)} <small>${n}</small>${tag}</h2><div class="tiles">`);
      }
      const alt = `Picture from ${esc(p.s)}, ${shortDate(p.d)}`;
      const pic = p.cell
        ? `<span class="pic s${p.cell.k}" role="img" aria-label="${alt}" style="${p.cell.css}"></span>`
        : `<img loading="lazy" src="${url(p.t)}" alt="${alt}">`;
      parts.push(`<a class="tile" href="#${p.id}" data-i="${i}">${pic}<span class="td">${shortDate(p.d)}</span></a>`);
    });
    parts.push('</div></section>');
    $('grid').innerHTML = parts.join('');
    for (const el of $('grid').querySelectorAll('.pic')) if (!sheetsShown.has(cellK(el))) nearby.observe(el);
  }

  // ---- Sprite sheets ----
  // A sheet is fetched when one of its tiles comes within about a screen of view, and its tiles all show it once it
  // has arrived. One that fails to load is tried again 30 seconds later if its tiles are still near (a 429, say, or no
  // connection), unless the site says the file is gone (a page open since long before an update can ask for a sheet
  // that has since been redrawn): then its tiles show their pictures' own thumbnails instead.
  let sheetFiles = [];
  const sheetsIn = new Set();     // sheets asked for
  const sheetsShown = new Set();  // sheets arrived and on their tiles
  const sheetRules = document.head.appendChild(document.createElement('style')).sheet;
  const cellK = el => +el.className.match(/\bs(\d+)/)[1];
  const nearby = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const k = cellK(e.target);
      nearby.unobserve(e.target);
      if (sheetsIn.has(k)) continue;
      sheetsIn.add(k);
      const src = `sheets/${sheetFiles[k]}`, im = new Image();
      im.onload = () => { sheetsShown.add(k); sheetRules.insertRule(`.tile .s${k} { background-image: url("${src}"); }`); };
      const retry = () => setTimeout(() => {
        sheetsIn.delete(k);
        for (const el of $('grid').querySelectorAll(`.s${k}`)) nearby.observe(el);
      }, 30000);
      // (An image's error doesn't say why it failed; asking for the file's headers does.)
      im.onerror = () => fetch(src, { method: 'HEAD', cache: 'no-store' })
        .then(r => { if (r.status === 404) useThumbs(k); else retry(); }, retry);
      im.src = src;
    }
  }, { rootMargin: '100% 0px' });

  function useThumbs(k) {
    for (const p of all) if (p.cell && p.cell.k === k) p.cell = null;
    for (const el of $('grid').querySelectorAll(`.s${k}`)) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = el.getAttribute('aria-label');
      img.src = url(shown[+el.parentNode.dataset.i].t);
      el.replaceWith(img);
    }
  }

  // Gives each picture in the sheet list its cell: which sheet, and the background size and position that show
  // that cell (without its gutter) across a whole tile, whatever the tile's size.
  function placeCells({ cols, cellW, cellH, gutter, sheets }) {
    const byId = new Map(all.map(p => [p.id, p]));
    const stepW = cellW + 2 * gutter, stepH = cellH + 2 * gutter, pct = n => +(n * 100).toFixed(4) + '%';
    sheetFiles = sheets.map(s => s.f);
    sheets.forEach((s, k) => {
      const rows = Math.ceil(s.ids.length / cols);
      const size = `${pct(cols * stepW / cellW)} ${pct(rows * stepH / cellH)}`;
      s.ids.forEach((id, i) => {
        const p = id && byId.get(id);
        if (!p) return;
        const x = (i % cols * stepW + gutter) / (cols * stepW - cellW), y = (Math.floor(i / cols) * stepH + gutter) / (rows * stepH - cellH || 1);
        p.cell = { k, size, pos: `${pct(x)} ${pct(y)}` };
        p.cell.css = `background-size: ${size}; background-position: ${p.cell.pos}`;
      });
    });
  }

  // ---- Viewer ----

  // forward: the direction to fetch ahead in (0 after a random pick).
  function open(i, push, forward = 1) {
    went = true;       // (for the place kept through a change of filters: render)
    current = i;
    dir = forward;
    const p = shown[i];
    $('viewer').hidden = false;
    document.body.style.overflow = 'hidden';
    show(p, false);
    const state = { viewer: true };
    if (push) history.pushState(state, '', '#' + p.id); else history.replaceState(history.state || null, '', '#' + p.id);
    $('v-close').focus({ preventScroll: true });
  }

  // Sizes the picture to fit the stage (small originals up to twice their size), so the thumbnail shown
  // while loading already takes the final size and the full-size picture just sharpens in place.
  function fit(p) {
    const img = $('v-img'), box = $('v-stage').getBoundingClientRect();
    const scale = Math.min((box.width - 24) / p.w, (box.height - 24) / p.h, p.w < 400 ? 2 : 1);
    img.style.width = Math.max(1, Math.round(p.w * scale)) + 'px';
    img.style.height = Math.max(1, Math.round(p.h * scale)) + 'px';
  }

  // Shows a small version at once, then swaps in the full-size picture when it has arrived. The small version is the
  // picture's cell of a sprite sheet already loaded, when the picture is 4:3 like the cells (so nothing is cut off),
  // else its thumbnail (kept until the full size is actually on screen). Pictures load at once, however briefly someone
  // looks at each, except while a key is held down: then only the picture it stops on loads, as soon as the key is let
  // go, so holding a key doesn't request every picture it passes. Once the picture is in, the next one in the direction
  // of travel is fetched in the background, so moving on shows it at once.
  const started = new Set(), arrived = new Set();   // full-size addresses asked for, and those that have arrived
  let ahead = null;
  function fetchFull(src, done, failed) {
    const im = new Image();
    started.add(src);
    im.onload = () => { arrived.add(src); if (done) done(); };
    im.onerror = () => { started.delete(src); if (failed) failed(); };
    im.src = src;
    return im;
  }
  function preloadNext() {
    const q = dir && shown[current + dir];
    if (q && !started.has(url(q.f))) ahead = fetchFull(url(q.f));
  }

  function show(p, wait) {
    const img = $('v-img'), loading = $('v-loading');
    fit(p);
    clearTimeout(viewTimer);
    img.onload = img.onerror = null;
    img.alt = `Picture from ${p.s}, ${shortDate(p.d)}`;
    const cell = p.cell && sheetsShown.has(p.cell.k) && Math.abs(p.w / p.h - 4 / 3) < 0.02 ? p.cell : null;
    img.removeAttribute('src');
    preview(cell);
    loading.hidden = false;
    loading.textContent = 'Loading full size…';
    const src = url(p.f), here = () => shown[current] === p && !$('viewer').hidden;
    let sharp = false;
    const sharpen = () => { if (!here()) return; sharp = true; preview(null); img.src = src; loading.hidden = true; preloadNext(); };
    const fetchIt = () => {
      if (!here() || sharp) return;
      img.onload = img.onerror = null;
      img.src = cell ? BLANK : url(p.t);   // (also replaces a cached copy that failed to show)
      fetchFull(src, sharpen, () => { if (here()) loading.textContent = 'The full-size picture could not be loaded.'; });
    };
    const load = () => {
      pendingLoad = null;
      if (!here()) return;
      if (!arrived.has(src)) { fetchIt(); return; }
      // Fetched before, so most likely still in the browser's cache: straight onto the stage (over the sheet cell, if
      // any). If it isn't there within a moment, or fails, fetch it the usual way with the thumbnail meanwhile.
      img.onload = () => { img.onload = img.onerror = null; sharp = true; preview(null); loading.hidden = true; preloadNext(); };
      img.onerror = () => { arrived.delete(src); fetchIt(); };
      img.src = src;
      viewTimer = setTimeout(() => { if (!img.complete) fetchIt(); }, 100);
    };
    if (wait) { pendingLoad = load; viewTimer = setTimeout(load, 500); } else load();   // (500 ms: in case the key-up is missed)

    $('v-pos').textContent = `${current + 1} / ${shown.length}`;
    $('v-link').href = `s/${p.id}.html`;
    $('v-filter').hidden = !isFiltered();
    // (the filters in use, in the amber a count of them has, beside the picture's place among the pictures they show; no
    // word "Filtered:" in front, as in the phone's strip: owner, 13 Dec 2026)
    $('v-filter').textContent = isFiltered() ? describe() : '';
    $('v-prev').disabled = current === 0;
    $('v-next').disabled = current === shown.length - 1;

    const badge = p.d < LAUNCH ? '<span class="badge">Before launch</span>' : '';
    const kb = p.b >= 1048576 ? (p.b / 1048576).toFixed(1) + ' MB' : Math.round(p.b / 1024) + ' KB';
    const dates = Object.entries(DATE_NAMES).filter(([k]) => p[k]).map(([k, name]) => `<li>${name}: ${p[k]}</li>`).join('');
    const links = [
      p.wb ? `<li><a href="${esc(p.wb)}" target="_blank" rel="noopener">Saved copy on the Wayback Machine</a></li>`
           : `<li><a href="${esc(p.u)}" target="_blank" rel="noopener">Original address (still online when collected)</a></li>`,
      `<li><a href="${url(p.f)}" target="_blank" rel="noopener">Open the full-size file</a></li>`,
      p.th ? `<li><a href="https://archives.jeuxonline.info/fils/${esc(p.th)}.html" target="_blank" rel="noopener">Forum thread where it was posted (French)</a></li>` : '',
      p.ft ? `<li><a href="../forums/thread/${esc(p.ft)}" target="_blank" rel="noopener">Forum thread where it was posted</a></li>` : '',
    ].join('');
    $('v-info').innerHTML =
      `<p class="v-date">${longDate(p.d)}${badge}</p>` +
      `<p class="v-how">${esc(howDated(p.ds))}</p>` +
      `<dl><dt>Source</dt><dd>${esc(p.s)}</dd>` +
      `<dt>Size</dt><dd>${p.w} × ${p.h} · ${kb}</dd>` +
      `<dt>Original</dt><dd class="mono">${esc(p.u)}</dd></dl>` +
      `<ul class="v-links">${links}</ul>` +
      (dates ? `<details><summary>All dates found</summary><ul>${dates}</ul></details>` : '');
  }

  // Puts a sprite-sheet cell behind the viewer's picture (on a transparent placeholder image), or takes it away.
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function preview(cell) {
    const img = $('v-img');
    img.style.backgroundImage = cell ? `url("sheets/${sheetFiles[cell.k]}")` : '';
    img.style.backgroundSize = cell ? cell.size : '';
    img.style.backgroundPosition = cell ? cell.pos : '';
    if (cell) img.src = BLANK; else if (img.getAttribute('src') === BLANK) img.removeAttribute('src');
  }

  // held: the step comes from a key held down (the keyboard repeating it).
  function step(d, held = false) {
    const i = current + d;
    if (i < 0 || i >= shown.length) return;
    current = i;
    dir = Math.abs(d) === 1 ? d : 0;   // (no guessing what comes after a random jump, Home or End)
    show(shown[i], held);
    history.replaceState(history.state || null, '', '#' + shown[i].id);
  }

  function close() {
    if (history.state && history.state.viewer) { history.back(); return; }   // popstate hides the viewer
    hide();
    history.replaceState(null, '', location.pathname + location.search);
  }

  function hide() {
    if ($('viewer').hidden) return;
    $('viewer').hidden = true;
    clearTimeout(viewTimer);
    preview(null);
    $('v-img').removeAttribute('src');
    document.body.style.overflow = '';
    const tile = document.querySelector(`.tile[data-i="${current}"]`) || opener;
    if (tile) { tile.scrollIntoView({ block: 'center' }); tile.focus({ preventScroll: true }); }
    last = tile ? tile.getAttribute('href') : null;    // (for the place kept through a change of filters: render)
  }

  // Opens the picture named in the address (#id), so links to single pictures work.
  function fromHash() {
    const id = location.hash.slice(1);
    if (!id) { hide(); return; }
    let i = shown.findIndex(p => p.id === id);
    if (i < 0 && all.some(p => p.id === id)) {
      clearFilters();
      i = shown.findIndex(p => p.id === id);
    }
    if (i < 0) return;
    if ($('viewer').hidden) open(i, false); else { current = i; show(shown[i], false); }
  }

  function onKey(e) {
    if ($('viewer').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight') step(1, e.repeat);
    else if (e.key === 'ArrowLeft') step(-1, e.repeat);
    else if (e.key === 'Home') step(-current);
    else if (e.key === 'End') step(shown.length - 1 - current);
    // R jumps to a random other picture from the ones shown.
    else if (e.key === 'r' || e.key === 'R') { if (shown.length > 1) { const r = Math.floor(Math.random() * (shown.length - 1)); step((r >= current ? r + 1 : r) - current, e.repeat); } }
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
  }

  function swipe(el) {
    let x0 = null, y0 = null;
    el.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    el.addEventListener('pointerup', e => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    });
  }
})();

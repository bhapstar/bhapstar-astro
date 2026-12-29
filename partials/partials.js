/* =========================
   partials.js — bhapstar
   ---------------------------------------------------------
   Loads the shared header + footer HTML partials, then runs:
   1. Dynamic year in footer
   2. Nav dropdown toggles (none in use now; kept for a future group)
   3. Active nav link highlighting, including the parent entry for
      sub pages such as Tonight or a puzzle (NAV_PARENT)
   5. Scroll reveal (with MutationObserver for dynamic cards)
   6. Hero star-particle canvas (index page only)
   7. Instagram references (footer icon + homepage panel), gated by the
      single HIDE_INSTAGRAM flag below
========================= */

// Set to true to hide every Instagram reference site-wide in one go — the
// footer icon link on every page, and the whole "Latest from Instagram"
// panel on the homepage (including never loading embed.js at all). Useful
// for periods where a partner agreement restricts linking to personal
// social accounts. Flip this one line, commit, done — no other file needs
// touching. Set back to false to restore everything.
const HIDE_INSTAGRAM = false;

// Hides the Field Notes page from navigation (header + footer links) site-wide
// without deleting the page — it stays reachable by direct URL. The per-image
// write-ups now live inline on the gallery (Options → Detailed info).
// Set back to false to restore the nav links.
const HIDE_FIELD_NOTES = true;

(async function () {

  /* ─────────────────────────────────────────
     THEME (dark is the default; light is opt-in)
     Apply any saved preference as early as this script
     runs, so light-mode users see minimal flash. The
     header toggle (wired further below) flips it live.
  ───────────────────────────────────────── */
  (function initThemeEarly(){
    var theme = 'dark';
    try {
      var saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') {
        theme = saved;
        document.documentElement.setAttribute('data-theme', saved);
      }
    } catch (e) {}
    /* The <meta name="theme-color"> in every page is hardcoded to the dark
       value, so a returning light-theme visitor used to get a dark browser
       chrome bar until they toggled. Set it here as well as in applyTheme. */
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#eceaf6' : '#050414');
  })();

  /* ─────────────────────────────────────────
     LOAD PARTIALS
     - Guards against double-injection if the
       script is accidentally included twice
  ───────────────────────────────────────── */
  async function loadInto(id, url) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.dataset.loaded === '1') return;    // double-load guard

    const res = await fetch(url, { cache: 'default' });
    if (!res.ok) throw new Error(url + ' (HTTP ' + res.status + ')');

    el.innerHTML = await res.text();
    el.dataset.loaded = '1';
  }

  /* ─────────────────────────────────────────
     SCROLL REVEAL — runs immediately, before any awaits,
     so the MutationObserver is live before gallery/blog
     cards are injected by their own async data fetches.
  ───────────────────────────────────────── */
  (function initScrollReveal() {
    const SELECTOR     = '.section, .panel, .card';
    const reduceMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      document.querySelectorAll(SELECTOR).forEach(el => {
        el.classList.add('reveal', 'in');
      });
      return;
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      });
    }, {
      // threshold: 0 — reveal as soon as ANY part of the element intersects.
      // A ratio-based threshold (e.g. 0.10) is unreachable for elements much
      // taller than the viewport (the Field Notes section on mobile), leaving
      // them stuck at opacity 0. The rootMargin below still delays the reveal
      // until the element is slightly inside the viewport.
      threshold: 0,
      rootMargin: '0px 0px -8% 0px'
    });

    function observe(el) {
      if (!el.classList.contains('reveal')) el.classList.add('reveal');
      io.observe(el);
    }

    // Observe elements already in the DOM at load time
    document.querySelectorAll(SELECTOR).forEach(observe);

    // Watch for elements injected after load (gallery cards, gear cards)
    new MutationObserver((mutations) => {
      mutations.forEach(m => {
        m.addedNodes.forEach(node => {
          if (node.nodeType !== 1) return;
          if (node.matches?.(SELECTOR))            observe(node);
          node.querySelectorAll?.(SELECTOR).forEach(observe);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  })();


  try {
    // Root-absolute URLs: GitHub Pages serves 404.html for nested missing
    // paths (e.g. /share/typo.html), where a relative 'partials/…' would
    // resolve to /share/partials/… and fail. All real pages live at the
    // site root, so absolute paths behave identically for them.
    await loadInto('siteHeader', '/partials/header.html');
    await loadInto('siteFooter', '/partials/footer.html');

    /* ── Hide Instagram references (gated by HIDE_INSTAGRAM above) ── */
    if (HIDE_INSTAGRAM) {
      // Footer social icon — present on every page
      document.querySelector('a.social-icon[href*="instagram.com"]')?.remove();
      // Homepage "Latest from Instagram" panel (no-op on other pages,
      // since the selector simply won't match anything there)
      document.querySelector('.instagram-section')?.remove();
    } else {
      // Only load Instagram's embed script when the panel is actually
      // shown — avoids the network request entirely when hidden.
      if (document.querySelector('.instagram-panel')) {
        const s = document.createElement('script');
        s.async = true;
        s.src = '//www.instagram.com/embed.js';
        document.body.appendChild(s);
      }
    }

    /* ── Hide Field Notes nav links (gated by HIDE_FIELD_NOTES above) ── */
    if (HIDE_FIELD_NOTES) {
      document.querySelectorAll('a[href*="field_notes.html"]').forEach(a => {
        (a.closest('li') || a).remove();
      });
    }

    /* ── Dynamic year ── */
    const y = document.getElementById('y');
    if (y) y.textContent = new Date().getFullYear();


    /* ─────────────────────────────────────────
       NAV DROPDOWNS (header and footer)
       - Not in use: every nav entry is now a plain
         link, and sub pages are linked from their
         parent page instead. The code and the
         .nav-group styles stay so a dropdown can come
         back by adding the markup alone. With no
         .nav-group on the page this block does nothing.
       - Only one menu is open at a time across the
         whole page: opening one closes any other,
         header or footer.
       - Click toggles the submenu popover; it closes
         on outside click, Escape, or choosing a link.
       - Opening slides in via CSS (.open). Closing adds
         .closing for the slide-out, then removes both
         after SUBMENU_CLOSE_MS so the menu returns to
         display:none (keeps hidden menus from widening
         the page on phones). Keep SUBMENU_CLOSE_MS in
         step with submenuOut in styles.css.
       - Must bind AFTER header HTML is injected;
         double-bind guard via data-bound.
    ───────────────────────────────────────── */
    const SUBMENU_CLOSE_MS = 180;
    const navGroups = document.querySelectorAll('.nav-group');

    navGroups.forEach((group) => {
      const btn     = group.querySelector('.nav-group-btn');
      const submenu = group.querySelector('.nav-submenu');
      if (!btn || !submenu || btn.dataset.bound) return;
      btn.dataset.bound = '1';

      let closeTimer = null;
      const isOpen = () => btn.getAttribute('aria-expanded') === 'true';

      const closeSubmenu = () => {
        if (!isOpen()) return;
        btn.setAttribute('aria-expanded', 'false');
        submenu.classList.add('closing');
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
          submenu.classList.remove('open', 'closing');
        }, SUBMENU_CLOSE_MS);
      };
      const openSubmenu = () => {
        // Close every other menu first so they never stack up
        document.querySelectorAll('.nav-group').forEach((other) => {
          if (other !== group && other._closeSubmenu) other._closeSubmenu();
        });
        clearTimeout(closeTimer);
        submenu.classList.remove('closing');
        submenu.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      };

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        isOpen() ? closeSubmenu() : openSubmenu();
      });

      // Close after a link is chosen (navigation happens anyway)
      submenu.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', closeSubmenu);
      });

      // Expose a closer for the shared outside-click / Escape handlers
      group._closeSubmenu = closeSubmenu;
    });

    // One shared outside-click + Escape handler covering all groups
    if (navGroups.length && !document.body.dataset.navGroupsBound) {
      document.body.dataset.navGroupsBound = '1';

      document.addEventListener('click', (e) => {
        document.querySelectorAll('.nav-group').forEach((group) => {
          const submenu = group.querySelector('.nav-submenu');
          if (submenu && submenu.classList.contains('open') && !group.contains(e.target)) {
            group._closeSubmenu && group._closeSubmenu();
          }
        });
      });

      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        document.querySelectorAll('.nav-group').forEach((group) => {
          group._closeSubmenu && group._closeSubmenu();
        });
      });
    }


    /* ─────────────────────────────────────────
       BACKGROUND MUSIC (header + footer buttons)
       - One player, two buttons: .header-music and .footer-music both
         toggle it and always show the same state
       - Plays sounds/slideshow-music.mp3 on a loop, off by default
       - On/off and the play position are kept in sessionStorage, so the
         music carries on from the same point on the next page of the
         visit. A page change still means a short gap, because every
         page load stops sound in the browser.
       - Browsers only allow sound after a tap. If the next page is not
         allowed to start it, it starts on the first tap anywhere.
       - The file is only downloaded once someone turns the music on.
       - On the slideshow the button drives the slideshow's own player
         (via bhapstar:music-* events) instead, so only one plays.
    ───────────────────────────────────────── */
    (function initSiteMusic(){
      const btns = Array.from(document.querySelectorAll('.header-music, .footer-music'));
      if (!btns.length || btns.some(b => b.dataset.bound)) return;
      btns.forEach(b => { b.dataset.bound = '1'; });
      const onAny  = (fn) => btns.forEach(b => b.addEventListener('click', fn));
      const isBtn  = (el) => btns.some(b => b.contains(el));
      const hideAll = (hide) => btns.forEach(b => { b.hidden = hide; });

      const SRC = '/sounds/slideshow-music.mp3';
      const VOL = 0.35;
      const KEY_ON  = 'bhapstar:music';
      const KEY_POS = 'bhapstar:musicPos';
      const ss = {
        get(k){ try { return sessionStorage.getItem(k); } catch (e) { return null; } },
        set(k, v){ try { sessionStorage.setItem(k, v); } catch (e) {} }
      };

      function draw(on){
        btns.forEach(b => {
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', String(on));
          b.setAttribute('aria-label', on ? 'Turn background music off' : 'Play background music');
        });
      }

      // Slideshow page: hand the button to the slideshow's player
      if (document.body.classList.contains('page-slideshow')) {
        hideAll(true);
        document.addEventListener('bhapstar:music-state', (e) => {
          hideAll(!e.detail.available);
          draw(!!e.detail.on);
        });
        onAny(() => {
          document.dispatchEvent(new CustomEvent('bhapstar:music-toggle'));
        });
        document.dispatchEvent(new CustomEvent('bhapstar:music-query'));
        return;
      }

      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'none';
      let wanted = ss.get(KEY_ON) === '1';
      let fadeRaf = null, waitingTap = false, lastSave = 0;

      function fadeTo(target, ms, done){
        cancelAnimationFrame(fadeRaf);
        const from = audio.volume, t0 = performance.now();
        (function step(now){
          const k = Math.min(1, ((now || t0) - t0) / ms);
          try { audio.volume = from + (target - from) * k; } catch (e) {}
          if (k < 1) fadeRaf = requestAnimationFrame(step);
          else if (done) done();
        })(t0);
      }

      function savePos(){
        if (audio.src && isFinite(audio.currentTime)) ss.set(KEY_POS, String(audio.currentTime));
      }

      function load(){
        if (audio.src) return;
        audio.src = SRC;
        const pos = parseFloat(ss.get(KEY_POS));
        if (pos > 0) {
          audio.addEventListener('loadedmetadata', () => {
            try { audio.currentTime = pos % (audio.duration || Infinity); } catch (e) {}
          }, { once: true });
        }
      }

      function waitForTap(){
        if (waitingTap) return;
        waitingTap = true;
        const go = (e) => {
          if (e && isBtn(e.target)) return;   // the buttons' own click handles it
          document.removeEventListener('pointerdown', go, true);
          document.removeEventListener('keydown', go, true);
          waitingTap = false;
          start();
        };
        document.addEventListener('pointerdown', go, true);
        document.addEventListener('keydown', go, true);
      }

      function start(){
        if (!wanted || document.hidden) return;
        load();
        if (!audio.paused) { fadeTo(VOL, 600); return; }
        try { audio.volume = 0; } catch (e) {}
        const p = audio.play();
        if (p && p.then) p.then(() => fadeTo(VOL, 1500)).catch((err) => {
          if (err && err.name === 'NotAllowedError') waitForTap();
        });
        else fadeTo(VOL, 1500);
      }

      function stop(){
        savePos();
        if (audio.paused) return;
        fadeTo(0, 400, () => audio.pause());
      }

      onAny(() => {
        // Turned on but held back by the browser: this tap starts it
        if (wanted && audio.paused) { start(); return; }
        wanted = !wanted;
        ss.set(KEY_ON, wanted ? '1' : '0');
        draw(wanted);
        if (wanted) start(); else stop();
      });

      audio.addEventListener('error', () => {
        // No music file: hide the buttons rather than leave dead controls
        if (!audio.src) return;
        wanted = false; ss.set(KEY_ON, '0'); draw(false); hideAll(true);
      });
      audio.addEventListener('timeupdate', () => {
        const now = performance.now();
        if (now - lastSave > 2000) { lastSave = now; savePos(); }
      });
      window.addEventListener('pagehide', savePos);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop(); else start();
      });
      window.addEventListener('pageshow', (e) => { if (e.persisted) start(); });

      draw(wanted);
      start();
    })();


    /* ─────────────────────────────────────────
       THEME TOGGLE (button injected with the header)
       - Flips html[data-theme] between dark and light
       - Persists the choice to localStorage
       - Keeps the mobile browser chrome colour in sync
    ───────────────────────────────────────── */
    (function initThemeToggle(){
      const btn = document.querySelector('.theme-toggle');
      if (!btn || btn.dataset.bound) return;
      btn.dataset.bound = '1';

      function currentTheme(){
        return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      }
      function applyTheme(theme){
        document.documentElement.setAttribute('data-theme', theme);
        try { localStorage.setItem('theme', theme); } catch (e) {}
        btn.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', theme === 'light' ? '#eceaf6' : '#050414');
      }

      btn.setAttribute('aria-pressed', currentTheme() === 'light' ? 'true' : 'false');
      btn.addEventListener('click', () => {
        applyTheme(currentTheme() === 'light' ? 'dark' : 'light');
      });
    })();


    /* ─────────────────────────────────────────
       ACTIVE NAV LINK
       Matches the current page filename to the
       href of each nav link and adds .active
    ───────────────────────────────────────── */
    const path = location.pathname.split('/').pop() || 'index.html';

    // Check all links including submenu links
    document.querySelectorAll('.nav-menu a, .nav-submenu a').forEach(a => {
      const href = (a.getAttribute('href') || '').split('/').pop();
      if (href === path) {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
      } else {
        a.classList.remove('active');
        a.removeAttribute('aria-current');
      }
    });

    // Section directories: /gear/<slug>.html and /articles/<slug>.html are real
    // pages that live one level down, so the filename match above never fires
    // for their parent nav entry. Mark the parent active from the directory.
    const dir = location.pathname.split('/').filter(Boolean)[0] || '';
    if (dir === 'gear' || dir === 'articles') {
      document.querySelectorAll(`.nav-menu a[href$="/${dir}.html"]`).forEach(a => {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
      });
    }

    // Sub pages that have no nav entry of their own. Each is linked from its
    // parent page, so light the parent while the reader is on it. Add a line
    // here when a new sub page is added.
    const NAV_PARENT = {
      'tonight.html':           'start-here.html',
      'slideshow.html':         'gallery.html',
      'print-simulator.html':   'prints.html',
      'field-cards.html':       'articles.html',
      'glossary.html':          'articles.html',
      'jigsaw.html':            'puzzles.html',
      'quiz.html':              'puzzles.html',
      'star_word.html':         'puzzles.html',
      'supernova_sweeper.html': 'puzzles.html',
    };
    const navParent = NAV_PARENT[path];
    if (navParent) {
      document.querySelectorAll(`.nav-menu a[href$="/${navParent}"]`).forEach(a => {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
      });
    }

    // If a dropdown child is the active page, light that group's button.
    // No dropdowns are in use now; this only matters if one comes back.
    // It runs after the rules above so a child they lit still counts.
    document.querySelectorAll('.nav-submenu a.active').forEach(a => {
      a.closest('.nav-group')?.querySelector('.nav-group-btn')?.classList.add('active');
    });


    /* ─────────────────────────────────────────
       BACK TO TOP BUTTON
       - Injected once into <body>
       - Appears after scrolling 400px
       - Uses existing CSS vars for theming
       - Respects prefers-reduced-motion
    ───────────────────────────────────────── */
    (function initBackToTop() {
      if (document.getElementById('backToTop')) return; // guard

      const btn = document.createElement('button');
      btn.id            = 'backToTop';
      btn.type          = 'button';
      btn.setAttribute('aria-label', 'Back to top');
      btn.innerHTML     = '↑';

      const isMobile = window.matchMedia('(max-width: 720px)').matches;

      btn.style.cssText = `
        position: fixed;
        bottom: ${isMobile ? '110px' : '28px'};
        right: 22px;
        z-index: 900;
        width: 42px;
        height: 42px;
        border-radius: 50%;
        border: 1px solid rgba(167,139,250,0.35);
        background: rgba(10,8,30,0.75);
        color: var(--accent, #a78bfa);
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 4px 20px rgba(0,0,0,0.4);
        opacity: 0;
        transform: translateY(12px);
        transition: opacity 250ms ease, transform 250ms ease;
        pointer-events: none;
      `;

      document.body.appendChild(btn);

      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      function update() {
        const visible = window.scrollY > 400;
        btn.style.opacity       = visible ? '1' : '0';
        btn.style.transform     = visible ? 'translateY(0)' : 'translateY(12px)';
        btn.style.pointerEvents = visible ? 'auto' : 'none';
      }

      window.addEventListener('scroll', update, { passive: true });
      update();

      btn.addEventListener('click', () => {
        if (reduceMotion) {
          window.scrollTo(0, 0);
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    })();


    /* ─────────────────────────────────────────
       HERO STAR PARTICLE CANVAS
       - Runs on the homepage hero (.hero) and on the
         A Night Out timeline (.night, articles.html)
       - On .night the section is far taller than the
         screen, so star numbers scale with its height,
         only the part on screen is drawn, and comets
         are aimed at the part on screen
       - Draws 160 slowly fading stars on a
         <canvas> layered above the bg slideshow
       - Each star gently breathes in and out
         using a sine wave (roughly 1–3 s cycle),
         with a faster twinkle riding on top
       - Stars are tinted by temperature: white,
         blue white, yellow, orange, red
       - A few of the brighter ones carry a faint
         4-point diffraction spike
       - Plus an occasional comet crossing the
         frame, sharing this canvas and this one
         rAF loop rather than adding a second of
         either
       - Skipped if prefers-reduced-motion is set
       - Pauses while the hero is scrolled out of
         view, so it is not drawing for nobody
    ───────────────────────────────────────── */
    (function initHeroStars() {
      const night = document.querySelector('.page-articles .night');
      const hero  = document.querySelector('.hero') || night;
      if (!hero) return;
      const isNight = hero === night;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

      const canvas = document.createElement('canvas');
      canvas.id    = isNight ? 'nightStars' : 'heroStars';
      canvas.setAttribute('aria-hidden', 'true');
      hero.prepend(canvas);   // sits below content, above bg layers
      // Swaps the fixed CSS stars for these. Without JS, or with reduced
      // motion set, the fixed ones stay.
      if (isNight) hero.classList.add('has-live-stars');

      const ctx = canvas.getContext('2d');
      let W, H, stars = [], raf;
      const COUNT = 160;      // per screenful on .night, in total on .hero

      // The slice of the canvas that is on screen, in canvas pixels. The
      // hero is about one screen tall, so there it is always the whole thing.
      let viewY = 0, viewH = 0;
      const VIEW_MARGIN = 400;   // px drawn beyond the screen, for fast scrolls
      function updateView() {
        if (!isNight) { viewY = 0; viewH = H; return; }
        const top = hero.getBoundingClientRect().top;
        viewY = Math.min(H, Math.max(0, -top));
        viewH = Math.max(0, Math.min(H, window.innerHeight - top) - viewY);
      }

      // On .night the sky is still light at dusk and dawn, so stars are
      // fainter towards both ends: left and right on wide screens, top and
      // bottom where the night runs down the page (under 1100px, as in
      // styles.css).
      function skyDark(x, y) {
        if (!isNight) return 1;
        const p = window.innerWidth < 1100 ? y / H : x / W;
        return 0.4 + 0.6 * Math.min(1, p / 0.3, (1 - p) / 0.3);
      }

      // Comets. Arrivals are frequent enough that two are often in frame at
      // once; the cap stops a run of long, slow ones from stacking up.
      let comets = [], nextComet = 0, lastFrame = 0;
      const COMET_MIN_GAP   = 500;   // ms between arrivals
      const COMET_MAX_GAP   = 6000;
      const COMET_MAX       = 3;
      // Wait before the first comet after load, or after the hero scrolls
      // back into view. Kept short so the hero is not empty on arrival.
      const COMET_FIRST_MIN = 300;   // ms
      const COMET_FIRST_MAX = 900;

      function rand(min, max) { return min + Math.random() * (max - min); }

      /* Comet tints. Real comets are not all one colour: the ion tail glows
         blue from carbon monoxide ions, the dust tail is a warmer yellow
         white, and an active coma often looks green from diatomic carbon.
         Heads stay close to white, so the tint reads in the tail and the
         halo rather than turning the nucleus into a coloured dot. w is the
         relative chance of each being picked, so white and blue stay common
         and green and gold feel like a find. */
      const COMET_TINTS = [
        { w: 5, head: '240,244,255', mid: '214,226,255', end: '176,194,248' }, // white
        { w: 4, head: '168,204,255', mid: '108,174,255', end: '40,112,255'  }, // blue white
        { w: 3, head: '200,180,255', mid: '168,128,255', end: '128,78,245'  }, // violet
        { w: 2, head: '164,255,214', mid: '78,240,178',  end: '18,208,138'  }, // green white
        { w: 2, head: '255,224,148', mid: '255,204,88',  end: '255,168,38'  }, // gold white
      ];
      const COMET_TINT_TOTAL = COMET_TINTS.reduce((n, t) => n + t.w, 0);
      function pickTint() {
        let n = Math.random() * COMET_TINT_TOTAL;
        for (const t of COMET_TINTS) { n -= t.w; if (n <= 0) return t; }
        return COMET_TINTS[0];
      }

      /* Star colours. A real starfield is not white: colour follows surface
         temperature, from hot blue white down through white, yellow and
         orange to cool red. The weights roughly follow what the eye actually
         picks out on a dark night, so most stars stay white and a coloured
         one is something you notice rather than something that shouts. There
         is no green here on purpose. No star looks green to the eye, because
         anything peaking in green emits plenty of red and blue alongside it
         and comes out white. */
      const STAR_TINTS = [
        { w: 10, rgb: '255,255,255' }, // white
        { w:  4, rgb: '158,194,255' }, // blue white
        { w:  4, rgb: '255,238,158' }, // yellow
        { w:  3, rgb: '255,196,122' }, // orange
        { w:  2, rgb: '255,150,116' }, // red
      ];
      const STAR_TINT_TOTAL = STAR_TINTS.reduce((n, t) => n + t.w, 0);
      function pickStarTint() {
        let n = Math.random() * STAR_TINT_TOTAL;
        for (const t of STAR_TINTS) { n -= t.w; if (n <= 0) return t.rgb; }
        return STAR_TINTS[0].rgb;
      }

      /* Diffraction spikes. The cross you see on bright stars in a telescope
         image comes from the vanes holding the secondary mirror, so on a real
         frame every spike runs at the same angle. These are axis aligned for
         the same reason: rotating them per star would read as a glitch rather
         than as optics. Only the larger, brighter stars get them, which is
         also what happens through a scope.

         The gradient runs tip to tip with the bright point at the middle, and
         is built once per star because star positions never move. Per frame
         the spike is stroked under globalAlpha, so it twinkles with its star
         for free and no gradient is rebuilt. */
      const SPIKE_MIN_R    = 1.7;   // px, smaller stars never spike
      const SPIKE_MIN_PEAK = 0.42;  // faint stars never spike
      const SPIKE_CHANCE   = 0.45;  // of those that qualify

      function spikeGradient(x0, y0, x1, y1, rgb) {
        // Straight ramp from each tip to the bright point at the middle. An
        // earlier version knocked the ends down to 0.05 well before the tip,
        // which left almost all of the visible alpha sitting underneath the
        // star's own disc, where nothing could be seen of it.
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0,   'rgba(' + rgb + ',0)');
        g.addColorStop(0.5, 'rgba(' + rgb + ',1)');
        g.addColorStop(1,   'rgba(' + rgb + ',0)');
        return g;
      }

      function addSpike(s) {
        if (s.r < SPIKE_MIN_R || s.peak < SPIKE_MIN_PEAK) return;
        if (Math.random() > SPIKE_CHANCE) return;
        s.spike    = rand(0.55, 1.0);         // how strong, as a share of the star's own alpha
        s.spikeLen = s.r * rand(4, 8);        // arm length from centre, px
        s.spikeW   = rand(1.0, 1.6);          // arm thickness, px
        s.gH = spikeGradient(s.x - s.spikeLen, s.y, s.x + s.spikeLen, s.y, s.rgb);
        s.gV = spikeGradient(s.x, s.y - s.spikeLen, s.x, s.y + s.spikeLen, s.rgb);
      }

      function build() {
        const count = isNight
          ? Math.min(800, Math.round(COUNT * Math.max(1, H / window.innerHeight)))
          : COUNT;
        stars = Array.from({ length: count }, () => ({
          x:      rand(0, W),
          y:      rand(0, H),
          r:      rand(0.75, 2.5),
          // Gentle peak brightness — soft and visible, never harsh
          peak:   rand(0.25, 0.65),
          // One full breathe takes roughly 1 to 3 seconds. The rAF clock is in
          // milliseconds and draw() multiplies by 1000, so the period is
          // 2π / (speed × 1000) ms: about 3.1 s at the slow end, 1.0 s fast.
          speed:  rand(0.000002, 0.000006),
          // Random start point in the sine cycle so stars aren't in sync
          phase:  rand(0, Math.PI * 2),
          // Colour, resolved once here rather than per frame
          rgb:    pickStarTint(),
          /* Twinkle. A second, much faster wave rides on top of the slow
             breathe, the way atmospheric scintillation sits on top of a
             star's steady light. The two periods do not divide into each
             other, so the combined flicker never settles into a visible
             loop. Depth starts at 0 for some stars, so a fair number sit
             rock steady and the rest shimmer by varying amounts. */
          tw:      rand(0, 0.34),                   // 0 steady … 0.34 lively
          twSpeed: rand(0.000012, 0.000040),        // roughly 160–520 ms per flicker
          twPhase: rand(0, Math.PI * 2),
          // Filled in by addSpike below for the few stars that qualify
          spike:   0,
        }));
        for (const st of stars) {
          addSpike(st);
          st.peak *= skyDark(st.x, st.y);
        }
      }

      /* A comet starts just outside one edge and is aimed at a random point
         well inside the frame. Aiming rather than picking a heading is what
         keeps the directions genuinely varied: choose an angle alone and most
         of them end up running the same diagonal, because only a narrow band
         of angles from any given edge actually crosses the canvas. */
      function spawnComet() {
        const margin = 90;
        const edge = Math.floor(rand(0, 4));
        let x, y;
        if (edge === 0)      { x = rand(-margin, W + margin); y = viewY - margin; }
        else if (edge === 1) { x = W + margin; y = viewY + rand(-margin, viewH + margin); }
        else if (edge === 2) { x = rand(-margin, W + margin); y = viewY + viewH + margin; }
        else                 { x = -margin; y = viewY + rand(-margin, viewH + margin); }

        const tx = rand(W * 0.15, W * 0.85);
        const ty = viewY + rand(viewH * 0.15, viewH * 0.85);
        const dx = tx - x, dy = ty - y;
        const dist = Math.hypot(dx, dy) || 1;
        const speed = rand(0.16, 0.50);          // px per millisecond
        const span  = dist + rand(0.25, 0.85) * Math.hypot(W, viewH);

        /* Heads stay small and near uniform on purpose: at hero scale a large
           nucleus reads as a blob rather than a comet. The variety comes from
           tail length, tail width, brightness and colour instead, all rolled
           independently so no two crossings look like the same comet.
           Tail width is a multiple of the head radius, so it tracks the head
           rather than floating free of it. */
        comets.push({
          x, y,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          speed,
          r:     rand(0.75, 1.15),               // head radius, 0.75–1.15 px
          tailW: rand(1.1, 2.6),                 // tail half width at the head, as a multiple of r
          tail:  rand(60, 380),                  // tail length in px
          peak:  rand(0.34, 0.80),               // brightest it ever gets
          tint:  pickTint(),
          span,                                  // px it travels before it is gone
          fadeIn:  rand(90, 220),                // px
          fadeOut: Math.min(span * 0.35, 300),   // px
          gone: 0,                               // px travelled so far
        });
      }

      function drawComet(c, dt) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.gone += c.speed * dt;

        // Fade in on arrival and out on departure, so one never simply pops
        // into or out of the frame.
        const a = c.peak
          * Math.min(1, c.gone / c.fadeIn)
          * Math.min(1, Math.max(0, (c.span - c.gone) / c.fadeOut));
        if (a <= 0.01) return;

        const ux = c.vx / c.speed, uy = c.vy / c.speed;   // unit heading
        const bx = c.x - ux * c.tail, by = c.y - uy * c.tail;
        const px = -uy, py = ux;                          // perpendicular

        // The tail is a triangle, full width at the head and a point at the
        // far end, because a stroked line cannot taper.
        const T  = c.tint;
        const hw = c.r * c.tailW;                         // half width at the head
        const g = ctx.createLinearGradient(c.x, c.y, bx, by);
        // The white core is kept short so the tint takes over early. Stretch
        // the first stop past 0.10 and every comet starts looking white again.
        g.addColorStop(0,    'rgba(255,255,255,' + a.toFixed(3) + ')');
        g.addColorStop(0.10, 'rgba(' + T.mid + ',' + (a * 0.80).toFixed(3) + ')');
        g.addColorStop(0.42, 'rgba(' + T.mid + ',' + (a * 0.40).toFixed(3) + ')');
        g.addColorStop(0.78, 'rgba(' + T.end + ',' + (a * 0.14).toFixed(3) + ')');
        g.addColorStop(1,    'rgba(' + T.end + ',0)');
        ctx.beginPath();
        ctx.moveTo(c.x + px * hw, c.y + py * hw);
        ctx.lineTo(bx, by);
        ctx.lineTo(c.x - px * hw, c.y - py * hw);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();

        // Head, with a soft halo so it reads as light rather than a dot. The
        // core stays white and the tint comes in across the halo, the way a
        // coma looks through a telescope.
        const halo = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r * 4);
        halo.addColorStop(0,    'rgba(255,255,255,' + a.toFixed(3) + ')');
        halo.addColorStop(0.22, 'rgba(' + T.head + ',' + (a * 0.78).toFixed(3) + ')');
        halo.addColorStop(1,    'rgba(' + T.head + ',0)');
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r * 4, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();
      }

      function resize() {
        W = canvas.width  = hero.offsetWidth;
        H = canvas.height = hero.offsetHeight;
        build();
        // Anything mid-flight was aimed at the old dimensions.
        comets = [];
        nextComet = 0;
        lastFrame = 0;
      }

      function draw(t) {
        ctx.clearRect(0, 0, W, H);
        for (const s of stars) {
          if (s.y < viewY - VIEW_MARGIN || s.y > viewY + viewH + VIEW_MARGIN) continue;
          // sin oscillates between -1 and 1; remap to 0–1 for a clean fade
          const wave = 0.5 + 0.5 * Math.sin(t * s.speed * 1000 + s.phase);
          // Fade from near-zero (0.04) up to each star's individual peak
          const base = 0.04 + (s.peak - 0.04) * wave;
          // Twinkle only ever takes brightness away, so no star overshoots
          // its peak and flares into a hard white dot.
          const flick = 1 - s.tw * (0.5 + 0.5 * Math.sin(t * s.twSpeed * 1000 + s.twPhase));
          const a = base * flick;
          // Spikes go down first so the disc stays crisp on top of them
          if (s.spike) {
            ctx.globalAlpha = a * s.spike;
            ctx.lineWidth   = s.spikeW;
            ctx.strokeStyle = s.gH;
            ctx.beginPath();
            ctx.moveTo(s.x - s.spikeLen, s.y);
            ctx.lineTo(s.x + s.spikeLen, s.y);
            ctx.stroke();
            ctx.strokeStyle = s.gV;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y - s.spikeLen);
            ctx.lineTo(s.x, s.y + s.spikeLen);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${s.rgb},${a.toFixed(3)})`;
          ctx.fill();
        }
      }

      function frame(t) {
        // Clamped, so a tab that has been in the background for a minute does
        // not resume with every comet teleported off the far side.
        const dt = lastFrame ? Math.min(t - lastFrame, 50) : 16;
        lastFrame = t;

        updateView();
        draw(t);   // clears the canvas and repaints the stars

        if (!nextComet) nextComet = t + rand(COMET_FIRST_MIN, COMET_FIRST_MAX);
        if (t >= nextComet) {
          if (comets.length < COMET_MAX) spawnComet();
          nextComet = t + rand(COMET_MIN_GAP, COMET_MAX_GAP);
        }
        for (const c of comets) drawComet(c, dt);
        comets = comets.filter(c => c.gone < c.span);

        if (running) raf = requestAnimationFrame(frame);
      }

      // The loop only runs while the hero is on screen. Browsers already
      // pause requestAnimationFrame in a background tab, but not on a page
      // that has simply been scrolled past, so without this the canvas kept
      // redrawing 160 stars every frame for the rest of the visit.
      let running = false;
      function start() {
        if (running) return;
        running = true;
        lastFrame = 0;    // no catch-up jump for comets after the pause
        nextComet = 0;    // first comet back arrives after the usual short wait
        raf = requestAnimationFrame(frame);
      }
      function stop() {
        running = false;
        cancelAnimationFrame(raf);
      }

      resize();

      // Debounced resize — avoids thrashing on every pixel of a drag resize
      let resizeTimer;
      function onResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          // A phone's address bar sliding away while scrolling fires resize
          // too. The timeline has not changed size, so its stars stay put.
          if (isNight && hero.offsetWidth === W && hero.offsetHeight === H) return;
          const wasRunning = running;
          stop();
          resize();
          if (wasRunning) start();
        }, 120);
      }
      window.addEventListener('resize', onResize);
      // The timeline can also change height by itself, as the font loads
      if (isNight && 'ResizeObserver' in window) new ResizeObserver(onResize).observe(hero);

      if ('IntersectionObserver' in window) {
        // Fires once straight away with the current state, which starts the
        // loop on a normal page load with the hero at the top.
        new IntersectionObserver((entries) => {
          if (entries[0].isIntersecting) start(); else stop();
        }).observe(hero);
      } else {
        start();
      }
    })();


  } catch (err) {
    console.error('[partials] failed:', err);
  }

  /* ── Tap counter ──
     Cloudflare Web Analytics discards query strings, so ?src=... never reaches
     it. This records the source to the taps Worker instead.

     It lives here rather than in card.html so that any page can be the target
     of a tag, a printed QR code or a link, not just the card. It only fires
     for a source in the list below, and it is fire and forget: if the Worker
     is down or the request is blocked, the page does not care.

     The visitor id is the same key the gallery likes module uses, so a device
     that already has one is not given a second. It exists so the stats can
     report distinct devices as well as raw taps. */
  try {
    var TAP_URL  = 'https://bhapstar-taps.bhapindersingh.workers.dev/tap';
    var TAP_SRCS = {
      nfc: 1,          // NFC business card
      qr: 1,           // generic printed QR
      card: 1,         // printed QR cards
      x: 1,            // links posted on X
      pwa: 1,          // launched from an installed home-screen icon
      'pdf-phone': 1,  // QR on the phone field card
      'pdf-camera': 1, // QR on the camera field card
      'pdf-meteors': 1, // QR on the meteor shower field card
      'pdf-calibration': 1, // QR on the calibration frames field card
      'pdf-asiair': 1, // QR on the ASIAir field card
      'pdf-moon': 1,   // QR on the Moon field card
      clinic: 1,       // QR on the framed Milky Way print at the clinic
      calendar: 1,     // QR codes on the printed 2027 calendar
      'calendar-nfc': 1 // NFC tag on the 2027 calendar cover
    };
    var tapSrc = new URLSearchParams(location.search).get('src');

    if (tapSrc && TAP_SRCS[tapSrc]) {
      var uid = localStorage.getItem('_bhap_uid');
      if (!uid) {
        uid = (window.crypto && crypto.randomUUID)
          ? crypto.randomUUID()
          : String(Date.now()) + '-' + String(Math.random()).slice(2);
        localStorage.setItem('_bhap_uid', uid);
      }
      // text/plain keeps this a simple request, so there is no CORS preflight
      // and the tap costs one round trip rather than two.
      fetch(TAP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ src: tapSrc, uid: uid }),
        keepalive: true
      }).catch(function () { /* a missed tap is not worth a broken page */ });

      // Tidy the address bar so a shared or bookmarked link does not carry the
      // source with it and count a second time.
      try {
        var qs = new URLSearchParams(location.search);
        qs.delete('src');
        var rest = qs.toString();
        history.replaceState(null, '',
          location.pathname + (rest ? '?' + rest : '') + location.hash);
      } catch (e) { /* not worth breaking the page over */ }
    }
  } catch (e) { /* localStorage can throw in locked-down browsers */ }

})();


/* ══════════════════════════════════════════════════════════════════════
   Field card download counter
   ----------------------------------------------------------------------
   The tap counter above answers "how did somebody reach the site".
   This answers the opposite question: "which field cards do people
   actually take away".

   Those are genuinely different numbers and must not be mixed. A
   'pdf-moon' tap means a QR printed ON the Moon card was scanned, so
   somebody already holding a card came to the site. A 'dl-moon' event
   means somebody on the site downloaded that card. Same PDF, opposite
   directions, hence the separate dl- prefix.

   It is a delegated listener on the document rather than a handler bound
   to each link, so it covers the download button on every article page
   and the six on field-cards.html without either generator knowing this
   exists. A card added later is covered by adding one line to DL_SRCS.

   Whitelisted by filename for the same reason the tap counter is
   whitelisted by source: the Worker rejects anything not in its own
   VALID_SRC list, so sending a value it will refuse is a wasted request.

   This counts clicks on the link, which is the only thing a static site
   can see. It is not a count of completed downloads, and a browser
   extension that blocks the request will make it an undercount. It is
   there for the shape of the numbers, not for an audit.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  var DL_URL = 'https://bhapstar-taps.bhapindersingh.workers.dev/tap';

  // PDF filename -> the source recorded against the download.
  // Keys must match the files in /downloads/, values must match VALID_SRC
  // in the Worker.
  var DL_SRCS = {
    'milky-way-phone-field-card.pdf':  'dl-phone',
    'milky-way-camera-field-card.pdf': 'dl-camera',
    'meteor-shower-field-card.pdf':    'dl-meteors',
    'moon-field-card.pdf':             'dl-moon',
    'asiair-field-card.pdf':           'dl-asiair',
    'calibration-frames-field-card.pdf': 'dl-calibration'
  };

  // Same key the tap counter and the gallery likes module use, so a device
  // that already has an id is not given a second one.
  function visitorId() {
    try {
      var uid = localStorage.getItem('_bhap_uid');
      if (!uid) {
        uid = (window.crypto && crypto.randomUUID)
          ? crypto.randomUUID()
          : String(Date.now()) + '-' + String(Math.random()).slice(2);
        localStorage.setItem('_bhap_uid', uid);
      }
      return uid;
    } catch (e) {
      return null;   // locked-down browser: still count the download
    }
  }

  document.addEventListener('click', function (ev) {
    var link = ev.target.closest && ev.target.closest('a[href*="/downloads/"]');
    if (!link) return;

    var file = (link.getAttribute('href') || '').split('/').pop().split('?')[0];
    var src  = DL_SRCS[file];
    if (!src) return;

    // text/plain keeps this a simple request, so there is no CORS preflight.
    // keepalive matters because the click may start a navigation on browsers
    // that open the PDF in place rather than saving it.
    try {
      fetch(DL_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ src: src, uid: visitorId() }),
        keepalive: true
      }).catch(function () { /* a missed count is not worth a broken download */ });
    } catch (e) { /* likewise */ }
    // No preventDefault anywhere: the download must happen either way.
  }, true);
})();


/* ══════════════════════════════════════════════════════════════════════
   Figure lightbox
   ----------------------------------------------------------------------
   Makes every figure on an article page openable: photographs and the
   inline SVG diagrams alike. Lives here rather than in the article
   generator so that all thirteen article pages get it without being
   rebuilt, and so a new article gets it for free.

   Scoped to figure.article-fig. That keeps it away from the gallery,
   which has its own lightbox with zoom, rotate and navigation, and away
   from the icon SVGs in the header and footer.

   Clicking anywhere closes, the image included. Escape closes. The X is
   there for keyboard and screen reader users.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  var figures = document.querySelectorAll('figure.article-fig');
  if (!figures.length) return;

  // The gallery runs its own overlay. If one is already on the page,
  // stay out of its way rather than stacking two lightboxes.
  if (document.querySelector('.lightbox')) return;

  var box = null, stage = null, cap = null, opener = null;

  function build() {
    box = document.createElement('div');
    box.className = 'figbox';
    box.id = 'figbox';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Enlarged figure');
    box.tabIndex = -1;

    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'figbox-x';
    x.setAttribute('aria-label', 'Close');
    x.innerHTML = '&#215;';

    stage = document.createElement('div');
    stage.className = 'figbox-stage';

    cap = document.createElement('p');
    cap.className = 'figbox-cap';

    var hint = document.createElement('p');
    hint.className = 'figbox-hint';
    hint.textContent = 'Click anywhere to close';

    box.appendChild(x);
    box.appendChild(stage);
    box.appendChild(cap);
    box.appendChild(hint);
    document.body.appendChild(box);

    // One handler on the overlay: the image is inside it, so a click on
    // the picture closes exactly like a click on the backdrop.
    box.addEventListener('click', close);
    box.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Esc') { ev.preventDefault(); close(); }
    });
  }

  function captionFor(fig) {
    var fc = fig.querySelector('figcaption');
    return fc ? fc.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function open(fig, node) {
    if (!box) build();

    opener = node;
    stage.innerHTML = '';

    var diagram = node.tagName.toLowerCase() === 'svg';
    stage.classList.toggle('is-diagram', diagram);

    if (diagram) {
      // Cloned rather than moved, so the figure keeps its diagram. The
      // clone stays in the document, so the var() colours it is drawn
      // with still resolve against the current theme.
      var svg = node.cloneNode(true);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.removeAttribute('class');
      svg.setAttribute('aria-hidden', 'true');
      // With its size attributes gone the copy has a shape but no size, and
      // the lightbox panel shrink-wraps whatever is inside it, so the drawing
      // collapsed to nothing and only the panel's padding showed: a small
      // blank square. Hand the CSS the drawing's proportions instead, taken
      // from the viewBox, or from the figure as drawn on the page if it has
      // none, and the stylesheet sizes it from those.
      var ratio = 0;
      // Read from the attribute text ("0 0 700 380") rather than the
      // viewBox.baseVal object, which not every environment provides.
      var vb = (node.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
        ratio = vb[2] / vb[3];
      } else {
        // Named rect, not box: a var here is scoped to the whole of open()
        // and would hide the overlay element, which is also called box.
        var rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) ratio = rect.width / rect.height;
      }
      if (ratio > 0) svg.style.setProperty('--fig-ar', String(ratio));
      stage.appendChild(svg);
    } else {
      var img = document.createElement('img');
      // currentSrc resolves srcset, so a lightbox never shows a smaller
      // file than the one already on the page.
      img.src = node.currentSrc || node.src;
      img.alt = node.alt || '';
      img.decoding = 'async';
      stage.appendChild(img);
    }

    var text = captionFor(fig);
    cap.textContent = text;
    cap.style.display = text ? '' : 'none';

    box.hidden = false;
    // Next frame, so the opening transition has a state to move from.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { box.classList.add('open'); });
    });
    document.documentElement.style.overflow = 'hidden';
    box.focus();
  }

  function close() {
    if (!box || box.hidden) return;
    box.classList.remove('open');
    document.documentElement.style.overflow = '';

    var done = function () {
      box.hidden = true;
      stage.innerHTML = '';
      if (opener && opener.focus) {
        // Focus goes back to the figure that was opened, not to the top.
        var host = opener.closest ? opener.closest('figure.article-fig') : null;
        if (host) host.focus();
      }
      opener = null;
    };

    var reduce = false;
    try {
      reduce = window.matchMedia &&
               window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {}
    if (reduce) { done(); return; }
    window.setTimeout(done, 200);
  }

  Array.prototype.forEach.call(figures, function (fig) {
    var nodes = fig.querySelectorAll('img, svg');
    if (!nodes.length) return;

    Array.prototype.forEach.call(nodes, function (node) {
      // A figure holding two diagrams side by side gets one target each.
      var host = node.parentNode === fig ? fig : node;
      node.style.cursor = 'zoom-in';
      node.addEventListener('click', function (ev) {
        ev.preventDefault();
        open(fig, node);
      });
    });

    fig.classList.add('fig-openable');
    fig.tabIndex = 0;
    fig.setAttribute('role', 'button');
    fig.setAttribute('aria-label',
      (captionFor(fig) || 'Figure') + '. Activate to enlarge.');
    fig.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        open(fig, fig.querySelector('img, svg'));
      }
    });
  });
})();

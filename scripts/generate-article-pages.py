#!/usr/bin/env python3
"""
Generates one REAL, indexable page per article in site-data.json, under
articles/<slug>.html. Mirrors generate-gear-pages.py, but for long-form
write-ups rather than equipment.

Each page includes:
  - Hero image (the entry's cover), with the standfirst beneath it
  - A meta line: category, date, read time
  - Article prose, read from content/articles/<slug>.source.html
  - Glossary explainers: the first mention of each technical word in the body
    is marked and gets a hover (desktop) or tap (touch) definition. The words
    live in content/glossary.json and the machinery in scripts/glossary.py,
    shared with the gear pages. The prose fragments stay clean; nothing is
    marked by hand.
  - Previous / next article navigation (wraps, so no dead ends)
  - A reading route bar, above and below the article, when the reader
    arrived from a route on Start Here (see ROUTE_NAV_JS)
  - JSON-LD Article schema
  - Canonical URL pointing at itself
  - OG tags for social sharing

Pages use the site's shared chrome: /styles.css, header/footer injected by
/partials/partials.js (root-absolute, so it works from /articles/), and
/protect-images.js for the usual right-click/drag speed bumps.

Prose fragments are plain HTML: <h2>, <p>, <ul>, <table>, and figures using
<figure class="article-fig"> with an inline <svg> and a <figcaption>. Diagrams
are drawn by hand in the fragment rather than shipped as binary assets, so they
scale, theme with the site and cost nothing to load. An article can also open
with a <div class="event-callout"> block for a dated, real-world event.

It also rewrites two marked blocks inside articles.html:

  - The A Night Out timeline: every article as a real <a href> link, placed
    in its slot of the night by its "night" field (see NIGHT_SLOTS). This is
    the whole listing; articles.html does not rebuild it at runtime, so a
    crawler and a reader with JavaScript off both see every article.
  - A JSON-LD block: BreadcrumbList plus an ItemList naming every article, so
    the section reads as a structured list rather than a loose page.

Both blocks sit between marker comments and are replaced wholesale, so the
markers must stay in articles.html. Nothing outside them is touched.

Idempotent: rewrites every page each run, and deletes any stale
articles/*.html whose slug is no longer in site-data.json.

    python generate-article-pages.py
"""

import html
import json
import os
from datetime import datetime

# Shared with generate-gear-pages.py. sys.path[0] is this script's own folder,
# so scripts/glossary.py is importable without any path juggling.
from glossary import (GLOSSARY_CSS, GLOSSARY_JS, annotate_glossary,
                      load_glossary)

DOMAIN = "https://bhapstar.com"
DATA = "site-data.json"
OUT_DIR = "articles"
# Source files end .source.html so they can never share a name with the
# page built from them. A source dropped into the wrong folder then arrives
# as a new file instead of silently replacing a live page.
CONTENT_DIR = "content/articles"
SOURCE_SUFFIX = ".source.html"
INDEX_PAGE = "articles.html"
SITE_NAME = "Bhapstar Astrophotography"

# ---------------------------------------------------------------------------
# Retailer block appended to the foot of every article.
#
# KEEP IN STEP WITH gear.html, which carries a hand-written copy of the same
# block below the gear grid. If the retailer list or the disclosure wording
# changes in one place, change it in the other.
#
# Only list retailers with a live affiliate arrangement. Amazon's Operating
# Agreement requires their sentence verbatim while an Amazon link is present.
# All colours come from theme tokens so the block follows light mode.
# ---------------------------------------------------------------------------
SUPPORT_ARROW = (
    '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" '
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    '<path d="M3.5 8.5L8.5 3.5"/><path d="M4.5 3.5h4v4"/></svg>'
)

SUPPORT_RETAILERS = [
    ("ZWO", "https://www.zwoastro.com/?ref=sfbuvxv1"),
    ("High Point Scientific (US)", "https://www.highpointscientific.com/?rfsn=9263467.792bf8"),
    ("First Light Optics (UK)", "https://www.firstlightoptics.com/index/ref/bhapstar/"),
    ("Amazon", "https://amzn.to/4q14VRT"),
    ("Svbony", "https://www.svbony.com/?ref=BHAPSTAR"),
]

SUPPORT_NOTE = (
    "These are affiliate links. If you buy through them I may earn a small "
    "commission, at no extra cost to you. It does not affect which gear I use "
    "or recommend. As an Amazon Associate I earn from qualifying purchases."
)

# ── Field card download ────────────────────────────────────────────────
# An article may carry a "download" object in site-data.json:
#
#   "download": {
#     "file":  "downloads/milky-way-phone-field-card.pdf",
#     "label": "Phone settings field card",
#     "note":  "One page, A4. Everything on this page, ready to print."
#   }
#
# The file downloads directly, with no form in the way, because the whole
# point of a field card is having it before you drive out to a dark site.
# The mailing list sits underneath as a separate, optional ask.

# Swap this for your own Formspree form ID. Until it is set, the signup
# block is left out entirely and only the download button renders.
# The newsletter signup posts here, and this Worker adds the person to the
# Brevo list. It is not Formspree: Formspree relays a message to an inbox,
# which is the right tool for the contact and prints forms but the wrong one
# for a mailing list, because the list would only ever live in your inbox.
#
# The Brevo API key cannot go in this page. The site is static, so anything
# here is public. The key is a secret on the Worker instead.
SUBSCRIBE_ENDPOINT = "https://bhapstar-subscribe.bhapindersingh.workers.dev/subscribe"

DOWNLOAD_ICON = (
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" '
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    '<path d="M8 2v8"/><path d="M4.5 7L8 10.5 11.5 7"/><path d="M2.5 13h11"/></svg>'
)

RELATED_CSS = ""   # moved to /styles.css (PAGE: Article pages)


DOWNLOAD_CSS = ""   # moved to /styles.css (PAGE: Article pages)

SIGNUP_CSS = ""   # moved to /styles.css (PAGE: Article pages)

SIGNUP_TEMPLATE = """      <aside class="article-signup-block" aria-labelledby="articleSignupHeading">
        <h2 id="articleSignupHeading">Stay in the loop</h2>
        <div class="article-signup">
          <p class="article-signup-title">Want to know when there is something new?</p>
          <p class="article-signup-sub">
            Sign up below and receive a newsletter whenever new images, gear reviews or articles go up.
          </p>
          <form class="article-signup-form" id="signupForm"
                action="__ENDPOINT__" method="POST">
            <div class="article-signup-row">
              <label class="sr-only" for="signupName">Name</label>
              <input type="text" id="signupName" name="name" placeholder="Name"
                     autocomplete="name" required />
              <label class="sr-only" for="signupEmail">Email address</label>
              <input type="email" id="signupEmail" name="email" placeholder="Email address"
                     autocomplete="email" required />
            </div>
            <div class="article-signup-hp" aria-hidden="true">
              <label for="signupCompany">Leave this field empty</label>
              <input type="text" id="signupCompany" name="_gotcha" tabindex="-1" autocomplete="off" />
            </div>
            <input type="hidden" name="source" value="__SOURCE__" />
            <div class="article-signup-actions">
              <button class="article-signup-btn" type="submit" id="signupBtn">Sign me up</button>
              <p class="article-signup-status" id="signupStatus" role="status" aria-live="polite"></p>
            </div>
            <p class="article-signup-privacy">
              Your email address is used only to send those updates and will never be shared or sold.
            </p>
          </form>
        </div>

        <script>
        /* Post the signup in the background so the reader is never taken off
           the article. If fetch is unavailable the form submits normally. */
        (function () {
          var form = document.getElementById('signupForm');
          if (!form || !window.fetch) return;
          var btn = document.getElementById('signupBtn');
          var status = document.getElementById('signupStatus');

          form.addEventListener('submit', function (e) {
            e.preventDefault();
            status.textContent = 'Sending...';
            status.removeAttribute('data-state');
            btn.disabled = true;

            fetch(form.action, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: (form.querySelector('[name=name]') || {}).value || '',
                email: (form.querySelector('[name=email]') || {}).value || '',
                trap: (form.querySelector('[name=_gotcha]') || {}).value || ''
              })
            })
              .then(function (r) {
                return r.json().then(function (d) {
                  if (!r.ok || !d.ok) throw new Error('rejected');
                  return d;
                });
              })
              .then(function (d) {
                form.reset();
                /* Double opt-in means they are not on the list yet, so say so
                   rather than letting them wonder why nothing arrives. */
                status.textContent = d.pending
                  ? 'Almost there. Check your email and click the confirmation link.'
                  : 'Thank you, you are on the list.';
                status.setAttribute('data-state', 'ok');
              })
              .catch(function () {
                status.textContent = 'That did not go through. Please try again shortly.';
                status.setAttribute('data-state', 'error');
                btn.disabled = false;
              });
          });
        })();
        </script>
      </aside>

"""

DOWNLOAD_TEMPLATE = """      <aside class="article-download" aria-labelledby="articleDownloadHeading">
        <h2 id="articleDownloadHeading">Take it with you</h2>
        <p class="article-download-intro">__NOTE__</p>
        <a class="article-download-btn" href="/__PATH__" download>
          __ICON__<span>__LABEL__ (PDF)</span>
        </a>
        <p class="article-download-meta">Free, no sign-up needed. Opens or saves straight away.</p>
      </aside>

"""


SUPPORT_CSS = ""   # moved to /styles.css (PAGE: Article pages)


def build_download_block(entry=None):
    """Printable field card for the foot of an article page.

    Returns '' unless the entry carries a "download" object, so articles
    without a card are untouched. The PDF is a plain link with the download
    attribute: no form, no gate, no wait. Someone reading this on a phone at
    a dark site gets the file immediately, which is the only version of this
    that is actually useful.

    The mailing list underneath is a separate, optional ask. It posts to
    Formspree over fetch so the reader stays on the article.
    """
    dl = (entry or {}).get("download") or {}
    path = dl.get("file")
    if not path:
        return ''

    label = dl.get("label", "Printable field card")
    note = dl.get("note", "One page, A4, ready to print.")

    return (DOWNLOAD_TEMPLATE
            .replace("__NOTE__", esc(note))
            .replace("__PATH__", esc(path))
            .replace("__ICON__", DOWNLOAD_ICON)
            .replace("__LABEL__", esc(label)))

def build_signup_block(entry=None):
    """Mailing list panel for the foot of every article page.

    Separate from the field card block on purpose. The download is a one-off
    that only two articles carry; the mailing list belongs at the end of
    anything someone has just finished reading.

    The hidden source field records which article the person signed up from,
    which is more useful than knowing only that they signed up.
    """
    if not SUBSCRIBE_ENDPOINT or "YOUR_WORKER" in SUBSCRIBE_ENDPOINT:
        return ''

    slug = (entry or {}).get("slug") or "article"
    return (SIGNUP_TEMPLATE
            .replace("__ENDPOINT__", esc(SUBSCRIBE_ENDPOINT))
            .replace("__SOURCE__", esc(slug)))


def build_support_block(entry=None):
    """Retailer links for the foot of an article page.

    An article may carry its own "buy" array in site-data.json, using the same
    {retailer, url, affiliate} shape as the gear entries. Those are product
    pages rather than storefronts, so they go first: ZWO attributes a referral
    only when the visitor lands and orders in the same session, and a deep link
    converts far better than a homepage drop. SUPPORT_RETAILERS follows as the
    general fallback and is always present.
    """
    pairs = []
    seen = set()
    for item in (entry or {}).get("buy") or []:
        url = item.get("url")
        name = item.get("retailer")
        if url and name and url not in seen:
            seen.add(url)
            pairs.append((name, url))
    for name, url in SUPPORT_RETAILERS:
        if url not in seen:
            seen.add(url)
            pairs.append((name, url))

    links = "\n".join(
        f'          <a class="article-support-link" href="{esc(url)}" '
        f'target="_blank" rel="sponsored noopener noreferrer">{esc(name)}'
        f'{SUPPORT_ARROW}</a>'
        for name, url in pairs
    )
    return f'''      <aside class="article-support" aria-labelledby="articleSupportHeading">
        <h2 id="articleSupportHeading">Where I buy my gear</h2>
        <p class="article-support-intro">
          If this has been useful and you are buying something, going through one of these costs you nothing and helps keep the site running. These are the retailers I use myself. The Amazon links work for anything, not just astronomy gear, so they count even if you are buying something completely unrelated.
        </p>
        <div class="article-support-list">
{links}
        </div>
        <p class="article-support-note">{SUPPORT_NOTE}</p>
      </aside>
'''


def esc(s):
    """Escape for HTML attribute/text context."""
    return html.escape(str(s or ''), quote=True)


def url_for(path):
    """Full URL for a file path."""
    return DOMAIN + '/' + path.lstrip('/')


def thumb_for(file):
    """Work out where a cover's thumbnail lives.

    Three conventions, and the order of these checks is what makes them work.
    Article and gear images keep their thumbs in a thumbs/ folder beside them
    (images/articles/thumbs/, images/gear/thumbs/); gallery images keep theirs
    in a single images/thumbs/ at the top. Both of the specific prefixes must
    be tested before the general one, or 'images/articles/x.webp' would match
    'images/' first and be sent to images/thumbs/articles/ instead.

    A wrong answer here fails silently: the caller checks os.path.isfile() and
    simply omits the image, with no build warning. So if covers start vanishing
    from the tiles, look here first."""
    if not file:
        return None
    if file.startswith('images/articles/'):
        return file.replace('images/articles/', 'images/articles/thumbs/', 1)
    if file.startswith('images/gear/'):
        return file.replace('images/gear/', 'images/gear/thumbs/', 1)
    if file.startswith('images/'):
        return file.replace('images/', 'images/thumbs/', 1)
    return file


def iso_date(entry):
    """'DD-MM-YYYY' -> ISO 'YYYY-MM-DD'. Falls back to a fixed date rather than
    'now', so a rebuild never restamps every article."""
    try:
        return datetime.strptime(entry.get('date', ''), "%d-%m-%Y").strftime("%Y-%m-%d")
    except (TypeError, ValueError):
        return "2026-07-30"


def pretty_date(entry):
    """'DD-MM-YYYY' -> '30 July 2026'. Empty string if unparseable."""
    try:
        d = datetime.strptime(entry.get('date', ''), "%d-%m-%Y")
    except (TypeError, ValueError):
        return ''
    return f"{d.day} {d.strftime('%B %Y')}"


def read_body(slug):
    """Read the prose fragment from content/articles/<slug>.source.html."""
    path = os.path.join(CONTENT_DIR, f"{slug}{SOURCE_SUFFIX}")
    if os.path.isfile(path):
        with open(path, 'r', encoding='utf-8') as f:
            return f.read()
    return "<p><em>Article coming soon.</em></p>"


def build_json_ld(entry, page_url, cover_src):
    """Article schema. Deliberately plain: headline, dates, author, publisher."""
    d = iso_date(entry)
    schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": entry.get('title', ''),
        "alternativeHeadline": (
            entry.get('seoTitle', '').strip()
            if (entry.get('seoTitle') or '').strip()
            and entry.get('seoTitle', '').strip() != entry.get('title', '')
            else None
        ),
        "description": entry.get('desc', ''),
        "articleSection": entry.get('category', ''),
        "author": {"@type": "Person", "name": "Bhapinder Singh", "url": DOMAIN},
        "publisher": {"@type": "Organization", "name": SITE_NAME, "url": DOMAIN},
        "datePublished": d,
        "dateModified": d,
        "mainEntityOfPage": {"@type": "WebPage", "@id": page_url},
        "image": url_for(cover_src) if cover_src else None,
    }

    def prune(o):
        if isinstance(o, dict):
            return {k: prune(v) for k, v in o.items() if v not in (None, '')}
        return o

    return json.dumps(prune(schema), ensure_ascii=False)


def pick_related(entry, articles, limit=3):
    """Choose the articles most worth reading next.

    Scoring, highest first:
      - a shared tag from the optional "tags" array in site-data.json  (3 each)
      - the same "category"                                            (2)
    Ties fall back to publication order, which arrives newest first. If
    scoring finds fewer than `limit`, the list is topped up with the most
    recent other articles so the block is never half empty.
    """
    slug = entry.get('slug')
    tags = {t.strip().lower() for t in entry.get('tags', []) if t and t.strip()}
    category = (entry.get('category') or '').strip().lower()

    scored = []
    for other in articles:
        if other.get('slug') == slug:
            continue
        other_tags = {t.strip().lower()
                      for t in other.get('tags', []) if t and t.strip()}
        score = 3 * len(tags & other_tags)
        if category and (other.get('category') or '').strip().lower() == category:
            score += 2
        scored.append((score, other))

    picked = [o for score, o in scored if score > 0][:limit]
    if len(picked) < limit:
        picked_slugs = {o.get('slug') for o in picked}
        for _, other in scored:
            if len(picked) >= limit:
                break
            if other.get('slug') not in picked_slugs:
                picked.append(other)
                picked_slugs.add(other.get('slug'))
    return picked[:limit]


def build_related_block(entry, articles):
    """Three text cards pointing at the nearest neighbours of this article."""
    related = pick_related(entry, articles)
    if not related:
        return ''

    cards = []
    for other in related:
        kicker_bits = [b for b in (other.get('category'), other.get('readTime')) if b]
        sep = ' <span aria-hidden="true">&middot;</span> '
        kicker = ''
        if kicker_bits:
            kicker = ('<span class="related-kicker">'
                      + sep.join(esc(b) for b in kicker_bits) + '</span>')
        cards.append(
            f'          <a class="related-card" '
            f'href="/{OUT_DIR}/{esc(other.get("slug", ""))}.html">'
            f'{kicker}'
            f'<span class="related-title">{esc(other.get("title", ""))}</span>'
            f'</a>\n')

    return ('      <section class="related" aria-labelledby="relatedHeading">\n'
            '        <h2 id="relatedHeading">Related reading</h2>\n'
            '        <div class="related-grid">\n'
            + ''.join(cards)
            + '        </div>\n'
              '      </section>\n')


# The reading route bar. Start Here saves the route a card was opened from
# to sessionStorage ("bhapstar:routeTrail": key, heading, and the cards in
# order). When this article is on that route, and the reader arrived from
# Start Here or from another article on the same route, two bars appear, one
# above the article and one below it: where the reader is in the route with
# a link back to it, and the next article. The date-ordered previous/next
# bar is hidden while they show, so there is only ever one "next".
#
# Everything is built in the browser, so nothing here changes when a route
# changes in scripts/generate-start-here.py. Arriving any other way, the
# placeholders stay hidden and the page is exactly as it was.
ROUTE_NAV_JS = """  <script>
  (function () {
    var top = document.getElementById('routeNavTop');
    var end = document.getElementById('routeNavEnd');
    if (!top || !end) return;

    var trail = null;
    try {
      trail = JSON.parse(sessionStorage.getItem('bhapstar:routeTrail') || 'null');
    } catch (e) {}
    if (!trail || !trail.cards || !trail.cards.length) return;

    function slugOf(path) {
      return (path || '').replace(/\\/+$/, '').split('/').pop()
                         .replace(/\\.html$/, '');
    }
    function onRoute(s) {
      for (var k = 0; k < trail.cards.length; k++) {
        if (trail.cards[k].slug === s) return k;
      }
      return -1;
    }

    var i = onRoute(slugOf(location.pathname));
    if (i < 0) return;

    /* Only when the reader actually came along the route. Someone who
       reaches this article from the gallery, a search or a shared link
       later in the same visit should not see a bar they never asked for. */
    var from = null;
    try { from = new URL(document.referrer); } catch (e) {}
    if (!from || from.host !== location.host) return;
    var fromSlug = slugOf(from.pathname);
    var fromStart = fromSlug === 'start-here';
    var fromRoute = from.pathname.indexOf('/articles/') === 0 &&
                    onRoute(fromSlug) >= 0;
    if (!fromStart && !fromRoute) return;

    function esc(v) {
      return String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
                            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    var total = trail.cards.length;
    var next = trail.cards[i + 1];
    var place = (i + 1) + ' of ' + total + (next ? '' : ', route finished');

    var back =
      '<a class="gear-nav-link gn-prev route-nav-back" href="/start-here.html#routes" ' +
        'aria-label="Back to the route: ' + esc(trail.heading) + '">' +
        '<span class="gn-arrow" aria-hidden="true">&#8592;</span>' +
        '<span class="gn-text"><span class="gn-label">' + place + '</span>' +
        '<span class="gn-title">' + esc(trail.heading) + '</span></span>' +
      '</a>';

    var fwd = next
      ? '<a class="gear-nav-link gn-next" href="/articles/' +
          encodeURIComponent(next.slug) + '.html" ' +
          'aria-label="Next in this route: ' + esc(next.title) + '">' +
          '<span class="gn-text"><span class="gn-label">Next in this route</span>' +
          '<span class="gn-title">' + esc(next.title) + '</span></span>' +
          '<span class="gn-arrow" aria-hidden="true">&#8594;</span>' +
        '</a>'
      : '';

    top.innerHTML = back + fwd;
    end.innerHTML = back + fwd;
    top.hidden = false;
    end.hidden = false;

    var dated = document.querySelector('.gear-nav:not(.route-nav)');
    if (dated) dated.hidden = true;

    /* Start Here reopens whichever route it last saved, so make sure that
       is this one before going back to it. */
    document.addEventListener('click', function (ev) {
      if (!(ev.target.closest && ev.target.closest('.route-nav-back'))) return;
      try { sessionStorage.setItem('bhapstar:startHereRoute', trail.key); } catch (e) {}
    });
  })();
  </script>"""


def build_page(entry, slug, prev_entry=None, next_entry=None, glossary=None,
               articles=None):
    """Build the full HTML page for one article."""
    title = entry.get('title', 'Article')
    # The headline on the page and the headline in a search result are doing
    # two different jobs. The first should read well; the second has to match
    # what someone actually types into Google. An optional "seoTitle" in
    # site-data.json splits them. Without one, nothing changes: the display
    # title is used for both, exactly as before.
    seo_title = (entry.get('seoTitle') or '').strip() or title
    desc = entry.get('desc', '')
    cover_src = entry.get('file', '')
    cover_alt = entry.get('alt', title)
    page_url = f"{DOMAIN}/{OUT_DIR}/{slug}.html"
    body_html = read_body(slug)
    json_ld = build_json_ld(entry, page_url, cover_src)

    # Glossary. The standfirst is passed in alongside the body, in reading
    # order, so a word used in both is marked once, in the standfirst, rather
    # than twice. It is escaped first and inserted raw below, because the
    # marks are HTML. site-data.json itself is never touched: the same desc
    # string also feeds the meta description, og:description and the JSON-LD,
    # and all of those must stay plain text.
    (standfirst_html, body_html), gloss_count = annotate_glossary(
        [esc(desc), body_html], slug, glossary or [])

    # An article with no marked words carries neither the styles nor the
    # script, so nothing is paid for on a page that cannot use it.
    gloss_css = GLOSSARY_CSS if gloss_count else ''
    gloss_js = GLOSSARY_JS if gloss_count else ''

    # Same reasoning for the field card: an article without a download
    # carries neither the block nor the styles for it.
    download_html = build_download_block(entry)
    download_css = DOWNLOAD_CSS if download_html else ''

    # The mailing list goes on every article, so its CSS is unconditional.
    signup_html = build_signup_block(entry)
    signup_css = SIGNUP_CSS if signup_html else ''

    # Related reading. A site with one article has no neighbours, so both the
    # block and its styles drop out rather than rendering an empty heading.
    related_html = build_related_block(entry, articles or [])
    related_css = RELATED_CSS if related_html else ''
    build_page.last_gloss_count = gloss_count

    if cover_src:
        og_image = (
            f'  <meta property="og:image" content="{esc(url_for(cover_src))}" />\n'
            f'  <meta name="twitter:image" content="{esc(url_for(cover_src))}" />\n'
        )
        twitter_card = 'summary_large_image'
        hero_html = (
            '        <figure class="article-hero">\n'
            f'          <img src="/{esc(cover_src)}" alt="{esc(cover_alt)}" '
            'decoding="async" draggable="false" />\n'
            '        </figure>\n'
        )
    else:
        og_image = ''
        twitter_card = 'summary'
        hero_html = ''

    # Meta line: category, date, read time. Any of them may be absent.
    meta_bits = [b for b in (entry.get('category'), pretty_date(entry),
                             entry.get('readTime')) if b]
    meta_html = ''
    if meta_bits:
        sep = ' <span aria-hidden="true">&middot;</span> '
        meta_html = ('        <p class="article-meta">'
                     + sep.join(esc(b) for b in meta_bits) + '</p>\n')

    # Previous / next article. The chain wraps, so there is never a dead end.
    def nav_link(target, direction):
        if not target:
            return ''
        arrow = '&#8592;' if direction == 'prev' else '&#8594;'
        label = 'Previous' if direction == 'prev' else 'Next'
        text = (f'<span class="gn-text"><span class="gn-label">{label}</span>'
                f'<span class="gn-title">{esc(target.get("title", ""))}</span></span>')
        arrow_span = f'<span class="gn-arrow" aria-hidden="true">{arrow}</span>'
        inner = (arrow_span + text) if direction == 'prev' else (text + arrow_span)
        return (f'        <a class="gear-nav-link gn-{direction}" '
                f'href="/{OUT_DIR}/{esc(target.get("slug", ""))}.html" '
                f'aria-label="{label} article: {esc(target.get("title", ""))}">'
                f'{inner}</a>\n')

    nav_html = ''
    if prev_entry or next_entry:
        nav_html = ('      <nav class="gear-nav" aria-label="Article navigation">\n'
                    f'{nav_link(prev_entry, "prev")}'
                    f'{nav_link(next_entry, "next")}'
                    '      </nav>\n')

    html_content = f'''<!doctype html>
<!-- Generated by scripts/generate-article-pages.py. Do not edit this file by
     hand. Every build overwrites it. Edit content/articles/[slug].source.html instead. -->
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{esc(seo_title)} | Bhapstar</title>
  <link rel="icon" href="/images/icons/favicon-32.png" sizes="32x32" type="image/png" />
  <link rel="apple-touch-icon" href="/images/icons/apple-touch-icon.png" />
  <meta name="theme-color" content="#050414" />
  <link rel="canonical" href="{esc(page_url)}" />
  <link rel="alternate" type="application/rss+xml" title="Fragments of the Universe" href="/feed.xml" />
  <meta name="description" content="{esc(desc[:160])}" />
  <meta name="author" content="Bhapinder Singh" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="{esc(title)}" />
  <meta property="og:description" content="{esc(desc[:160])}" />
  <meta property="og:url" content="{esc(page_url)}" />
{og_image}  <meta name="twitter:card" content="{twitter_card}" />
  <meta name="twitter:title" content="{esc(title)}" />
  <meta name="twitter:description" content="{esc(desc[:160])}" />
  <link rel="preconnect" href="https://static.cloudflareinsights.com" crossorigin />
  <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{{"token":"b3353c7dd8764a64baee57fd09c3dbb9"}}'></script>
  <link rel="stylesheet" href="/styles.css" />

  <!-- Page CSS lives in /styles.css under "PAGE: Article pages". -->

  <script type="application/ld+json">
{json_ld}
  </script>
</head>
<body class="page-article">

<!-- ── Header (injected by partials.js) ── -->
<div id="siteHeader"></div>

<main>
  <section class="section">
    <div class="wrap article-page">
      <nav class="gear-nav route-nav" id="routeNavTop" aria-label="Reading route" hidden></nav>
{nav_html}
      <div class="article-header">
{meta_html}        <h1 class="article-title">{esc(title)}</h1>
        <p class="article-standfirst">{standfirst_html}</p>
{hero_html}      </div>

      <div class="article-body">
{body_html}
      </div>

      <nav class="gear-nav route-nav route-nav-end" id="routeNavEnd" aria-label="Reading route" hidden></nav>
{related_html}{download_html}{signup_html}{build_support_block(entry)}
      <a class="article-back" href="/articles.html">&#8592; All articles</a>
    </div>
  </section>
</main>

<!-- ── Footer (injected by partials.js) ── -->
<div id="siteFooter"></div>

  <script src="/partials/partials.js"></script>
  <script src="/protect-images.js"></script>
  <script>
  /* Click the cover photo to see it larger. protect-images.js does not
     intercept plain clicks, so this needs no cooperation from it.
     Pictures inside figure.article-fig are left to the figure lightbox in
     partials.js, which adds the caption and a close button. When this
     overlay handled them too, one click opened both, this one on top, so
     closing it revealed the second copy underneath. */
  (function () {{
    var ov = document.createElement('div');
    ov.className = 'img-zoom';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    var big = document.createElement('img');
    ov.appendChild(big);
    document.body.appendChild(ov);

    document.addEventListener('click', function (e) {{
      var img = e.target.closest &&
                e.target.closest('.article-hero img');
      if (img) {{
        big.src = img.currentSrc || img.src;
        big.alt = img.alt || '';
        ov.classList.add('open');
        return;
      }}
      if (ov.classList.contains('open')) ov.classList.remove('open');
    }});

    document.addEventListener('keydown', function (e) {{
      if (e.key === 'Escape') ov.classList.remove('open');
    }});
  }})();
  </script>
{ROUTE_NAV_JS}
{gloss_js}
</body>
</html>'''

    return html_content


# ── A Night Out (articles.html) ──────────────────────────────────────────
# The index lays the articles out as one night, from planning in the
# afternoon to processing the next day. Each article's "night" field in
# site-data.json says which slot it sits in. This script writes the whole
# timeline between the ARTICLE-TILES markers, so the slots, their wording and
# their icons live here. articles.html only holds the markers and a small
# script for ?type= links; the styles are under "PAGE: Articles index" in
# styles.css.
#
# Within a slot, articles follow stageOrder, then newest first.
NIGHT_SLOTS = [
    # key,         time of day,   heading,         line under the heading,                          icon
    ("before",     "Afternoon",   "Before you go", "Work out what is up and where it will be.",     "sun"),
    ("setup",      "Sunset",      "Setting up",    "Get the kit level, aligned and running.",       "sunset"),
    ("first-dark", "Nightfall",   "First dark",    "The easy wins, with a phone or a camera.",      "moon"),
    ("deep",       "Small hours", "Deep night",    "Long exposures, guiding and the faint stuff.",  "stars"),
    ("next-day",   "Next day",    "The next day",  "Turn a folder of frames into a picture.",       "screen"),
]

# An article with no valid "night" falls back on its stage, with a build
# warning, so a new article still appears somewhere sensible.
NIGHT_FALLBACK = {"plan": "before", "gear": "setup",
                  "capture": "first-dark", "process": "next-day"}

# The dot beside each read time. Same keys and colours as STAGES in
# articles.html and the homepage "By the numbers" tiles.
STAGE_COLOURS = {"plan": "var(--accent2)", "capture": "var(--accent4)",
                 "process": "var(--accent3)", "gear": "var(--accent5)"}

# Slot icons. Stroke and fill are currentColor; each slot sets its own
# colour in styles.css.
_SVG = ('<svg class="night-icon" viewBox="0 0 24 24" width="22" height="22" '
        'fill="none" stroke="currentColor" stroke-width="1.6" '
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">')
NIGHT_ICONS = {
    "sun": _SVG + '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
    "sunset": _SVG + '<path d="M6 16a6 6 0 0 1 12 0M2 16h20M5 20h14M12 4v4M4.2 8.2 6 10M19.8 8.2 18 10"/></svg>',
    "moon": _SVG + '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
    "stars": _SVG.replace('fill="none" stroke="currentColor"', 'fill="currentColor" stroke="none"') + '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8zM5 15l.6 1.6 1.6.6-1.6.6L5 19.4l-.6-1.6-1.6-.6 1.6-.6z"/></svg>',
    "screen": _SVG + '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/></svg>',
}


def night_slot(entry):
    """Which slot of the night an article sits in."""
    keys = [s[0] for s in NIGHT_SLOTS]
    if entry.get('night') in keys:
        return entry['night']
    fallback = NIGHT_FALLBACK.get(entry.get('stage'), 'first-dark')
    print(f"  ! {entry.get('slug')}: no valid \"night\" in site-data.json, "
          f"placed under {fallback}")
    return fallback


def build_index_tiles(articles):
    """The A Night Out timeline on articles.html.

    articles arrives newest first, so the newest gets the Latest flag and a
    stable sort on stageOrder leaves ties newest first. A slot with nothing
    in it is left out. The first card in each slot loads eagerly, since on a
    wide screen every slot's first card is near the top of the page."""
    if not articles:
        return '        <p class="night-empty">Nothing here yet.</p>\n'
    latest = articles[0].get('slug')
    groups = {s[0]: [] for s in NIGHT_SLOTS}
    for entry in articles:
        groups[night_slot(entry)].append(entry)

    def order(e):
        so = e.get('stageOrder')
        return so if isinstance(so, int) else 999

    out = ['        <ol class="night-slots">\n']
    for key, when, heading, line, icon in NIGHT_SLOTS:
        entries = sorted(groups[key], key=order)
        if not entries:
            continue
        cards = []
        for i, entry in enumerate(entries):
            slug = entry.get('slug', '')
            stage = entry.get('stage', '')
            thumb = thumb_for(entry.get('file', ''))
            alt = entry.get('alt') or entry.get('title', '')
            img = ''
            if thumb:
                img = (f'                <img src="{esc(thumb)}" alt="{esc(alt)}" '
                       f'loading="{"eager" if i == 0 else "lazy"}" decoding="async">\n')
            colour = STAGE_COLOURS.get(stage, 'var(--accent)')
            flag = ('                <span class="night-latest">Latest</span>\n'
                    if slug == latest else '')
            cards.append(
                f'              <li><a class="night-card" href="/{OUT_DIR}/{esc(slug)}.html" '
                f'data-stage="{esc(stage)}">\n'
                f'{img}'
                f'                <span class="night-card-text">\n'
                f'                  <span class="night-card-title">{esc(entry.get("title", ""))}</span>\n'
                f'                  <span class="night-card-meta"><span class="night-dot" '
                f'style="--c:{colour}"></span>{esc(entry.get("readTime", ""))}</span>\n'
                f'                </span>\n'
                f'{flag}'
                f'              </a></li>\n')
        out.append(
            f'          <li class="night-slot" data-slot="{key}">\n'
            f'            <p class="night-time">{esc(when)}</p>\n'
            f'            <h2 class="night-title">{NIGHT_ICONS[icon]}{esc(heading)}</h2>\n'
            f'            <p class="night-line">{esc(line)}</p>\n'
            f'            <ul class="night-cards">\n'
            + ''.join(cards)
            + f'            </ul>\n'
            f'          </li>\n')
    out.append('        </ol>\n')
    return ''.join(out)


def build_index_json_ld(articles):
    """BreadcrumbList plus an ItemList of every published article.

    ItemList is what tells Google this page is an index of other pages rather
    than a page that happens to have links on it."""
    breadcrumb = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Home", "item": DOMAIN},
            {"@type": "ListItem", "position": 2, "name": "Articles",
             "item": f"{DOMAIN}/{INDEX_PAGE}"},
        ],
    }
    item_list = {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": "Astrophotography articles",
        "description": ("Practical astrophotography guides covering gear, "
                        "capture and processing."),
        "url": f"{DOMAIN}/{INDEX_PAGE}",
        "numberOfItems": len(articles),
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": i,
                "url": f"{DOMAIN}/{OUT_DIR}/{e.get('slug', '')}.html",
                "name": e.get('title', ''),
            }
            for i, e in enumerate(articles, 1)
        ],
    }
    blocks = []
    for schema in (breadcrumb, item_list):
        blocks.append('  <script type="application/ld+json">\n'
                      + json.dumps(schema, ensure_ascii=False, indent=2)
                      + '\n  </script>\n')
    return ''.join(blocks)


def inject(path, marker, block):
    """Replace whatever sits between <!-- marker:START --> and :END.

    Leaves the file alone (with a warning) if the markers are missing, rather
    than guessing where the block should go."""
    start = f'<!-- {marker}:START -->'
    end = f'<!-- {marker}:END -->'
    if not os.path.isfile(path):
        print(f"  ! {path} not found, skipped {marker}")
        return False

    with open(path, 'r', encoding='utf-8') as f:
        html_text = f.read()

    i = html_text.find(start)
    j = html_text.find(end)
    if i == -1 or j == -1 or j < i:
        print(f"  ! {marker} markers missing in {path}, skipped")
        return False

    updated = html_text[:i + len(start)] + '\n' + block + html_text[j:]
    if updated == html_text:
        print(f"  = {path} {marker} unchanged")
        return True

    with open(path, 'w', encoding='utf-8') as f:
        f.write(updated)
    print(f"✓ {path} {marker}")
    return True


def main():
    with open(DATA, 'r', encoding='utf-8') as f:
        items = json.load(f)

    # A hidden entry is staged in site-data.json but not ready to publish. It
    # gets no card and no page.
    articles = [e for e in items
                if e.get('section') == 'article' and e.get('slug')
                and not e.get('hidden')]

    # Newest first. The previous/next chain follows date, and
    # build_index_tiles() relies on this order to find the latest article.
    def sort_key(e):
        try:
            return datetime.strptime(e.get('date', ''), "%d-%m-%Y")
        except (TypeError, ValueError):
            return datetime.min
    articles.sort(key=sort_key, reverse=True)

    os.makedirs(OUT_DIR, exist_ok=True)

    glossary = load_glossary()

    n = len(articles)
    generated_slugs = set()
    redirect_slugs = set()
    gloss_total = 0
    for i, entry in enumerate(articles):
        slug = entry['slug']
        generated_slugs.add(slug)
        prev_entry = articles[(i - 1) % n] if n > 1 else None
        next_entry = articles[(i + 1) % n] if n > 1 else None
        filename = os.path.join(OUT_DIR, f"{slug}.html")
        with open(filename, 'w', encoding='utf-8') as f:
            f.write(build_page(entry, slug, prev_entry, next_entry, glossary,
                               articles))
        marked = getattr(build_page, 'last_gloss_count', 0)
        gloss_total += marked
        print(f"✓ {filename}"
              + (f"  ({marked} explained)" if marked else ""))

    # Redirect stubs for any URL an article used to live at, listed in its
    # "redirects" array in site-data.json.
    #
    # The site is on GitHub Pages with no proxy in front, so a real 301 is not
    # available and a generated stub is the only way to keep an old URL alive.
    # Two details matter. The canonical tag is what tells Google the page has
    # moved, so it must point at the new URL. And the JavaScript hop carries
    # location.search across, without which a scanned field card would arrive
    # stripped of its ?src= parameter and the tap would never be counted; the
    # meta refresh is the fallback for anyone with JavaScript off.
    #
    # Order is load-bearing. A meta refresh cannot carry a query string, so if
    # it sits in <head> at delay 0 it navigates the moment it is parsed and a
    # script lower down never runs: the redirect works, but ?src= is silently
    # dropped and the scan goes unattributed. The script therefore goes first
    # in <head>, before anything else can trigger navigation, and the meta
    # refresh is wrapped in <noscript> so the two can never race.
    #
    # Deliberately no noindex. It reads like the tidy thing to add, but it
    # contradicts the canonical: noindex asks Google to drop the URL, while
    # the canonical asks it to fold the URL's history into the new one. On a
    # page that already has ranking history, dropping it is the worse
    # outcome, so the canonical is left to do the job alone.
    for entry in articles:
        for old_slug in entry.get('redirects') or []:
            if old_slug in generated_slugs:
                print(f"  ! redirect '{old_slug}' is also a live slug, skipped")
                continue
            target = f"/{OUT_DIR}/{entry['slug']}.html"
            redirect_slugs.add(old_slug)
            path = os.path.join(OUT_DIR, f"{old_slug}.html")
            with open(path, 'w', encoding='utf-8') as f:
                f.write(
                    '<!DOCTYPE html>\n'
                    '<!-- Generated by scripts/generate-article-pages.py from the\n'
                    '     "redirects" array in site-data.json. Do not edit this file\n'
                    '     by hand. Every build overwrites it. -->\n'
                    '<html lang="en">\n<head>\n'
                    '<meta charset="utf-8">\n'
                    '<script>\n'
                    f'  location.replace({target!r} + location.search'
                    ' + location.hash);\n'
                    '</script>\n'
                    '<meta name="viewport" content="width=device-width,'
                    'initial-scale=1">\n'
                    f'<title>Moved: {esc(entry.get("title", ""))}</title>\n'
                    f'<link rel="canonical" href="{DOMAIN}{target}">\n'
                    f'<noscript><meta http-equiv="refresh" '
                    f'content="0; url={target}"></noscript>\n'
                    '</head>\n<body>\n'
                    f'<p>This page has moved to <a href="{target}">'
                    f'{esc(entry.get("title", "the new address"))}</a>.</p>\n'
                    '</body>\n</html>\n')
            print(f"→ {path}  redirects to {entry['slug']}")

    # Clean up stale files (whose slug is no longer in site-data.json, and
    # which is not a redirect stub we have just written)
    if os.path.isdir(OUT_DIR):
        keep = generated_slugs | redirect_slugs
        for filename in os.listdir(OUT_DIR):
            if not filename.endswith('.html'):
                continue
            if filename[:-5] not in keep:
                os.remove(os.path.join(OUT_DIR, filename))
                print(f"✗ deleted stale {OUT_DIR}/{filename}")

    # The hub page. Done after the article pages so every link it writes
    # points at a file that already exists on disk.
    inject(INDEX_PAGE, 'ARTICLE-TILES', build_index_tiles(articles))
    inject(INDEX_PAGE, 'ARTICLE-JSONLD', build_index_json_ld(articles))

    print(f"\nGenerated {len(generated_slugs)} article pages, "
          f"{gloss_total} glossary explainers from "
          f"{len(set(e['term'] for e in glossary))} terms.")


if __name__ == '__main__':
    main()

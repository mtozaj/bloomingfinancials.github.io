#!/usr/bin/env python3
"""Build the Blooming Financial website.

    python3 build.py              production build      -> dist/
    python3 build.py --preview    self-contained build  -> preview/

Production output uses root-absolute URLs, hashed asset files, self-hosted
fonts, a Content-Security-Policy and the live form endpoints.

The preview build is for sharing a draft: every page carries its own CSS and
JavaScript, links are relative, fonts are local, forms only
simulate a submission and no analytics load.
"""
import argparse
import os
import datetime
from zoneinfo import ZoneInfo
import hashlib
import json
import posixpath
import re
import shutil
import subprocess
import sys
from pathlib import Path

import yaml
from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from markupsafe import Markup

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
ORIGIN = 'https://www.bloomingfinancials.com'
ICON_DIR = ROOT / 'node_modules' / 'lucide-static' / 'icons'

CSS_FILES = ['tokens.css', 'base.css', 'layout.css', 'components.css', 'sections.css', 'prose.css', 'tools.css']
JS_CORE = ['deadlines.js', 'site.js', 'consent.js']


FONT_FACE = '''
@font-face{font-family:"Cormorant Garamond";font-style:normal;font-weight:300 700;font-display:swap;src:url(/assets/fonts/cormorant-garamond-latin-wght-normal.woff2) format("woff2")}
@font-face{font-family:"Cormorant Garamond";font-style:italic;font-weight:300 700;font-display:swap;src:url(/assets/fonts/cormorant-garamond-latin-wght-italic.woff2) format("woff2")}
@font-face{font-family:"Public Sans";font-style:normal;font-weight:100 900;font-display:swap;src:url(/assets/fonts/public-sans-latin-wght-normal.woff2) format("woff2")}
'''

CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self' https://*.googletagmanager.com https://*.google-analytics.com https://bzrcdn.openai.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https:",
    "form-action 'self' https://formspree.io",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
])


# Small wording corrections applied to copy imported from the current site.
# IRS Publication 3112 gives the phrase a provider may use for itself.
WORDING = {
    'IRS Authorized E-File Provider': 'Authorized IRS e-file Provider',
}


# ------------------------------------------------------------------ data

def long_date(date):
    return f"{date.strftime('%B')} {date.day}, {date.year}"


def load_data():
    data = {}
    for f in sorted((SRC / 'data').glob('*.yaml')):
        data[f.stem] = yaml.safe_load(f.read_text(encoding='utf-8'))
    imported = {}
    for f in sorted((SRC / 'data' / 'imported').glob('*.json')):
        text = f.read_text(encoding='utf-8')
        for old, new in WORDING.items():
            text = text.replace(old, new)
        imported[f.stem] = json.loads(text)
    data['imported'] = imported
    return data


def merge_services(data):
    """Imported copy (exact wording) + hand-written presentation fields."""
    extras = {s['slug']: s for s in data['services']}
    out = []
    for s in data['imported']['services']:
        merged = dict(s)
        merged.update(extras[s['slug']])
        merged['path'] = f"/services/{s['slug']}/"
        assert set(merged.setdefault('who_links', {})) <= set(s['who']), f"who_links for {s['slug']} must match lines of its who list"
        out.append(merged)
    order = [s['slug'] for s in data['services']]
    out.sort(key=lambda s: order.index(s['slug']))
    return out


def merge_guides(data):
    cards = {c['slug']: c for c in data['imported']['guide_cards']}
    extras = {g['slug']: g for g in data['guides']}
    out = []
    for g in data['imported']['guides']:
        m = dict(g)
        m.update(cards[g['slug']])
        m.update(extras.get(g['slug'], {}))
        m['path'] = f"/blogs/{g['slug']}.html"
        m['image_path'] = f"/assets/img/guides/{m['image']}"
        date = datetime.datetime.strptime(m['date'], '%b %d %Y').date()
        m['date_iso'] = date.isoformat()
        m['date_label'] = long_date(date)
        updated = m.get('updated')
        m['updated'] = updated.isoformat() if updated else ''
        m['updated_label'] = long_date(updated) if updated else ''
        m['modified'] = max(m['date_iso'], m['reviewed'] or '', m['updated'])
        m['read_time'] = next((k.replace('~', '') for k in m['kicker'] if 'min read' in k), '')
        out.append(m)
    out.sort(key=lambda g: g['date_iso'], reverse=True)
    return out


def merge_reviews(data):
    extras = {r['name']: r for r in data['reviews']}
    out = []
    for r in data['imported']['home']['reviews']:
        m = dict(r)
        m.update(extras[r['name']])
        assert m['highlight'] in m['quote'], f"highlight for {m['name']} must be a word-for-word part of the review"
        out.append(m)
    return out


def deadline_config(data):
    """The calendar rules and one-off overrides, as the browser receives them."""
    d = data['deadlines']
    overrides = []
    for o in d.get('overrides') or []:
        date = o['date']
        overrides.append({'rule': o['rule'], 'year': o['year'], 'note': o.get('note', ''),
                          'date': date.isoformat() if hasattr(date, 'isoformat') else str(date)})
    return {'rules': d['rules'], 'overrides': overrides}


NODE_GENERATE = """
const D = require(process.argv[1]);
let input = '';
process.stdin.on('data', c => input += c).on('end', () => {
  const a = JSON.parse(input);
  process.stdout.write(JSON.stringify(D.generate(a.config, D.parse(a.from), D.parse(a.to))));
});
"""


def deadline_items(config, start, end):
    """Deadlines between two dates, from the same rule engine the browser runs
    (src/assets/js/deadlines.js, through Node). Pages are built with this list
    so they are right before any script runs; the browser then works the dates
    out again from today, which is what keeps them current between builds."""
    out = subprocess.run(
        ['node', '-e', NODE_GENERATE, str(SRC / 'assets' / 'js' / 'deadlines.js')],
        input=json.dumps({'config': config, 'from': start.isoformat(), 'to': end.isoformat()}),
        capture_output=True, text=True, check=True)
    items = json.loads(out.stdout)
    for item in items:
        date = datetime.date.fromisoformat(item['date'])
        item.update(label=long_date(date), month=date.strftime('%b'),
                    day=date.day, weekday=date.strftime('%A'), date_year=date.year)
    return items


# ----------------------------------------------------------------- icons

_icon_cache = {}


def icon(name, cls=''):
    if name not in _icon_cache:
        raw = (ICON_DIR / f'{name}.svg').read_text(encoding='utf-8')
        inner = re.search(r'<svg[^>]*>(.*)</svg>', raw, re.S).group(1)
        _icon_cache[name] = re.sub(r'\s+', ' ', inner).replace(' />', '/>').strip()
    classes = ('icon ' + cls).strip()
    return Markup(
        f'<svg class="{classes}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
        f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">{_icon_cache[name]}</svg>')


# ------------------------------------------------------------------ urls

def out_file(path):
    p = path.lstrip('/')
    if p == '' or p.endswith('/'):
        p += 'index.html'
    return p


def make_url(mode, current_path):
    current_dir = posixpath.dirname(out_file(current_path))

    def url(target):
        if re.match(r'^(https?:|mailto:|tel:|#|data:)', target):
            return target
        path, sep, frag = target.partition('#')
        if mode == 'prod':
            return target
        rel = posixpath.relpath(out_file(path), current_dir or '.')
        return rel + (sep + frag if sep else '')
    return url


def relink(html, url):
    """Route root-absolute links inside imported content through url()."""
    def fix(m):
        return f'{m.group(1)}="{url(m.group(2))}"'
    html = re.sub(r'\b(href|src)="(/[^"]*)"', fix, html)
    # Wide tables scroll sideways on phones; make that region reachable by keyboard.
    return html.replace('<div class="table-wrap">',
                        '<div class="table-wrap" tabindex="0" role="region" aria-label="Table. Scroll sideways to see every column.">')


# Names that read badly when a line ends inside them: W-2, Form 1120-S,
# Schedule K-1, DE 9C, S corporation, e-file. site.js uses the same pattern for
# the dates it writes in the browser, so keep to syntax JavaScript shares and
# add no capturing groups.
KEEP_TOGETHER = re.compile(
    r"\b(?:"
    r"(?:Forms? |Schedule )?(?:[WI]-\d|K-1|1-A|\d{3,4}-[A-Z]{1,3})s?"
    r"|(?:Form )?(?:DE|FTB) \d+[A-Z]{0,2}"
    r"|(?:Form|Schedule) (?:\d+[A-Z]{0,2}|[A-Z]{1,2})"
    r"|[CS][ -](?:corporation|corp)s?"
    r"|[Ee]-fil(?:e[ds]?|ing)"
    r")\b")
KEEP_OUT = ('script', 'style', 'svg', 'title', 'option', 'textarea', 'button')


def keep_together(html):
    """Stop phones from splitting form names across two lines. Only the page's
    main content is touched, and the text itself never changes."""
    start, end = html.index('<main'), html.index('</main>')
    out, closed_by = [], None
    for part in re.split(r'(<[^>]*>)', html[start:end]):
        if part.startswith('<'):
            tag = re.match(r'</?([a-zA-Z0-9]*)', part).group(1).lower()
            if closed_by is None and tag in KEEP_OUT and not part.startswith('</'):
                closed_by = tag
            elif closed_by == tag and part.startswith('</'):
                closed_by = None
        elif closed_by is None:
            part = KEEP_TOGETHER.sub(lambda m: f'<span class="nowrap">{m.group(0)}</span>', part)
        out.append(part)
    return html[:start] + ''.join(out) + html[end:]


# ---------------------------------------------------------------- assets

def minify_css(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    css = re.sub(r'\s+', ' ', css)
    css = re.sub(r'\s*([{};,>])\s*', r'\1', css)
    css = re.sub(r':\s+', ':', css)
    return css.replace(';}', '}').strip()


def read_css():
    return '\n'.join((SRC / 'assets' / 'css' / f).read_text(encoding='utf-8') for f in CSS_FILES)


def read_js(names):
    return '\n'.join((SRC / 'assets' / 'js' / f).read_text(encoding='utf-8') for f in names)


def hashed(name, content):
    stem, ext = name.rsplit('.', 1)
    digest = hashlib.sha256(content.encode('utf-8')).hexdigest()[:10]
    return f'{stem}.{digest}.{ext}'


# ----------------------------------------------------------------- pages

def crumbs_ld(crumbs):
    items = []
    for i, (name, path) in enumerate(crumbs, 1):
        items.append({'@type': 'ListItem', 'position': i, 'name': name, 'item': ORIGIN + path})
    return {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': items}


def faq_ld(faqs):
    return {
        '@context': 'https://schema.org', '@type': 'FAQPage',
        'mainEntity': [{'@type': 'Question', 'name': f['q'],
                        'acceptedAnswer': {'@type': 'Answer', 'text': ' '.join(f['a'])}} for f in faqs],
    }


def business_ld(site):
    return {
        '@context': 'https://schema.org', '@type': 'AccountingService', '@id': ORIGIN + '/#organization',
        'name': site['name'], 'url': ORIGIN + '/',
        'logo': ORIGIN + '/blooming-financial-logo.png', 'image': ORIGIN + '/og-image.png',
        'description': site['description'],
        'telephone': site['phone_e164_dashed'], 'email': site['email'],
        'priceRange': '$$', 'foundingDate': '2024',
        'address': {'@type': 'PostalAddress', 'addressLocality': 'Cupertino', 'addressRegion': 'CA', 'addressCountry': 'US'},
        'areaServed': [{'@type': 'City', 'name': 'Cupertino'}, {'@type': 'Place', 'name': 'San Francisco Bay Area'},
                       {'@type': 'State', 'name': 'California'}],
        'openingHoursSpecification': [
            {'@type': 'OpeningHoursSpecification',
             'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], 'opens': '08:00', 'closes': '19:00'},
            {'@type': 'OpeningHoursSpecification', 'dayOfWeek': 'Saturday', 'opens': '08:00', 'closes': '16:00'},
        ],
        'sameAs': [site['instagram'], site['yelp'], site['google_maps']],
    }


def build_pages(data):
    site = data['site']
    services = data['services_merged']
    guides = data['guides_merged']
    guide_by_slug = {g['slug']: g for g in guides}
    imp = data['imported']
    by_slug = {s['slug']: s for s in services}
    reviews = {r['name']: r for r in data['reviews_merged']}
    faq_sources = {s['slug']: s['faqs'] for s in services}
    faq_sources['hub'] = imp['hub']['faqs']
    for s in services:
        s['review_obj'] = reviews[s['review']]
    for a in data['audiences']:
        a['faqs'] = [faq_sources[src][i] for src, i in a['faq_refs']]
        a['review_obj'] = reviews[a['review']]
        a['second_review_obj'] = reviews[a['second_review']] if a.get('second_review') else None
    pages = []

    def add(path, template, title, description, **kw):
        page = {
            'path': path, 'template': template, 'title': title, 'description': description,
            'og_type': 'website', 'scripts': [], 'has_intake': False, 'preset': {},
            'jsonld': [], 'crumbs': [], 'nav': '', 'sitemap': None, 'noindex': False,
            'og_title': title.replace(' | Blooming Financial', ''), 'og_description': description,
        }
        page.update(kw)
        if page['has_intake'] and 'intake.js' not in page['scripts']:
            page['scripts'] = page['scripts'] + ['intake.js']
        pages.append(page)
        return page

    home = imp['home']
    add('/', 'pages/home.html', site['home_title'], 'Tax preparation, bookkeeping, payroll and planning for individuals and small businesses across California. Based in Cupertino. Request a free consultation.',
        og_title=home['meta']['og_title'], og_description=home['meta']['og_description'],
        has_intake=True, sitemap='1.0', jsonld=[business_ld(site), {
            '@context': 'https://schema.org', '@type': 'WebSite', '@id': ORIGIN + '/#website',
            'url': ORIGIN + '/', 'name': site['name'], 'publisher': {'@id': ORIGIN + '/#organization'}
        }], nav='home',
        faqs=data['homepage']['faqs'], scripts=['home.js', 'growth.js'])

    hub = imp['hub']
    crumbs = [('Home', '/'), ('Services', '/services/')]
    add('/services/', 'pages/services.html', hub['meta']['title'], hub['meta']['description'],
        has_intake=True, sitemap='0.9', nav='services', crumbs=crumbs, hub=hub,
        jsonld=[business_ld(site), crumbs_ld(crumbs), faq_ld(hub['faqs'])])

    for s in services:
        crumbs = [('Home', '/'), ('Services', '/services/'), (s['name'], s['path'])]
        service_ld = next(j for j in s['meta']['jsonld'] if j.get('@type') == 'Service')
        service_ld['provider'] = {**service_ld['provider'], '@id': ORIGIN + '/#organization'}
        add(s['path'], 'pages/service.html', s['meta']['title'], s['meta']['description'],
            og_title=s['meta'].get('og_title', s['meta']['title']),
            og_description=s['meta'].get('og_description', s['meta']['description']),
            has_intake=True, preset=s.get('preset', {}), sitemap='0.8', nav='services', crumbs=crumbs,
            service=s, related=[by_slug[r] for r in s['related']],
            service_guides=([guide_by_slug[Path(x['href']).stem] for x in s['guides']]
                            if s['slug'] == 'bookkeeping' else
                            [g for g in guides if any(x['href'].endswith(g['slug'] + '.html') for x in s['guides'])]),
            jsonld=[service_ld, crumbs_ld(crumbs), faq_ld(s['faqs'])])

    crumbs = [('Home', '/'), ('Who We Help', '/who-we-help/')]
    add('/who-we-help/', 'pages/who.html',
        'Who We Help: Individuals & Businesses | Blooming Financial',
        'Tax, bookkeeping and payroll help for California tech employees with RSUs, the self-employed, small business owners, new businesses and people behind on taxes.',
        has_intake=True, sitemap='0.8', nav='who', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)])
    for a in data['audiences']:
        path = f"/who-we-help/{a['slug']}/"
        crumbs = [('Home', '/'), ('Who We Help', '/who-we-help/'), (a['nav'], path)]
        add(path, 'pages/audience.html', a['title'], a['description'],
            has_intake=True, preset=a.get('preset', {}), sitemap='0.7', nav='who', crumbs=crumbs,
            audience=a, audience_services=[by_slug[x] for x in a['services']],
            audience_guides=[g for g in guides if g['slug'] in a['guides']],
            jsonld=[crumbs_ld(crumbs)])

    crumbs = [('Home', '/'), ('Pricing', '/pricing/')]
    add('/pricing/', 'pages/pricing.html',
        'Pricing and Free Consultation | Blooming Financial',
        'See what affects the cost of tax preparation, bookkeeping and payroll. The first 30-minute consultation is free, and you get a quote before work begins.',
        has_intake=True, sitemap='0.7', nav='pricing', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)])

    crumbs = [('Home', '/'), ('About', '/about/')]
    add('/about/', 'pages/about.html',
        'About Blooming Financial | Cupertino Tax & Bookkeeping Firm',
        'Blooming Financial is a Cupertino tax preparation, bookkeeping and payroll firm founded in 2024. We work remotely with clients across California.',
        has_intake=True, sitemap='0.7', nav='about', crumbs=crumbs, jsonld=[business_ld(site), crumbs_ld(crumbs)])

    crumbs = [('Home', '/'), ('Reviews', '/reviews/')]
    add('/reviews/', 'pages/reviews.html',
        'Client Reviews | Blooming Financial',
        'Read what individual and small business clients across California say about working with Blooming Financial, in their own words from Yelp and Google.',
        has_intake=True, sitemap='0.6', nav='about', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)],
        scripts=['reviews.js'])

    crumbs = [('Home', '/'), ('Request a Consultation', '/consultation/')]
    add('/consultation/', 'pages/consultation.html',
        'Request a Free Consultation | Blooming Financial',
        'Request a free 30-minute consultation with Blooming Financial. Tell us what you need in about a minute and we will contact you to arrange a time.',
        has_intake=True, sitemap='0.8', nav='', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)])

    crumbs = [('Home', '/'), ('Contact', '/contact/')]
    add('/contact/', 'pages/contact.html',
        'Contact Blooming Financial | (408) 365-4671',
        'Call, email or message Blooming Financial. Open Monday to Friday 8am to 7pm and Saturday 8am to 4pm, serving Cupertino, the Bay Area and all of California.',
        sitemap='0.6', nav='about', crumbs=crumbs, jsonld=[business_ld(site), crumbs_ld(crumbs)],
        scripts=['contact.js'])

    gi = imp['guides']
    crumbs = [('Home', '/'), ('Guides', '/blogs/')]
    add('/blogs/', 'pages/guides.html',
        'California Tax Guides & Checklists | Blooming Financial',
        'Explore California and federal tax guides on paycheck withholding, stock sales, family credits, payroll and business taxes.',
        has_intake=True, sitemap='0.7', nav='resources', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)],
        scripts=['guides.js'])
    for g in guides:
        crumbs = [('Home', '/'), ('Guides', '/blogs/'), (g['title'], g['path'])]
        # Build from the visible article instead of stale or missing imported markup.
        publisher = {'@type': 'Organization', '@id': ORIGIN + '/#organization', 'name': site['name'], 'url': ORIGIN + '/', 'logo': ORIGIN + '/blooming-financial-logo.png'}
        ld = [{
            '@context': 'https://schema.org', '@type': 'BlogPosting',
            'headline': (g['h1'] + ' ' + (g.get('h1_note') or '')).strip(),
            'description': g['meta']['description'], 'datePublished': g['date_iso'],
            'dateModified': g['modified'],
            'image': ORIGIN + g['image_path'], 'author': publisher, 'publisher': publisher,
            'mainEntityOfPage': {'@type':'WebPage', '@id':ORIGIN + g['path']},
        }]
        add(g['path'], 'pages/guide.html', g['meta']['title'], g['meta']['description'],
            og_type='article', og_title=g['meta'].get('og_title', g['title']),
            og_description=g['meta'].get('og_description', g['meta']['description']),
            has_intake=True, preset={} if g['cat'] == 'both' else {'client_type': g['cat']},
            sitemap='0.6', nav='resources', crumbs=crumbs, guide=g,
            more_guides=[guide_by_slug[key] for key in g['related']],
            guide_services=[by_slug[r['href'].strip('/').split('/')[-1]] | {'blurb': r['text']} for r in g['related_services']],
            jsonld=ld + [crumbs_ld(crumbs)], scripts=['guide.js'])

    crumbs = [('Home', '/'), ('Tools', '/tools/')]
    add('/tools/', 'pages/tools.html',
        'Free Tax Tools | Blooming Financial',
        'Free tools from Blooming Financial: a California and federal tax calendar and a personalized tax document checklist.',
        has_intake=True, sitemap='0.6', nav='resources', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)])
    crumbs = [('Home', '/'), ('Tools', '/tools/'), ('Tax Calendar', '/tools/tax-calendar/')]
    add('/tools/tax-calendar/', 'pages/calendar.html',
        'California Tax Calendar & Deadlines | Blooming Financial',
        'Federal and California tax deadlines for the year ahead, for individuals, the self-employed, business owners and employers. Always shows the next date due.',
        has_intake=True, sitemap='0.6', nav='resources', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)],
        scripts=['calendar.js'])
    crumbs = [('Home', '/'), ('Tools', '/tools/'), ('Document Checklist', '/tools/document-checklist/')]
    add('/tools/document-checklist/', 'pages/checklist.html',
        'Tax Document Checklist Builder | Blooming Financial',
        'Tell us what applies to you and get a personalized list of the tax documents to gather before your return is prepared.',
        has_intake=True, sitemap='0.6', nav='resources', crumbs=crumbs, jsonld=[crumbs_ld(crumbs)],
        scripts=['checklist.js'])

    for key, name in (('privacy', 'Privacy Policy'), ('terms', 'Terms of Service')):
        crumbs = [('Home', '/'), (name, f'/{key}/')]
        add(f'/{key}/', 'pages/legal.html', imp[key]['meta']['title'], imp[key]['meta']['description'],
            sitemap='0.3', crumbs=crumbs, legal_key=key, legal_name=name, jsonld=[crumbs_ld(crumbs)])

    add('/404.html', 'pages/404.html', 'Page Not Found | Blooming Financial',
        "The page you were looking for could not be found. Explore Blooming Financial's tax preparation, bookkeeping, payroll, and consulting services.",
        noindex=True)
    return pages


# ---------------------------------------------------------------- render

def check_output(html, page):
    problems = []
    if '—' in html:
        i = html.index('—')
        problems.append(f"em dash near: {html[max(0, i - 60):i + 20]!r}")
    if re.search(r'\{\{|\{%', html):
        problems.append('unrendered template syntax')
    return [f"{page['path']}: {p}" for p in problems]


def build(mode, only=None, staging=False):
    out_dir = ROOT / ('staging' if staging else 'dist' if mode == 'prod' else 'preview')
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir()

    data = load_data()
    data['services_merged'] = merge_services(data)
    data['guides_merged'] = merge_guides(data)
    lead_slug = data['homepage']['guide_slugs'][0]
    data['featured_guides'] = sorted(data['guides_merged'], key=lambda g: g['slug'] != lead_slug)
    data['reviews_merged'] = merge_reviews(data)
    site = data['site']
    pages = build_pages(data)
    if only:
        pages = [p for p in pages if p['path'] in only]
    # Pin the static snapshot on release checks. The browser still uses local time.
    stamp = os.environ.get('BF_BUILD_DATE')
    today = datetime.date.fromisoformat(stamp) if stamp else datetime.datetime.now(ZoneInfo('America/Los_Angeles')).date()
    calendar = deadline_config(data)
    deadlines = deadline_items(calendar, today, today + datetime.timedelta(days=396))
    next_by_service = {}
    for d in deadlines:
        next_by_service.setdefault(d['service'], d)
    group_labels = {g['id']: g['label'] for g in data['deadlines']['groups']}

    css = read_css()
    # The small set of homepage styles stays separate from the cached common stylesheet.
    homepage_css = minify_css((SRC / 'assets' / 'css' / 'homepage.css').read_text(encoding='utf-8'))
    assets = {}
    if mode == 'prod':
        css_min = minify_css(FONT_FACE + css)
        name = hashed('site.css', css_min)
        (out_dir / 'assets').mkdir()
        (out_dir / 'assets' / name).write_text(css_min, encoding='utf-8')
        assets['site.css'] = f'/assets/{name}'
        core = read_js(JS_CORE)
        name = hashed('site.js', core)
        (out_dir / 'assets' / name).write_text(core, encoding='utf-8')
        assets['site.js'] = f'/assets/{name}'
        for f in sorted((SRC / 'assets' / 'js').glob('*.js')):
            if f.name in JS_CORE:
                continue
            content = f.read_text(encoding='utf-8')
            name = hashed(f.name, content)
            (out_dir / 'assets' / name).write_text(content, encoding='utf-8')
            assets[f.name] = f'/assets/{name}'
        shutil.copytree(SRC / 'assets' / 'fonts', out_dir / 'assets' / 'fonts')
        css_inline = ''
    else:
        shutil.copyfile(SRC / 'static' / 'favicon.svg', out_dir / 'favicon.svg')
        css_inline = minify_css(FONT_FACE + css)
        shutil.copytree(SRC / 'assets' / 'fonts', out_dir / 'assets' / 'fonts')
        shutil.copytree(SRC / 'static' / 'licenses', out_dir / 'licenses')
    shutil.copytree(SRC / 'assets' / 'img', out_dir / 'assets' / 'img', dirs_exist_ok=True)

    env = Environment(
        loader=FileSystemLoader(str(SRC / 'templates')),
        autoescape=select_autoescape(['html']),
        undefined=StrictUndefined, trim_blocks=True, lstrip_blocks=True,
    )
    env.globals.update(forms_live=(mode == 'prod' and not staging), staging=staging)
    env.globals.update(icon=icon, site=site, mode=mode, year=today.year,
                       today=today.isoformat(), csp=CSP, origin=ORIGIN)
    env.filters['phone_href'] = lambda _: 'tel:' + site['phone_e164']

    problems = []
    for page in pages:
        url = make_url(mode, page['path'])
        ctx = dict(data)
        ctx.update(page)
        ctx['page'] = page
        if page['path'] == '/':
            ctx['homepage_css'] = Markup(homepage_css)
        ctx['url'] = url
        ctx['services'] = data['services_merged']
        ctx['guides'] = data['guides_merged']
        ctx['reviews'] = data['reviews_merged']
        ctx['service_by_slug'] = {s['slug']: s for s in data['services_merged']}
        ctx['deadline_items'] = deadlines
        ctx['next_deadline'] = deadlines[0]
        ctx['next_by_service'] = next_by_service
        ctx['group_labels'] = group_labels
        ctx['deadline_data'] = {
            'rules': calendar['rules'], 'overrides': calendar['overrides'], 'groups': group_labels, 'keep': KEEP_TOGETHER.pattern,
            'services': {s['slug']: {'name': s['name'], 'url': url(s['path'])} for s in data['services_merged']},
        }
        ctx['canonical'] = ORIGIN + page['path']
        ctx['cta_href'] = '#consultation' if page['has_intake'] else url('/consultation/')
        ctx['css_inline'] = Markup(re.sub(r'url\((/assets/fonts/[^)]+)\)', lambda m: 'url(' + url(m.group(1)) + ')', css_inline))
        if mode == 'prod':
            ctx['script_urls'] = [assets['site.js']] + [assets[s] for s in page['scripts']]
            ctx['css_url'] = assets['site.css']
            ctx['js_inline'] = ''
        else:
            ctx['js_inline'] = Markup(read_js(JS_CORE + page['scripts']).replace('</script', '<\\/script'))
        if 'guide' in page:
            body = (SRC / 'content' / 'guides' / f"{page['guide']['slug']}.html").read_text(encoding='utf-8')
            ctx['guide_body'] = Markup(relink(body, url))
        if 'legal_key' in page:
            body = (SRC / 'content' / 'legal' / f"{page['legal_key']}.html").read_text(encoding='utf-8')
            ctx['legal_body'] = Markup(relink(body, url))
        html = env.get_template(page['template']).render(**ctx)
        html = keep_together(re.sub(r'\n[ \t]*\n+', '\n', html))
        problems += check_output(html, page)
        dest = out_dir / out_file(page['path'])
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(html, encoding='utf-8')

    if mode == 'prod' and staging:
        static = SRC / 'static'
        if static.exists():
            shutil.copytree(static, out_dir, dirs_exist_ok=True)
        for host_file in ['CNAME', 'BingSiteAuth.xml', '40cdcd4ea22243648258220d2ad3372c.txt']:
            (out_dir / host_file).unlink(missing_ok=True)
        (out_dir / 'robots.txt').write_text('User-agent: *\nDisallow: /\n', encoding='utf-8')
    elif mode == 'prod':
        static = SRC / 'static'
        if static.exists():
            shutil.copytree(static, out_dir, dirs_exist_ok=True)
        urls = [p for p in pages if p['sitemap']]
        sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
        for p in urls:
            changed = data['page_dates'].get(p['path'])
            if not changed or changed > today:
                problems.append(f"{p['path']}: needs a date in src/data/page_dates.yaml, no later than the build date")
            sm.append(f"  <url><loc>{ORIGIN}{p['path']}</loc><lastmod>{changed}</lastmod><priority>{p['sitemap']}</priority></url>")
        sm.append('</urlset>')
        (out_dir / 'sitemap.xml').write_text('\n'.join(sm) + '\n', encoding='utf-8')
        (out_dir / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {ORIGIN}/sitemap.xml\n', encoding='utf-8')
        (out_dir / '.nojekyll').write_text('', encoding='utf-8')

    total = sum(f.stat().st_size for f in out_dir.rglob('*') if f.is_file())
    print(f"{'staging' if staging else mode}: {len(pages)} pages -> {out_dir.name}/ ({total / 1024:.0f} KB total)")
    if problems:
        print('PROBLEMS:')
        for p in problems:
            print('  -', p)
        return 1
    return 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', action='store_true', help='self-contained pages with relative links')
    ap.add_argument('--staging', action='store_true', help='production layout, but forms only simulate and search engines are told to stay out')
    ap.add_argument('--only', nargs='*', help='build only these paths (for quick design checks)')
    args = ap.parse_args()
    sys.exit(build('preview' if args.preview else 'prod', args.only, staging=args.staging))

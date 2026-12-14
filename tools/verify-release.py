"""Run from the v2 source root after npm test. Offline by default.
Optional --live compares the public .com with the approved output AFTER launch.
GET requests only, no scripts, cookies, form submissions or redirect following.
GitHub Pages can serve extensionless aliases with an HTML canonical.
The release check also accepts a permanent redirect to the same final page.
"""
import sys, argparse, urllib.robotparser, urllib.request, urllib.error
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urljoin
from time import sleep
import json

ORIGIN='https://www.bloomingfinancials.com'
ROOT=Path('dist')
BASE=json.loads(Path('tools/release-paths.json').read_text())
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--live', action='store_true', help='Also check the production domain after release')
args=parser.parse_args()
errors=[]
def check(ok,path,what):
    if not ok: errors.append(f'{path}  {what}')
def expected(path):
    return ROOT / (path.lstrip('/') + ('index.html' if path.endswith('/') else ''))
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**kw):return None
reader=urllib.request.build_opener(NoRedirect())
def request(url):
    if urlsplit(url).hostname not in ('bloomingfinancials.com','www.bloomingfinancials.com'):
        raise ValueError('Unexpected request host')
    sleep(0.15)
    req=urllib.request.Request(url,headers={'User-Agent':'BloomingFinancialReleaseCheck/1.0'})
    try:
        with reader.open(req,timeout=12) as r:return r.status,r.headers,r.read(3000000)
    except urllib.error.HTTPError as e:return e.code,e.headers,e.read(3000000)
    except OSError as e:
        errors.append(f'{url}  {e}')
        return 0,{},b''
class Tags(HTMLParser):
    def __init__(self):
        super().__init__();self.urls=[];self.ids=set();self.block=False;self.title=False;self.h1=0
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='link' and a.get('rel')=='canonical':self.urls.append(a.get('href'))
        if tag=='meta' and a.get('name','').lower() in ('robots','googlebot','bingbot'):
            flags=a.get('content','').lower().replace(',',' ').split()
            self.block |= ('noindex' in flags or 'none' in flags)
        if a.get('id'):self.ids.add(a['id'])
        if tag=='h1':self.h1+=1
        if tag=='title':self.title=True
def read(path,online):
    if not online: return expected(path).read_bytes()
    code,headers,body=request(ORIGIN+path)
    check(code==200,path,'expected direct HTTP 200, got '+str(code))
    tag=headers.get('X-Robots-Tag','').lower()
    check('noindex' not in tag and 'none' not in tag,path,'indexing blocked by header')
    mime=headers.get('Content-Type','').lower()
    if path.endswith(('/','.html')):check('text/html' in mime,path,'HTML content type')
    elif path.endswith('.xml'):check('xml' in mime,path,'XML content type')
    elif path.endswith('.txt'):check('text/plain' in mime,path,'plain-text content type')
    elif path.endswith('.webmanifest'):check('json' in mime or 'manifest' in mime,path,'manifest content type')
    else:check('image/' in mime,path,'image content type')
    return body
def audit(online):
    what='Public' if online else 'Build'
    mapping=ET.fromstring(read('/sitemap.xml',online))
    urls=[n.text for n in mapping.findall('{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    check(len(urls)==len(BASE['paths']) and set(urls)=={ORIGIN+p for p in BASE['paths']},what,'sitemap differs from the 34 approved paths')
    robots=urllib.robotparser.RobotFileParser()
    robots.parse(read('/robots.txt',online).decode('utf-8-sig').splitlines())
    check(robots.site_maps()==[ORIGIN+'/sitemap.xml'],what,'incorrect sitemap declaration')
    for p in BASE['paths']:
        page=Tags();page.feed(read(p,online).decode('utf-8','replace'))
        check(page.urls==[ORIGIN+p],p,'canonical')
        check(not page.block and page.h1==1 and page.title,p,'indexing or heading')
        check(all(robots.can_fetch(b,ORIGIN+p) for b in ('Googlebot','bingbot','Applebot','DuckDuckBot')),p,'blocked by robots')
        for fragment in BASE['anchors'].get(p,[]):
            check(fragment in page.ids,p,'missing #'+fragment)
    for p in BASE['files']:
        data=read(p,online)
        check(bool(data) and data==expected(p).read_bytes(),p,'missing or changed file')
        check(robots.can_fetch('Googlebot-Image',ORIGIN+p),p,'asset blocked by robots')
    if online:
        missing='/bf-release-check-missing-9a41/'
        check(request(ORIGIN+missing)[0]==404,missing,'must return HTTP 404')
        for alias,target in BASE['redirects'].items():
            url=ORIGIN+alias
            code,headers,body=request(url)
            if code==200:
                alias_page=Tags()
                alias_page.feed(body.decode('utf-8','replace'))
                check(alias_page.urls==[ORIGIN+target] and not alias_page.block,alias,'canonical target '+target)
            elif code==404 and 'w4-de4-' not in alias:
                print('Optional alias absent',alias)
            else:
                check(code in (301,308) and urljoin(url,headers.get('Location',''))==ORIGIN+target,alias,'expected permanent redirect to '+target)
        for origin in ['http://bloomingfinancials.com','https://bloomingfinancials.com','http://www.bloomingfinancials.com']:
            p='/services/bookkeeping/?utm_source=release_check'
            code,h,_=request(origin+p)
            dest=urljoin(origin+p,h.get('Location',''))
            if code in (301,308) and dest in ('http://www.bloomingfinancials.com'+p,'https://bloomingfinancials.com'+p):
                code,h,_=request(dest)
                dest=urljoin(dest,h.get('Location',''))
                print('Additional redirect hop',origin)
            check(code in (301,308) and dest==ORIGIN+p,origin,'verify www redirect, path and query')
    print(what, len(BASE['paths']),'pages and',len(BASE['files']),'support files checked')
try:
    audit(False)
    if args.live and not errors: audit(True)
except Exception as exc:
    errors.append(str(exc))
if errors: print('\n'.join(errors),file=sys.stderr);sys.exit(1)
print('Checks passed. Still verify accounts, actual form delivery, TLS and mobile devices separately.')

"""Verify a Pages release before submitting changed canonical URLs.
Runs on the public branch only. Reads static responses and never posts to forms.
"""
from pathlib import Path
from urllib.parse import urljoin,urlsplit
import json, os, re, subprocess, sys, time, urllib.request, urllib.error
from xml.etree import ElementTree as XML
from html.parser import HTMLParser

HOST='www.bloomingfinancials.com'
ROOT='https://'+HOST
def pages():
    data=XML.parse('sitemap.xml')
    urls=[n.text for n in data.findall('{http://www.sitemaps.org/schemas/sitemap/0.9}url/{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    assert urls and len(set(urls))==len(urls)
    result={}
    for url in urls:
        p=urlsplit(url)
        assert p.scheme=='https' and p.netloc==HOST and not p.query and not p.fragment
        assert p.path.startswith('/') and '..' not in p.path and '//' not in p.path
        path=p.path[1:]+('index.html' if p.path.endswith('/') else '')
        assert Path(path).is_file() and path!='404.html'
        result[path]=url
    return result
def changed(before,all_urls=False):
    urls=pages()
    if all_urls:return list(urls.values())
    if not re.fullmatch('[a-f0-9]{40}',before or '') or before=='0'*40:return []
    edits=subprocess.check_output(['git','diff','--name-only',before,'HEAD','--'],text=True).splitlines()
    return [url for name,url in urls.items() if name in edits]
def api(path):
    return json.loads(subprocess.check_output(['gh','api','repos/'+os.environ['GITHUB_REPOSITORY']+'/'+path],text=True))
def wait_pages():
    commit=os.environ['GITHUB_SHA']
    for i in range(48):
        runs=api('actions/runs?head_sha='+commit+'&per_page=50')['workflow_runs']
        deployments=[r for r in runs if r.get('path')=='dynamic/pages/pages-build-deployment' or r['name']=='pages build and deployment']
        if any(r.get('conclusion')=='success' for r in deployments):
            print('Pages deployment succeeded for',commit,flush=True); return
        if i%4==0:print('Waiting for the Pages deployment',commit[:9],flush=True)
        time.sleep(12)
    raise SystemExit('No matching successful Pages deployment yet. No submission made.')
class NoFollow(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**kw): return None
client=urllib.request.build_opener(NoFollow())
def read(url):
    assert urlsplit(url).hostname in (HOST,'bloomingfinancials.com')
    req=urllib.request.Request(url,headers={'User-Agent':'BloomingFinancial-Release/2.0','Cache-Control':'no-cache'})
    try:
        with client.open(req,timeout=16) as r:return r.status,r.headers,r.read(2000000)
    except urllib.error.HTTPError as e:return e.code,e.headers,e.read(2000000)
def verify():
    urls=pages()
    stamp=os.environ['GITHUB_SHA']
    assert api('commits/main')['sha']==stamp,'Superseded release'
    critical=['index.html','sitemap.xml','robots.txt']
    for attempt in range(18):
        if all(read((ROOT+'/' if f=='index.html' else ROOT+'/'+f)+'?release='+stamp[:9])[2]==Path(f).read_bytes() for f in critical):break
        time.sleep(15)
    else:raise SystemExit('Live homepage, sitemap or robots do not match yet')
    errors=[]
    assets=['sitemap.xml','robots.txt','BingSiteAuth.xml','site.webmanifest','favicon.ico','favicon.svg','safari-pinned-tab.svg','og-image.png']
    assets+=sorted(p.name for p in Path().glob('*.png') if p.name not in assets)
    assets+=sorted(p.name for p in Path().glob('*.txt') if re.fullmatch('[0-9a-f]{32}.txt',p.name))
    assets+=[p.as_posix() for p in Path('assets').iterdir() if p.suffix in ('.css','.js')]
    targets={**urls,**{p:ROOT+'/'+p for p in assets}}
    for name,url in targets.items():
        time.sleep(.12)
        code,h,content=read(url)
        expected=Path(name).read_bytes()
        if code!=200 or content!=expected:
            time.sleep(1)
            code,h,content=read(url+'?release='+stamp[:9])
        if code!=200 or content!=expected:errors.append('Unexpected body or HTTP '+str(code)+' at '+url)
        if name in urls and ('noindex' in h.get('X-Robots-Tag','').lower() or 'text/html' not in h.get('Content-Type','')):errors.append('Review response headers at '+url)
    if read(ROOT+'/bf-site-check-missing-9a41/')[0]!=404:errors.append('A missing page must return HTTP 404.')
    print(len(urls),'canonical pages and',len(assets),'support files checked.')
    for origin in ('http://bloomingfinancials.com','https://bloomingfinancials.com','http://'+HOST):
        p='/services/bookkeeping/?utm_source=release_check'
        u=origin+p
        try:
            for i in range(2):
                code,h,_=read(u)
                if code not in (301,308):break
                u=urljoin(u,h.get('Location',''))
                if u==ROOT+p:break
            print('Redirect test',origin,code,u)
            if u!=ROOT+p: print('::warning::Check the preferred domain redirect for '+origin)
        except OSError:print('::warning::Unable to check the redirect for '+origin)
    for url in (v for v in urls.values() if v.endswith('.html')):
        code,h,body=read(url[:-5])
        ok=(code==200 and ('rel="canonical" href="'+url+'"').encode() in body) or (code in (301,308) and urljoin(url[:-5],h.get('Location',''))==url)
        if not ok and 'w4-de4-' in url:errors.append('Check the older guide URL '+url[:-5])
        elif not ok:print('::notice::Optional extensionless path unavailable '+url[:-5])
        else:print('Article alias',code,url[:-5])
    if errors:raise SystemExit('\n'.join(errors))
    assert api('commits/main')['sha']==stamp,'Superseded release'
def submit():
    urls=changed(os.environ.get('BEFORE'),os.environ.get('SUBMIT_ALL')=='true')
    if not urls:print('No changed canonical pages to submit.');return
    keys=[p for p in Path().glob('*.txt') if re.fullmatch('[a-f0-9]{32}',p.stem)]
    assert len(keys)==1 and keys[0].read_text().strip()==keys[0].stem
    payload={'host':HOST,'urlList':urls,'key':keys[0].stem,'keyLocation':ROOT+'/'+keys[0].name}
    req=urllib.request.Request('https://api.indexnow.org/IndexNow',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json; charset=utf-8'})
    with urllib.request.urlopen(req,timeout=30) as r:
        print('IndexNow received',len(urls),'URLs, HTTP',r.status)
        assert r.status in (200,202)
if __name__=='__main__':
    if sys.argv[1]=='verify':
        wait_pages();verify()
    elif sys.argv[1]=='submit':submit()
    else:raise SystemExit('Choose verify or submit.')

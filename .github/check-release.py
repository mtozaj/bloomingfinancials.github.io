"""Read release metadata or check the static Pages branch against a clean build."""
from pathlib import Path
import json, os, re, sys
from datetime import date

def metadata():
    spec=json.loads(Path('.github/release.json').read_text())
    assert re.fullmatch('[0-9a-f]{40}',spec['revision'])
    stamp=date.fromisoformat(spec['date']).isoformat()
    with open(os.environ['GITHUB_OUTPUT'],'a',encoding='utf-8') as out:
        print('revision='+spec['revision'],file=out)
        print('date='+stamp,file=out)

def compare():
    dist=Path('_source/dist')
    expected={p.relative_to(dist) for p in dist.rglob('*') if p.is_file()}
    if not {Path('index.html'),Path('sitemap.xml'),Path('.nojekyll'),Path('CNAME')} <= expected:
        raise SystemExit('Missing production output')
    problems=[]
    for p in expected:
        if not p.is_file() or p.is_symlink() or p.read_bytes()!=(dist/p).read_bytes():
            problems.append(str(p))
    for p in Path().rglob('*.html'):
        if p.parts[0] in ('_source','.git'): continue
        if p not in expected: problems.append('Unexpected page '+str(p))
    if problems: raise SystemExit('Rebuild the Pages output. Differences in '+', '.join(sorted(problems)))
    print(len(expected),'published files match the tested production build')
if __name__=='__main__':
    {'metadata':metadata,'compare':compare}[sys.argv[1]]()

#!/usr/bin/env python3
"""Audit every authored route in an export or on an explicitly selected origin.
Usage: python3 scripts/audit-seo.py dist --output report.json
       python3 scripts/audit-seo.py https://ai-song-remixer.com --output report.json
"""
import argparse, json, re, subprocess
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(); self.tags=[];self.text=[];self.main=[];self.h1=[];self.title=[];self.schema=[];self.ids=set();self.stack=[];self.payload=[]
        self.feed(html)
    def handle_starttag(self,t,a):
        d=dict(a);self.tags.append((t,d));self.stack.append(t)
        if d.get('id'):self.ids.add(d['id'])
        if t=='script':self.payload=[];self.ld=d.get('type')=='application/ld+json'
        if t in ('meta','link','img','input','br','hr','source','wbr'):self.stack.pop()
    def handle_endtag(self,t):
        if t=='script' and getattr(self,'ld',False):self.schema.append(json.loads(''.join(self.payload)))
        if t in self.stack:self.stack=self.stack[:len(self.stack)-1-self.stack[::-1].index(t)]
    def handle_data(self,d):
        if 'script' in self.stack:self.payload.append(d)
        if 'h1' in self.stack:self.h1.append(d)
        if 'title' in self.stack:self.title.append(d)
        if not any(t in self.stack for t in ('script','style')):
            self.text.append(d)
            if 'main' in self.stack:self.main.append(d)
    def values(self,tag,key,value,attr):return [d.get(attr,'') for t,d in self.tags if t==tag and d.get(key)==value]

def normalized(t):return re.sub(r'\s+([.,;:!?])',r'\1',re.sub(r'\s+',' ',unescape(t))).strip()
def plain(t):return re.sub(r'\[([^\]]+)\]\([^)]+\)',r'\1',t)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('target');ap.add_argument('--output',required=True);args=ap.parse_args()
    config=json.loads(Path('lib/site-config.json').read_text());origin='https://ai-song-remixer.com';remote=args.target.startswith('https://');cache={};errors=[]
    def fetch(path):
        path=urlsplit(path).path or '/'
        if path in cache:return cache[path]
        if remote:
            p=subprocess.run(['curl','-4','-sS','--retry','2','--max-time','30','-w','\n%{http_code}',args.target.rstrip('/')+path],capture_output=True)
            data,_,status=p.stdout.rpartition(b'\n');result=(int(status or 0),data)
        else:
            relative=path.lstrip('/');root=Path(args.target);candidates=[root/(relative or 'index.html'),root/(relative+'.html'),root/relative/'index.html']
            file=next((f for f in candidates if f.is_file()),None);result=(200,file.read_bytes()) if file else (404,b'')
        cache[path]=result;return result
    def check(condition,message):
        if not condition:errors.append(message)
    rows=[];titles=[];descriptions=[]
    guides={item['slug']:item for item in json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',
      "import {guides} from './lib/creator-guides.ts';console.log(JSON.stringify(guides))"]))}
    for route in config['routes']:
        path=route['path'];content=guides.get(route['contentKey']) or json.loads(Path('content',route['contentKey']+'.json').read_text());status,raw=fetch(path);html=raw.decode();p=Page(html)
        title=''.join(p.title);desc=p.values('meta','name','description','content');robots=p.values('meta','name','robots','content');canonical=p.values('link','rel','canonical','href');image=p.values('meta','property','og:image','content')
        check(status==200,f'{path}: HTTP {status}');check(len([1 for t,d in p.tags if t=='h1'])==1,f'{path}: H1 count');check(len(desc)==1 and len(desc[0])>50,f'{path}: description');check(len(title)>10,f'{path}: title');check(canonical==[origin+path],f'{path}: canonical {canonical}')
        check(len(robots)==1 and (('noindex' not in robots[0])==bool(route['index'])),f'{path}: robots {robots}')
        check(p.values('meta','property','og:title','content')==[title],f'{path}: OG title');check(p.values('meta','property','og:description','content')==desc,f'{path}: OG description');check(p.values('meta','property','og:url','content')==canonical,f'{path}: OG URL');check(bool(image),f'{path}: OG image missing')
        check(p.values('meta','name','twitter:card','content')==['summary_large_image'],f'{path}: Twitter card')
        check(len(p.schema)==1,f'{path}: JSON-LD count');nodes=p.schema[0].get('@graph',[]) if p.schema else []
        check(not any(n.get('@type')=='Product' for n in nodes),f'{path}: inappropriate Product')
        for faq in [n for n in nodes if n.get('@type')=='FAQPage']:
            expected=content.get('faq',[]);actual=faq.get('mainEntity',[]);check(len(actual)==len(expected),f'{path}: FAQ count')
            for e,a in zip(expected,actual):
                check(a['name']==e['question'] and normalized(a['acceptedAnswer']['text'])==normalized(plain(e['answer'])),f'{path}: FAQ source mismatch')
                check(normalized(plain(e['answer'])) in normalized(' '.join(p.text)),f'{path}: FAQ answer absent from HTML')
        refs=set()
        for tag,d in p.tags:
            url=d.get('src') if tag in ('img','script','source') else d.get('href') if tag in ('a','link') else None
            if url and url.startswith('/') and not url.startswith('//'):
                u=urlsplit(url)
                if not u.path or u.path==path:
                    if u.fragment:check(u.fragment in p.ids,f'{path}: missing #{u.fragment}')
                elif not u.path.startswith('/api/'):refs.add(u.path)
        for u in refs:check(fetch(u)[0]==200,f'{path}: broken internal resource {u}')
        for url in image:check(url.startswith(origin+'/') and fetch(url)[0]==200,f'{path}: OG resource {url}')
        words=re.findall(r"\b[\w’'-]+\b",' '.join(p.main));keyword=route.get('primaryKeyword','AI Song Remixer')
        phrase=len(re.findall(r'\b'+re.escape(keyword)+r'\b',normalized(' '.join(p.main)),re.I))
        tool=route['contentKey'] in guides
        if tool or path=='/':
            check(keyword.lower() in title.lower() and keyword.lower() in desc[0].lower() and keyword.lower() in ' '.join(p.h1).lower(),path+': primary keyword missing')
            check(len(words)>=1500 and phrase*100>=1.5*len(words),path+': insufficient words or density')
            check({'WebApplication','WebPage','FAQPage'} <= {n.get('@type') for n in nodes},path+': required schema')
        if tool:
            check({'studio','examples','benefits','audience','how-it-works','plans','faq','related-tools','create'}<=p.ids,path+': missing guide section')
            check(len(content['faq'])>=6 and len(content['sections'][0]['items'])>=3,path+': incomplete guide')
        rows.append(dict(path=path,status=status,index=route['index'],title=title,description=desc,h1=''.join(p.h1),canonical=canonical,robots=robots,og=image,schemaTypes=[n.get('@type') for n in nodes],primaryKeyword=keyword,mainWords=len(words),primaryPhraseOccurrences=phrase,density=phrase*100/max(len(words),1)));titles.append(title);descriptions+=desc
    check(len(titles)==len(set(titles)),'Duplicate titles');check(len(descriptions)==len(set(descriptions)),'Duplicate descriptions')
    _,sitemap=fetch('/sitemap.xml');urls=re.findall(r'<loc>(.*?)</loc>',sitemap.decode());expected=[origin+r['path'] for r in config['routes'] if r['index']];check(set(urls)==set(expected),'Sitemap route mismatch')
    _,robots=fetch('/robots.txt');check((origin+'/sitemap.xml') in robots.decode(),'Robots sitemap missing')
    for path in ['/llms.txt','/llms-full.txt']:
        status,data=fetch(path);text=data.decode();check(status==200,f'{path}: status')
        for name in ['Nightcore','Slowed + Reverb','Punch','Warm','Clear']:check(name in text,f'{path}: missing {name}')
        for r in config['routes']:
            if r['index']:check(origin+r['path'] in text,f'{path}: missing {r["path"]}')
        check('Source: '+origin+'/account' not in text and '- [Account Details' not in text,f'{path}: private account content')
    for path in ['/favicon.svg','/apple-touch-icon.png','/brand/icon-192.png','/brand/icon-512.png','/site.webmanifest','/brand/share-card.png']:check(fetch(path)[0]==200,f'Missing brand resource {path}')
    output=dict(target=args.target,pages=rows,sitemap=urls,resourcesChecked=len(cache),errors=errors,passed=not errors)
    Path(args.output).write_text(json.dumps(output,indent=2)+'\n');print(json.dumps(dict(pages=len(rows),resources=len(cache),errors=errors),indent=2));raise SystemExit(bool(errors))
if __name__=='__main__':main()

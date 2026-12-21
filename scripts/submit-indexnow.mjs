import fs from 'node:fs';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
const config=JSON.parse(fs.readFileSync(new URL('../lib/indexnow-config.json',import.meta.url)));
const site=JSON.parse(fs.readFileSync(new URL('../lib/site-config.json',import.meta.url)));
const origin='https://'+config.host;
const paths=process.argv.slice(2).filter(v=>v!=='--execute');
if(!paths.length)throw Error('Specify changed public canonical paths, e.g. / /pricing /about. Default is dry-run.');
const allowed=new Set(site.routes.filter(r=>r.index).map(r=>r.path));
if(paths.some(p=>!allowed.has(p)))throw Error('Only authored indexable canonical paths can be submitted.');
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const get=url=>execFileSync('curl',['-sS','--retry','1','--max-time','25','-f',url],{encoding:'utf8'});
if(get(config.keyLocation).trim()!==config.key)throw Error('Live IndexNow key verification failed');
for(const p of paths){
 const html=get(origin+p);
 if(!html.includes(revision)||!/<meta name="robots" content="index, follow/.test(html)||!html.includes(`rel="canonical" href="${origin+p}"`))throw Error('Live version/index/canonical precheck failed: '+p);
}
const payload={...config,urlList:[...new Set(paths)].map(p=>origin+p)};
if(!process.argv.includes('--execute')){console.log(JSON.stringify({dryRun:true,revision,urls:payload.urlList,keyVerified:true}));process.exit(0);}
const directory=path.resolve('docs/qa/indexnow');fs.mkdirSync(directory,{recursive:true});
const receiptFile=path.join(directory,revision+'.json');
let previous;try{previous=JSON.parse(fs.readFileSync(receiptFile));}catch{}
if(previous?.received && payload.urlList.every(u=>previous.urls.includes(u))){console.log('Already received for this revision and URL set; skipped');process.exit(0);}
const result=spawnSync('curl',['-sS','--max-time','30','-w','\n%{http_code}','-H','Content-Type: application/json; charset=utf-8','--data-binary','@-','https://api.indexnow.org/indexnow'],{input:JSON.stringify(payload),encoding:'utf8'});
const status=Number(result.stdout?.trim().split('\n').at(-1))||0;
const receipt={revision,submittedAt:new Date().toISOString(),urls:payload.urlList,httpStatus:status,received:[200,202].includes(status),indexed:'unknown',transportExit:result.status};
fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
if(!receipt.received)process.exitCode=1;

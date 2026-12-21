import {execFileSync,spawnSync} from 'node:child_process';
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const result=spawnSync('npm',['run','build'],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_BUILD_ENV:'production',NEXT_PUBLIC_SITE_URL:'https://ai-song-remixer.com',NEXT_PUBLIC_SHIPSITE_VERSION_ID:revision}});
process.exit(result.status??1);

const mode=process.env.NEXT_PUBLIC_BUILD_ENV;
if(!['production','preview'].includes(mode)) {
 throw new Error('Set NEXT_PUBLIC_BUILD_ENV to production or preview before building. For the live site use npm run build:production. Refusing an ambiguous build that could publish noindex pages.');
}
if(mode==='production' && process.env.NEXT_PUBLIC_SITE_URL!=='https://ai-song-remixer.com')throw new Error('Production builds require the canonical AI Song Remixer origin.');

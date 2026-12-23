'use client';
import React from 'react';
import './featured-directories.css';

const directories = [{name:'TheSaaSDir', href:'https://thesaasdir.com/product/ai-song-remixer?ref=badge', image:'/badges/thesaasdir.svg', width:182, height:46}, {name:'TheMicroSaaSDir', href:'https://themicrosaasdir.com/product/ai-song-remixer?ref=badge', image:'/badges/themicrosaasdir.svg', width:182, height:46}, {name:'Twelve Tools', href:'https://twelve.tools', image:'/badges/twelve-tools.svg', width:148, height:40}, {name:'TinyShelf', title:'Featured on TinyShelf', href:'https://www.tinyshelf.co/?ref=ai-song-remixer.com', image:'https://www.tinyshelf.co/badge/tinyshelf-badge-dark-f4d1216a.svg', width:216, height:64}, {name:'Findly.tools', href:'https://findly.tools/ai-song-remixer?utm_source=ai-song-remixer&utm_medium=badge', image:'/badges/findly-tools.svg', width:175, height:55}];
export function FeaturedDirectories() {
 const group = (duplicate: boolean) => <div className="featured-directory-group" aria-hidden={duplicate || undefined}>{directories.map(item=><a key={item.href} href={item.href} title={item.title} target="_blank" rel="noopener" tabIndex={duplicate ? -1 : undefined}><img src={item.image} alt={`Featured on ${item.name}`} width={item.width} height={item.height} loading="lazy"/></a>)}</div>;
 return <section className="featured-directories" aria-label="Featured directories"><div className="featured-directory-divider"><strong>Featured on</strong></div><div className="featured-directory-row"><div className="featured-directory-viewport" role="region" aria-label="Directory links; scroll horizontally to explore" tabIndex={0}><div className="featured-directory-track">{group(false)}{group(true)}</div></div></div></section>;
}

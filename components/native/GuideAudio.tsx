'use client';

import {useEffect, useRef, useState} from 'react';
import type {RemixSettings} from '@/lib/remix-effects';
import type {Clip} from '@/lib/remix-clip';
import {createRemixSample, remixPlaybackEvent} from '@/lib/remix-sample';
import {encodeWav} from '@/lib/remix-wav';
import styles from './CreatorGuides.module.css';

type Example = {settings:RemixSettings; clip?:Clip};
function example(slug:string, index:number):Example {
  const base = {direction:'punch', tempo:100, volume:100, strength:0} as const;
  switch (slug) {
    case 'nightcore-maker':
      return {settings:{...base, style:'nightcore', direction:'clear', tempo:[112,127,140][index],strength:48}};
    case 'slowed-reverb':
      return {settings:{...base, style:'slowed-reverb', direction:'warm', tempo:[90,82,82][index], strength:36, reverb:[0,25,62][index]}};
    case 'sped-up-song-maker':
      return {settings:{...base, tempo:[105,115,125][index], keepPitch:true}};
    case 'audio-speed-changer':
      return {settings:{...base, tempo:[75,100,125][index], keepPitch:true}};
    case 'bass-booster':
      return {settings:{...base, bass:[-3,3,6][index], volume:80}};
    case 'song-clip-maker':
      return {settings:{...base}, clip:[
        {start:0,end:4,fadeIn:0,fadeOut:0},
        {start:0,end:4,fadeIn:0,fadeOut:.6},
        {start:4,end:12,fadeIn:.4,fadeOut:1},
      ][index]};
    default: throw new Error('Unknown listening example');
  }
}

// Render the site's existing demo only on demand. Keep it separate from the user's working file.
export function GuideAudio({slug,items}:{slug:string; items:{title:string;body:string}[]}) {
  const audio=useRef<HTMLAudioElement>(null);
  const generation=useRef(0);
  const [active,setActive]=useState<number>();
  const [pending,setPending]=useState<number>();
  const [message,setMessage]=useState('');
  useEffect(()=>{
    const player=audio.current;
    const cache=new Map<number,string>();
    urls.current=cache;
    function yieldTo(event:Event){
      if(event.target!==player){generation.current++;player?.pause();setPending(undefined);}
    }
    document.addEventListener(remixPlaybackEvent,yieldTo);
    return ()=>{
      generation.current++;
      document.removeEventListener(remixPlaybackEvent,yieldTo);
      player?.pause();
      for(const url of cache.values()) URL.revokeObjectURL(url);
    };
  },[slug]);
  const urls=useRef(new Map<number,string>());
  async function play(index:number) {
    const player=audio.current;
    if(!player)return;
    const request=++generation.current;
    setMessage('');
    setPending(undefined);
    if(active===index&&!player.paused){player.pause();return;}
    player.pause();
    player.dispatchEvent(new Event(remixPlaybackEvent,{bubbles:true}));
    setPending(index);
    try{
      let url=urls.current.get(index);
      if(!url){
        const sample=createRemixSample();
        let blob:Blob=sample;
        if(index!==-1){
          const {decodeSong,renderSong,channelData}=await import('@/lib/remix-engine');
          if(generation.current!==request)return;
          const source=await decodeSong(await sample.arrayBuffer());
          const {settings,clip}=example(slug,index);
          const output=await renderSong(source,settings,()=>{},clip);
          blob=new Blob([encodeWav(channelData(output))],{type:'audio/wav'});
        }
        if(generation.current!==request)return;
        url=URL.createObjectURL(blob);
        urls.current.set(index,url);
      }
      if(player.src!==url)player.src=url;
      await player.play();
    }catch(error){
      if(generation.current===request)setMessage(error instanceof DOMException && error.name==='NotAllowedError'
        ? 'Use the audio controls to start playback.' : 'Could not play this example. Try again.');
    }finally{
      if(generation.current===request)setPending(undefined);
    }
  }
  function button(index:number,label:string) {
    return <button type="button" aria-pressed={active===index} disabled={pending===index}
      aria-controls="guide-audio" onClick={()=>void play(index)}>
      {pending===index?'Preparing…':active===index?'Pause '+label:'Play '+label}
    </button>;
  }
  return <div className={styles.demo}>
    <div className={styles.player}>
      {button(-1,'original')}
      <audio ref={audio} controls id="guide-audio" preload="none" aria-label="Late Train example"
        onPlay={e=>{
          if(e.currentTarget.paused)return;
          e.currentTarget.dispatchEvent(new Event(remixPlaybackEvent,{bubbles:true}));
          const url=e.currentTarget.src;
          setActive([...urls.current].find(([,src])=>src===url)?.[0]);
        }} onPause={()=>setActive(undefined)} onEnded={()=>setActive(undefined)}/>
      <p role="status">{message || 'Late Train · 122 BPM · Your open track stays in place.'}</p>
    </div>
    <div className={styles.examples}>
      {items.map(({title,body},i)=><article key={title}>
        <h3>{title}</h3><p>{body}</p>{button(i,title)}
      </article>)}
    </div>
  </div>;
}

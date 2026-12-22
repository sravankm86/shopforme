/** A photo is safe to show only after the entire file has loaded and decoded. */
export type ImageLoadResult = 'ready' | 'failed';
type DecodableImage = Pick<HTMLImageElement,'complete'|'naturalWidth'|'decode'|'addEventListener'|'removeEventListener'>;
export const IMAGE_STALL_MS = 10_000;
export const IMAGE_RETRIES = 1;

export function watchDecodedImage(image: DecodableImage, finish: (result:ImageLoadResult)=>void, timeoutMs: number|null = IMAGE_STALL_MS) {
 let settled=false, decoding=false;
 let timer: ReturnType<typeof setTimeout>|undefined;
 const cleanup=()=>{if(timer!==undefined)clearTimeout(timer);image.removeEventListener('load',loaded);image.removeEventListener('error',failed)};
 const settle=(result:ImageLoadResult)=>{if(settled)return;settled=true;cleanup();finish(result)};
 const failed=()=>settle('failed');
 const loaded=()=>{
  if(settled||decoding)return;
  if(!image.complete||!image.naturalWidth){failed();return}
  decoding=true;
  try{Promise.resolve(typeof image.decode==='function'?image.decode():undefined).then(()=>settle('ready'),failed)}catch{failed()}
 };
 image.addEventListener('load',loaded);
 image.addEventListener('error',failed);
 if(timeoutMs!==null)timer=setTimeout(failed,timeoutMs);
 if(image.complete){if(image.naturalWidth)loaded();else failed()}
 return ()=>{settled=true;cleanup()};
}

/** Only our own media endpoint accepts cache-busting. Never modify signed image URLs. */
export function retryImageUrl(src:string,attempt:number,nonce:string):string{
 return attempt&&src.startsWith('/api/media/')?src+(src.includes('?')?'&':'?')+'retry='+encodeURIComponent(nonce):src;
}
export type SlidePriority='active'|'neighbor'|'distant';
export function slidePriority(index:number,active:number,preload:boolean):SlidePriority{
 return index===active?'active':preload&&Math.abs(index-active)===1?'neighbor':'distant';
}

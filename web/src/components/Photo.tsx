'use client';
import {createContext,useContext,useEffect,useRef,useState,type CSSProperties} from 'react';
import {Icon} from './StylistIcons';
import {mediaUrl} from './format';
import {IMAGE_RETRIES,IMAGE_STALL_MS,retryImageUrl,watchDecodedImage,type ImageLoadResult,type SlidePriority} from './image-loading';

export const PhotoPriorityContext=createContext<{priority:SlidePriority;onReady?:()=>void}>({priority:'active'});

type State='loading'|ImageLoadResult;
type ImageProps={src:string;alt?:string;lazy?:boolean;priority?:'high'|'low'|'auto';className?:string;style?:CSSProperties;onState?:(s:State)=>void;quiet?:boolean};

function MissingPhoto({alt,missing=false}:{alt?:string;missing?:boolean}){
 return <span className="photo-empty failed" role="img" aria-label={alt||(missing?'No photo yet':'Photo did not load')}><Icon name={missing?'camera':'image'} size={24}/><small>{missing?'No photo yet':"Photo didn't load"}</small></span>;
}

/** Keep the actual img in its original layout, but make it invisible until decoded.
 * A retry re-mounts the image and bypasses a stale redirect on our own API. */
function DecodedImage({src,alt='',lazy=false,priority='auto',className='',style,onState,quiet=false}:ImageProps){
 const [state,setState]=useState<State>('loading');
 const [attempt,setAttempt]=useState(0);
 const [nonce,setNonce]=useState('');
 const image=useRef<HTMLImageElement>(null);
 const callback=useRef(onState);callback.current=onState;
 useEffect(()=>{callback.current?.(state)},[state]);
 useEffect(()=>{
  const el=image.current;if(!el)return;
  // Native lazy photos can wait offscreen indefinitely. Start their stall timer
  // when they become visible, while still listening for cached/early loads.
  let finished=false;
  let observer:IntersectionObserver|undefined;
  const finish=(result:ImageLoadResult)=>{
   finished=true;observer?.disconnect();
   if(result==='failed'&&attempt<IMAGE_RETRIES){setNonce(String(Date.now()));setAttempt(a=>a+1);return}
   setState(result);
  };
  let stop=watchDecodedImage(el,finish,lazy?null:IMAGE_STALL_MS);
  if(lazy&&!finished&&typeof IntersectionObserver!=='undefined'){
   observer=new IntersectionObserver(entries=>{
    if(finished||!entries.some(e=>e.isIntersecting))return;
    observer?.disconnect();stop();stop=watchDecodedImage(el,finish,IMAGE_STALL_MS);
   });
   observer.observe(el);
  }
  return ()=>{observer?.disconnect();stop()};
 },[src,attempt,lazy]);
 if(state==='failed'&&!quiet)return <MissingPhoto alt={alt}/>;
 return <img key={attempt} ref={image} src={retryImageUrl(src,attempt,nonce)} alt={alt} loading={lazy?'lazy':'eager'} fetchPriority={priority} decoding="async" draggable={false} className={(className+' '+(state==='ready'?'photo-ready':'photo-undecoded')).trim()} style={style} aria-hidden={state!=='ready'}/>;
}

/** Also used for signed grading candidates: never expose partially decoded pixels. */
export function SafeImage(props:ImageProps){
 const {priority}=useContext(PhotoPriorityContext);
 return <DecodedImage key={props.src} {...props} lazy={props.lazy??priority==='distant'} priority={props.priority??(priority==='active'?'auto':'low')}/>;
}

function ProgressivePhoto({id,alt,priority,onReady}:{id:string;alt:string;priority:SlidePriority;onReady?:()=>void}){
 const [preview,setPreview]=useState<State>('loading'),[full,setFull]=useState<State>('loading');
 const loadFull=priority!=='distant'||full==='ready';
 useEffect(()=>{if(priority==='active'&&(full==='ready'||full==='failed'))onReady?.()},[priority,full,onReady]);
 const failed=preview==='failed'&&(!loadFull||full==='failed');
 return <span className="photo-stage" data-ready={full==='ready'&&loadFull} role="img" aria-label={alt||'Photo'} aria-busy={!failed&&preview!=='ready'&&full!=='ready'}>
  <SafeImage src={mediaUrl(id,400)} alt="" className="photo-preview" priority={priority==='active'?'high':'low'} lazy={priority==='distant'} onState={setPreview} quiet/>
  {loadFull&&<SafeImage src={mediaUrl(id)} alt="" className="photo-full" priority={priority==='active'?'high':'low'} onState={setFull} quiet/>}
  {failed&&<MissingPhoto alt={alt}/>}
 </span>;
}

/** Preview sizes are used by grids and strips. Viewer photos upgrade to originals atomically. */
export function Photo({id,alt='',lazy=false,w,progressive=false}:{id?:string|null;alt?:string;lazy?:boolean;w?:400|800;progressive?:boolean}){
 const context=useContext(PhotoPriorityContext);
 if(!id)return <MissingPhoto alt={alt} missing/>;
 // Viewer supplies progressive on full-sized slides. Other small images keep their existing layout.
 if(progressive)return <ProgressivePhoto key={id} id={id} alt={alt} priority={context.priority} onReady={context.onReady}/>;
 return <SafeImage src={mediaUrl(id,w)} alt={alt} lazy={lazy||context.priority==='distant'} priority={context.priority==='neighbor'?'low':'auto'}/>;
}

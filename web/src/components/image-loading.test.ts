import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchDecodedImage,retryImageUrl,slidePriority} from './image-loading.ts';

class FakeImage extends EventTarget {
 complete=false;
 naturalWidth=0;
 decode:()=>Promise<void>=()=>Promise.resolve();
 loaded(){this.complete=true;this.naturalWidth=768;this.dispatchEvent(new Event('load'))}
}
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));

test('partial bytes and even load event do not reveal an image until decode completes',async()=>{
 const img=new FakeImage();
 let decode!:()=>void;
 img.decode=()=>new Promise<void>(resolve=>{decode=resolve});
 const events:string[]=[];
 const stop=watchDecodedImage(img,s=>events.push(s),1000);
 img.naturalWidth=768;
 await tick();assert.equal(events.length,0);
 img.loaded();await tick();assert.equal(events.length,0);
 decode();await tick();assert.deepEqual(events,['ready']);stop();
});

test('cached image is decoded before rendering, and stale callbacks are ignored',async()=>{
 const img=new FakeImage();img.loaded();
 let decode!:()=>void;img.decode=()=>new Promise<void>(r=>{decode=r});
 const events:string[]=[];const stop=watchDecodedImage(img,s=>events.push(s),1000);
 stop();decode();await tick();assert.equal(events.length,0);
 const cached=new FakeImage();cached.loaded();
 watchDecodedImage(cached,s=>events.push(s),1000);
 await tick();assert.deepEqual(events,['ready']);
});

test('stalled or broken images fail once, including a decode error',async()=>{
 const img=new FakeImage();const events:string[]=[];
 await new Promise<void>(resolve=>watchDecodedImage(img,r=>{events.push(r);resolve()},5));
 img.loaded();await tick();assert.deepEqual(events,['failed']);
 const broken=new FakeImage();broken.decode=()=>Promise.reject(new Error('bad data'));
 watchDecodedImage(broken,s=>events.push(s),1000);broken.loaded();await tick();
 assert.deepEqual(events,['failed','failed']);
});

test('lazy offscreen requests do not time out until observed; errors still settle',async()=>{
 const img=new FakeImage();const events:string[]=[];
 const stop=watchDecodedImage(img,s=>events.push(s),null);
 await tick();assert.equal(events.length,0);img.dispatchEvent(new Event('error'));
 assert.deepEqual(events,['failed']);stop();
});

test('retries bypass app media redirects without corrupting signed URLs',()=>{
 assert.equal(retryImageUrl('/api/media/a?w=400',0,'x'),'/api/media/a?w=400');
 assert.equal(retryImageUrl('/api/media/a?w=400',1,'x'),'/api/media/a?w=400&retry=x');
 assert.equal(retryImageUrl('/api/media/a',1,'x'),'/api/media/a?retry=x');
 assert.equal(retryImageUrl('https://private.example/img?signature=abc',1,'x'),'https://private.example/img?signature=abc');
});

test('only selected slide is initially high priority and only adjacent slides prefetch',()=>{
 assert.deepEqual([0,1,2,3,4].map(i=>slidePriority(i,2,false)),['distant','distant','active','distant','distant']);
 assert.deepEqual([0,1,2,3,4].map(i=>slidePriority(i,2,true)),['distant','neighbor','active','neighbor','distant']);
});

import * as T from 'three';
import {findMarker,markerProjection} from './MarkerVision.mjs';
// Только камера и локальные пиксели. Поток не сохраняется и не отправляется.
export class MarkerCamera {
 constructor(renderer,arena,camera,video,canvas,events){Object.assign(this,{renderer,arena,camera,video,canvas,events});this.active=false;this.stream=null;this.seq=0;this.last=-10;this.lock=false;this.seen=0;this.image=document.createElement('canvas');this.ctx=this.image.getContext('2d',{willReadFrequently:true});this.lastVideo=-1;this.pose=null;}
 async begin(){if(this.active)return;this.active=true;const id=++this.seq;this.last=-10;this.lock=false;this.seen=0;this.pose=null;this.lastVideo=-1;this.events.start();try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Камера доступна только через HTTPS или localhost.');
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480},frameRate:{ideal:24}},audio:false});
  if(!this.active||id!==this.seq){stream.getTracks().forEach(x=>x.stop());return;}
  this.stream=stream;this.video.srcObject=stream;this.video.hidden=false;await this.video.play();
  if(!this.active||id!==this.seq)return;
  for(const track of stream.getVideoTracks())track.addEventListener('ended',()=>{if(id===this.seq&&this.active){this.events.error('Видеопоток завершён. Открой режим AR ещё раз.');this.end();}},{once:true});
 }catch(e){if(id===this.seq&&this.active){this.events.error(e.name==='NotAllowedError'?'Нет разрешения на камеру в Chrome. Разреши камеру в настройках сайта localhost и повтори.':e.name==='NotFoundError'?'Не найдена камера.':e.message||'Не удалось открыть камеру.');this.end();}}}
 resize(W,H){let w=W,h=H;const X=this.video.videoWidth,Y=this.video.videoHeight;if(X&&Y){const s=Math.min(W/X,H/Y);w=Math.max(2,Math.round(X*s));h=Math.max(2,Math.round(Y*s));}
 for(const el of [this.video,this.canvas]){el.style.width=w+'px';el.style.height=h+'px';}
 if(this.w!==w||this.h!==h){this.renderer.setSize(w,h,false);this.w=w;this.h=h;}
 }
 update(t,W,H){if(!this.active)return;this.resize(W,H);const cam=this.camera,root=this.arena.root;
 if(this.video.readyState<2||!this.video.videoWidth){this.missing();return;}
 // Обрабатываем реальные кадры с ограничением частоты и размера, без тяжёлого WASM.
 if(t-this.last<.065||this.video.currentTime===this.lastVideo){if(t-this.last>.38)this.missing();return;}
 this.last=t;this.lastVideo=this.video.currentTime;
 const X=this.video.videoWidth,Y=this.video.videoHeight,s=Math.min(1,520/Math.max(X,Y)),w=Math.round(X*s),h=Math.round(Y*s);
 if(this.image.width!==w||this.image.height!==h){this.image.width=w;this.image.height=h;}
 this.ctx.drawImage(this.video,0,0,w,h);const got=findMarker(this.ctx.getImageData(0,0,w,h).data,w,h);
 if(!got){this.missing();return;}
 // Две последовательные находки уменьшают дрожание при случайных краях.
 const corners=got.corners;let pose=markerProjection(corners,w,h,this.arena.size);if(!pose){this.missing();return;}
 if(this.pose&&this.lock&&this.pose.width===w&&this.pose.height===h){const prior=this.corners;const motion=Math.max(...corners.map((p,i)=>Math.hypot(p[0]-prior[i][0],p[1]-prior[i][1])));if(motion<25){
 const sm=corners.map((p,i)=>[prior[i][0]*.30+p[0]*.70,prior[i][1]*.30+p[1]*.70]);pose=markerProjection(sm,w,h,this.arena.size)||pose;this.corners=sm;}else this.corners=corners;
 }else this.corners=corners;
 this.pose=pose;this.seen++;if(this.seen<2)return;
 const near=.015,far=8,f=pose.focal;cam.position.set(0,0,0);cam.quaternion.identity();cam.updateMatrixWorld(true);
 cam.projectionMatrix.makePerspective(-pose.cx*near/f,(w-pose.cx)*near/f,pose.cy*near/f,-(h-pose.cy)*near/f,near,far);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
 root.matrix.set(...pose.matrix);root.matrixWorldNeedsUpdate=true;root.visible=true;
 this.canvas.dataset.markerCorners=JSON.stringify(this.corners);this.canvas.dataset.markerPose=JSON.stringify(root.matrix.elements);this.canvas.dataset.markerProjection=JSON.stringify(cam.projectionMatrix.elements);this.canvas.dataset.markerFrame=w+'x'+h;
 if(!this.lock){this.lock=true;this.events.tracking(true);}
 }
 missing(){this.seen=0;this.pose=null;this.arena.root.visible=false;delete this.canvas.dataset.markerCorners;delete this.canvas.dataset.markerPose;delete this.canvas.dataset.markerProjection;if(this.lock){this.lock=false;this.events.tracking(false);}}
 end(){this.active=false;++this.seq;this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.video.pause();this.video.srcObject=null;this.video.hidden=true;for(const x of[this.video,this.canvas]){x.style.width='';x.style.height='';}this.w=this.h=null;this.missing();delete this.canvas.dataset.markerFrame;this.events.end();}
 suspend(){if(this.active)this.missing();}
}

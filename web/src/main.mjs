import * as T from 'three';
import './style.css';
import {MarkerCamera} from './marker/MarkerCamera.mjs';
import {StackRules,CFG} from './rules.mjs';
const $=id=>document.getElementById(id),cv=$('canvas'),world=$('world');
const ren=new T.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'});
ren.outputColorSpace=T.SRGBColorSpace;ren.setClearColor(0,0);ren.setPixelRatio(Math.min(1.5,devicePixelRatio));
const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.015,8);
const root=new T.Group();root.matrixAutoUpdate=false;scene.add(root);const model=new T.Group();root.add(model);const arena={root,size:.24};
scene.add(new T.HemisphereLight(0xddf3ff,0x44455b,2.1));const sun=new T.DirectionalLight(0xfff1de,2.8);sun.position.set(1,2,2);scene.add(sun);
const fill=new T.DirectionalLight(0x9ecfff,1);fill.position.set(-1,1,-1);scene.add(fill);
const unit=.115,H=CFG.height,geometry=new T.BoxGeometry(1,1,1);
const palette=['#82dac5','#8fd7e5','#a6bdf6','#c7b1ee','#e1b5db','#f2c4ac'];
function box(b,y,color){const m=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.7,metalness:.04}));m.scale.set(b.w,H,b.d);m.position.set(b.x,y,b.z);model.add(m);return m;}
function setBox(m,b,y){m.scale.set(b.w,H,b.d);m.position.set(b.x,y,b.z);}
let best=0;try{best=Number(localStorage.getItem('stack-ar-best'))||0}catch{}
const game=new StackRules();let mode='menu',tracked=false,paused=false,prev=0,active,fall=[],flash=0,drawn=0;
function clear(){for(const o of [...model.children]){model.remove(o);o.material?.dispose()}fall=[];drawn=0}
function color(n){return palette[n%palette.length]}
function reset(){clear();game.reset();paused=false;flash=0;box({x:0,z:0,w:1.2,d:1.2},-.16,'#304b64').scale.y=.14;box(game.top,H/2,color(0));active=box(game.moving,1.5*H,color(1));drawn=1;prev=0;paint()}
function rebuildActive(){active=box(game.moving,(game.score+1.5)*H,color(game.score+1))}
function put(){if(mode==='menu'||paused||mode==='ar'&&!tracked||game.state!=='playing')return;const r=game.place();if(!r)return;const y=(drawn+.5)*H;
 if(r.lost){fall.push({m:active,age:0});active=null}
 else{setBox(active,r.keep,y);drawn++;if(r.cut)fall.push({m:box(r.cut,y,color(game.score)),age:0});if(r.goal)active=null;else rebuildActive();flash=performance.now()+800;}
 if(game.score>best){best=game.score;try{localStorage.setItem('stack-ar-best',best)}catch{}}paint();}
function paint(){cv.dataset.mode=mode;cv.dataset.state=game.state;cv.dataset.score=game.score;cv.dataset.axis=game.axis;cv.dataset.offset=game.offset.toFixed(5);$('time').textContent=String(Math.ceil(120-game.time));$('score').textContent=String(game.score).padStart(2,'0');$('best').textContent=String(best).padStart(2,'0');$('panel').hidden=mode!=='menu';$('controls').hidden=mode==='menu';const wait=mode==='ar'&&!tracked;
 $('place').disabled=wait||paused||game.state!=='playing';$('pause').disabled=wait||game.state!=='playing';$('pause').textContent=paused?'Продолжить':'Пауза';
 $('notice').textContent=wait?'Наведи камеру на метку':game.state==='lost'?'Промах · '+game.score+' блоков':game.state==='won'?'Победа · 30 блоков!':game.state==='timeout'?'Время истекло · '+game.score+' блоков':paused?'Пауза':performance.now()<flash?(game.last?.goal?'30 блоков! Победа':game.last?.perfect?'Идеально!':'Отлично'):'';
 $('hint').textContent=game.state!=='playing'?'Нажми «Сначала», чтобы повторить':'Цель: 30 за 120 с · Пробел или тап';}
function size(){if(mode==='ar'){marker.resize(world.clientWidth,world.clientHeight);return}const w=world.clientWidth,h=world.clientHeight;const v=ren.getSize(new T.Vector2());if(v.x!==w||v.y!==h)ren.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();const target=game.score*H*unit*.44;let r=Math.max(.65,(game.score+4)*H*unit*1.6)/(Math.min(1,camera.aspect)*.75+.25);camera.position.set(r*.72,target+r*.62,r*.92);camera.lookAt(0,target+.03,0);camera.updateMatrixWorld(true);}
function menu(){mode='menu';tracked=false;root.matrix.identity();root.matrixWorldNeedsUpdate=true;root.visible=true;reset();size()}
const marker=new MarkerCamera(ren,arena,camera,$('video'),cv,{start(){mode='ar';tracked=false;root.visible=false;reset();},tracking(v){tracked=v;prev=0;paint()},end:menu,error(m){$('status').textContent=m;}});
$('preview').onclick=()=>{mode='preview';root.matrix.identity();root.matrixWorldNeedsUpdate=true;root.visible=true;reset();size()};$('ar').onclick=()=>marker.begin();$('place').onclick=put;$('restart').onclick=reset;$('pause').onclick=()=>{paused=!paused;prev=0;paint()};$('exit').onclick=()=>mode==='ar'?marker.end():menu();
cv.addEventListener('pointerup',put);document.addEventListener('keydown',e=>{if(e.repeat)return;if(e.code==='Space'){e.preventDefault();put()}else if(e.code==='Escape'&&mode!=='menu')$('pause').click();else if(e.code==='KeyR'&&mode!=='menu')reset()});
document.addEventListener('visibilitychange',()=>{prev=0;if(document.hidden){paused=true;if(mode==='ar')marker.suspend();}});
function frame(tm){const t=tm/1000;let dt=prev?Math.min(.1,Math.max(0,t-prev)):0;prev=t;if(mode==='ar')marker.update(t,world.clientWidth,world.clientHeight);else size();
 const live=mode!=='menu'&&!paused&&!document.hidden&&(mode!=='ar'||tracked);if(live){game.tick(dt);if(active&&game.state==='playing')setBox(active,game.moving,(game.score+1.5)*H);for(const f of fall){f.age+=dt;f.m.position.y-=8*f.age*dt;f.m.rotation.z+=dt*2;f.m.rotation.x+=dt*1.4;}for(const f of fall.filter(x=>x.age>1.3)){model.remove(f.m);f.m.material.dispose()}fall=fall.filter(x=>x.age<=1.3);}
 const scale=mode==='ar'?unit*Math.min(1,3.8/Math.max(3.8,(game.score+2)*H)):unit;model.scale.setScalar(scale);paint();ren.render(scene,camera);}
menu();ren.setAnimationLoop(frame);

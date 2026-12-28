export const CFG={size:1,height:.20,range:1.2,minSpeed:.65,maxSpeed:1.65,perfect:.035,minOverlap:.025,goal:30};
export class StackRules{
 constructor(){this.reset()}
 reset(){this.layers=[{x:0,z:0,w:1,d:1}];this.score=0;this.phase=0;this.axis='x';this.state='playing';this.time=0;this.offset=-CFG.range;this.perfects=0;this.last=null;}
 get speed(){return Math.min(CFG.maxSpeed,CFG.minSpeed+.035*this.score)}
 get top(){return this.layers.at(-1)}
 get moving(){let b={...this.top};b[this.axis]+=this.offset;return b}
 tick(dt){if(this.state!=='playing')return;this.time+=dt;if(this.time>=120){this.time=120;this.state='timeout';return;}this.phase=(this.phase+Math.max(0,dt)*this.speed)%(4*CFG.range);this.offset=this.phase<=2*CFG.range?-CFG.range+this.phase:3*CFG.range-this.phase;}
 place(){if(this.state!=='playing')return null;const p=this.top,b=this.moving,axis=this.axis,dim=axis==='x'?'w':'d';const delta=b[axis]-p[axis],perfect=Math.abs(delta)<=CFG.perfect;
 if(perfect)b[axis]=p[axis];const lo=Math.max(p[axis]-p[dim]/2,b[axis]-b[dim]/2),hi=Math.min(p[axis]+p[dim]/2,b[axis]+b[dim]/2);
 if(hi-lo<=CFG.minOverlap){this.state='lost';return this.last={lost:true,cut:b}}
 const keep={...b,[axis]:(lo+hi)/2,[dim]:hi-lo};let cut=null;if(!perfect){const len=b[dim]-keep[dim];const outer=b[axis]+Math.sign(delta)*b[dim]/2;cut={...b,[dim]:len,[axis]:outer-Math.sign(delta)*len/2};}
 this.layers.push(keep);this.score++;if(this.score===CFG.goal)this.state='won';if(perfect)this.perfects++;this.axis=axis==='x'?'z':'x';this.phase=this.score%2?2*CFG.range:0;this.offset=this.phase-CFG.range;
 return this.last={lost:false,perfect,cut,keep,goal:this.score===CFG.goal};}
}
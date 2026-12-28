// Оригинальная восьмиклеточная оптическая метка: чёрная рамка, асимметричный код.
// 1 = чёрный, 0 = белый. Четыре угла восстанавливают перспективу; камера/ARCore не требуются.
export const PATTERN=['11111111','10001101','11010111','10010001','11100101','10111001','10011011','11111111'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const turn=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
const area=p=>Math.abs(p.reduce((a,v,i)=>a+v[0]*p[(i+1)%p.length][1]-p[(i+1)%p.length][0]*v[1],0))*.5;
function hull(points){points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const lo=[],hi=[];for(const p of points){while(lo.length>1&&turn(lo.at(-2),lo.at(-1),p)<=0)lo.pop();lo.push(p);}
 for(let k=points.length-1;k>=0;k--){const p=points[k];while(hi.length>1&&turn(hi.at(-2),hi.at(-1),p)<=0)hi.pop();hi.push(p);}lo.pop();hi.pop();return lo.concat(hi);}
export function homography(src,dst){const a=[];for(let i=0;i<4;i++){const [x,y]=src[i],[u,v]=dst[i];a.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]);}
 for(let i=0;i<8;i++){let p=i;for(let j=i+1;j<8;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;if(Math.abs(a[p][i])<1e-8)return null;[a[p],a[i]]=[a[i],a[p]];const q=a[i][i];for(let k=i;k<9;k++)a[i][k]/=q;for(let j=0;j<8;j++)if(j!==i){const k=a[j][i];for(let b=i;b<9;b++)a[j][b]-=k*a[i][b];}}
 return [...a.map(row=>row[8]),1];}
export function project(H,x,y){const z=H[6]*x+H[7]*y+1;return [(H[0]*x+H[1]*y+H[2])/z,(H[3]*x+H[4]*y+H[5])/z];}
const unit=[[0,0],[1,0],[1,1],[0,1]];
function quad(points){const h=hull(points);if(h.length<4)return null;const full=area(h);while(h.length>4){let i=0,s=Infinity;for(let j=0;j<h.length;j++){const v=Math.abs(turn(h[(j+h.length-1)%h.length],h[j],h[(j+1)%h.length]));if(v<s){s=v;i=j;}}h.splice(i,1);}
 if(area(h)<full*.80)return null;const sides=h.map((p,i)=>Math.hypot(p[0]-h[(i+1)%4][0],p[1]-h[(i+1)%4][1]));if(Math.min(...sides)<15||Math.min(...sides)<Math.max(...sides)*.22)return null;
 // Уточнение каждой грани по точкам границы, затем пересечение соседних прямых.
 const lines=h.map((p,i)=>{const q=h[(i+1)%4],vx=q[0]-p[0],vy=q[1]-p[1],len=Math.hypot(vx,vy),nx=-vy/len,ny=vx/len;let sx=0,sy=0,xx=0,yy=0,xy=0,c=0;for(const r of points){const t=((r[0]-p[0])*vx+(r[1]-p[1])*vy)/(len*len),d=Math.abs((r[0]-p[0])*nx+(r[1]-p[1])*ny);if(t<.10||t>.90||d>Math.max(1.7,len*.018))continue;sx+=r[0];sy+=r[1];xx+=r[0]*r[0];yy+=r[1]*r[1];xy+=r[0]*r[1];c++;}
 if(c<8)return [nx,ny,-nx*p[0]-ny*p[1]];sx/=c;sy/=c;const theta=.5*Math.atan2(2*(xy/c-sx*sy),xx/c-sx*sx-(yy/c-sy*sy));const a=-Math.sin(theta),b=Math.cos(theta);return [a,b,-a*sx-b*sy];});
 const refined=lines.map((l,i)=>{const m=lines[(i+3)%4],d=l[0]*m[1]-m[0]*l[1];return Math.abs(d)<.12?h[i]:[(l[1]*m[2]-m[1]*l[2])/d,(m[0]*l[2]-l[0]*m[2])/d];});
 return refined.every((p,i)=>Math.hypot(p[0]-h[i][0],p[1]-h[i][1])<10)?refined:h;
}
const luminance=(d,k)=>(d[k*4]*77+d[k*4+1]*150+d[k*4+2]*29)>>8;
function otsu(g,n){const hist=new Int32Array(256);let sum=0;for(let i=0;i<n;i++){hist[g[i]]++;sum+=g[i];}let c=0,s=0,best=-1,threshold=100;for(let i=0;i<256;i++){c+=hist[i];s+=i*hist[i];if(c===0)continue;if(c===n)break;const a=s/c,b=(sum-s)/(n-c),score=c*(n-c)*(a-b)*(a-b);if(score>best){best=score;threshold=i;}}return clamp(threshold+12,55,195);}
function decode(gray,w,h,points){const H=homography(unit,points);if(!H)return null;let black=[],white=[];
 function sample(x,y){const [u,v]=project(H,x,y);if(u<1||v<1||u>w-2||v>h-2)return null;const xi=Math.round(u),yi=Math.round(v);return(gray[xi+yi*w]+gray[xi-1+yi*w]+gray[xi+1+yi*w]+gray[xi+(yi-1)*w]+gray[xi+(yi+1)*w])/5;}
 const samples=[];for(let z=0;z<8;z++)for(let x=0;x<8;x++){const q=[];for(const a of [-.18,.18])for(const b of [-.18,.18]){const v=sample((x+.5+a)/8,(z+.5+b)/8);if(v===null)return null;q.push(v);}
 samples.push(q.reduce((a,b)=>a+b)/q.length);if(!z||!x||x===7||z===7)black.push(samples.at(-1));}
 // Поле белой бумаги за внешними краями: проверяем минимум три стороны.
 const side=[];for(let k=0;k<4;k++){const a=[];for(let x=1;x<7;x++){const u=(x+.5)/8,p=[ [u,-.065],[1.065,u],[u,1.065],[-.065,u] ][k];const y=sample(...p);if(y!==null)a.push(y);}if(a.length>=5)side.push(a.reduce((a,b)=>a+b)/a.length);}
 if(side.length<3)return null;const lo=black.reduce((a,b)=>a+b)/black.length,sorted=[...samples].sort((a,b)=>a-b),hi=sorted.slice(-14).reduce((a,b)=>a+b)/14;
 if(hi-lo<48||side.filter(x=>x-lo>38).length<3)return null;const mid=lo+(hi-lo)*.49;
 if(black.filter(v=>v>mid).length>2)return null;
 let best=99,second=99,rot=0;for(let k=0;k<4;k++){let errs=0;for(let y=1;y<7;y++)for(let x=1;x<7;x++){const [u,v]=[[x,y],[7-y,x],[7-x,7-y],[y,7-x]][k];if((samples[v*8+u]<mid)!==(PATTERN[y][x]==='1'))errs++;}
 if(errs<best){second=best;best=errs;rot=k;}else second=Math.min(errs,second);}
 if(best>3||second-best<7)return null;
 return {corners:points.map((_,i)=>points[(rot+i)%4]),errors:best,confidence:clamp((hi-lo)/180,0,1)*(1-best/36)};
}
// Connected components of the dark contour; convex hull approximates the four outer corners.
export function findMarker(data,width,height){const w=width|0,h=height|0,n=w*h;if(w<64||h<64||data.length!==n*4)return null;
 const gl=new Uint8Array(n),labels=new Uint8Array(n),queue=new Int32Array(n);for(let i=0;i<n;i++)gl[i]=luminance(data,i);const global=otsu(gl,n);
 const thresholds=[global,clamp(global-35,40,150),clamp(global+35,85,220)];let answer=null;
 for(const threshold of thresholds){labels.fill(0);for(let s=0;s<n;s++){if(labels[s]||gl[s]>threshold)continue;let head=0,tail=0;queue[tail++]=s;labels[s]=1;let minX=w,maxX=0,minY=h,maxY=0,touches=false;
  while(head<tail){const k=queue[head++],x=k%w,y=(k/w)|0;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;if(x===0||x===w-1||y===0||y===h-1)touches=true;
   if(x>0)push(k-1);if(x<w-1)push(k+1);if(y>0)push(k-w);if(y<h-1)push(k+w);
   function push(j){if(!labels[j]&&gl[j]<=threshold){labels[j]=1;queue[tail++]=j;}}}
  const dx=maxX-minX+1,dy=maxY-minY+1;if(touches||dx<28||dy<28||tail<240||tail>n*.60||tail<dx*dy*.14||tail>dx*dy*.96||Math.min(dx,dy)<Math.max(dx,dy)*.26)continue;
  const edge=[];for(let j=0;j<tail;j++){const p=queue[j];if(gl[p-1]>threshold||gl[p+1]>threshold||gl[p-w]>threshold||gl[p+w]>threshold)edge.push([p%w,(p/w)|0]);}
  const k=quad(edge);if(!k||area(k)<620)continue;const a=decode(gl,w,h,k);if(a&&(!answer||a.errors<answer.errors||a.confidence>answer.confidence+.10))answer={...a,area:area(k)};
 }
 if(answer&&answer.errors===0)break;}
 return answer;
}
// Приближённые внутренние параметры обычной камеры. Гомография сохраняет точную плоскость;
// высота восстанавливается из нормали двух осей. На устройстве не обещаем метрическую калибровку.
export function markerProjection(corners,width,height,markerMeters=.4){
 const s=markerMeters/2,H=homography([[-s,-s],[s,-s],[s,s],[-s,s]],corners);if(!H)return null;
 const cx=width/2,cy=height/2,base=Math.max(width,height)*.91,k1=[H[0]-cx*H[6],H[3]-cy*H[6]],k2=[H[1]-cx*H[7],H[4]-cy*H[7]],prod=H[6]*H[7],f2=-(k1[0]*k2[0]+k1[1]*k2[1])/prod;
 let focal=base;if(Math.abs(prod)>1e-4&&Number.isFinite(f2)&&f2>0){const f=Math.sqrt(f2);if(f>base*.55&&f<base*1.65)focal=base*.75+f*.25;}
 const u=[k1[0]/focal,k1[1]/focal,H[6]],v=[k2[0]/focal,k2[1]/focal,H[7]],t=[(H[2]-cx)/focal,(H[5]-cy)/focal,1];
 const nu=Math.hypot(...u),nv=Math.hypot(...v),scale=2/(nu+nv);if(!(scale>0&&Number.isFinite(scale))||nu/nv<.35||nu/nv>2.9)return null;
 const x=u.map(a=>a*scale),z=v.map(a=>a*scale),y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]],l=Math.hypot(...y);if(l<.2)return null;for(let i=0;i<3;i++){y[i]/=l;t[i]*=scale;}
 const m=[x[0],y[0],z[0],t[0],-x[1],-y[1],-z[1],-t[1],-x[2],-y[2],-z[2],-t[2],0,0,0,1];
 if(m.some(a=>!Number.isFinite(a)))return null;return {matrix:m,focal,cx,cy,width,height,scale};
}

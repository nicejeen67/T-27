import fs from 'node:fs';
const source=JSON.parse(fs.readFileSync(new URL('./character-geometry.json',import.meta.url),'utf8'));
const storedMasks=JSON.parse(fs.readFileSync(new URL('./character-masks.json',import.meta.url),'utf8'));
const TAU=Math.PI*2;
const formHeights=[42,62,68,73,77],formWidths=[85,90,85,79,91],punchReaches=[0,0,39,41,43];
const strideLengths=[0,49,53,59,62];
const rightShoulders={3:[.22,.22],4:[.285,.18],5:[.235,.19]};
const photoForms=new Map();
function photoAsset(level){
 const index=Math.floor(readLevel(level))-1;
 if(!photoForms.has(index)){
  const src=source[index],scale=Math.min(formHeights[index]/src.height,formWidths[index]/src.width);
  photoForms.set(index,{...src,level:index+1,w:src.width*scale,h:src.height*scale,ready:true});
 }
 return photoForms.get(index);
}
const decode=m=>m?{...m,alpha:Buffer.from(m.alpha,'base64')}:null;
const baseMasks=storedMasks.base.map(entry=>({mask:decode(entry.mask),modern:decode(entry.modern)}));
const kitMasks=new Map(storedMasks.kits.map(entry=>[entry.key,decode(entry)]));
  function readLevel(value) {
    return Math.max(1,Math.min(5.5,Math.round((Number(value)||1)*2)/2));
  }
  function aimLocal(x,y,angle) {
    const cs=Math.cos(angle),sn=Math.sin(angle);
    return {x:x*cs+y*sn,y:y*cs-x*sn};
  }
  function aimWorld(x,y,angle) {
    const cs=Math.cos(angle),sn=Math.sin(angle);
    return {x:x*cs-y*sn,y:x*sn+y*cs};
  }
  function photoPoint(a,uv,angle) {
    return {
      x:(uv[0]-a.anchor[0])*a.w*(Math.cos(angle)<0?-1:1),
      y:(uv[1]-a.anchor[1])*a.h
    };
  }
  function handPoint(level,side,extension=0,role=0,angle=0,punchTarget=null) {
    level=readLevel(level);
    const a=photoAsset(level);
    const arm=a?.arms[side<0?0:1];
    const tip=arm ? photoPoint(a,arm.tip,angle) : null;
    const rest=tip ? aimLocal(tip.x,tip.y,angle) : {x:18,y:(side<0?-1:1)*16};
    // A short forward set places the palm in front of the hanging forearm.
    if(tip)rest.x+=3.1;
    const t=Math.max(0,Math.min(1,extension));
    const reach=punchReaches[Math.floor(level)-1]||39;
    const end=punchTarget||{x:reach,y:(side<0?-1:1)*(level>=5?8:7)};
    return {x:rest.x+(end.x-rest.x)*t,y:rest.y+(end.y-rest.y)*t};
  }
  function firingHand(a,role,angle,state){
    const rest=handPoint(a.level,-1,0,role,angle);
    const t=Math.min(1,Math.max(0,state?.aimLift||0));
    if(!t || !a.arms.length)return rest;
    const lift=t*t*(3-2*t);
    const shoulder=photoPoint(a,rightShoulders[a.level],angle);
    const elbow=photoPoint(a,a.arms[0].pivot,angle),tip=photoPoint(a,a.arms[0].tip,angle);
    const length=Math.hypot(shoulder.x-elbow.x,shoulder.y-elbow.y)+Math.hypot(elbow.x-tip.x,elbow.y-tip.y);
    const cs=Math.cos(angle),sn=Math.sin(angle),facing=cs<0?-1:1;
    const recoil=Math.min(1,Math.max(0,state.shotRecoil||0));
    const reach=length*1.07-recoil*4.3;
    // A forearm presented side-on projects farther past the chest than one
    // viewed end-on. Keep the palm above its resting height for downhill aim.
    const raised=aimLocal(shoulder.x+cs*(reach+Math.abs(cs)*a.w*.18)-facing*Math.abs(sn)*4,
      shoulder.y+2+sn*reach*.46-recoil*.75-Math.sin(t*Math.PI)*3,angle);
    return {x:rest.x+(raised.x-rest.x)*lift,y:rest.y+(raised.y-rest.y)*lift};
  }
  function weaponPoint(level,side=1,role=0,angle=0,gaitState=null) {
    level=readLevel(level);
    const a=photoAsset(level);
    if(level>=3)return a?firingHand(a,role,angle,gaitState):handPoint(level,-1,0,role,angle);
    if(a?.muzzle){
      if(a.level===2 && role===1 && a.machineMuzzle){
        const tip=photoPoint(a,a.machineMuzzle,angle);
        const gait=gaitState&&walkingGait(a,gaitState,role);
        return aimLocal(tip.x+(gait?.sway.x||0),tip.y+(gait?.sway.y||0),angle);
      }
      const tip=a.barrel ? barrelTip(a,angle) : photoPoint(a,a.muzzle,angle);
      return aimLocal(tip.x,tip.y,angle);
    }
    return {x:[33,32,29,25][role]||33,y:role===1?(side<0?-4:4):0};
  }
  function barrelTip(a,angle) {
    const base=photoPoint(a,a.barrelPivot,angle),tip=photoPoint(a,a.muzzle,angle);
    const radius=Math.hypot(tip.x-base.x,tip.y-base.y);
    // The camera sees the turret obliquely, so forward/backward shots foreshorten the barrel.
    return {x:base.x+radius*Math.cos(angle),y:base.y+radius*Math.sin(angle)*.64};
  }
  function walkingGait(a,opts,role){
    const weight=opts.gaitWeight??(opts.moving?1:0);
    if(!a.walkingBody || weight<.001)return null;
    const stride=strideLengths[a.level-1];
    const phase=((opts.gaitDistance??0)/stride+role*.193)%1;
    const heading=opts.bodyAngle??0;
    const dx=opts.moveX??Math.cos(heading),dy=opts.moveY??Math.sin(heading);
    const cycle=phase*TAU;
    const shift=Math.cos(cycle)*a.h*.036;
    const sway={x:(-dy*shift+dx*Math.sin(2*cycle)*.65)*weight,
      y:(1.6+Math.cos(2*cycle)*a.h*.026+dx*shift*.22)*weight};
    return {phase,stride,weight,dx,dy,sway};
  }

function footstepLength(level){return strideLengths[Math.max(2,Math.floor(readLevel(level)))-1]/2;}
function hostileFormHit(level,dx,dy,angle,scale,airborne=true){
 const a=photoAsset(level),entry=baseMasks[a.level-1],mask=level===1.5?entry.modern:entry.mask;
 const x=dx/scale,y=dy/scale;
 if(!Number.isInteger(level)){
  const kit=kitMasks.get(level+':'+Boolean(airborne))||kitMasks.get(level+':true');
  if(kit){const px=Math.round((Math.cos(angle)<0?-x:x)+kit.width/2),py=Math.round(y+kit.height/2);
   for(let oy=-2;oy<=2;oy+=2)for(let ox=-2;ox<=2;ox+=2){const ix=px+ox,iy=py+oy;
    if(ix>=0&&iy>=0&&ix<kit.width&&iy<kit.height&&kit.alpha[iy*kit.width+ix]>55)return true;}
  }
 }
 const u=Math.round(((Math.cos(angle)<0?-x:x)/a.w+a.anchor[0])*mask.width),v=Math.round((y/a.h+a.anchor[1])*mask.height);
 for(let oy=-3;oy<=3;oy++)for(let ox=-3;ox<=3;ox++){const sx=u+ox,sy=v+oy;
  if(sx>=0&&sy>=0&&sx<mask.width&&sy<mask.height&&mask.alpha[sy*mask.width+sx]>64)return true;}
 if(!a.barrel)return false;
 const base=photoPoint(a,a.barrelPivot,angle),tip=barrelTip(a,angle),vx=tip.x-base.x,vy=tip.y-base.y;
 const t=Math.max(0,Math.min(1,((x-base.x)*vx+(y-base.y)*vy)/(vx*vx+vy*vy||1)));
 return Math.hypot(x-base.x-t*vx,y-base.y-t*vy)<5;
}
export const Geometry=Object.freeze({handPoint,weaponPoint,footstepLength,hostileFormHit});

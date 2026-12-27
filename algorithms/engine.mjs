/** Authoritative simulation. This file is never served to browsers. */
import {Geometry} from './geometry.mjs';

export function createEngine({maps,campaign={id:'stage-01',number:1,name:'사계절 작전',nextStageId:'stage-02'},onEvent=()=>{}}){
  if(!Array.isArray(maps)||!maps.length||maps.length>12)throw new Error('스테이지에 1~12개의 전장이 필요합니다.');
  const canvas={width:1280,height:720};
  let projectileSerial=0;
  const Art=Geometry;
  const window={Art,GameUI:{event:onEvent}};
  const dialogActive=()=>false;
  const W = 4096, H = 2250, TAU = Math.PI * 2;
  const C = ['#f5bb57', '#55d7cf', '#92aafa', '#b9d975'];
  const stages = maps;
  let world=stages[0];
  const fieldsPerSeason=3, exitX=W-45, gateY=H/2, travelDuration=.68;
  const names = {turret:'기관포 진지',depot:'무기고',airfield:'비행장',hq:'작전 사령부',tank:'전차',infantry:'보병',drone:'드론',mine:'지뢰'};
  const roles = [
    {name:'돌격형',skill:'돌격 파동',hp:205,speed:152,range:627,rate:.62,power:38,cool:8},
    {name:'속사형',skill:'집중 사격',hp:158,speed:165,range:570,rate:.115,power:10,cool:11},
    {name:'방어형',skill:'방어막',hp:192,speed:138,range:595,rate:.48,power:23,cool:10},
    {name:'지원형',skill:'정비 펄스',hp:146,speed:148,range:538,rate:.64,power:17,cool:10}
  ];
  const thresholds = [0,110,220,370,520,670,820,965,1110,1150];
  const formIndex=level=>(level-1)*2;
  const visualForm=t=>t.flightUnlocked?5.5:t.level;
  const flightHeight=40;
  const meritPerField=100;
  const shellLimits = [10,11,12,14,15,17,18,19,20,20];
  const redeployDelay = 2.4;
  const transformSeconds = 1.65;
  const rightHand = -1, armRaiseSeconds = .18;
  const smokeCooldown=12,smokeFlight=.48,smokeDuration=7,smokeRadius=90;
  const allyLabelHeights = [34,36,40,43,48,50,48,50,48,51];
  const formNames = ['일반 궤도 전차','현대식 전차','2족 보행 전차','중장 보행 전차','돌격형 로봇','방패 돌격 로봇','차세대 휴머노이드','가변익 휴머노이드','트랜스포머형 로봇','비행형 트랜스포머'];
  const armorByRole = [12,5,18,8];
  const punchByRole = [68,38,53,30];
  const tankWeapons = ['주포','속사 기관총','방어포','지원포'];
  const handWeapons = ['오른손 포탄','오른손 속사포','오른손 방어포','오른손 지원포'];
  // Field-clear rewards follow the four seasons.
  const clearRewards = [100,125,550,175];
  const characterScale = .75;
  const allyBodyRadius = 17*characterScale;
  const fistRadius = 4*characterScale;
  const punchDuration = .31;
  const loadouts = roles.map((r,role)=>thresholds.map((_,i)=>{
    const level=1+i/2,upgrade=Math.min(4,i/2),robot=level>=3;
    return Object.freeze({level,rank:i+1,formName:formNames[i],maxHp:Math.round(r.hp*(1+upgrade*.14)),hitLimit:shellLimits[i],
      combatPower:Math.round(r.power*(1+upgrade*.24)),defense:armorByRole[role]+upgrade*4,
      meleePower:robot?Math.round(punchByRole[role]*(1+upgrade*.22)):0,
      weapons:robot?handWeapons[role]+' · 주먹':tankWeapons[role],
      rangedWeapon:robot?handWeapons[role]:tankWeapons[role]});
  }));
  function formStats(role,level) {return loadouts[role]?.[formIndex(level)];}
  const bodySize = {tank:18*characterScale,infantry:9*characterScale,drone:13*characterScale,mine:12,turret:28,depot:35,airfield:40,hq:42};
  const siteFootprints={turret:[34,29],depot:[45,32],airfield:[55,37],hq:[53,38]};
  const reward = {tank:48,infantry:21,drone:27,mine:17,turret:135,depot:155,airfield:170,hq:240};
  const cashDrops={tank:1000,infantry:1000,drone:1000,mine:1000,turret:5000,depot:10000,airfield:10000,hq:10000},coinRadius=8;
  const maxSquad=3;
  const services=[
    ...roles.map((role,index)=>({id:'tank-'+index,unit:index,name:role.name+' 전차',price:10000,
      description:role.skill+' · '+(index+1)+'번 키로 교대하거나 AI 동료로 운용합니다.'})),
    {id:'repair',name:'장갑 정비',price:5000,description:'포탄 피격 피해 3회분과 해당 내구도를 회복합니다.'},
    {id:'treatment',name:'체력 회복',price:3000,description:'선택한 전차의 체력을 현재 장갑 상태에서 가능한 최대치까지 회복합니다.'},
    {id:'food',name:'에너지 식사',price:1000,description:'에너지 식량으로 에너지 50을 회복합니다.'}
  ];
  const maxHp = {tank:73,infantry:23,drone:28,mine:18,turret:187,depot:228,airfield:251,hq:370};
  const initialX = [273,198,202,149], initialY = [386,316,466,392];
  const keys = new Set();
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const angle = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
  const screenY=v=>v.y-(v.altitude||0);
  const aimAngle=(a,b)=>Math.atan2(screenY(b)-screenY(a),b.x-a.x);
  const enemyForm=e=>e.airborne?5.5:e.tier;
  function turn(from,to,speed,dt) {
    const d = Math.atan2(Math.sin(to-from), Math.cos(to-from));
    return from + clamp(d,-speed*dt,speed*dt);
  }
  function emit(type,data={}) { window.GameUI?.event?.(type,data); }
  let state, tanks, enemies, sites, shots, sparks, circles, links, floats;
  let serial=0, stageClock=0, clearClock=0, shield=0, scanTime=0, selected=0;
  let mouseFiring=false, buttonFiring=false, pointer=null, aimVector=null, hudDelay=0;
  let order=null, firePointer=null;
  let exitOpen=false, crossing=null, leaderIndex=0, redeployIn=0;
  let smokeGrenades=[],repairCoins=[];
  let activeShop=null,activeRestRoom=null,shopMessage='';
  const facilityExitLocks=new Map();
  let obstacleBuckets=new Map(),solidObstacles=[],navigationGrid=null,navigationRevision=0;
  const obstacleCell=160,navigationCell=32;
  const navCols=Math.ceil(W/navigationCell),navRows=Math.ceil(H/navigationCell);
  let displayTime=0, shake=0, lastTime=0;
  const cameraZoom=1.25;
  const clock = () => state?.time || 0;

  function obstacleRect(o,pad=0){
    return {left:o.x-o.w/2-pad,right:o.x+o.w/2+pad,top:o.y-o.h/2-pad,bottom:o.y+o.h/2+pad};
  }
  function obstaclesIn(left,top,right,bottom){
    const found=new Set();
    for(let row=Math.floor(top/obstacleCell);row<=Math.floor(bottom/obstacleCell);row++){
      for(let col=Math.floor(left/obstacleCell);col<=Math.floor(right/obstacleCell);col++){
        for(const o of obstacleBuckets.get(col+','+row)||[])if(!o.actor||o.actor.hp>0)found.add(o);
      }
    }
    return found;
  }
  function buildObstacles(){
    solidObstacles=[...world.obstacles.filter(o=>o.kind!=='repair'&&o.kind!=='rest'),...world.shops,...world.restRooms,
      ...sites.map(s=>({x:s.x,y:s.y,w:bodySize[s.type]*2,h:bodySize[s.type]*1.65,height:50,actor:s}))];
    obstacleBuckets=new Map();
    for(const o of solidObstacles){
      const b=obstacleRect(o);
      for(let row=Math.floor(b.top/obstacleCell);row<=Math.floor(b.bottom/obstacleCell);row++){
        for(let col=Math.floor(b.left/obstacleCell);col<=Math.floor(b.right/obstacleCell);col++){
          const key=col+','+row;
          if(!obstacleBuckets.has(key))obstacleBuckets.set(key,[]);
          obstacleBuckets.get(key).push(o);
        }
      }
    }
    navigationGrid=null;navigationRevision++;
  }
  function pointBlocked(x,y,radius=12){
    if(!Number.isFinite(x)||!Number.isFinite(y))return true;
    if(x<29||x>W-29||y<32||y>H-30)return true;
    for(const o of obstaclesIn(x-radius,y-radius,x+radius,y+radius)){
      const b=obstacleRect(o,radius);
      if(x>b.left&&x<b.right&&y>b.top&&y<b.bottom)return true;
    }
    return false;
  }
  function boxEntry(a,b,o,pad=0){
    const bounds=obstacleRect(o,pad);
    let enter=0,leave=1;
    for(const [start,end,lo,hi] of [[a.x,b.x,bounds.left,bounds.right],[a.y,b.y,bounds.top,bounds.bottom]]){
      const d=end-start;
      if(Math.abs(d)<1e-8){if(start<lo||start>hi)return null;continue;}
      const near=(lo-start)/d,far=(hi-start)/d;
      enter=Math.max(enter,Math.min(near,far));leave=Math.min(leave,Math.max(near,far));
      if(enter>leave)return null;
    }
    return enter;
  }
  function obstruction(a,b,pad=0,ground=false,sceneryOnly=false){
    let result=null,uMin=Infinity;
    for(const o of obstaclesIn(Math.min(a.x,b.x)-pad,Math.min(a.y,b.y)-pad,Math.max(a.x,b.x)+pad,Math.max(a.y,b.y)+pad)){
      if(o.actor===a||o.actor===b||sceneryOnly&&o.actor)continue;
      const u=boxEntry(a,b,o,pad);
      if(u===null||u>=uMin)continue;
      const startZ=a.z??a.altitude??0,endZ=b.z??b.altitude??0;
      if(!ground&&startZ+(endZ-startZ)*u>(o.height||45))continue;
      result=o;uMin=u;
    }
    return result?{obstacle:result,u:uMin}:null;
  }
  function groundGoal(point,from,clearance=12){
    const p={x:clamp(point.x,30,W-30),y:clamp(point.y,33,H-31)};
    if(from.airborne||!pointBlocked(p.x,p.y,clearance))return p;
    let best=null,distance=Infinity;
    const consider=(x,y)=>{
      x=clamp(x,30,W-30);y=clamp(y,33,H-31);
      if(pointBlocked(x,y,clearance))return;
      const score=Math.hypot(x-p.x,y-p.y)+Math.hypot(x-from.x,y-from.y)*.08;
      if(score<distance){distance=score;best={x,y};}
    };
    // Project onto the nearby free edges before trying a wider search. This
    // also releases an already overlapping unit by the shortest clear offset.
    for(const obstacle of obstaclesIn(p.x-240,p.y-240,p.x+240,p.y+240)){
      const b=obstacleRect(obstacle,clearance+.2);
      const x=clamp(p.x,b.left,b.right),y=clamp(p.y,b.top,b.bottom);
      consider(b.left,y);consider(b.right,y);consider(x,b.top);consider(x,b.bottom);
      for(const x0 of [b.left,b.right])for(const y0 of [b.top,b.bottom])consider(x0,y0);
    }
    if(best)return best;
    for(let radius=16;radius<=240;radius+=16){
      for(let i=0;i<16;i++){
        const a=i*TAU/16,x=clamp(p.x+Math.cos(a)*radius,30,W-30),y=clamp(p.y+Math.sin(a)*radius,33,H-31);
        consider(x,y);
      }
      if(best)return best;
    }
    return {x:from.x,y:from.y};
  }
  function ensureNavigation(){
    if(navigationGrid)return;
    navigationGrid=new Uint8Array(navCols*navRows);
    for(let row=0;row<navRows;row++)for(let col=0;col<navCols;col++){
      navigationGrid[row*navCols+col]=pointBlocked((col+.5)*navigationCell,(row+.5)*navigationCell)?1:0;
    }
  }
  function routeTo(from,destination){
    ensureNavigation();
    const clearance=(from.type==='ally'?allyBodyRadius:bodySize[from.type]||allyBodyRadius)-.01;
    function edgeRoute(){
      // A narrow but passable gap may contain no grid center. Connect the real
      // footprint corners so a tank touching that gap can still leave it.
      const margin=240,nodes=[{x:from.x,y:from.y},destination];
      for(const obstacle of obstaclesIn(Math.min(from.x,destination.x)-margin,Math.min(from.y,destination.y)-margin,
        Math.max(from.x,destination.x)+margin,Math.max(from.y,destination.y)+margin)){
        const b=obstacleRect(obstacle,clearance+.4);
        for(const x of [b.left,b.right])for(const y of [b.top,b.bottom]){
          if(!pointBlocked(x,y,clearance+.01))nodes.push({x,y});
        }
      }
      const scores=new Float64Array(nodes.length);scores.fill(Infinity);scores[0]=0;
      const previous=new Int32Array(nodes.length);previous.fill(-1);
      const pending=new Set([0]),done=new Set();
      while(pending.size){
        let current=-1,best=Infinity;
        for(const n of pending){const cost=scores[n]+dist(nodes[n],destination);if(cost<best){best=cost;current=n;}}
        if(current===1){
          const path=[];let n=1;
          while(n!==0){path.push(nodes[n]);n=previous[n];}
          return path.reverse();
        }
        pending.delete(current);done.add(current);
        for(let n=1;n<nodes.length;n++){
          if(done.has(n))continue;
          const cost=scores[current]+dist(nodes[current],nodes[n]);
          if(cost>=scores[n]||obstruction(nodes[current],nodes[n],clearance,true))continue;
          scores[n]=cost;previous[n]=current;pending.add(n);
        }
      }
      return [];
    }
    const index=p=>clamp(Math.floor(p.y/navigationCell),0,navRows-1)*navCols+clamp(Math.floor(p.x/navigationCell),0,navCols-1);
    const point=n=>({x:(n%navCols+.5)*navigationCell,y:(Math.floor(n/navCols)+.5)*navigationCell});
    function nearestCell(p){
      const origin=index(p);
      if(!navigationGrid[origin]&&!obstruction(p,point(origin),clearance,true))return origin;
      const cx=origin%navCols,cy=Math.floor(origin/navCols);
      for(let r=1;r<8;r++){
        let best=-1,gap=Infinity;
        for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
          const x=cx+dx,y=cy+dy;
          if(x<0||y<0||x>=navCols||y>=navRows)continue;
          const n=y*navCols+x,target=point(n),d=dist(p,target);
          if(!navigationGrid[n]&&d<gap&&!obstruction(p,target,clearance,true)){best=n;gap=d;}
        }
        if(best>=0)return best;
      }
      return -1;
    }
    const start=nearestCell(from),goal=nearestCell(destination);
    if(start<0||goal<0)return edgeRoute();
    const scores=new Float64Array(navCols*navRows);scores.fill(Infinity);scores[start]=0;
    const previous=new Int32Array(scores.length);previous.fill(-1);
    const closed=new Uint8Array(scores.length),heap=[];
    const heuristic=n=>Math.hypot(n%navCols-goal%navCols,Math.floor(n/navCols)-Math.floor(goal/navCols));
    function push(id,cost){
      const item={id,cost};let i=heap.length;heap.push(item);
      while(i>0){const p=(i-1)>>1;if(heap[p].cost<=cost)break;heap[i]=heap[p];i=p;}
      heap[i]=item;
    }
    function pop(){
      const first=heap[0],last=heap.pop();
      if(heap.length){
        let i=0;
        while(i*2+1<heap.length){
          let child=i*2+1;if(child+1<heap.length&&heap[child+1].cost<heap[child].cost)child++;
          if(heap[child].cost>=last.cost)break;heap[i]=heap[child];i=child;
        }
        heap[i]=last;
      }
      return first.id;
    }
    push(start,heuristic(start));
    while(heap.length){
      const n=pop();if(closed[n])continue;
      if(n===goal){
        const path=[destination];let cursor=goal;
        while(cursor!==start){path.push(point(cursor));cursor=previous[cursor];}
        path.push(point(start));path.reverse();return path;
      }
      closed[n]=1;
      const x=n%navCols,y=Math.floor(n/navCols);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=navCols||ny>=navRows)continue;
        const next=ny*navCols+nx;
        if(closed[next]||navigationGrid[next])continue;
        if(dx&&dy&&(navigationGrid[y*navCols+nx]||navigationGrid[ny*navCols+x]))continue;
        const cost=scores[n]+(dx&&dy?Math.SQRT2:1);
        if(cost>=scores[next])continue;
        if(obstruction(point(n),point(next),12,true))continue;
        scores[next]=cost;previous[next]=n;push(next,cost+heuristic(next));
      }
    }
    return edgeRoute();
  }

  function newTank(i) {
    const r=roles[i];
    return {id:i,type:'ally',index:i,x:initialX[i],y:initialY[i],angle:0,aim:0,
      level:1,flightUnlocked:false,airborne:false,flightRequested:false,altitude:0,xp:0,fieldStartXp:0,displayedForm:1,transformStartedAt:0,smokeWait:0,concealed:false,
      hp:r.hp,maxHp:r.hp,hitsTaken:0,energy:100,destroyedStage:null,wait:0,cool:0,burst:0,boost:0,flash:0,hit:0,aimLift:0,shotRecoil:0,pendingShot:null,
      moving:false,gaitDistance:0,gaitWeight:0,moveX:1,moveY:0,hand:-1,punch:0,punchWait:0,strike:null,inMeleeRange:false,role:r.name,skill:r.skill,dash:0,dashAngle:0};
  }
  function repairCeiling(t,level=t.level) {
    const limit=shellLimits[formIndex(level)];
    return t.maxHp*Math.max(0,limit-t.hitsTaken)/limit;
  }
  function repairAlly(support,target,amount) {
    if(target.hp<=0||support.hp<=0)return;
    const restored=Math.min(amount,Math.max(0,repairCeiling(target)-target.hp));
    target.hp+=restored;
    if(support!==target&&restored>0)awardMerit(support,restored);
  }
  const hostileRigRole=4, hostileRigScale=.88*characterScale;
  let enemyBudget=0,enemySpawned=0,reinforcementCredit=5,eligibleCount=0,mobileCount=0;
  function addEnemy(type,x,y) {
    let tier=1,airborne=false;
    if(type!=='mine'){
      enemySpawned++;mobileCount++;
      airborne=mobileCount%5===0;
      if(airborne)type='tank';
      if(state.level>1){
        // Rotate the three reinforced slots per ten so air and ground both get 30% over fifty.
        if(eligibleCount%10===0)reinforcementCredit=(5+2*Math.floor(eligibleCount/10))%10;
        eligibleCount++;
        reinforcementCredit+=3;
        if(reinforcementCredit>=10){tier=state.level;reinforcementCredit-=10;}
      }
    }
    const season=Math.floor(state.stage/fieldsPerSeason);
    const hp=Math.round(maxHp[type]*(1+season*.16)*(1+(tier-1)*.21)), id=++serial;
    enemies.push({type,tier,airborne,altitude:airborne?flightHeight:0,hand:-1,id,x,y,homeX:x,homeY:y,hp,maxHp:hp,angle:Math.PI,aim:Math.PI,aimLift:0,shotRecoil:0,
      wait:0,flash:0,hit:0,stride:(id*2.37)%TAU,moving:false,gaitDistance:0,gaitWeight:0,moveX:-1,moveY:0});
  }
  const patrolTypes=['tank','infantry','infantry','tank','drone','infantry','drone'];
  const patrolPosts=[[564,338],[653,484],[717,510],[948,358],[882,182],[735,214],[982,570],[1075,400]];
  const waveCount=3;
  const liveTroop=e=>e.hp>0&&e.type!=='mine';
  function deployCharacter(opening=false){
    const n=enemySpawned,stage=state.stage,type=patrolTypes[(n+stage)%patrolTypes.length];
    const post=opening?patrolPosts[n%patrolPosts.length]:null;
    const actors=[...sites,...tanks,...enemies].filter(v=>v.hp>0);
    let best=-Infinity,position;
    // Keep arrivals apart, outside facilities, and clear of the player's squad.
    for(let attempt=0;attempt<13;attempt++){
      const seed=n+stage*11+attempt*17;
      const raw=state.wave>1?{x:80+Math.random()*(W-160),y:80+Math.random()*(H-160)}:
        post&&attempt===0?{x:post[0]*W/1280,y:post[1]*H/720}:{x:650+(seed*227)%(W-800),y:100+(seed*293)%(H-200)};
      const p=groundGoal(raw,{...tanks[selected],airborne:false});
      const space=actors.reduce((m,v)=>Math.min(m,dist(p,v)-(v.type==='ally'?173:v.site?bodySize[v.type]+26:42)),Infinity);
      if(space>best){position=p;best=space;}
      if(space>=0)break;
    }
    addEnemy(type,position.x,position.y);
  }
  function initializeGarrison(stage){
    const previousBudget=Math.round(10*Math.pow(1.1,stage));
    state.wave=1;
    enemyBudget=3*previousBudget;enemySpawned=0;
    while(enemySpawned<enemyBudget)deployCharacter(enemySpawned<patrolPosts.length);
    for(const [x,y] of [[680,382],[897,447],...(stage>=fieldsPerSeason?[[727,577]]:[])]){
      const point=groundGoal({x:x*W/1280,y:y*H/720},{...tanks[selected],airborne:false});
      addEnemy('mine',point.x,point.y);
    }
  }
  function advanceWave(){
    if(exitOpen||state.wave>=waveCount||enemies.some(liveTroop))return;
    state.wave++;
    enemies=enemies.filter(e=>e.type==='mine'&&e.hp>0);
    enemySpawned=0;
    while(enemySpawned<enemyBudget)deployCharacter();
    emit('wave',{message:'적 증원 · '+state.wave+'차 / '+waveCount+'차'});
    hud();
  }
  function setStage(stage,entry=null) {
    exitOpen=false;
    order=null;
    state.stage=stage; shield=0; scanTime=0; stageClock=0; clearClock=0;
    const data=world=stages[stage];
    activeShop=null;activeRestRoom=null;facilityExitLocks.clear();shopMessage='';
    sites=data.facilities.map(({type,x,y},i) => {
      const hp=Math.round(maxHp[type]*(1+Math.floor(stage/fieldsPerSeason)*.2));
      return {type,x,y,id:10000+i,hp,maxHp:hp,wait:0,aim:Math.PI,hit:0,flash:0,site:true,labelWidth:110};
    });
    buildObstacles();
    enemies=[]; shots=[]; sparks=[]; links=[]; floats=[]; circles=[];smokeGrenades=[];repairCoins=[];pointer=null;aimVector=null;
    tanks.forEach((t,i)=>{
      t.concealed=false;
      if(t.hp<=0)return;
      t.fieldStartXp=t.xp;
      // Carry the entering squad into the same lane and preserve its marching formation.
      t.x=entry?clamp(world.spawn.x+entry[i].x-entry[selected].x,29,world.spawn.x+100):world.spawn.x+initialX[i]-initialX[selected];
      t.y=entry?clamp(entry[i].y,32,H-30):world.spawn.y+initialY[i]-initialY[selected];
      const spot=groundGoal(t,t);t.x=spot.x;t.y=spot.y;t.navigation=null;
      t.angle=entry?t.angle:0;t.aim=entry?t.angle:0;t.wait=0;t.cool=0;t.dash=0;t.burst=0;t.boost=0;t.hit=0;t.flash=0;t.strike=null;t.punch=0;t.punchWait=0;t.inMeleeRange=false;
      t.aimLift=0;t.shotRecoil=0;t.pendingShot=null;
      if(!entry){t.moving=false;t.gaitDistance=0;t.gaitWeight=0;t.moveX=1;t.moveY=0;}
      if(stage>0)t.hp=Math.min(repairCeiling(t),Math.max(t.maxHp*.60,t.hp+t.maxHp*.30));
    });
    initializeGarrison(stage);
  }
  function reset(leader=0) {
    reinforcementCredit=5;eligibleCount=0;mobileCount=0;
    crossing=null;
    serial=0;selected=leader;leaderIndex=leader;redeployIn=0;keys.clear();mouseFiring=false;buttonFiring=false;shake=0;
    state={status:'ready',stage:0,score:0,money:0,get level(){return tanks[leaderIndex].level;},kills:0,time:0,sitesTotal:0};
    tanks=roles.map((_,i)=>({...newTank(i),owned:i===leader}));
    for(const tank of tanks)if(!tank.owned)tank.hp=0;
    setStage(0);
  }
  function snapshot() {
    const controlled=tanks[selected],level=controlled.level,i=formIndex(visualForm(controlled)),next=thresholds[i+1]??null,stage=stages[state.stage],count=sites.filter(s=>s.hp<=0).length;
    return {status:state.status,money:state.money,shop:shopSnapshot(),restRoom:activeRestRoom?{id:activeRestRoom.id,name:activeRestRoom.name,unitName:roles[selected].name}:null,world:{width:W,height:H,theme:world.theme},stage:state.stage,stageName:stage.name,terrainName:stage.terrain,season:stage.season,
      seasonIndex:Math.floor(state.stage/fieldsPerSeason),fieldInSeason:state.stage%fieldsPerSeason+1,fieldCount:stages.length,exitOpen,exitX,nextStageName:stages[state.stage+1]?.name||'',
      score:state.score,selectedXp:visibleMerit(controlled.xp),level,rank:i+1,leaderLevel:state.level,nextScore:next,levelStart:thresholds[i],progress:next===null?1:(controlled.xp-thresholds[i])/(next-thresholds[i]),
      robot:level>=3,finalForm:controlled.flightUnlocked,formName:formNames[i],thresholds:thresholds.slice(),selected,leaderIndex,kills:state.kills,time:clock(),stageTime:stageClock,objectives:{done:count,total:sites.length},
      enemyBudget,enemySpawned,wave:state.wave,waveCount,remaining:enemies.filter(liveTroop).length,
      radar:{allies:tanks.map(t=>({x:t.x,y:t.y,alive:t.hp>0,airborne:t.airborne})),enemies:enemies.filter(e=>e.hp>0).map(e=>({x:e.x,y:e.y,tier:e.tier,airborne:e.airborne})),facilities:sites.map(s=>({x:s.x,y:s.y,alive:s.hp>0})),shops:world.shops.map(s=>({id:s.id,x:s.x,y:s.y,name:s.name})),restRooms:world.restRooms.map(s=>({id:s.id,x:s.x,y:s.y,name:s.name}))},
      targets:sites.map(s=>({name:names[s.type],type:s.type,alive:s.hp>0})),totalObjectives:state.sitesTotal,
      tanks:tanks.map((t,i)=>{
        const stageIndex=formIndex(visualForm(t)),stats=formStats(i,visualForm(t)),levelStart=thresholds[stageIndex],nextScore=thresholds[stageIndex+1]??null;
        return {...stats,level:t.level,flightUnlocked:t.flightUnlocked,airborne:t.airborne,landing:t.airborne&&!t.flightRequested,altitude:t.altitude,finalForm:t.flightUnlocked,index:i,name:roles[i].name,skill:roles[i].skill,xp:visibleMerit(t.xp),fieldXp:visibleMerit(t.xp-t.fieldStartXp),fieldCap:meritPerField,levelStart,nextScore,
          progress:nextScore===null?1:(t.xp-levelStart)/(nextScore-levelStart),
          owned:t.owned,canChoose:canChooseLeader(),isLeader:i===leaderIndex,hitsTaken:t.hitsTaken,hitsLeft:t.hp>0?stats.hitLimit-t.hitsTaken:0,
          concealed:t.hp>0&&t.concealed,smokeCooldownRemaining:Math.ceil(t.smokeWait),smokeReady:t.hp>0&&t.smokeWait<=0,
          attackMode:t.level>=3&&(t.strike||t.inMeleeRange)?'주먹':stats.rangedWeapon,inMeleeRange:t.inMeleeRange,hp:Math.max(0,Math.ceil(t.hp)),maxHp:t.maxHp,energy:Math.round(t.energy),alive:t.hp>0,
          abilityCharge:clamp(1-t.cool/roles[i].cool,0,1),cooldownRemaining:Math.max(0,Math.ceil(t.cool))};
      })};
  }
  function hud() {window.GameUI?.update?.(snapshot()); hudDelay=.10;}
  function clearInputs(keepMovement=false) {
    if(keepMovement)keys.delete('fire');else keys.clear();
    mouseFiring=false;firePointer=null;buttonFiring=false;aimVector=null;
    tanks.forEach(t=>{t.moving=false;t.pendingShot=null;});
  }
  function serviceReason(service,t){
    if(!t||t.hp<=0)return '이용할 기체가 없습니다.';
    if(service.unit!==undefined){
      if(tanks[service.unit].owned)return '이미 편성한 전차입니다.';
      if(tanks.filter(v=>v.owned).length>=maxSquad)return '동료를 모두 구매했습니다.';
    }
    if(service.id==='repair'&&t.hitsTaken===0)return '수리가 필요한 장갑 피해가 없습니다.';
    if(service.id==='treatment'&&t.hp>=repairCeiling(t)-.01)return t.hitsTaken?'장갑 정비로 회복 가능한 내구도를 늘려 주세요.':'내구도가 가득 차 있습니다.';
    if(service.id==='food'&&t.energy>=100-.01)return '에너지가 가득 차 있습니다.';
    if(state.money<service.price)return (service.price-state.money).toLocaleString('ko-KR')+'원이 부족합니다.';
    return '';
  }
  function shopSnapshot(){
    if(!activeShop)return null;
    const t=tanks[state.shopIndex??selected];
    return {id:activeShop.id,name:activeShop.name,unitIndex:t.index,unitName:t.role,message:shopMessage,
      services:services.filter(s=>s.unit!==leaderIndex).map(service=>{const reason=serviceReason(service,t);return {...service,available:!reason,reason};})};
  }
  function visitShop(shop){
    const t=tanks[selected];
    if(state.status!=='playing'||t.hp<=0||t.airborne||clearClock>0)return false;
    activeShop=shop;state.shopIndex=selected;shopMessage='정비할 전차를 선택하세요. 장갑을 먼저 수리하면 회복 가능한 체력이 늘어납니다.';
    order=null;t.navigation=null;t.strike=null;t.punch=0;clearInputs();state.status='shopping';hud();return true;
  }
  function shopContact(shop,t,padding=16){
    const bounds=obstacleRect(shop,padding);
    return t.x>=bounds.left&&t.x<=bounds.right&&t.y>=bounds.top&&t.y<=bounds.bottom || dist(t,shop.door)<=padding+18;
  }
  function visitRestRoom(room){
    const t=tanks[selected];
    if(state.status!=='playing'||t.hp<=0||t.airborne||clearClock>0)return false;
    activeRestRoom=room;order=null;t.navigation=null;t.strike=null;t.punch=0;
    clearInputs();state.status='resting';hud();return true;
  }
  function updateShopEntry(){
    const t=tanks[selected];
    const facilities=[...world.shops,...world.restRooms],ignored=facilityExitLocks.get(selected);
    if(ignored){
      const previous=facilities.find(s=>s.id===ignored);
      if(!previous||!shopContact(previous,t,40))facilityExitLocks.delete(selected);
    }
    if(t.airborne||state.status!=='playing'||crossing)return;
    const facility=facilities.find(s=>s.id!==facilityExitLocks.get(selected)&&shopContact(s,t));
    if(facility){if(facility.kind==='rest')visitRestRoom(facility);else visitShop(facility);}
  }
  function buyService(id){
    if(state.status!=='shopping'||!activeShop)return false;
    const service=services.find(s=>s.id===id),t=tanks[state.shopIndex??selected];
    if(!service)return false;
    const reason=serviceReason(service,t);
    if(reason){shopMessage=reason;hud();return false;}
    state.money-=service.price;
    if(service.unit!==undefined){
      const ally=tanks[service.unit];
      ally.owned=true;ally.hp=ally.maxHp;ally.destroyedStage=null;
      positionAtExit(activeShop,ally);
      shopMessage=ally.role+' 전차가 합류했습니다. '+(ally.index+1)+'번 키로 조종하세요.';
    }else if(id==='repair'){
      const restored=Math.min(3,t.hitsTaken);t.hitsTaken-=restored;
      t.hp=Math.min(repairCeiling(t),t.hp+restored*t.maxHp/shellLimits[formIndex(t.level)]);
      shopMessage='장갑 정비 완료. 포탄 피격 피해 '+restored+'회분을 복구했습니다.';
    }else if(id==='treatment'){
      t.hp=repairCeiling(t);shopMessage='응급 치료 완료. 회복 가능한 내구도를 모두 채웠습니다.';
    }else{
      t.energy=Math.min(100,t.energy+50);shopMessage='식사 제공 완료. 에너지를 충전했습니다.';
    }
    hud();emit('purchase',{service:id,price:service.price});return true;
  }
  function leaveShop(){
    if(state.status!=='shopping'||!activeShop)return false;
    const shop=activeShop;activeShop=null;delete state.shopIndex;shopMessage='';return leaveFacility(shop);
  }
  function leaveRestRoom(){
    if(state.status!=='resting'||!activeRestRoom)return false;
    const room=activeRestRoom;activeRestRoom=null;return leaveFacility(room);
  }
  function positionAtExit(facility,t){
    const candidates=[];
    for(const distance of [62,88,114])for(const offset of [0,-36,36,-72,72]){
      const point={x:facility.door.x+offset,y:facility.door.y+distance};
      if(!pointBlocked(point.x,point.y,12))candidates.push(point);
    }
    const free=candidates.find(point=>tanks.every(other=>other===t||other.hp<=0||other.airborne||dist(point,other)>30));
    const point=free||candidates[0]||groundGoal(facility.door,t);
    t.x=point.x;t.y=point.y;t.navigation=null;t.stepX=t.x;t.stepY=t.y;
    facilityExitLocks.set(t.index,facility.id);
  }
  function leaveFacility(facility){
    positionAtExit(facility,tanks[selected]);
    order=null;pointer=null;
    clearInputs();state.status='playing';hud();return true;
  }
  function start() {
    if(state.status!=='ready') return;
    state.status='playing';clearInputs();hud();
    emit('stage',{message:world.season+' · '+world.name,stage:0,initial:true});
  }
  function pause() {if(state.status==='playing'){state.status='paused';clearInputs();hud();emit('pause',{});}}
  function resume(){if(state.status==='paused'){state.status='playing';clearInputs();hud();emit('resume',{});}}
  function restart(){if(state.status==='won')return false;reset(leaderIndex);start();return true;}
  function canChooseLeader(){
    return state.status==='ready'&&campaign.id==='stage-01'&&state.stage===0&&tanks.filter(t=>t.owned).length===1;
  }
  function select(index) {
    const n=Number(index);
    if(canChooseLeader()&&!tanks[n].owned){
      const old=tanks[selected],next=tanks[n];
      old.owned=false;old.hp=0;
      next.owned=true;next.hp=next.maxHp;next.x=old.x;next.y=old.y;
    }
    if(!Number.isInteger(n)||n<0||n>=4||tanks[n].hp<=0||selected===n||!['playing','ready'].includes(state.status))return;
    tanks[selected].pendingShot=null;
    selected=n;
    if(state.status==='ready')leaderIndex=n;
    order=null;pointer=null;aimVector=null;hud();emit('switch',{index:n,message:roles[n].name+' 전차 선택'});
  }
  function visibleMerit(amount){return Math.floor(amount+1e-8);}
  function awardMerit(t,amount) {
    if(!t||t.hp<=0||amount<=0)return;
    const previousLevel=t.level,previousForm=visualForm(t);
    t.xp=Math.min(t.fieldStartXp+meritPerField,t.xp+amount);
    const total=visibleMerit(t.xp);
    while(t.level<5&&total>=thresholds[formIndex(t.level)+1])t.level+=.5;
    t.flightUnlocked=total>=thresholds[9];
    const nextForm=visualForm(t);
    if(previousForm===nextForm)return;
    if(t.level!==previousLevel){
      const mineDamage=Math.max(0,repairCeiling(t,previousLevel)-t.hp);
      t.maxHp=formStats(t.index,t.level).maxHp;
      t.hp=repairCeiling(t)-Math.max(0,mineDamage-t.maxHp*.22*(t.level-previousLevel));
    }
    if(t.displayedForm===previousForm)t.transformStartedAt=clock();
    const robot=t.level>=3,{rank,formName}=formStats(t.index,nextForm);
    const message=roles[t.index].name+' '+rank+'단계 · '+formName+(t.flightUnlocked?' 변신! (Q로 이륙)':' 변신!');
    emit('upgrade',{x:t.x,y:t.y,index:t.index,level:t.level,rank,robot,formName,flightUnlocked:t.flightUnlocked,message});
    shake=robot?4:2;hudDelay=0;
  }
  function toggleFlight(){
    const t=tanks[selected];
    if(state.status!=='playing'||t.hp<=0)return false;
    if(!t.flightUnlocked){emit('notice',{message:'개인 성장 1,150점으로 10단계에 도달하면 비행할 수 있습니다.'});return false;}
    t.flightRequested=!t.flightRequested;
    t.airborne=t.flightRequested||t.altitude>0;
    t.strike=null;t.punch=0;t.inMeleeRange=false;t.pendingShot=null;t.dash=0;
    hud();emit('flight',{index:t.index,airborne:t.flightRequested,message:t.flightRequested?'날개 전개 · 이륙':'착륙 중'});
    return true;
  }
  function ring(x,y,c,r,life=.38) {circles.push({x,y,c,r,life,total:life});}
  function particles(x,y,c,count,speed=70){
    for(let i=0;i<count;i++){
      const a=Math.random()*TAU, v=(.2+Math.random()*.8)*speed, life=.18+Math.random()*.36;
      sparks.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,c,life,total:life,r:1+Math.random()*2.2});
    }
  }
  function caption(x,y,text,c){if(floats.length<19)floats.push({x,y,text,c,life:.9});}
  function blast(x,y,c,size) {ring(x,y,c,size,.40);particles(x,y,c,16,115);particles(x,y,'#ffdda1',8,90);}
  function hitEnemy(target,power,source,boosted=false) {
    if(target.hp<=0)return;
    if(source===2&&(target.type==='mine'||target.type==='drone'))power*=1.9;
    const damage=Math.min(target.hp,power);
    target.hp-=damage;target.hit=.16;emit('impact',{x:target.x,y:target.y,material:target.type==='infantry'?'soft':'armor'});
    awardMerit(tanks[source],damage/3);
    if(boosted)awardMerit(tanks[3],damage/12);
    if(target.hp>0)return;
    const value=cashDrops[target.type];
    if(value)repairCoins.push({x:target.x,y:target.y,value,id:++serial});
    if(target.site){navigationGrid=null;navigationRevision++;}
    const points=reward[target.type];state.score+=points;hudDelay=0;
    if(target.site)state.sitesTotal++;else state.kills++;
    blast(target.x,screenY(target),'#f09359',target.site?64:target.type==='tank'?46:25);
    if(target.site) {
      shake=Math.max(shake,3.6);
      emit('objective',{message:names[target.type]+' 파괴 · +'+points, type:target.type});
    }
    caption(target.x,screenY(target)-16,'+'+points,'#ffe6a3');emit('blast',{large:!!target.site,x:target.x,y:target.y});
  }
  function hitAlly(t,power,projectile=true) {
    if(t.hp<=0||t.airborne||state.status!=='playing')return;
    if(projectile){
      // Shell impacts remove one hull segment. Paid repairs restore armor, and support mends other damage.
      const intact=clamp(t.hp/repairCeiling(t),0,1);
      t.hitsTaken++;
      t.hp=repairCeiling(t)*intact;
    }else{
      t.hp=Math.max(0,t.hp-power*(1-formStats(t.index,t.level).defense/100));
    }
    t.hit=.15;hudDelay=0;emit('impact',{x:t.x,y:t.y,material:'armor',ally:true});
    if(t.hp>0)return;
    t.destroyedStage=state.stage;t.moving=false;t.strike=null;t.pendingShot=null;
    blast(t.x,t.y,'#d79661',30);emit('blast',{large:false,x:t.x,y:t.y});
    if(t.index===leaderIndex){
      for(const other of tanks)if(other.hp>0){
        other.hp=0;other.destroyedStage=state.stage;other.strike=null;
        other.flightRequested=false;other.airborne=false;other.altitude=0;
        blast(other.x,other.y,'#d79661',30);
      }
      state.status='lost';redeployIn=redeployDelay;order=null;clearInputs();hud();
      emit('lost',{message:roles[leaderIndex].name+' 주 기체 격파 · 첫 전장으로 복귀합니다.'});
    }else{
      const wasSelected=t.index===selected;
      if(wasSelected)select(leaderIndex);
      emit('notice',{message:roles[t.index].name+' 격파 · '+(wasSelected?'주 기체로 조종 전환':'남은 분대로 작전을 계속합니다.')});
      hud();
    }
  }
  function ability() {
    if(state.status!=='playing'||clearClock>0)return false;
    const t=tanks[selected],i=t.index;
    if(t.hp<=0||t.cool>.05)return false;
    t.cool=roles[i].cool;
    if(i===0){
      let dx=(keys.has('right')?1:0)-(keys.has('left')?1:0),dy=(keys.has('down')?1:0)-(keys.has('up')?1:0);
      t.dashAngle=dx||dy?Math.atan2(dy,dx):t.aim;t.dash=.35;
      pulse(t,90,75);ring(t.x,t.y,C[i],97);
    } else if(i===1) {t.burst=5;t.wait=0;ring(t.x,t.y,C[i],65);}
    else if(i===2) {
      shield=5;scanTime=1;ring(t.x,t.y,C[i],176,.7);
      for(const e of enemies) if(e.hp>0&&(e.type==='drone'||e.type==='mine')&&dist(t,e)<180)hitEnemy(e,100,2);
    } else {
      for(const ally of tanks) if(ally.hp>0&&dist(t,ally)<295){
        repairAlly(t,ally,ally.maxHp*.40);ally.boost=5;
        if(ally!==t)links.push({a:t,b:ally,life:.85,c:C[3]});
        caption(ally.x,ally.y-17,'정비',C[3]);
      }
      ring(t.x,t.y,C[3],282,.7);
    }
    hud();emit('ability',{index:i,message:roles[i].skill});return true;
  }
  function smoke() {
    const t=tanks[selected];
    if(state.status!=='playing'||clearClock>0||t.hp<=0||t.smokeWait>0)return false;
    const a=aimVector?Math.atan2(aimVector.y,aimVector.x):pointer&&dist(t,pointer)>1?angle(t,pointer):t.aim;
    const dx=Math.cos(a),dy=Math.sin(a);
    let range=5*Art.footstepLength(t.level)*characterScale;
    if(Math.abs(dx)>.0001)range=Math.min(range,((dx>0?W-8:8)-t.x)/dx);
    if(Math.abs(dy)>.0001)range=Math.min(range,((dy>0?H-8:8)-t.y)/dy);
    smokeGrenades.push({sx:t.x,sy:screenY(t),x:t.x+dx*range,y:t.y+dy*range,age:0,
      flight:smokeFlight,duration:smokeDuration,radius:smokeRadius,seed:t.index*13+state.time*7});
    t.smokeWait=smokeCooldown;hud();
    emit('smoke',{x:t.x,y:t.y,index:t.index,message:'연막탄 발사'});return true;
  }
  function smokeBlocks(a,b) {
    return smokeGrenades.some(c=>c.age>=c.flight&&c.age<c.flight+c.duration&&
      (dist(a,c)<=c.radius||segmentHit(a.x,a.y,b.x,b.y,c,c.radius)!==null));
  }
  function underSmokeCover(t) {
    if(!smokeGrenades.length)return false;
    if(smokeBlocks(t,t))return true;
    let nearbyScreened=false,hasObserver=false,allScreened=true;
    for(const v of [...enemies,...sites]){
      if(v.hp<=0||v.type==='mine'||v.site&&v.type!=='turret'&&v.type!=='hq')continue;
      const blocked=smokeBlocks(v,t);
      hasObserver=true;if(!blocked)allScreened=false;
      if(dist(t,v)<=(v.site?490:440)){
        if(!blocked)return false;
        nearbyScreened=true;
      }
    }
    return nearbyScreened||hasObserver&&allScreened;
  }
  function quietApproach(t,target,explicitAttack) {
    return smokeGrenades.length>0&&!explicitAttack&&(underSmokeCover(t)||target&&smokeBlocks(t,target));
  }
  function pulse(t,r,dmg) {
    for(const v of [...enemies,...sites])if(v.hp>0&&dist(t,v)<r+bodySize[v.type])hitEnemy(v,dmg*(1+(t.level-1)*.17),t.index);
  }
  function move(t,dx,dy,speed,dt) {
    const m=Math.hypot(dx,dy);
    if(m<.001)return;
    const travel=speed*dt,steps=Math.max(1,Math.ceil(travel/8)),stepX=dx/m*travel/steps,stepY=dy/m*travel/steps;
    const radius=t.type==='ally'?allyBodyRadius:bodySize[t.type]||9;
    if(!t.airborne&&pointBlocked(t.x,t.y,radius)){
      const safe=groundGoal(t,t,radius+.2);t.x=safe.x;t.y=safe.y;t.navigation=null;
    }
    for(let i=0;i<steps;i++){
      const x=clamp(t.x+stepX,29,W-29),y=clamp(t.y+stepY,32,H-30);
      if(t.airborne||!pointBlocked(x,t.y,radius))t.x=x;
      if(t.airborne||!pointBlocked(t.x,y,radius))t.y=y;
    }
    t.angle=turn(t.angle,Math.atan2(dy,dx),5.8,dt);t.moving=true;
  }
  function advanceGait(t,fromX,fromY,dt) {
    const dx=t.x-fromX,dy=t.y-fromY,step=Math.hypot(dx,dy);
    // Only voluntary travel starts a step. A collision correction at rest does not.
    t.moving=t.moving&&step>.001;
    if(t.airborne){t.gaitWeight=0;return;}
    if(t.moving){
      const rigScale=t.type==='tank'&&t.tier>1?hostileRigScale:characterScale;
      t.gaitDistance+=step/rigScale;t.moveX=dx/step;t.moveY=dy/step;
    }
    t.gaitWeight=clamp(t.gaitWeight+(t.moving?1:-1)*dt/.12,0,1);
  }
  function commandPoint(x,y,from) {
    return groundGoal({x,y},from);
  }

  function navigateTo(t,point,speed,dt,stopAt=0) {
    if(dt<=0)return false;
    const radius=t.type==='ally'?allyBodyRadius:bodySize[t.type]||9;
    if(!t.airborne&&pointBlocked(t.x,t.y,radius)){
      const safe=groundGoal(t,t,radius+.2);t.x=safe.x;t.y=safe.y;t.navigation=null;
    }
    const clearance=radius-.01;
    const gap=dist(t,point);
    if(gap<=stopAt+.1)return true;
    // End at attack range, or at the nearest playable spot around a solid facility.
    const goal=commandPoint(point.x-(point.x-t.x)*stopAt/gap,point.y-(point.y-t.y)*stopAt/gap,t);
    const remaining=dist(t,goal);
    if(remaining<.1)return true;
    if(t.airborne||!obstruction(t,goal,clearance,true)){
      t.navigation=null;move(t,goal.x-t.x,goal.y-t.y,Math.min(speed,remaining/dt),dt);return dist(t,goal)<1;
    }
    let nav=t.navigation;
    if(nav){
      nav.stalled=nav.last&&dist(nav.last,t)<.1?(nav.stalled||0)+dt:0;
      nav.last={x:t.x,y:t.y};
    }
    const retry=nav&&((!nav.path.length&&clock()-nav.at>.65)||nav.stalled>.45);
    if(!nav||nav.revision!==navigationRevision||retry||dist(nav.goal,goal)>24&&clock()-nav.at>.35){
      nav=t.navigation={goal,path:routeTo(t,goal),next:0,at:clock(),revision:navigationRevision,last:{x:t.x,y:t.y},stalled:0};
    }
    if(!nav.path.length)return false;
    while(nav.next<nav.path.length-1&&dist(t,nav.path[nav.next])<.1)nav.next++;
    while(nav.next+1<nav.path.length&&!obstruction(t,nav.path[nav.next+1],clearance,true))nav.next++;
    const waypoint=nav.path[nav.next],length=dist(t,waypoint);
    move(t,waypoint.x-t.x,waypoint.y-t.y,Math.min(speed,length/dt),dt);
    return false;
  }

  function nearby(entity,targets,range=Infinity,visibleOnly=false) {
    let best=null,min=range;
    for(const v of targets)if(v.hp>0&&(!visibleOnly||!smokeBlocks(entity,v)&&!obstruction(entity,v))){
      const d=dist(entity,v);if(d<min){min=d;best=v;}
    }
    return best;
  }
  function targetFor(owner,visibleOnly=true) {
    let best=null,rank=Infinity,reachable=false;
    const view=cameraView(),ownerVisible=inCamera(owner,view);
    for(const v of [...enemies,...sites]){
      if(v.hp<=0||visibleOnly&&(smokeBlocks(owner,v)||obstruction(owner,v)))continue;
      if(visibleOnly&&ownerVisible&&!inCamera(v,view))continue;
      const d=dist(owner,v),inRange=d<=roles[owner.index].range;
      const weight=v.site?1.03:owner.index===2&&(v.type==='drone'||v.type==='mine')?.75:1;
      const priority=d*weight+(v.type==='mine'&&owner.index!==2?95:0);
      if(inRange&&!reachable||inRange===reachable&&priority<rank){
        best=v;rank=priority;reachable=inRange;
      }
    }
    return best;
  }
  function handWorld(t,side,extension=0,weapon=false) {
    const art=window.Art, level=visualForm(t), a=t.aim;
    const local=weapon?art.weaponPoint(level,side,t.index,a,t):art.handPoint(level,side,extension,t.index,a,t.strike?.endpoint);
    const ca=Math.cos(a),sa=Math.sin(a);
    return {x:t.x+(ca*local.x-sa*local.y)*characterScale,y:t.y+(sa*local.x+ca*local.y)*characterScale};
  }
  function updateFiringPose(actor,aiming,dt){
    const raising=aiming||actor.flash>0;
    actor.aimLift=clamp(actor.aimLift+(raising?dt/armRaiseSeconds:-dt/.24),0,1);
    actor.shotRecoil=actor.flash>0?Math.sin(Math.PI*clamp(1-actor.flash/.11,0,1)):0;
    return actor.aimLift===1;
  }
  function fire(owner,a,friendly,targetPoint=null) {
    if(!friendly&&targetPoint&&inCamera(targetPoint)&&!inCamera(owner))return false;
    const i=owner.index??-1, r=roles[i], rapid=i===1&&friendly;
    const enemyPower=owner.site||owner.type==='tank'?13:owner.type==='drone'?7:5;
    const dmg=friendly?formStats(i,owner.level).combatPower:Math.round(enemyPower*(1+((owner.tier||1)-1)*.13));
    const speed=friendly?(rapid?755:i===0?615:647):owner.site?275:owner.type==='infantry'?282:246;
    let x,y;
    const robotShot=friendly?owner.level>=3:owner.type==='tank'&&enemyForm(owner)>=3;
    let firingHand=rightHand;
    if(robotShot)owner.shotRecoil=0;
    else if(friendly||owner.type==='tank'&&owner.tier>1){
      owner.hand=-owner.hand;firingHand=owner.hand;
    }
    if(friendly){
      const muzzle=handWorld(owner,firingHand,0,true);x=muzzle.x;y=muzzle.y;

    }else if(owner.type==='tank'&&enemyForm(owner)>1){
      const muzzle=Art.weaponPoint(enemyForm(owner),firingHand,hostileRigRole,a,owner);
      const ca=Math.cos(a),sa=Math.sin(a);
      x=owner.x+(ca*muzzle.x-sa*muzzle.y)*hostileRigScale;
      y=owner.y+(sa*muzzle.x+ca*muzzle.y)*hostileRigScale;

    }else{
      const offset=owner.site?24:(owner.type==='infantry'?10:24)*characterScale;
      x=owner.x+Math.cos(a)*offset;y=owner.y+Math.sin(a)*offset;
    }
    if(friendly&&targetPoint?.clientX!==undefined)targetPoint=clickedHostile(targetPoint)||targetPoint;
    if(targetPoint&&obstruction(owner,targetPoint))return false;
    const z=owner.altitude||0;
    let vx=Math.cos(a)*speed,vy=Math.sin(a)*speed,vz=0;
    if(targetPoint&&(friendly||owner.airborne||targetPoint.altitude||owner.type==='tank'&&owner.tier>1)){
      const dx=targetPoint.x-x,dy=targetPoint.y-y,dz=(targetPoint.altitude||0)-z;
      const span=Math.hypot(dx,dy,dz);
      if(span>1){vx=dx*speed/span;vy=dy*speed/span;vz=dz*speed/span;a=Math.atan2(vy-vz,vx);}
    }
    if(!friendly&&targetPoint&&smokeGrenades.length){
      const length=Math.hypot(vx,vy),span=dist({x,y},targetPoint);
      const barrelEnd=length?{x:x+vx*span/length,y:y+vy*span/length}:targetPoint;
      if(smokeBlocks(owner,targetPoint)||smokeBlocks(owner,barrelEnd))return false;
    }
    const bulletRange=friendly?r.range*1.09:558;
    shots.push({id:++projectileSerial,weapon:friendly?(rapid?'machine':'cannon'):owner.type==='infantry'?'rifle':'cannon',x,y,z,origin:{x:owner.x,y:owner.y},vx,vy,vz,a,range:bulletRange,travel:0,source:i,friendly,dmg,
      boosted:friendly&&i!==3&&owner.boost>0,
      c:friendly?C[i]:'#ff865b',r:friendly?(rapid?2.1:i===0?4:2.7):3.2});
    owner.flash=.11;
    if(friendly)owner.energy=Math.max(0,owner.energy-(rapid?.035:.15));
    if(friendly&&i===selected)emit('shot',{index:i,role:i,hand:firingHand,shotId:projectileSerial,x,y,source:'ally',weapon:rapid?'machine':'cannon'});
    return true;
  }
  function isCharacter(v){return !v.site&&v.type!=='mine';}
  function punchReach(t,side){
    const tip=window.Art.handPoint(t.level,side,1,t.index,t.aim);
    return Math.hypot(tip.x,tip.y)*characterScale;
  }
  function meleeTarget(t,list,charactersOnly=false,aimPoint=null,aimAngle=null,visibleOnly=false) {
    if(t.level<3||t.airborne)return null;
    const reach=punchReach(t,-t.hand)+fistRadius;
    let nearest=null,best=Infinity;
    for(const v of list){
      if(v.hp<=0||v.airborne||(charactersOnly&&!isCharacter(v))||obstruction(t,v)||visibleOnly&&smokeBlocks(t,v))continue;
      const radius=bodySize[v.type],gap=dist(t,v)-radius;
      if(gap>reach)continue;
      if(aimAngle!==null){
        const aimedAt=aimPoint&&dist(aimPoint,v)<=radius+4;
        const offset=angle(t,v)-aimAngle,d=dist(t,v);
        if(!aimedAt&&d>radius&&(Math.cos(offset)<.4||Math.abs(Math.sin(offset))*d>radius+fistRadius))continue;
      }
      if(gap<best){nearest=v;best=gap;}
    }
    return nearest;
  }
  function trackPunch(t,swing) {
    const target=swing.target, d=dist(t,target);
    if(d>.01)swing.aim=angle(t,target);
    t.aim=swing.aim;
    // Shorten the jab for an overlapping opponent. Art and collisions share this endpoint.
    const depth=d>bodySize[target.type]?d-bodySize[target.type]*.55:d;
    swing.endpoint.x=Math.min(depth,swing.reach)/characterScale;
  }
  function startPunch(t,v) {
    t.pendingShot=null;t.aimLift=0;t.shotRecoil=0;
    t.hand=-t.hand;t.punch=0;t.flash=0;
    const swing={target:v,aim:t.aim,age:0,hit:false,reach:punchReach(t,t.hand),endpoint:{x:0,y:0}};
    t.strike=swing;
    trackPunch(t,swing);
    swing.previous=handWorld(t,t.hand);
    t.punchWait=[.49,.35,.5,.52][t.index]*(t.index===selected?1:1.6)/(t.boost>0?1.2:1);
    t.wait=Math.max(t.wait,punchDuration);
    hudDelay=0;
  }
  function fistContact(from,to,target){
    // First intersection of the swept fist and the enemy's circular body.
    const dx=to.x-from.x,dy=to.y-from.y,ox=from.x-target.x,oy=from.y-target.y;
    const bodyRadius=bodySize[target.type],radius=bodyRadius+fistRadius;
    const c=ox*ox+oy*oy-radius*radius;
    let u=0;
    if(c>0){
      const a=dx*dx+dy*dy,b=ox*dx+oy*dy,discriminant=b*b-a*c;
      if(a<1e-8||b>=0||discriminant<0)return null;
      u=(-b-Math.sqrt(discriminant))/a;
      if(u>1)return null;
    }
    const x=ox+dx*u,y=oy+dy*u;
    const scale=Math.min(1,bodyRadius/Math.max(.001,Math.hypot(x,y)));
    return {x:target.x+x*scale,y:target.y+y*scale};
  }
  function updatePunch(t,dt) {
    const swing=t.strike,target=swing.target;
    swing.age+=dt;
    const f=Math.min(1,swing.age/punchDuration);
    if(!swing.hit&&target.hp>0&&f<=.62)trackPunch(t,swing);
    else t.aim=swing.aim;
    // A brief wind-up, a forward jab, a held fist, then recovery.
    const drive=clamp((f-.13)/.36,0,1);
    t.punch=f<=.62?drive*drive*(3-2*drive):Math.cos((f-.62)/.38*Math.PI*.5);
    const next=handWorld(t,t.hand,t.punch);
    if(!swing.hit&&target.hp>0&&f>=.30&&f<=.62){
      const contact=fistContact(swing.previous,next,target);
      if(contact){
        swing.hit=true;
        hitEnemy(target,formStats(t.index,t.level).meleePower,t.index);
        ring(contact.x,contact.y,'#ffe6a3',16,.13);particles(contact.x,contact.y,'#fff0ca',8,105);
        if(t.index===selected)shake=Math.max(shake,1.4);emit('punch',{index:t.index,hand:t.hand,x:t.x,y:t.y});
      }
    }
    swing.previous=next;
    if(f>=1){t.punch=0;t.strike=null;}
  }
  function updateTanks(dt) {
    const lead=tanks[selected], hostiles=[...enemies,...sites].filter(e=>e.hp>0), support=tanks[3], guard=tanks[2];
    if(order?.target && order.target.hp<=0)order=null;
    let follower=0;
    tanks.forEach((t,i)=>{
      if(t.hp<=0)return;
      const own=t===lead, r=roles[i];
      t.stepX=t.x;t.stepY=t.y;t.moving=false;t.wait-=dt;t.punchWait=Math.max(0,t.punchWait-dt);t.cool=Math.max(0,t.cool-dt);
      t.burst=Math.max(0,t.burst-dt);t.boost=Math.max(0,t.boost-dt);t.hit=Math.max(0,t.hit-dt);t.flash=Math.max(0,t.flash-dt);
      const designated=own?order?.target:null;
      const manualTrigger=own&&(mouseFiring||buttonFiring||keys.has('fire'));
      const explicitAttack=own&&(designated||manualTrigger||t.pendingShot);
      const candidate=designated||targetFor(t,!explicitAttack);
      let quiet=quietApproach(t,candidate,explicitAttack);
      const nearbyEnemy=quiet?null:meleeTarget(t,enemies,true,null,null,!explicitAttack);
      let wantShot=false;
      if(own){
        let dx=(keys.has('right')?1:0)-(keys.has('left')?1:0),dy=(keys.has('down')?1:0)-(keys.has('up')?1:0);
        if(t.dash>0){
          t.dash=Math.max(0,t.dash-dt);
          move(t,Math.cos(t.dashAngle),Math.sin(t.dashAngle),515,dt);
          particles(t.x,t.y,C[0],1,32);
          if(t.dash===0){pulse(t,109,91);ring(t.x,t.y,C[0],114,.58);shake=2;}
        }
        else {
          const speed=r.speed*(t.level>=3?1.13:1);
          if(dx||dy)move(t,dx,dy,speed,dt);
          else if(order?.point){
            if(navigateTo(t,order.point,speed,dt))order=null;
          }else if(!nearbyEnemy && designated && (dist(t,designated)>r.range||obstruction(t,designated))){
            navigateTo(t,designated,speed,dt,obstruction(t,designated)?0:r.range-2);
          }
        }
        // Pointer coordinates have already been converted to world space by the client.
        if(mouseFiring&&pointer) {t.aim=aimAngle(t,pointer);wantShot=true;}
        else if(aimVector){t.aim=Math.atan2(aimVector.y,aimVector.x);wantShot=buttonFiring||keys.has('fire');}
        else if(designated){t.aim=aimAngle(t,designated);wantShot=dist(t,designated)<=r.range;}
        else if(keys.has('fire')||buttonFiring){t.aim=candidate?aimAngle(t,candidate):t.angle;wantShot=true;}
        else if(candidate&&dist(t,candidate)<=r.range){
          const bearing=aimAngle(t,candidate);t.aim=turn(t.aim,bearing,5.5,dt);
          wantShot=Math.cos(t.aim-bearing)>.99;
        }else if(pointer){t.aim=aimAngle(t,pointer);}
        else {t.aim=turn(t.aim,t.angle,5.5,dt);}
      }else{
        const formation=[[-78,-70],[-77,75],[-127,5]][follower++];
        const shift={x:clamp(lead.x+formation[0],30,W-30),y:clamp(lead.y+formation[1],35,H-35)};
        const d=dist(t,shift);
        if(d>8&&(!nearbyEnemy||dist(t,lead)>320))navigateTo(t,shift,Math.min(r.speed*1.25,d*3.1),dt);
        if(candidate&&dist(t,candidate)<=r.range){
          t.aim=turn(t.aim,aimAngle(t,candidate),5.6,dt);wantShot=Math.cos(t.aim-aimAngle(t,candidate))>.99;
        }else{t.aim=turn(t.aim,t.angle,4,dt);}
      }
      const manual=own&&(mouseFiring&&pointer||aimVector);
      if(t.moving)quiet=quietApproach(t,candidate,explicitAttack);
      if(quiet||!explicitAttack&&t.strike&&smokeBlocks(t,t.strike.target)){
        wantShot=false;t.strike=null;t.punch=0;t.pendingShot=null;
      }
      // A character in physical reach takes priority over distant orders and ranged inputs.
      const threat=quiet?null:t.moving?meleeTarget(t,enemies,true,null,null,!explicitAttack):nearbyEnemy;
      const close=quiet?null:threat||meleeTarget(t,designated&&!manual?[designated]:hostiles,false,own&&mouseFiring?pointer:null,manual?t.aim:null,!explicitAttack);
      t.inMeleeRange=!!close;
      let aimPoint=own&&mouseFiring?pointer:own&&aimVector?null:candidate;
      let readyToFire=true;
      if(t.level>=3){
        if(close||t.strike||!hostiles.length||t.pendingShot?.point?.hp<=0)t.pendingShot=null;
        // Retain a brief manual trigger press while the right arm is lifting.
        if(manualTrigger&&!designated&&!close&&!t.strike&&wantShot&&hostiles.length&&t.wait<=0&&t.aimLift<1){
          t.pendingShot={point:aimPoint,angle:t.aim};
        }else if(!manualTrigger&&!designated&&t.pendingShot){
          aimPoint=t.pendingShot.point;t.aim=aimPoint?aimAngle(t,aimPoint):t.pendingShot.angle;
          wantShot=true;
        }
        const aiming=wantShot&&!close&&!t.strike&&hostiles.length>0&&(own||t.wait<=armRaiseSeconds+.04);
        readyToFire=updateFiringPose(t,aiming,dt);
      }
      if(!t.strike&&close&&t.punchWait<=0&&(threat||wantShot||!own)){
        startPunch(t,close);
      }else if(!t.strike&&!close&&t.wait<=0&&hostiles.length>0&&wantShot&&readyToFire){
        fire(t,t.aim,true,aimPoint);
        t.pendingShot=null;
        const haste=(t.burst>0?1.8:1)*(t.boost>0?1.38:1);
        t.wait=r.rate*(own?1:2.5)/haste;
      }
      if(support.hp>0&&dist(t,support)<222&&t.hp<repairCeiling(t)) {
        repairAlly(support,t,dt*(i===3?.95:2.3));
      }
    });
    if(guard.hp>0&&!underSmokeCover(guard)){
      scanTime-=dt;
      if(scanTime<=0){
        scanTime=shield>0?.35:1.4;
        const e=nearby(guard,enemies.filter(v=>v.type==='drone'||v.type==='mine'),shield>0?166:110,true);
        if(e){links.push({a:guard,b:e,life:.16,c:C[2]});hitEnemy(e,shield>0?60:16,2);}
      }
    }
    shield=Math.max(0,shield-dt);
    separateAllies();
    for(const t of tanks)if(t.hp>0){
      advanceGait(t,t.stepX,t.stepY,dt);
      if(t.moving)t.energy=Math.max(0,t.energy-dt*.28);
      t.concealed=underSmokeCover(t);
      // Resolve contact using the same final, collision-corrected position as the sprite.
      if(t.strike)updatePunch(t,dt);
    }
  }
  function separateAllies(){
    for(let a=0;a<tanks.length;a++)for(let b=a+1;b<tanks.length;b++){
      const u=tanks[a],v=tanks[b];if(u.hp<=0||v.hp<=0||u.airborne!==v.airborne)continue;
      let dx=v.x-u.x,dy=v.y-u.y,d=Math.hypot(dx,dy);
      if(d>=29*characterScale)continue;
      if(d<.01){dx=1;dy=0;d=1;}
      const n=(29*characterScale-d)*.54;
      const ux=clamp(u.x-dx/d*n,29,W-29),uy=clamp(u.y-dy/d*n,32,H-30);
      const vx=clamp(v.x+dx/d*n,29,W-29),vy=clamp(v.y+dy/d*n,32,H-30);
      if(u.airborne||!pointBlocked(ux,uy,allyBodyRadius)){u.x=ux;u.y=uy;}
      if(v.airborne||!pointBlocked(vx,vy,allyBodyRadius)){v.x=vx;v.y=vy;}
    }
    for(const t of tanks)if(t.hp>0&&!t.airborne&&pointBlocked(t.x,t.y,allyBodyRadius)){
      if(!pointBlocked(t.stepX,t.stepY,allyBodyRadius)){t.x=t.stepX;t.y=t.stepY;}
      else{const spot=groundGoal(t,t,allyBodyRadius+.2);t.x=spot.x;t.y=spot.y;}
      t.navigation=null;
    }
  }
  function updateEnemies(dt) {
    const diff=Math.floor(state.stage/fieldsPerSeason),vulnerable=tanks.filter(t=>t.hp>0&&!t.airborne);
    const view=cameraView();
    for(const e of enemies){
      if(e.hp<=0)continue;
      const startX=e.x,startY=e.y;
      e.wait-=dt;e.hit=Math.max(0,e.hit-dt);e.flash=Math.max(0,e.flash-dt);e.moving=false;
      const target=nearby(e,vulnerable.filter(t=>e.type==='mine'||!smokeBlocks(e,t))),d=target?dist(e,target):Infinity;
      if(!target){
        if(e.type==='tank'&&enemyForm(e)>=3)updateFiringPose(e,false,dt);
        continue;
      }
      if(e.type==='mine'){
        if(d<38){blast(e.x,e.y,'#ff9057',59);e.hp=0;
          for(const t of tanks)if(t.hp>0&&dist(e,t)<66)hitAlly(t,shield>0?6:28,false);
          if(state.status!=='playing')return;}
        continue;
      }
      const needsRaisedArm=e.type==='tank'&&enemyForm(e)>=3;
      const readyToFire=!needsRaisedArm||updateFiringPose(e,d<=440&&e.wait<=armRaiseSeconds+.04,dt);
      const a=aimAngle(e,target),direction=angle(e,target);e.aim=turn(e.aim,a,4.4,dt);e.angle=turn(e.angle,direction,3.3,dt);
      const prefer=e.type==='infantry'?240:e.type==='drone'?160:290;
      const enterView=inCamera(target,view)&&!inCamera(e,view);
      if(d>prefer||obstruction(e,target)||enterView){
        const sp=e.type==='infantry'?36:e.type==='drone'?64:43;
        const stopAt=enterView?Math.min(prefer-1,Math.min(view.w,view.h)*.3):prefer-1;
        navigateTo(e,target,sp,dt,obstruction(e,target)?0:stopAt);
      }else if(e.type==='drone'){
        const sway=Math.sin(clock()*1.4+e.stride);move(e,0,sway,Math.abs(sway)*22,dt);
      }
      if(e.wait<=0&&d<=440&&!obstruction(e,target)&&readyToFire&&Math.cos(e.aim-a)>.99&&fire(e,e.aim,false,target)){
        e.wait=(e.type==='tank'?2.6:e.type==='drone'?1.85:2.1)*(1-diff*.065)+Math.random()*.28;
      }
      if(!e.airborne&&(e.type==='infantry'||(e.type==='tank'&&e.tier>1)))advanceGait(e,startX,startY,dt);
    }
    for(const s of sites){
      if(s.hp<=0)continue;s.wait-=dt;s.flash=Math.max(0,s.flash-dt);s.hit=Math.max(0,s.hit-dt);
      if(s.type!=='turret'&&s.type!=='hq')continue;
      const target=nearby(s,vulnerable,490,true);
      if(target){
        const bearing=angle(s,target);s.aim=turn(s.aim,bearing,2.1,dt);
        if(s.wait<=0&&Math.cos(s.aim-bearing)>.99&&fire(s,s.aim,false,target))s.wait=(s.type==='hq'?1.45:2.05)*(1-diff*.05);
      }
    }
  }
  function segmentHit(x,y,nx,ny,v,r) {
    const dx=nx-x,dy=ny-y,l=dx*dx+dy*dy;
    if(l<.001)return null;
    const u=clamp(((v.x-x)*dx+(v.y-y)*dy)/l,0,1);
    return Math.hypot(x+u*dx-v.x,y+u*dy-v.y)<=r?u:null;
  }
  function shotContact(s,nx,ny,nz,v,r) {
    if(!s.z&&!nz&&!v.altitude)return segmentHit(s.x,s.y,nx,ny,v,r);
    const dx=nx-s.x,dy=ny-s.y,dz=nz-(s.z||0);
    const ox=v.x-s.x,oy=v.y-s.y,oz=(v.altitude||0)-(s.z||0);
    const length=dx*dx+dy*dy+dz*dz;
    const u=length?clamp((ox*dx+oy*dy+oz*dz)/length,0,1):0;
    return Math.hypot(ox-u*dx,oy-u*dy,oz-u*dz)<=r?u:null;
  }
  function updateShots(dt){
    const hostile=[...sites,...enemies].filter(v=>v.hp>0);
    shots=shots.filter(s=>{
      if(state.status!=='playing')return false;
      const nx=s.x+s.vx*dt,ny=s.y+s.vy*dt,nz=(s.z||0)+(s.vz||0)*dt,guard=tanks[2];
      if(!s.friendly&&shield>0&&guard.hp>0&&segmentHit(s.x,s.y,nx,ny,guard,142)!==null){
        awardMerit(guard,3);
        particles(nx,ny,C[2],4,50);return false;
      }
      let first=null,uMin=Infinity;
      for(const v of (s.friendly?hostile:tanks))if(v.hp>0&&(s.friendly||!v.airborne)){
        const r=(s.friendly?bodySize[v.type]:allyBodyRadius)+s.r;
        const u=shotContact(s,nx,ny,nz,v,r);
        if(u!==null&&u<uMin){first=v;uMin=u;}
      }
      const wall=obstruction(s,{x:nx,y:ny,z:nz},s.r*.6,false,true);
      if(wall&&wall.u<=uMin){
        particles(s.x+(nx-s.x)*wall.u,s.y+(ny-s.y)*wall.u-((s.z||0)+(nz-(s.z||0))*wall.u),'#baaa86',4,38);
        return false;
      }
      if(first){
        const x=s.x+(nx-s.x)*uMin,y=s.y+(ny-s.y)*uMin;
        if(!s.friendly&&(smokeBlocks(s,{x,y})||smokeBlocks(s.origin||s,first)))return false;
        const z=(s.z||0)+(nz-(s.z||0))*uMin;
        particles(x,y-z,s.c,6,65);
        if(s.friendly){
          hitEnemy(first,s.dmg,s.source,s.boosted);
          if(s.source===0){
            ring(x,y-z,'#ffb765',24,.18);
            for(const v of hostile)if(v!==first&&v.hp>0&&Math.hypot(v.x-x,v.y-y,(v.altitude||0)-z)<41)hitEnemy(v,s.dmg*.45,0,s.boosted);
          }
        }else hitAlly(first,s.dmg);
        return false;
      }
      if(nz<0||!s.friendly&&smokeBlocks(s,{x:nx,y:ny}))return false;
      s.x=nx;s.y=ny;s.z=nz;s.travel+=Math.hypot(s.vx,s.vy,s.vz||0)*dt;
      return s.x>-4&&s.x<W+4&&s.y>-4&&s.y<H+4&&s.travel<s.range;
    });
  }
  function fx(dt) {
    for(const p of sparks){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=1-.9*dt;p.vy*=1-.9*dt;}
    sparks=sparks.filter(v=>v.life>0);
    for(const c of circles)c.life-=dt;circles=circles.filter(v=>v.life>0);
    for(const l of links)l.life-=dt;links=links.filter(v=>v.life>0);
    for(const f of floats){f.life-=dt;f.y-=dt*24;}floats=floats.filter(v=>v.life>0);
    shake=Math.max(0,shake-dt*10);
  }
  function creditCoins(t,value){
    state.money+=value;
    const message='+'+value.toLocaleString('ko-KR')+'원';
    caption(t.x,screenY(t)-17,message,'#f4d77e');
    emit('pickup',{index:t.index,value,message:roles[t.index].name+' · '+message});
  }
  function collectNearbyCoins(){
    const t=tanks[selected],radius=250;
    if(state.status!=='playing'||t.hp<=0||!repairCoins.length)return;
    let total=0;
    repairCoins=repairCoins.filter(coin=>{
      if(dist(t,coin)>radius)return true;
      total+=coin.value;
      return false;
    });
    if(total){creditCoins(t,total);hud();}
  }
  function updateRepairCoins() {
    if(!repairCoins.length)return;
    let changed=false;
    repairCoins=repairCoins.filter(coin=>{
      let recipient=null,nearest=Infinity;
      for(const t of tanks){
        if(t.hp<=0||t.airborne)continue;
        const gap=dist(t,coin);
        if(gap<=allyBodyRadius+coinRadius&&gap<nearest){recipient=t;nearest=gap;}
      }
      if(!recipient)return true;
      creditCoins(recipient,coin.value);
      changed=true;return false;
    });
    if(changed)hud();
  }
  function moveAfterClear(dt) {
    const t=tanks[selected],fromX=t.x,fromY=t.y,speed=roles[t.index].speed*(t.level>=3?1.13:1);
    const dx=(keys.has('right')?1:0)-(keys.has('left')?1:0),dy=(keys.has('down')?1:0)-(keys.has('up')?1:0);
    t.moving=false;
    if(dx||dy)move(t,dx,dy,speed,dt);
    else if(order?.point&&navigateTo(t,order.point,speed,dt))order=null;
    advanceGait(t,fromX,fromY,dt);
  }
  function advanceField() {
    const oldStage=state.stage,oldSites=sites,oldEnemies=enemies;
    const entry=tanks.map(t=>({x:t.x,y:t.y}));
    setStage(oldStage+1,entry);
    crossing={oldStage,oldSites,oldEnemies,started:clock(),
      offsets:tanks.map((t,i)=>({x:entry[i].x-W-t.x,y:entry[i].y-t.y}))};
    // A click on the exit carries the lead unit just inside the new field.
    if(!keys.has('right'))order={point:{x:tanks[selected].x+55,y:tanks[selected].y}};
    hud();emit('stage',{stage:state.stage,message:stages[state.stage].season+' · '+stages[state.stage].name});
  }
  function incomingOffset() {
    if(!crossing)return 0;
    const p=clamp((clock()-crossing.started)/travelDuration,0,1);
    return W*(1-p*p*(3-2*p));
  }
  function step(dt){
    if(state.status==='lost'){
      if(dialogActive())return;
      fx(dt);redeployIn-=dt;
      if(redeployIn<=0)restart();
      return;
    }
    if(state.status!=='playing')return;
    state.time+=dt;stageClock+=dt;
    if(smokeGrenades.length){
      for(const c of smokeGrenades)c.age+=dt;
      smokeGrenades=smokeGrenades.filter(c=>c.age<c.flight+c.duration);
    }
    if(crossing&&clock()-crossing.started>=travelDuration)crossing=null;
    for(const t of tanks)if(t.hp>0){
      if(t.airborne){
        t.altitude=t.flightRequested?Math.min(flightHeight,t.altitude+dt*90):Math.max(0,t.altitude-dt*90);
        if(!t.flightRequested&&t.altitude===0){
          t.airborne=false;const spot=groundGoal(t,t);t.x=spot.x;t.y=spot.y;t.navigation=null;hudDelay=0;
        }
      }
      t.smokeWait=t.smokeWait>dt+1e-8?t.smokeWait-dt:0;
      while(t.displayedForm<visualForm(t)&&state.time-t.transformStartedAt>=transformSeconds){
        t.displayedForm+=.5;t.transformStartedAt+=transformSeconds;
      }
    }
    if(clearClock>0){
      moveAfterClear(dt);updateRepairCoins();
      fx(dt);clearClock-=dt;
      if(clearClock<=0){
        state.status='won';clearInputs();hud();emit('won',{message:'스테이지 '+campaign.number+' · '+campaign.name+' 완료!'});
      }
      return;
    }
    updateTanks(dt);updateEnemies(dt);
    if(state.status!=='playing')return;
    updateShots(dt);
    if(state.status!=='playing'){shots=[];return;}
    updateRepairCoins();
    updateShopEntry();
    if(state.status!=='playing')return;
    fx(dt);
    advanceWave();
    if(!exitOpen&&state.wave===waveCount&&!enemies.some(liveTroop)&&sites.every(s=>s.hp<=0)){
      const bonus=clearRewards[Math.floor(state.stage/fieldsPerSeason)];
      state.score+=bonus;
      if(state.stage===stages.length-1){
        clearClock=1.75;shots=[];if(!order?.point)order=null;clearInputs(true);
        for(const t of tanks){t.strike=null;t.punch=0;}
        for(const t of tanks)if(t.hp>0&&t.displayedForm<visualForm(t)){
          const lastRevealEnds=t.transformStartedAt+(visualForm(t)-t.displayedForm)*2*transformSeconds;
          clearClock=Math.max(clearClock,lastRevealEnds-clock()+.02);
        }
      }else{
        exitOpen=true;
      }
      emit('clear',{message:stages[state.stage].name+' 확보 · +'+bonus+'점'+(exitOpen?' · 동쪽 출구로 이동하세요.':'')});
      hud();
    }
    if(exitOpen&&tanks[selected].x>=exitX&&!crossing){
      advanceField();
    }
    hudDelay-=dt;if(hudDelay<=0)hud();
  }
  function cameraView(){
    const follow=tanks[selected],blend=incomingOffset()/W;
    const travel=crossing?.offsets[selected];
    const cx=follow.x+(travel?.x||0)*blend,cy=screenY(follow)+(travel?.y||0)*blend;
    const scale=cameraZoom*Math.min(canvas.width/1280,canvas.height/720);
    const w=canvas.width/scale,h=canvas.height/scale;
    return {x:cx-w/2,y:cy-h/2,w,h,scale};
  }
  function inCamera(actor,view=cameraView()){
    const y=screenY(actor),margin=24;
    return actor.x>=view.x+margin&&actor.x<=view.x+view.w-margin&&y>=view.y+margin&&y<=view.y+view.h-margin;
  }
  function enemyHeadHeight(e){
    return (e.type==='tank'?(enemyForm(e)>1?44:26):18)*characterScale;
  }
  function clickedHostile(p){
    let nearest=null,best=Infinity;
    for(const e of enemies){
      if(e.hp<=0)continue;
      const y=screenY(e),d=Math.hypot(e.x-p.x,y-p.y);
      let hit=d<=bodySize[e.type]+3;
      if(!hit&&(e.tier>1||e.airborne)){
        const head=enemyHeadHeight(e);
        hit=e.tier>1&&Math.abs(p.x-e.x)<=19&&Math.abs(p.y-(y-head-7))<=7;
        if(!hit&&e.type==='tank')hit=Art.hostileFormHit(enemyForm(e),p.x-e.x,p.y-y,e.aim,hostileRigScale);
      }
      if(!hit&&e.type==='tank'&&!e.airborne&&e.tier===1){
        const barrel=31*characterScale;
        hit=segmentHit(e.x,e.y,e.x+Math.cos(e.aim)*barrel,e.y+Math.sin(e.aim)*barrel,p,5*characterScale)!==null;
      }
      if(hit&&(!nearest||e.airborne&&!nearest.airborne||!!e.airborne===!!nearest.airborne&&d<best)){nearest=e;best=d;}
    }
    if(nearest)return nearest;
    for(const s of sites){
      if(s.hp<=0)continue;
      const [w,h]=siteFootprints[s.type], dx=Math.abs(s.x-p.x);
      const labelY=s.y-(s.type==='hq'?56:48);
      if((dx<=w&&Math.abs(p.y-s.y)<=h)||(dx<=s.labelWidth/2&&Math.abs(p.y-labelY)<=9))return s;
    }
    return null;
  }
  function issueOrder(p){
    const outside=p.x<0||p.y<0||p.x>W||p.y>H;
    const exitClick=!outside&&exitOpen&&(p.x>=exitX || p.x>=W-115&&Math.abs(p.y-gateY)<=17);
    if(exitClick)p={x:W-29,y:p.y};
    const t=tanks[selected], target=exitClick||clearClock>0?null:clickedHostile(p);
    if(outside&&!target)return;
    t.pendingShot=null;
    const shop=!target&&[...world.shops,...world.restRooms].find(s=>Math.abs(p.x-s.x)<s.w*.65&&p.y>s.y-s.height-s.h/2&&p.y<s.y+s.h/2+24);
    t.navigation=null;
    order=target?{target}:{point:commandPoint(shop?shop.door.x:p.x,shop?shop.door.y:p.y,t)};
    if(t.strike&&!isCharacter(t.strike.target)&&t.strike.target!==target){t.strike=null;t.punch=0;}
  }
  function setInput(raw,pressed) {
    const key=controls[raw];
    if(!key)return;
    if(pressed&&state.status==='playing'){
      keys.add(key);
      if(key!=='fire')order=null;
    }else keys.delete(key);
  }
  function setAim(dx,dy) {
    if(state.status!=='playing')return;
    pointer=null;aimVector=Number.isFinite(dx)&&Number.isFinite(dy)&&Math.hypot(dx,dy)>.08?{x:dx,y:dy}:null;
  }
  function setFire(value){buttonFiring=state.status==='playing'&&!!value;}
  const controls={KeyW:'up',ArrowUp:'up',up:'up',w:'up',KeyS:'down',ArrowDown:'down',down:'down',s:'down',
    KeyA:'left',ArrowLeft:'left',left:'left',a:'left',KeyD:'right',ArrowRight:'right',right:'right',d:'right',
    Space:'fire',' ':'fire',fire:'fire'};

  function progressSummary(){
    const ui=snapshot(),leader=ui.tanks[leaderIndex];
    return {memberLevel:leader.rank,currency:state.money,score:state.score,campaignId:campaign.id,fieldIndex:state.stage,
      status:state.status,completedStages:state.status==='won'?[campaign.id]:[],leaderIndex,selectedIndex:selected,
      characters:ui.tanks.map(t=>({index:t.index,role:t.name,rank:t.rank,level:t.level,xp:t.xp,hp:t.hp,maxHp:t.maxHp,
        energy:t.energy,alive:t.alive,flightUnlocked:t.flightUnlocked}))};
  }
  function checkpoint(){
    return JSON.parse(JSON.stringify({version:1,campaignId:campaign.id,state,tanks,enemies,sites,shots,sparks,circles,links,floats,
      smokeGrenades,repairCoins,serial,projectileSerial,stageClock,clearClock,shield,scanTime,selected,order,exitOpen,crossing,leaderIndex,redeployIn,
      enemyBudget,enemySpawned,reinforcementCredit,eligibleCount,mobileCount,activeShopId:activeShop?.id||null,
      activeRestRoomId:activeRestRoom?.id||null,facilityExitLocks:[...facilityExitLocks],shopMessage,displayTime,shake},
      (key,value)=>key==='navigation'?null:value));
  }
  function restore(saved){
    if(saved?.version!==1||saved.campaignId!==campaign.id||!Number.isInteger(saved.state?.stage)||saved.state.stage<0||saved.state.stage>=stages.length||saved.tanks?.length!==4)
      throw new Error('저장 데이터 형식이 현재 스테이지와 일치하지 않습니다. 관리자에게 문의해 주세요.');
    const data=JSON.parse(JSON.stringify(saved));
    tanks=data.tanks;enemies=data.enemies;sites=data.sites;
    const {level:ignoredLevel,...plainState}=data.state;
    state=plainState;Object.defineProperty(state,'level',{enumerable:true,get:()=>tanks[leaderIndex].level});
    world=stages[state.stage];
    shots=data.shots;sparks=data.sparks;circles=data.circles;links=data.links;floats=data.floats;
    smokeGrenades=data.smokeGrenades;repairCoins=data.repairCoins;
    serial=data.serial;projectileSerial=data.projectileSerial||0;stageClock=data.stageClock;clearClock=data.clearClock;shield=data.shield;scanTime=data.scanTime;
    state.wave??=(data.exitOpen||clearClock>0||state.status==='won')?waveCount:1;
    selected=data.selected;order=data.order;exitOpen=data.exitOpen;crossing=data.crossing;leaderIndex=data.leaderIndex;redeployIn=data.redeployIn;
    // Older saves deployed every role for free. Keep their progression in reserve.
    if(tanks[leaderIndex].owned===undefined)selected=leaderIndex;
    for(const t of tanks){
      t.owned??=t.index===leaderIndex;
      if(!t.owned){t.hp=0;t.destroyedStage=null;t.moving=false;t.strike=null;t.pendingShot=null;}
    }
    enemyBudget=data.enemyBudget;enemySpawned=data.enemySpawned;reinforcementCredit=data.reinforcementCredit;eligibleCount=data.eligibleCount;mobileCount=data.mobileCount;
    activeShop=world.shops.find(s=>s.id===data.activeShopId)||null;
    activeRestRoom=world.restRooms.find(s=>s.id===data.activeRestRoomId)||null;
    facilityExitLocks.clear();for(const [key,value] of data.facilityExitLocks||[])facilityExitLocks.set(key,value);
    shopMessage=data.shopMessage||'';displayTime=data.displayTime||state.time;shake=data.shake||0;
    const resolve=v=>!v?null:v.type==='ally'?tanks[v.index]:v.site?sites.find(s=>s.id===v.id):v.id!==undefined?enemies.find(e=>e.id===v.id):v;
    for(const t of tanks){
      t.navigation=null;
      if(t.strike){t.strike.target=resolve(t.strike.target);if(!t.strike.target){t.strike=null;t.punch=0;}}
      if(t.pendingShot){t.pendingShot.point=resolve(t.pendingShot.point);}
    }
    if(order?.target){order.target=resolve(order.target);if(!order.target)order=null;}
    links=links.map(l=>({...l,a:resolve(l.a),b:resolve(l.b)})).filter(l=>l.a&&l.b);
    buildObstacles();clearInputs();pointer=null;
    if(state.status==='playing')state.status='paused';
    hud();
  }
  function scene(){
    // Strip server-only routing and actor references from the rendering stream.
    const actor=v=>{const {navigation,pendingShot,strike,...plain}=v;return {...plain,strike:strike?{endpoint:strike.endpoint}:null};};
    const point=v=>v?{x:v.x,y:v.y,altitude:v.altitude||0}:null;
    return {state:{status:state.status,stage:state.stage,time:state.time},tanks:tanks.map(actor),enemies:enemies.map(actor),sites,
      shots,sparks,circles,links:links.map(l=>({...l,a:point(l.a),b:point(l.b)})),floats,smokeGrenades,repairCoins,
      selected,leaderIndex,shield,exitOpen,shake,displayTime:state.time,pointer,mouseFiring,
      order:order?.target?{target:actor(order.target)}:order,
      crossing:crossing?{...crossing,oldSites:crossing.oldSites.map(actor),oldEnemies:crossing.oldEnemies.map(actor)}:null};
  }
  const error=message=>Object.assign(new Error(message),{status:400,code:'INVALID_ACTION'});
  const schemas={start:[],pause:[],resume:[],restart:[],select:['index'],input:['key','pressed'],aim:['dx','dy'],
    pointer:['x','y','firing'],order:['x','y','targetId','targetKind'],ability:[],smoke:[],flight:[],collectCoins:[],shopSelect:['index'],buy:['service','unitIndex'],leaveShop:[],leaveRestRoom:[],viewport:['width','height']};
  function dispatch(action){
    if(!action||typeof action!=='object'||Array.isArray(action)||!Object.hasOwn(schemas,action.type))throw error('지원하지 않는 게임 명령입니다.');
    if(Object.keys(action).some(key=>key!=='type'&&!schemas[action.type].includes(key)))throw error('게임 수치나 알 수 없는 값을 직접 보낼 수 없습니다.');
    const finite=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
    switch(action.type){
      case 'start':start();break;
      case 'pause':pause();break;
      case 'resume':resume();break;
      case 'restart':if(state.status!=='lost')throw error('격파된 작전에서만 다시 출격할 수 있습니다.');restart();break;
      case 'select':if(!Number.isInteger(action.index)||action.index<0||action.index>3)throw error('기체 번호가 올바르지 않습니다.');select(action.index);break;
      case 'input':if(!['left','right','up','down','fire'].includes(action.key)||typeof action.pressed!=='boolean')throw error('이동 입력이 올바르지 않습니다.');setInput(action.key,action.pressed);break;
      case 'aim':if(!finite(action.dx,-1,1)||!finite(action.dy,-1,1))throw error('조준 방향이 올바르지 않습니다.');setAim(action.dx,action.dy);break;
      case 'pointer':
        if(!finite(action.x,-W,W*2)||!finite(action.y,-H,H*2)||typeof action.firing!=='boolean')throw error('마우스 위치가 올바르지 않습니다.');
        if(state.status==='playing'){pointer={x:action.x,y:action.y,clientX:0};aimVector=null;mouseFiring=action.firing;}break;
      case 'order':
        if(!finite(action.x,0,W)||!finite(action.y,0,H))throw error('전장 안의 위치를 선택해 주세요.');
        if(state.status!=='playing')break;
        if(action.targetId!==undefined&&action.targetId!==null){
          if(!Number.isSafeInteger(action.targetId)||!['enemy','site'].includes(action.targetKind))throw error('표적 정보가 올바르지 않습니다.');
          const target=(action.targetKind==='site'?sites:enemies).find(v=>v.id===action.targetId&&v.hp>0);
          if(!target)break;
          const t=tanks[selected];t.pendingShot=null;t.navigation=null;order={target};
          if(t.strike&&!isCharacter(t.strike.target)&&t.strike.target!==target){t.strike=null;t.punch=0;}
        }else issueOrder({x:action.x,y:action.y});break;
      case 'ability':ability();break;
      case 'smoke':smoke();break;
      case 'collectCoins':collectNearbyCoins();break;
      case 'flight':toggleFlight();break;
      case 'shopSelect':{
        const t=tanks[action.index];
        if(state.status!=='shopping'||!activeShop||!Number.isInteger(action.index)||!t?.owned||t.hp<=0)throw error('정비할 수 없는 기체입니다.');
        state.shopIndex=t.index;shopMessage=t.role+' 전차를 선택했습니다. 필요한 서비스를 이용하세요.';hud();break;
      }
      case 'buy':
        if(action.unitIndex!==undefined&&action.unitIndex!==(state.shopIndex??selected))throw error('정비할 전차를 다시 확인해 주세요.');
        if(!services.some(s=>s.id===action.service))throw error('정비 서비스가 올바르지 않습니다.');
        buyService(action.service);break;
      case 'leaveShop':leaveShop();break;
      case 'leaveRestRoom':leaveRestRoom();break;
      case 'viewport':
        if(!finite(action.width,240,8192)||!finite(action.height,135,8192)||action.width/action.height<.35||action.width/action.height>4)throw error('화면 크기가 올바르지 않습니다.');
        canvas.width=action.width;canvas.height=action.height;break;
    }
  }
  function advance(dt){
    dt=Math.max(0,Math.min(.1,dt));
    const steps=Math.max(1,Math.ceil(dt/.023));for(let i=0;i<steps;i++)step(dt/steps);
  }
  function carrySquad(previous){
    const source=previous.tanks;
    if(!Array.isArray(source)||source.length!==4)throw new Error('이전 분대 기록을 확인할 수 없습니다.');
    reset(previous.leaderIndex);
    selected=previous.selected;leaderIndex=previous.leaderIndex;
    state.money=previous.state.money;state.score=previous.state.score;state.kills=previous.state.kills;state.sitesTotal=previous.state.sitesTotal;
    for(let i=0;i<4;i++){
      const old=source[i],t=tanks[i];
      for(const key of ['level','xp','hp','maxHp','hitsTaken','energy','flightUnlocked'])t[key]=old[key];
      t.displayedForm=visualForm(t);t.fieldStartXp=t.xp;
      t.owned=old.owned??i===leaderIndex;
      if(!t.owned)t.hp=0;
      t.destroyedStage=t.owned&&t.hp<=0?0:null;
    }
    setStage(0);state.status='ready';hud();
  }
  function testField(index){
    if(!Number.isInteger(index)||!stages[index])throw error('전장 번호를 확인하세요.');
    if(state.status==='lost')throw error('재출격 후 이동하세요.');
    clearInputs();crossing=null;delete state.shopIndex;
    setStage(index);state.status='playing';hud();
    emit('stage',{message:world.season+' · '+world.name,stage:index});
  }
  function suspend(){clearInputs();pointer=null;if(state.status==='playing')state.status='paused';}
  reset();
  return Object.freeze({snapshot:()=>({...snapshot(),campaign:{...campaign,completed:state.status==='won',nextAvailable:false}}),
    scene,checkpoint,restore,carrySquad,testField,summary:progressSummary,dispatch,advance,suspend});
}

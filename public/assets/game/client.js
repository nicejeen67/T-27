/* Browser: drawing and input only. Progress and combat live on the server. */
(() => {
  'use strict';
  const canvas=document.getElementById('arena'),ctx=canvas.getContext('2d');
  const W = 4096, H = 2250, TAU = Math.PI * 2;
  const C = ['#f5bb57', '#55d7cf', '#92aafa', '#b9d975'];
  const stages = window.BattlefieldData.fields;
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
  const baseScale = .75;
  const characterScale = baseScale * (document.documentElement.dataset.phone === 'true' ? 1.5 : 1);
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
  const bodySize = {tank:18*characterScale,infantry:9*baseScale,drone:13*baseScale,mine:12,turret:28,depot:35,airfield:40,hq:42};
  const siteFootprints={turret:[34,29],depot:[45,32],airfield:[55,37],hq:[53,38]};
  const reward = {tank:48,infantry:21,drone:27,mine:17,turret:135,depot:155,airfield:170,hq:240};
  const cashDrops={tank:1000,infantry:1000,drone:1000,mine:1000,turret:5000,depot:10000,airfield:10000,hq:10000},coinRadius=8;
  const services=[
    {id:'repair',name:'장갑 정비',price:5000,description:'포탄 피격 피해 3회분과 해당 내구도를 회복합니다.'},
    {id:'treatment',name:'응급 치료',price:3000,description:'현재 장갑 상태에서 회복 가능한 내구도를 채웁니다.'},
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
  let serial=0, nextWave=0, stageClock=0, clearClock=0, shield=0, scanTime=0, selected=0;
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
  const cameraZoom=1.25 * (document.documentElement.dataset.phone === 'true' ? 1.05 : 1);
  const clock = () => state?.time || 0;


  const hostileRigRole=4,hostileRigScale=.88*characterScale;
  function incomingOffset() {
    if(!crossing)return 0;
    const p=clamp((clock()-crossing.started)/travelDuration,0,1);
    return W*(1-p*p*(3-2*p));
  }
  function line(x1,y1,x2,y2,color,width=1) {
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  }
  function ellipse(x,y,rx,ry,color,fill=true,width=1) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,TAU);
    if(fill){ctx.fillStyle=color;ctx.fill();}else{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  }
  function plate(x,y,w,h) {
    ctx.fillStyle='rgba(14,23,23,.82)';ctx.beginPath();
    if(ctx.roundRect)ctx.roundRect(x,y,w,h,3);else ctx.rect(x,y,w,h);ctx.fill();
  }
  function healthBar(v,y,w,color) {
    const f=clamp(v.hp/v.maxHp,0,1);plate(v.x-w/2-1.5,y-1.5,w+3,5);
    ctx.fillStyle='#34413e';ctx.fillRect(v.x-w/2,y,w,2.3);ctx.fillStyle=color;ctx.fillRect(v.x-w/2,y,w*f,2.3);
  }
  function drawSite(s,t) {
    window.Art?.structure?.(ctx,s.x,s.y,s.type,{t,flash:s.flash,health:s.hp/s.maxHp,destroyed:s.hp<=0,angle:s.aim});
    if(s.hp<=0)return;
    const y=s.y-(s.type==='hq'?56:48);
    ctx.font='600 12px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const name=names[s.type],w=ctx.measureText(name).width+26;
    s.labelWidth=w;
    plate(s.x-w/2,y-9,w,18);ctx.fillStyle='#eeb690';
    ctx.save();ctx.translate(s.x-w/2+10,y);ctx.rotate(Math.PI/4);ctx.fillRect(-2.4,-2.4,4.8,4.8);ctx.restore();
    ctx.fillStyle='#ffdfbe';ctx.fillText(name,s.x+6,y+.5);
    if(s.hp<s.maxHp)healthBar(s,y+12,38,'#f29875');
    if(s.hit>0){ctx.globalAlpha=s.hit/.16*.64;ellipse(s.x,s.y,bodySize[s.type],bodySize[s.type]*.75,'#ffcf8e',false,2);ctx.globalAlpha=1;}
  }
  function enemyHeadHeight(e){
    return e.type==='tank'?(enemyForm(e)>1?44:26)*characterScale:18*baseScale;
  }
  function drawEnemy(e,t) {
    const reinforced=e.tier>1,rigged=reinforced||e.airborne,y=screenY(e);
    if(e.type==='tank')Art.vehicle(ctx,e.x,y,e.angle,e.aim,rigged?hostileRigRole:0,
      {enemy:true,level:enemyForm(e),airborne:e.airborne,winged:e.airborne,robot:enemyForm(e)>=3,scale:rigged?hostileRigScale:.90*characterScale,hand:e.hand,flash:e.flash,t,
       aimLift:e.aimLift,shotRecoil:e.shotRecoil,
       moving:e.moving,gaitDistance:e.gaitDistance,gaitWeight:e.gaitWeight,moveX:e.moveX,moveY:e.moveY,hit:e.hit});
    else if(e.type==='infantry')Art.infantry(ctx,e.x,e.y,e.angle,t+e.stride,e,baseScale);
    else if(e.type==='drone')Art.drone(ctx,e.x,e.y,e.aim,t+e.stride,e.tier,baseScale);
    else Art.mine(ctx,e.x,e.y,t+e.stride);
    const head=enemyHeadHeight(e);
    if(reinforced){
      const y=screenY(e)-head-7;
      plate(e.x-19,y-7,38,13);ctx.fillStyle='#ff7069';
      ctx.beginPath();ctx.moveTo(e.x-17,y-3);ctx.lineTo(e.x-10,y-3);ctx.lineTo(e.x-13.5,y+3);ctx.fill();
      ctx.font='bold 9px ui-monospace, monospace';ctx.textAlign='left';ctx.textBaseline='middle';
      ctx.fillStyle='#ffdcbe';ctx.fillText('Lv.'+(formIndex(e.tier)+1),e.x-8,y-.3);
    }
    if(e.hp<e.maxHp&&e.type!=='mine')healthBar(e,y-head,21,'#f59b80');
    if(e.hit>0){ctx.globalAlpha=e.hit/.16*.7;ellipse(e.x,y,bodySize[e.type]+2,bodySize[e.type]*.8,'#fff4ba',false,2);ctx.globalAlpha=1;}
  }
  function drawAlly(t,now) {
    const i=t.index,own=i===selected,robot=t.level>=3;
    if(t.hp<=0){
      ctx.save();ctx.globalAlpha=.45;ctx.translate(t.x,t.y);ctx.scale(characterScale,characterScale);
      ellipse(0,0,19,12,'#28382c');line(-6,-5,6,5,'#abb3a2',2);line(6,-5,-6,5,'#abb3a2',2);
      ctx.restore();return;
    }
    if(own){
      const stride=state.status==='paused'?0:Math.sin(now*2.5)*1.15;
      ctx.save();ctx.strokeStyle=C[i];ctx.lineWidth=1.4;ctx.globalAlpha=.94;
      for(let k=0;k<4;k++){
        const a=k*Math.PI/2+.28;ctx.beginPath();ctx.ellipse(t.x,t.y,(32+stride)*characterScale,(27+stride)*characterScale,0,a,a+.88);ctx.stroke();
      }
      ctx.restore();
    }
    if(t.burst>.01||t.boost>.01)ellipse(t.x,t.y+2*characterScale,23*characterScale,16*characterScale,t.burst>0?'#88d8d6':'#bdde87',false,1);
    const y=screenY(t);
    const pose={robot,level:visualForm(t),airborne:t.airborne,winged:t.flightUnlocked,hand:t.hand,handSide:t.hand,beamHeight:(canvas.height/cameraView().scale+250)/characterScale,punch:t.punch,punchTarget:t.strike?.endpoint,t:now,flash:t.flash,hit:t.hit,
      aimLift:t.aimLift,shotRecoil:t.shotRecoil,
      moving:t.moving,gaitDistance:t.gaitDistance,gaitWeight:t.gaitWeight,moveX:t.moveX,moveY:t.moveY,scale:characterScale,enemy:false};
    if(t.displayedForm<visualForm(t)){
      const progress=clamp((clock()-t.transformStartedAt)/transformSeconds,0,1);
      Art.transformVehicle(ctx,t.x,y,t.angle,t.aim,i,pose,t.displayedForm,t.displayedForm+.5,progress);
    }else{
      Art.vehicle(ctx,t.x,y,t.angle,t.aim,i,pose);
    }
    if(t.hit>0){ctx.globalAlpha=t.hit/.15*.65;ellipse(t.x,y,22*characterScale,18*characterScale,'#ffafa2',false,1.3);ctx.globalAlpha=1;}
    drawAllyBadge(t);
  }
  function drawAllyBadge(t){
    const i=t.index,own=i===selected;
    let labelHeight=allyLabelHeights[formIndex(t.displayedForm)];
    if(t.displayedForm<visualForm(t)){
      const progress=clamp((clock()-t.transformStartedAt)/transformSeconds,0,1);
      labelHeight+=(allyLabelHeights[formIndex(t.displayedForm)+1]-labelHeight)*progress;
    }
    const cy=screenY(t)-labelHeight*characterScale;
    ctx.textAlign='center';ctx.textBaseline='middle';
    const label=own?'P1':'0'+(i+1);const badgeW=(own?24:20)+(t.concealed?13:0);
    plate(t.x-badgeW/2,cy-9,badgeW,13);ctx.fillStyle=C[i];ctx.font='bold 9px ui-monospace, monospace';
    ctx.fillText(label,t.x-(t.concealed?6:0),cy-2);
    if(t.concealed){
      const x=t.x+badgeW/2-8;
      ctx.beginPath();ctx.moveTo(x-4,cy);ctx.bezierCurveTo(x-7,cy-3,x-4,cy-6,x-2,cy-5);
      ctx.bezierCurveTo(x,cy-8,x+3,cy-6,x+3,cy-4);ctx.bezierCurveTo(x+6,cy-4,x+6,cy,x+3,cy);
      ctx.closePath();ctx.strokeStyle='#d9e3dd';ctx.lineWidth=1;ctx.stroke();
    }
    if(t.hp<t.maxHp)healthBar(t,cy+7,26,C[i]);
  }
  function drawFieldTerrain(index,view) {
    BattleWorld.drawGround(ctx,stages[index],view);
  }
  function drawExit() {
    ctx.save();
    const edge=ctx.createLinearGradient(exitX-22,0,W,0);
    edge.addColorStop(0,'rgba(152,236,175,0)');
    edge.addColorStop(1,'rgba(159,249,187,.33)');
    ctx.fillStyle=edge;ctx.fillRect(exitX-22,0,W-exitX+22,H);
    ctx.strokeStyle='#c3f3be';ctx.lineWidth=2;
    for(let y=62;y<H;y+=100){
      ctx.beginPath();ctx.moveTo(W-21,y-6);ctx.lineTo(W-15,y);ctx.lineTo(W-21,y+6);ctx.stroke();
    }
    const y=gateY-14;
    plate(W-115,y,109,28);
    ctx.fillStyle='#d4ffd0';ctx.font='bold 16px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('동쪽 출구  ›',W-60,gateY);ctx.restore();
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
  // The neighboring field continues the east-west road. Scenery beyond a playable
  // edge remains upright and slightly muted, even when the pilot hugs a corner.
  function drawLandscape(view,now){
    for(let row=Math.floor(view.y/H);row<=Math.floor((view.y+view.h)/H);row++){
      for(let col=Math.floor(view.x/W);col<=Math.floor((view.x+view.w)/W);col++){
        const index=clamp(state.stage+col,0,stages.length-1);
        const active=col===0&&row===0,leaving=col===-1&&row===0&&crossing;
        ctx.save();ctx.translate(col*W,row*H);
        const localView={x:view.x-col*W,y:view.y-row*H,w:view.w,h:view.h};
        drawFieldTerrain(index,localView);
        if(!active&&!leaving){
          for(const object of [...stages[index].decor,...stages[index].shops,...stages[index].restRooms].sort((a,b)=>a.y-b.y)){
            if(objectVisible(object,localView))BattleWorld.paintObject(ctx,object,stages[index],now);
          }
          ctx.fillStyle='rgba(22,31,31,.26)';ctx.fillRect(0,0,W,H);
        }
        ctx.restore();
      }
    }
  }
  function objectVisible(object,view){
    const extent=Math.max(object.w||70,object.h||40,object.height||60)+50;
    return object.x+extent>view.x&&object.x-extent<view.x+view.w&&object.y+extent>view.y&&object.y-extent<view.y+view.h;
  }
  function render(now) {
    const w=canvas.width,h=canvas.height;if(!w||!h)return;
    const view=cameraView(),scale=view.scale;
    // A terrain cache can be unavailable after a canvas/context reset. Never
    // rely on its drawImage call to erase the preceding frame's moving objects.
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle=world.palette.ground;ctx.fillRect(0,0,w,h);ctx.beginPath();
    ctx.save();ctx.setTransform(scale,0,0,scale,-view.x*scale,-view.y*scale);
    drawLandscape(view,now);
    const offset=incomingOffset();
    if(crossing){
      ctx.save();ctx.translate(-W,0);
      for(const object of [...stages[crossing.oldStage].decor,...stages[crossing.oldStage].shops,...stages[crossing.oldStage].restRooms].sort((a,b)=>a.y-b.y)){
        if(objectVisible(object,{...view,x:view.x+W}))BattleWorld.paintObject(ctx,object,stages[crossing.oldStage],now);
      }
      for(const site of crossing.oldSites)drawSite(site,now);
      for(const enemy of crossing.oldEnemies)if(enemy.hp>0)drawEnemy(enemy,now);
      ctx.restore();
    }
    if(exitOpen)drawExit();
    if(order?.point){
      const p=order.point;
      ellipse(p.x,p.y,11,7,'#122917',false,3.8);
      ellipse(p.x,p.y,11,7,'#bce98b',false,2);
      ellipse(p.x,p.y,2.3,1.8,'#e0f5bb');
    }
    const guard=tanks[2];
    if(shield>0&&guard.hp>0){
      ellipse(guard.x,guard.y,142,142,'rgba(131,174,255,.09)');ellipse(guard.x,guard.y,142,142,'#99b6f7',false,1.7);
    }
    for(const s of sites)if(s.hp<=0&&objectVisible(s,view))drawSite(s,now);
    for(const coin of repairCoins)if(objectVisible(coin,view))Art.repairCoin(ctx,coin,now);
    const allies=tanks.filter(t=>t.hp>0||t.destroyedStage===state.stage);
    const actors=[...world.decor,...world.shops,...world.restRooms,...sites.filter(s=>s.hp>0),...enemies.filter(e=>e.hp>0),...allies].filter(g=>g.type==='ally'||objectVisible(g,view));
    // Paint terrain shadows before structures and draw elevated silhouettes over ground units.
    for(const v of actors)if(v.hp>0&&v.airborne){
      const shift=v.type==='ally'&&crossing?crossing.offsets[v.index]:null;
      ellipse(v.x+(shift?.x||0)*offset/W,v.y+(shift?.y||0)*offset/W+2,12,5,'rgba(20,29,31,.32)');
    }
    const paintLayer=v=>(v.airborne&&v.hp>0?2:v.type==='drone'?1:0);
    actors.sort((a,b)=>paintLayer(a)-paintLayer(b)||a.y-b.y);
    for(const g of actors){
      if(g.kind){
        ctx.save();
        const pilot=tanks[selected];
        if(Math.abs(pilot.x-g.x)<(g.w||50)*.65&&pilot.y<g.y&&pilot.y>g.y-(g.height||50)-(g.h||40)/2)ctx.globalAlpha=.5;
        BattleWorld.paintObject(ctx,g,world,now);ctx.restore();
      }
      else if(g.site)drawSite(g,now);
      else if(g.type==='ally'){
        if(crossing){
          const delta=crossing.offsets[g.index];
          ctx.save();ctx.translate(delta.x*offset/W,delta.y*offset/W);
          drawAlly(g,now);ctx.restore();
        }else drawAlly(g,now);
      }else drawEnemy(g,now);
    }
    if(order?.target?.hp>0){
      const v=order.target, r=bodySize[v.type]+6;
      const [w,h]=v.site?siteFootprints[v.type]:[r,r];
      ctx.strokeStyle='#ffc09a';ctx.lineWidth=2;ctx.beginPath();
      for(const dx of [-1,1])for(const dy of [-1,1]){
        const x=v.x+dx*(w+3),y=screenY(v)+dy*(h+3);
        ctx.moveTo(x-dx*8,y);ctx.lineTo(x,y);ctx.lineTo(x,y-dy*8);
      }
      ctx.stroke();
    }
    ctx.lineCap='round';
    for(const s of shots) {
      const y=s.y-(s.z||0),len=s.friendly?14:10,tx=s.x-Math.cos(s.a)*len,ty=y-Math.sin(s.a)*len;
      ctx.globalAlpha=.22;line(tx,ty,s.x,y,s.c,s.r*3.9);
      ctx.globalAlpha=1;line(tx,ty,s.x,y,s.c,s.r*1.65);ellipse(s.x,y,s.r,s.r,'#fff4c5');
    }
    ctx.lineCap='butt';
    for(const c of circles) {
      const f=c.life/c.total;ctx.globalAlpha=f*.90;ellipse(c.x,c.y,c.r*(1-f*.82),c.r*(1-f*.82),c.c,false,1+f*2.4);
    }
    for(const l of links){ctx.globalAlpha=clamp(l.life*3,0,1);line(l.a.x,screenY(l.a),l.b.x,screenY(l.b),l.c,2.4);}
    for(const p of sparks) {ctx.globalAlpha=clamp(p.life/p.total,0,1);ctx.fillStyle=p.c;ctx.fillRect(p.x,p.y,p.r*1.6,p.r);}
    ctx.globalAlpha=1;
    for(const g of smokeGrenades)if(g.age>=g.flight)Art.smokeCloud(ctx,g);
    for(const g of smokeGrenades)if(g.age<g.flight)Art.smokeCanister(ctx,g);
    // Identification remains above the smoke while units, scenery and projectiles recede into it.
    for(const t of tanks)if(t.hp>0&&smokeGrenades.some(g=>g.age>=g.flight &&
      Math.abs(g.x-t.x)<=g.radius*1.30+22 && Math.abs(g.y-t.y)<=g.radius*1.22+48))drawAllyBadge(t);
    for(const f of floats){
      ctx.globalAlpha=clamp(f.life*3,0,1);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 15px system-ui,sans-serif';
      ctx.strokeStyle='rgba(12,23,21,.9)';ctx.lineWidth=3.6;ctx.strokeText(f.text,f.x,f.y);ctx.fillStyle=f.c;ctx.fillText(f.text,f.x,f.y);
    }
    ctx.globalAlpha=1;
    if(pointer&&state.status==='playing'&&mouseFiring){
      const p=pointer;ctx.strokeStyle='#ffefc0';ctx.lineWidth=1.1;
      ellipse(p.x,p.y,8,8,'#ffefc0',false);
      for(let j=0;j<4;j++){const a=j*Math.PI/2;line(p.x+Math.cos(a)*10,p.y+Math.sin(a)*10,p.x+Math.cos(a)*14,p.y+Math.sin(a)*14,'#ffefc0');}
    }
    ctx.restore();ctx.setTransform(1,0,0,1,0,0);
    if(shake>.05){
      ctx.strokeStyle='rgba(244,197,132,'+Math.min(.45,shake*.11)+')';
      ctx.lineWidth=scale*(1+shake);ctx.strokeRect(0,0,w,h);
    }
  }
  function resize() {
    const r=canvas.getBoundingClientRect(),pixel=clamp(window.devicePixelRatio||1,1,2);
    if(r.width>0&&r.height>0){
      const w=Math.max(1,Math.round(r.width*pixel)),h=Math.max(1,Math.round(r.height*pixel));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    }
    if(state)render(displayTime);
    sendViewport();
  }
  function pointerPosition(evt) {
    const r=canvas.getBoundingClientRect(),px=(evt.clientX-r.left)/r.width*canvas.width,py=(evt.clientY-r.top)/r.height*canvas.height;
    const view=cameraView();
    return {x:view.x+px/view.scale,y:view.y+py/view.scale,clientX:evt.clientX,clientY:evt.clientY};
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
  function segmentHit(x,y,nx,ny,v,r) {
    const dx=nx-x,dy=ny-y,l=dx*dx+dy*dy;
    if(l<.001)return null;
    const u=clamp(((v.x-x)*dx+(v.y-y)*dy)/l,0,1);
    return Math.hypot(x+u*dx-v.x,y+u*dy-v.y)<=r?u:null;
  }

  let currentSnapshot=null,lastSequence=0,lastEventId=0,lastSaveRevision=0,latestSceneTime=0,packetAt=performance.now(),connected=true;
  let actionQueue=Promise.resolve(),pollTimer=null,lastViewport='',pendingPointer=null,pointerTimer=null;
  const pressed=new Set();
  const controls={KeyW:'up',ArrowUp:'up',up:'up',w:'up',KeyS:'down',ArrowDown:'down',down:'down',s:'down',
    KeyA:'left',ArrowLeft:'left',left:'left',a:'left',KeyD:'right',ArrowRight:'right',right:'right',d:'right',Space:'fire',' ':'fire',fire:'fire'};
  const connection=(ok,message='')=>{connected=ok;window.dispatchEvent(new CustomEvent('iron:connection',{detail:{connected:ok,message}}));};
  function actors(before,incoming,jump=false){
    const previous=new Map((before||[]).map(v=>[v.id,v]));
    return incoming.map(v=>{
      const old=previous.get(v.id),smooth=old&&!jump&&Math.hypot(old.x-v.x,old.y-v.y)<160;
      return {...v,x:smooth?old.x:v.x,y:smooth?old.y:v.y,
        gaitDistance:smooth?(old.gaitDistance??v.gaitDistance):v.gaitDistance,
        _targetX:v.x,_targetY:v.y,_targetGait:v.gaitDistance};
    });
  }
  function receive(packet,initial=false){
    if(!packet||(!initial&&packet.sequence<=lastSequence))return;
    lastSequence=packet.sequence;
    const scene=packet.scene,jump=!state||state.stage!==scene.state.stage||scene.state.status==='ready'&&state.status!=='ready';
    currentSnapshot=packet.snapshot;state={...scene.state};latestSceneTime=state.time;packetAt=performance.now();
    world=stages[state.stage];
    tanks=actors(tanks,scene.tanks,jump);enemies=actors(enemies,scene.enemies,jump);sites=scene.sites;
    shots=scene.shots;sparks=scene.sparks;circles=scene.circles;links=scene.links;floats=scene.floats;
    smokeGrenades=scene.smokeGrenades;repairCoins=scene.repairCoins;
    selected=scene.selected;leaderIndex=scene.leaderIndex;shield=scene.shield;exitOpen=scene.exitOpen;shake=scene.shake;
    order=scene.order;crossing=scene.crossing;mouseFiring=scene.mouseFiring;pointer=scene.pointer;
    if(!['playing','ready'].includes(state.status))pressed.clear();
    GameAudio.updateScene(scene);
    if(initial)lastEventId=Math.max(0,...packet.events.map(event=>event.id));
    else for(const event of packet.events){if(event.id>lastEventId){lastEventId=event.id;window.GameUI?.event(event.type,event.data);}}
    window.GameUI?.update(currentSnapshot);
    if(packet.save?.updatedAt&&packet.save.revision!==lastSaveRevision){lastSaveRevision=packet.save.revision;window.dispatchEvent(new CustomEvent('iron-save',{detail:packet.save}));}
    connection(true);
  }
  function failure(error){
    connection(false,error.message);
    if(error.status===401||error.status===403){location.assign('/');return;}
    window.GameUI?.event('notice',{message:error.message||'서버 연결을 확인해 주세요.'});
  }
  function action(command){
    const task=actionQueue.then(async()=>{
      const packet=await IronAPI.post('/api/game/action',command);receive(packet);return packet;
    });
    actionQueue=task.catch(error=>{failure(error);});
    return task;
  }
  function safeAction(command){return action(command).catch(()=>null);}
  function sendViewport(){
    if(!currentSnapshot)return;
    const width=Math.max(240,Math.min(8192,canvas.width)),height=Math.max(135,Math.min(8192,canvas.height));
    const key=width+'x'+height;if(key===lastViewport)return;lastViewport=key;
    safeAction({type:'viewport',width,height});
  }
  function pointerSend(point,firing=firePointer!==null){
    pendingPointer={type:'pointer',x:clamp(point.x,-W,W*2),y:clamp(point.y,-H,H*2),firing:!!firing};
    if(!pointerTimer)pointerTimer=setTimeout(()=>{pointerTimer=null;const command=pendingPointer;pendingPointer=null;if(command)safeAction(command);},70);
  }
  function orderAt(point){
    if(state?.status!=='playing')return;
    const target=clickedHostile(point);
    if(!target&&(point.x<0||point.y<0||point.x>W||point.y>H))return;
    safeAction({type:'order',x:clamp(point.x,0,W),y:clamp(point.y,0,H),targetId:target?.id??null,targetKind:target?.site?'site':'enemy'});
  }
  function setInput(raw,value){
    const key=controls[raw];if(!key)return;
    const down=!!value;
    if(down&&state?.status!=='playing')return;
    if(pressed.has(key)===down)return;
    if(down)pressed.add(key);else pressed.delete(key);
    return safeAction({type:'input',key,pressed:down});
  }
  function dialogActive(){return !!document.querySelector('dialog[open]');}
  const pause=()=>{pressed.clear();pendingPointer=null;return safeAction({type:'pause'});};
  document.getElementById('touchCoins')?.addEventListener('click',()=>{
    if(state?.status==='playing'&&!dialogActive())safeAction({type:'collectCoins'});
  });
  function press(event){
    if(state?.status!=='playing')return;
    const p=pointerPosition(event),touchFire=event.pointerType==='touch'&&document.documentElement.dataset.phone!=='true';
    if(event.button===0&&!touchFire){event.preventDefault();canvas.focus({preventScroll:true});orderAt(p);}
    else if((event.button===2||touchFire&&event.button===0)&&firePointer===null){
      event.preventDefault();firePointer=event.pointerId;mouseFiring=true;pointerSend(p,true);
      try{canvas.setPointerCapture(event.pointerId);}catch{}
    }
  }
  function release(event){
    if(firePointer!==event.pointerId)return;
    firePointer=null;mouseFiring=false;pointerSend(pointerPosition(event),false);
  }
  canvas.addEventListener('pointerdown',event=>{GameAudio.unlock();press(event);});
  canvas.addEventListener('pointermove',event=>{
    if(state?.status!=='playing'||event.pointerType==='touch'&&event.pointerId!==firePointer)return;
    pointerSend(pointerPosition(event));
    if(event.pointerType==='mouse'&&((event.button===0&&(event.buttons&1))||(event.button===2&&(event.buttons&2))))press(event);
    if(event.pointerType==='mouse'&&event.button===2&&!(event.buttons&2))release(event);
  });
  window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
  canvas.addEventListener('contextmenu',event=>{if(state?.status==='playing')event.preventDefault();});
  window.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing||dialogActive()||event.target?.matches?.('input,textarea,select,[contenteditable="true"]'))return;
    GameAudio.unlock();
    if(['ready','playing'].includes(state?.status)&&/^(?:Digit|Numpad)[1-4]$/.test(event.code)){
      event.preventDefault();if(!event.repeat)safeAction({type:'select',index:Number(event.code.slice(-1))-1});return;
    }
    if(!['playing','paused'].includes(state?.status))return;
    if(event.code==='Escape'||event.code==='KeyP'){event.preventDefault();if(!event.repeat)(state.status==='playing'?pause():safeAction({type:'resume'}));return;}
    if(state.status!=='playing')return;
    if(controls[event.code]){event.preventDefault();setInput(event.code,true);}
    else if(['KeyE','KeyQ','KeyR','KeyZ'].includes(event.code)){event.preventDefault();if(!event.repeat)safeAction({type:({KeyE:'ability',KeyQ:'flight',KeyR:'smoke',KeyZ:'collectCoins'})[event.code]});}
  });
  window.addEventListener('keyup',event=>{if(controls[event.code])setInput(event.code,false);});
  window.addEventListener('blur',()=>{if(state?.status==='playing')pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state?.status==='playing')pause();});
  async function poll(){
    try{receive(await IronAPI.get('/api/game/frame'));}
    catch(error){
      if(error.code==='GAME_NOT_CONNECTED'){try{receive(await IronAPI.post('/api/game/connect',{}),true);}catch(again){failure(again);}}
      else failure(error);
    }
    pollTimer=setTimeout(poll,document.hidden?800:50);
  }
  function animation(stamp){
    const dt=lastTime?Math.min(.1,(stamp-lastTime)/1000):0;lastTime=stamp;
    if(state){
      const blend=1-Math.exp(-dt*28);
      for(const a of [...tanks,...enemies]){
        a.x+=(a._targetX-a.x)*blend;a.y+=(a._targetY-a.y)*blend;
        if(Number.isFinite(a._targetGait)&&Number.isFinite(a.gaitDistance))a.gaitDistance+=(a._targetGait-a.gaitDistance)*blend;
      }
      state.time=latestSceneTime+(state.status==='playing'?Math.min(.1,(performance.now()-packetAt)/1000):0);
      displayTime=state.time;render(displayTime);
    }
    requestAnimationFrame(animation);
  }
  window.Game=Object.freeze({
    start:()=>safeAction({type:'start'}),pause,resume:()=>safeAction({type:'resume'}),restart:()=>safeAction({type:'restart'}),
    select:index=>safeAction({type:'select',index}),ability:()=>safeAction({type:'ability'}),smoke:()=>safeAction({type:'smoke'}),toggleFlight:()=>safeAction({type:'flight'}),
    testField:index=>safeAction({type:'testField',index}),
    shopSelect:index=>safeAction({type:'shopSelect',index}),
    buyService:async service=>{const before=currentSnapshot.money,packet=await safeAction({type:'buy',service,unitIndex:currentSnapshot.shop.unitIndex});return !!packet&&packet.snapshot.money<before;},
    leaveShop:()=>safeAction({type:'leaveShop'}),leaveRestRoom:()=>safeAction({type:'leaveRestRoom'}),
    setInput,setAim:(dx,dy)=>safeAction({type:'aim',dx:clamp(dx,-1,1),dy:clamp(dy,-1,1)}),setFire:value=>setInput('fire',value),
    snapshot:()=>currentSnapshot,formStats,viewBounds:cameraView,
    nextStage:async()=>{const packet=await safeAction({type:'nextStage'});if(packet)location.reload();}
  });
  receive(window.InitialGameFrame,true);resize();
  window.addEventListener('resize',resize);if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(animation);pollTimer=setTimeout(poll,50);
  window.addEventListener('pagehide',()=>{clearTimeout(pollTimer);clearTimeout(pointerTimer);});
})();

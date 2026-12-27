/* Shared scenery and traversable street layouts for the twelve battlefields. */
(() => {
  'use strict';
  const WIDTH = 4096, HEIGHT = 2250, TAU = Math.PI * 2;
  const fields = [
    ['새싹 마을 외곽','시골 지역','rural'],
    ['봄빛 구도심','도시 지역','urban'],
    ['산벚꽃 보급로','산악 지역','mountain'],
    ['여름 농촌 교차로','시골 지역','rural'],
    ['철강 공업지대','공업 지역','industrial'],
    ['강변 시가지','도시 지역','urban'],
    ['단풍 산악 고개','산악 지역','mountain'],
    ['폐허 중앙대로','도시 지역','urban'],
    ['산기슭 생산단지','공업 지역','industrial'],
    ['눈 덮인 농촌','시골 지역','rural'],
    ['빙하 산악 협로','산악 지역','mountain'],
    ['설원 산업 사령부','공업 지역','industrial']
  ];
  const seasons = ['봄','여름','가을','겨울'];
  const palettes = [
    {ground:'#526049',patch:'#657353',dark:'#3d4c3e',grass:'#93a674',road:'#847c65',stone:'#747b74',light:'#a7aea1',tree:['#344c3d','#49674a','#69845a'],snow:false},
    {ground:'#4b5b46',patch:'#5e714d',dark:'#35493f',grass:'#8b9d65',road:'#82765f',stone:'#69766b',light:'#9ba995',tree:['#26483c','#3c6348','#5b8255'],snow:false},
    {ground:'#6b624d',patch:'#847758',dark:'#4c5143',grass:'#aa946b',road:'#8e8068',stone:'#777568',light:'#aaa694',tree:['#604c39','#956a43','#ba9257'],snow:false},
    {ground:'#b7c2b9',patch:'#ced6c9',dark:'#8b9d99',grass:'#dfe4d7',road:'#9ba8a0',stone:'#8e9e9a',light:'#cdd7ca',tree:['#476257','#708879','#b4c5b3'],snow:true}
  ];
  const grounds = new Map();
  function random(seed) {
    let n = seed >>> 0;
    return () => { n = (Math.imul(n,1664525)+1013904223)>>>0; return n/4294967296; };
  }
  function polygon(c,points,fill,stroke=null,width=1) {
    c.beginPath();c.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);
    c.closePath();c.fillStyle=fill;c.fill();
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function line(c,points,color,width=1) {
    c.beginPath();c.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function ellipse(c,x,y,rx,ry,color) {
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fill();
  }
  function makeGround(world) {
    const canvas=document.createElement('canvas');canvas.width=WIDTH/2;canvas.height=HEIGHT/2;
    const c=canvas.getContext('2d'),p=world.palette,rng=random(world.id*5791+427);c.scale(.5,.5);
    c.fillStyle=p.ground;c.fillRect(0,0,WIDTH,HEIGHT);
    for(let i=0;i<720;i++){
      const x=rng()*WIDTH,y=rng()*HEIGHT,r=50+rng()*180;
      const g=c.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,i%3===0?p.dark+'65':p.patch+'a5');g.addColorStop(1,p.patch+'00');
      c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
    }
    for(const plot of world.plots){
      c.save();c.translate(plot.x,plot.y);c.rotate(plot.angle);c.fillStyle=p.snow?'#acb8aa':'#6b6850';c.fillRect(-plot.w/2,-plot.h/2,plot.w,plot.h);
      for(let y=-plot.h/2;y<plot.h/2;y+=9)line(c,[[-plot.w/2+3,y],[plot.w/2-3,y]],p.snow?'#d2d8c9':world.seasonIndex===2?'#aa945d':'#829160',3);
      c.restore();
    }
    c.lineCap='round';c.lineJoin='round';
    for(const road of world.roads){
      line(c,road.points,p.dark,road.width+22);line(c,road.points,p.road,road.width+10);
      line(c,road.points,road.paved?(p.snow?'#788582':'#555d58'):p.road,road.width);
      if(road.paved&&!road.apron){
        c.save();c.setLineDash([22,28]);line(c,road.points,p.snow?'#b7c6b4':'#b7ae78',2.1);c.restore();
        c.save();c.globalAlpha=.16;line(c,road.points,'#c8cfbf',road.width-10);c.restore();
      }
    }
    for(let i=0;i<24000;i++){
      const x=rng()*WIDTH,y=rng()*HEIGHT;c.globalAlpha=.12+rng()*.24;c.fillStyle=i%3?p.grass:p.dark;
      c.fillRect(x,y,1+rng()*6,.8+rng()*1.7);
    }
    c.globalAlpha=1;
    if(world.theme==='urban'||world.theme==='industrial'){
      c.save();c.globalAlpha=.09;
      for(let x=0;x<WIDTH;x+=96)line(c,[[x,0],[x,HEIGHT]],p.dark,1.2);
      for(let y=0;y<HEIGHT;y+=96)line(c,[[0,y],[WIDTH,y]],p.dark,1.2);
      c.restore();
    }
    for(const crater of world.craters){
      const {x,y,r}=crater;ellipse(c,x+2,y+1,r+5,r*.57+3,p.dark+'82');ellipse(c,x,y,r,r*.53,'#242c27ae');
      line(c,[[x-r*.8,y+r*.29],[x-r*.2,y+r*.48],[x+r*.6,y+r*.28]],p.light+'8a',2);
      for(let i=0;i<5;i++){const a=rng()*TAU,rr=r+4+rng()*10;c.fillStyle='#444a3d99';c.fillRect(x+Math.cos(a)*rr,y+Math.sin(a)*rr*.55,3+rng()*4,2);}
    }
    for(const o of [...world.decor,...world.shops,...world.restRooms]){
      if(['tree','rock','stump'].includes(o.kind))continue;
      c.fillStyle=p.snow?'#a4b1a8':'#72796b';c.fillRect(o.x-o.w/2-12,o.y-o.h/2-10,o.w+24,o.h+22);
      c.strokeStyle=p.snow?'#d8ded4':'#a2a68c';c.lineWidth=2;c.strokeRect(o.x-o.w/2-12,o.y-o.h/2-10,o.w+24,o.h+22);
      if(o.damaged){
        const debris=random(o.seed);
        for(let i=0;i<28;i++){
          const x=o.x+(debris()-.5)*(o.w+45),y=o.y+(debris()-.5)*(o.h+55);
          c.save();c.translate(x,y);c.rotate(debris()*TAU);c.fillStyle=i%3?'#777668':'#474a40';c.fillRect(-3,-2,4+debris()*9,3+debris()*6);c.restore();
        }
        ellipse(c,o.x,o.y,o.w*.37,o.h*.40,'#2f3432b0');
      }
    }
    // Vehicle tracks and fractures sit on the road surface rather than a tiled background.
    for(const road of world.roads.filter(r=>!r.apron)){
      c.save();c.globalAlpha=.16;
      for(const shift of [-22,22])line(c,road.points.map(([x,y])=>[x,y+shift]),'#151f1b',5);
      c.restore();
    }
    for(let i=0;i<95;i++){
      const road=world.roads[i%3],at=road.points[1+Math.floor(rng()*(road.points.length-2))],x=at[0]+rng()*60,y=at[1]+(rng()-.5)*road.width*.7;
      line(c,[[x-18,y-4],[x-5,y+2],[x+2,y-5],[x+16,y+1]],'#313a3399',1.3);
    }
    return canvas;
  }
  function releaseGround(id) {
    const cached=grounds.get(id);if(!cached)return;
    grounds.delete(id);
    // Release the backing surface as soon as a field leaves the two-field cache.
    cached.width=1;cached.height=1;
  }
  function cachedGround(world) {
    let cached=grounds.get(world.id);
    if(cached&&(cached.width!==WIDTH/2||cached.height!==HEIGHT/2||cached.getContext('2d')?.isContextLost?.())){
      releaseGround(world.id);cached=null;
    }
    if(!cached){
      while(grounds.size>=2)releaseGround(grounds.keys().next().value);
      cached=makeGround(world);grounds.set(world.id,cached);
      const invalidate=()=>{if(grounds.get(world.id)===cached)releaseGround(world.id);};
      cached.addEventListener('contextlost',invalidate,{once:true});
      cached.addEventListener('contextrestored',invalidate,{once:true});
    }
    return cached;
  }
  function drawGround(c,world,view) {
    const left=Math.max(0,view?.x||0),top=Math.max(0,view?.y||0);
    const right=Math.min(WIDTH,view?view.x+view.w:WIDTH),bottom=Math.min(HEIGHT,view?view.y+view.h:HEIGHT);
    if(right<=left||bottom<=top)return;
    c.save();
    try{
      c.globalAlpha=1;c.globalCompositeOperation='source-over';
      c.fillStyle=world.palette.ground;c.fillRect(left,top,right-left,bottom-top);
      const cached=cachedGround(world);
      try{
        c.drawImage(cached,left/2,top/2,(right-left)/2,(bottom-top)/2,left,top,right-left,bottom-top);
      }catch(error){
        if(error.name!=='InvalidStateError')throw error;
        // Keep this frame opaque and rebuild an invalid image on the next frame.
        releaseGround(world.id);
      }
    }finally{c.restore();}
  }
  function block(c,x,y,w,d,h,roof,front,side) {
    const upper=c.createLinearGradient(x-w/2,y-d/2-h,x+w/2,y+d/2-h);
    upper.addColorStop(0,roof);upper.addColorStop(1,front);
    const wall=c.createLinearGradient(x,y+d/2-h,x,y+d/2);
    wall.addColorStop(0,front);wall.addColorStop(1,side);
    polygon(c,[[x-w/2,y-d/2-h],[x+w/2,y-d/2-h],[x+w/2,y+d/2-h],[x-w/2,y+d/2-h]],upper,'#333b34',1);
    polygon(c,[[x-w/2,y+d/2-h],[x+w/2,y+d/2-h],[x+w/2,y+d/2],[x-w/2,y+d/2]],wall,'#343a33',1);
    polygon(c,[[x+w/2,y-d/2-h],[x+w/2+8,y-d/2-h+7],[x+w/2+8,y+d/2+7],[x+w/2,y+d/2]],side);
    line(c,[[x-w/2,y-d/2-h],[x+w/2,y-d/2-h],[x+w/2,y+d/2-h]],'#d3d4b042',1.5);
  }
  function building(c,o,p) {
    const {w,h:d,height:h}=o,roof=p.snow?'#bfc9be':o.variant%2?'#858472':'#747e72';
    const front=o.variant%2?'#737565':'#697267',side='#4f594f',rng=random(o.seed);
    if(o.damaged){
      block(c,0,0,w,d,7,'#484c43','#626454','#424c43');
      polygon(c,[[-w/2,-d/2],[-w/2,-d/2-h*.82],[-w*.34,-d/2-h*.85],[-w*.32,-d/2-h*.58],[-w*.17,-d/2-h*.62],[-w*.12,-d/2-h*.36],[w*.16,-d/2-h*.37],[w*.19,-d/2-h*.62],[w*.35,-d/2-h*.57],[w/2,-d/2-h*.61],[w/2,-d/2]],front,'#343e35',1.5);
      polygon(c,[[-w/2,d/2],[-w/2,d/2-h*.53],[-w*.39,d/2-h*.57],[-w*.27,d/2-h*.29],[-w*.1,d/2-h*.32],[w*.08,d/2-h*.15],[w*.28,d/2-h*.38],[w/2,d/2-h*.35],[w/2,d/2]],'#6e7060','#373e35',1);
      for(let x=-w/2+15;x<w*.2;x+=24)line(c,[[x,-d/2-h*.6],[x,-d/2-h*.94]],'#3c423a',2);
      for(let i=0;i<24;i++){
        const x=(rng()-.5)*w*.8,y=(rng()-.5)*d*.8;
        polygon(c,[[x-7,y],[x+2,y-8],[x+11,y-2],[x+5,y+4]],i%3?'#898975':'#565e51');
      }
      line(c,[[-w/3,-d/3],[w/4,d/3]],'#3a413b',3);line(c,[[-w/4,d/3],[w/3,-d/3]],'#3b413b',3);
      return;
    }
    block(c,0,0,w,d,h,roof,front,side);
    c.save();c.globalAlpha=.24;
    for(let i=0;i<90;i++){
      c.fillStyle=i%3?'#b4b6a0':'#384f41';
      c.fillRect(-w/2+rng()*w,d/2-h+rng()*h,.5+rng()*3,.6+rng()*1.3);
    }
    for(let y=d/2-h+23;y<d/2-5;y+=23)line(c,[[-w/2,y],[w/2,y]],'#b4bba2',1);
    c.restore();
    if(o.kind==='house'||o.kind==='barn'){
      const ridge=-d/2-h-14;
      polygon(c,[[-w/2-5,-d/2-h],[0,ridge],[w/2+5,-d/2-h],[w/2+5,d/2-h],[0,d/2-h-14],[-w/2-5,d/2-h]],p.snow?'#d7ded0':o.kind==='barn'?'#8b7760':'#766f62','#454a40',1.2);
      polygon(c,[[0,ridge],[w/2+5,-d/2-h],[w/2+5,d/2-h],[0,d/2-h-14]],p.snow?'#b4c2b7':'#5c6458');
      for(let x=-w/2+10;x<w/2-5;x+=13)line(c,[[x,-d/2-h+2],[x,d/2-h-2]],'#4e5a493b',1);
    }else{
      c.strokeStyle='#4a554b';c.lineWidth=2;c.strokeRect(-w/2+6,-d/2-h+6,w-12,d-12);
      block(c,-w*.22,-h,20,14,7,'#919a8b','#727f71','#515d51');
      block(c,w*.18,-h+5,15,11,5,'#a0a696','#748172','#535f53');
      if(o.kind==='factory'){
        for(let x=-w/2+9;x<w/2;x+=13)line(c,[[x,-d/2-h+3],[x,d/2-h-3]],p.snow?'#a2b3a7':'#5f6e61',1.2);
        block(c,w*.28,-d*.20,16,14,h+37,p.snow?'#b4c0b5':'#817e71','#676c61','#47554b');
        c.fillStyle='#323d36';c.fillRect(w*.28-5,-d*.20-h-38,10,4);
      }
    }
    for(let y=d/2-h+12;y<d/2-10;y+=23)for(let x=-w/2+11;x<w/2-10;x+=22){
      c.fillStyle='#34433c';c.fillRect(x,y,10,12);c.fillStyle='#81958a';c.fillRect(x+1,y+1,3,7);line(c,[[x,y+12],[x+11,y+12]],'#adb39a',1);
    }
    const doorW=o.kind==='factory'||o.kind==='barn'?30:16;
    c.fillStyle='#344139';c.fillRect(-doorW/2,d/2-26,doorW,26);
    c.fillStyle='#82937d';c.fillRect(-doorW/2+2,d/2-23,doorW-4,21);
    for(let y=d/2-21;y<d/2;y+=5)line(c,[[-doorW/2+2,y],[doorW/2-2,y]],'#495c4d',1.3);
    if(o.kind==='building')line(c,[[-w/2+2,d/2-6],[w/2-2,d/2-6]],'#92967e',3);
  }
  function tree(c,o,p) {
    const h=o.height,r=h*.39,rng=random(o.seed);
    line(c,[[0,3],[-1,-h*.62]],'#554d3e',4);line(c,[[-1,-h*.27],[-r*.4,-h*.55]],'#635b44',2);
    if(o.kind==='stump'){
      polygon(c,[[-5,3],[-3,-9],[1,-8],[4,-16],[4,3]],p.dark);return;
    }
    if(o.variant===0){
      for(let i=0;i<4;i++){
        const yy=-h*.25-i*h*.18,wide=r*(1-i*.2);
        polygon(c,[[-wide,yy],[0,yy-h*.42],[wide,yy],[wide*.2,yy+4],[-wide*.25,yy+3]],p.tree[i%3]);
        if(p.snow)line(c,[[-wide*.5,yy-h*.13],[0,yy-h*.40],[wide*.15,yy-h*.3]],p.tree[2],4);
      }
    }else{
      for(let i=0;i<12;i++){
        const a=rng()*TAU,rr=rng()*r*.64,x=Math.cos(a)*rr,y=-h*.65+Math.sin(a)*rr*.52;
        ellipse(c,x,y,r*(.40+rng()*.22),r*(.35+rng()*.22),p.tree[i%3]);
      }
      for(let i=0;i<18;i++){
        const x=(rng()-.5)*r*1.3,y=-h*.75+(rng()-.5)*r*.65;
        c.fillStyle=p.tree[2];c.fillRect(x,y,2+rng()*4,1.5);
      }
    }
  }
  function rock(c,o,p) {
    const w=o.w,h=o.h,z=o.height;
    polygon(c,[[-w/2,h*.18],[-w*.44,-h*.3],[-w*.18,-h*.5-z*.45],[w*.2,-h*.36-z*.74],[w*.45,-h*.2-z*.28],[w/2,h*.2],[w*.19,h*.5],[-w*.26,h*.43]],p.stone,'#46534a',1);
    polygon(c,[[-w*.44,-h*.3],[-w*.18,-h*.5-z*.45],[w*.2,-h*.36-z*.74],[w*.06,-h*.1-z*.24],[-w*.12,h*.05]],p.light);
    polygon(c,[[w*.2,-h*.36-z*.74],[w*.45,-h*.2-z*.28],[w/2,h*.2],[w*.19,h*.5],[w*.06,-h*.1-z*.24]],p.dark);
    line(c,[[-w*.18,-h*.5-z*.45],[-w*.09,-h*.13-z*.25],[-w*.16,h*.20]],'#536157',1.2);
    for(let i=0;i<4;i++)line(c,[[-w*.35+i*w*.13,-h*.12-z*.05+i*2],[-w*.19+i*w*.11,h*.14+i*2]],p.stone+'9a',1.3);
    if(p.snow)polygon(c,[[-w*.32,-h*.33-z*.33],[-w*.18,-h*.5-z*.45],[w*.2,-h*.36-z*.74],[w*.13,-h*.27-z*.52],[w*.05,-h*.27-z*.43],[-w*.09,-h*.18-z*.30]],'#dce2d4');
  }
  function containers(c,o,p) {
    const colors=['#64756a','#877f63','#6f8580','#796d59'],height=30;
    block(c,0,0,o.w,o.h,height,p.snow?'#b3c2b7':colors[o.variant],colors[o.variant],'#46574d');
    for(let x=-o.w/2+5;x<o.w/2;x+=7)line(c,[[x,o.h/2-height+2],[x,o.h/2-2]],'#2c3e354b',2);
    line(c,[[0,o.h/2-height+2],[0,o.h/2-2]],'#bdc1a870',2);
    c.fillStyle='#d2c8a6';c.fillRect(o.w*.25,o.h/2-height+7,15,5);
  }
  function tanks(c,o,p) {
    const r=Math.min(o.w/4,o.h*.5);
    for(const x of [-o.w*.25,o.w*.25]){
      c.fillStyle='#687970';c.fillRect(x-r,-o.h/2-o.height,r*2,o.height+o.h/2);
      ellipse(c,x,0,r,r*.35,'#45564b');
      ellipse(c,x,-o.h/2-o.height,r,r*.40,p.snow?'#c2cdbf':'#98a494');
      line(c,[[x-r,-o.height*.45],[x+r,-o.height*.45]],'#b8bba055',2);
      line(c,[[x+r*.3,-o.h/2-o.height],[x+r*.3,0]],'#c2c6a7',2);
      if(o.damaged)ellipse(c,x-r*.3,-o.height*.55,r*.35,r*.5,'#2c3c30');
    }
    line(c,[[-o.w*.25,7],[o.w*.25,7],[o.w*.25,o.h/2]],'#9b9e7d',5);
  }
  function repairShop(c,o,p,time) {
    const {w,h:d,height:h}=o;
    c.fillStyle='#63796d';c.fillRect(-w/2-7,-d/2-5,w+14,d+14);
    block(c,0,0,w,d,h,p.snow?'#c3cfc2':'#7d8e7c','#5e7466','#3e5549');
    for(let x=-w/2+7;x<w/2;x+=9)line(c,[[x,-d/2-h+4],[x,d/2-h-4]],'#445b4e55',1.2);
    block(c,32,-15,23,18,h+11,'#91a18b','#728574','#465e4d');
    c.fillStyle='#1e3e32';c.fillRect(-w/2+6,d/2-h+8,w-12,17);
    c.fillStyle='#d4e6b9';c.textAlign='center';c.textBaseline='middle';c.font='bold 9px system-ui,sans-serif';c.fillText('리페어 정비공장',0,d/2-h+17);
    c.fillStyle='#1b3027';c.fillRect(-28,d/2-36,56,36);
    const light=c.createLinearGradient(0,d/2-36,0,d/2);light.addColorStop(0,'#92bca16e');light.addColorStop(1,'#394f40');
    c.fillStyle=light;c.fillRect(-25,d/2-33,50,33);
    line(c,[[-28,d/2-36],[28,d/2-36],[28,d/2]],'#c0cc9e',3);
    c.fillStyle='#c7bc79';c.fillRect(-28,d/2,56,4);
    for(let x=-26;x<25;x+=10)polygon(c,[[x,d/2],[x+5,d/2],[x+9,d/2+4],[x+4,d/2+4]],'#344638');
    c.fillStyle='#172f24';c.fillRect(36,d/2-28,12,21);c.fillStyle='#91d7b7';c.fillRect(38,d/2-25,8,7);
    c.fillStyle='#ced9b9';c.fillRect(-47,d/2-26,12,12);c.fillStyle='#427964';c.fillRect(-43,d/2-25,4,10);c.fillRect(-46,d/2-22,10,4);
    const glow=.52+.15*Math.sin(time*2.4+o.number);
    ellipse(c,0,d/2+18,30,9,'rgba(119,229,181,'+(glow*.18)+')');
    line(c,[[-19,d/2+12],[0,d/2+19],[19,d/2+12]],'#a1e1bb',2.2);
    // Physical entry position is a few steps beyond the roller door.
    c.textAlign='center';c.textBaseline='middle';c.font='bold 10px system-ui,sans-serif';
    c.strokeStyle='#163427';c.lineWidth=3.3;c.strokeText('정비 '+o.number,0,d/2+35);c.fillStyle='#d4eed0';c.fillText('정비 '+o.number,0,d/2+35);
  }
  function restRoom(c,o,p) {
    const {w,h:d,height:h}=o;
    block(c,0,0,w,d,h,p.snow?'#c8d0c6':'#7d8f84','#506c63','#354f48');
    c.fillStyle='#273d39';c.fillRect(-35,d/2-h+7,70,14);
    c.fillStyle='#d5edce';c.textAlign='center';c.textBaseline='middle';c.font='bold 10px system-ui,sans-serif';c.fillText('휴 게 실',0,d/2-h+14);
    c.fillStyle='#223c35';c.fillRect(-14,d/2-19,28,19);c.fillStyle='#c4cda0';c.fillRect(-12,d/2-17,24,17);
    c.fillStyle='#26433e';c.fillRect(-36,d/2-18,15,11);c.fillStyle='#a2c7b5';c.fillRect(-34,d/2-16,11,7);
    c.fillStyle='#2f4c43';c.fillRect(20,d/2-12,20,5);line(c,[[23,d/2-7],[23,d/2+1]],'#253e34',3);line(c,[[36,d/2-7],[36,d/2+1]],'#253e34',3);
    c.fillStyle='#d8c884';c.fillRect(-18,d/2+1,36,3);
    ellipse(c,0,d/2+18,27,8,'#d4d8a62b');
    c.fillStyle='#e7dfa5';c.fillRect(-5,d/2+14,3,8);c.fillRect(2,d/2+14,3,8);
    c.font='bold 10px system-ui,sans-serif';c.lineWidth=3;c.strokeStyle='#253a2b';c.strokeText('휴게실 '+o.number,0,d/2+35);c.fillStyle='#f0e9b9';c.fillText('휴게실 '+o.number,0,d/2+35);
  }
  function paintObject(c,o,world,time=0) {
    const p=world.palette;c.save();c.translate(o.x,o.y);
    ellipse(c,o.w*.15+9,o.h*.26+7,o.w*.60,o.h*.56,'#192c2440');
    if(o.kind==='repair')repairShop(c,o,p,time);
    else if(o.kind==='rest')restRoom(c,o,p);
    else if(o.kind==='tree'||o.kind==='stump')tree(c,o,p);
    else if(o.kind==='rock')rock(c,o,p);
    else if(o.kind==='container')containers(c,o,p);
    else if(o.kind==='tankfarm')tanks(c,o,p);
    else building(c,o,p);
    c.restore();
  }
  window.BattleWorld=Object.freeze({width:WIDTH,height:HEIGHT,drawGround,paintObject});
})();

/* Original pixel art for the four-season arcade campaign. No external assets. */
(() => {
  'use strict';
  const PI = Math.PI;
  const TAU = Math.PI * 2;
  const roles = [
    { deep:'#80562e', low:'#b47d3e', mid:'#e8a447', high:'#ffce73', shine:'#ffe3a0' },
    { deep:'#2b6267', low:'#368e91', mid:'#4cbbb6', high:'#76e1d0', shine:'#c1fae5' },
    { deep:'#4b527c', low:'#6875ab', mid:'#8d9bd6', high:'#b2c1fb', shine:'#e1e3ff' },
    { deep:'#4b6641', low:'#758e55', mid:'#a2bf6e', high:'#cee799', shine:'#e5f5b7' },
    { deep:'#4f2027', low:'#922f3a', mid:'#e94c59', high:'#ff766e', shine:'#ffe5cc' },
  ];
  const red = {deep:'#793d3c',low:'#aa5050',mid:'#d46c61',high:'#f28c78',shine:'#ffd3a5'};
  const ink='#132124', steel='#425659', metal='#849895', silver='#c7d5ca';
  const palettes = [
    { land:['#344e40','#395543','#405e48','#47664c','#4c6c50','#526f52'], fleck:['#70835b','#92a56e','#293f35','#607b58'], road:['#766e54','#79745a','#847b5d'], verge:'#53634a', rim:'#3d5342', bark:'#504a37', pine:['#1f3c36','#2b5144','#39674e','#4d7955','#669061'], stone:['#303e3c','#4a5a51','#667368','#82907c'], water:['#365951','#41695c','#5a7a65'] },
    { land:['#304c42','#375747','#3a5c4b','#42634c','#45674c','#4b6d50'], fleck:['#789463','#78955f','#294b40','#5a7858'], road:['#6c7051','#737653','#7a7a58'], verge:'#53674a', rim:'#3b5444', bark:'#514932', pine:['#203d39','#295143','#38674d','#50805a','#6d965f'], stone:['#30423e','#4c6258','#65796c','#839583'], water:['#2c514f','#355c57','#487068'] },
    { land:['#635a42','#6f6146','#77684a','#7c6d4c','#857451','#887750'], fleck:['#998559','#bba068','#554c3d','#786445'], road:['#80705b','#8b7960','#9a8668'], verge:'#746548', rim:'#665b46', bark:'#514438', pine:['#513f38','#694f3d','#8c6743','#af814c','#c59a5c'], stone:['#484746','#67625c','#827d70','#9b9685'], water:['#53685f','#65786b','#85917b'] },
    { land:['#98ada9','#a5b8b2','#b0c1b8','#bbc9bd','#c4d1c2','#ccd6c8'], fleck:['#cbd8cc','#dce4d5','#94aaa5','#a5b8af'], road:['#94a5a0','#9caaa2','#a6afa7'], verge:'#a5b7b1', rim:'#92a7a4', bark:'#46534e', pine:['#354e4c','#4b6761','#658176','#a1b5a7','#ccdacb'], stone:['#647878','#83948d','#a2ada4','#d6e0d3'], water:['#819e9e','#94acaa','#a7bcb5'] },
  ];
  // Four north/south bends along each road. The two ends share the middle corridor.
  const roadBends=[
    [[212,164,194,174],[116,105,218,236],[226,254,168,127]],
    [[194,152,215,190],[151,252,263,155],[238,211,176,217]],
    [[226,153,178,208],[131,106,222,183],[237,203,104,132]],
    [[206,236,176,134],[125,182,243,143],[189,188,137,171]]
  ];
  const foothillRidges=[
    [[0,47,96,10],[430,29,120,12],[540,333,108,11],[4,320,100,9]],
    [[2,106,146,15],[120,86,108,13],[215,48,115,13],[381,263,128,15],[489,300,154,15]],
    [[-10,46,108,15],[300,52,98,14],[385,84,94,16],[473,106,128,13],[98,285,94,14],[177,313,100,15]]
  ];
  const marshPools=[
    [[60,74,49,22],[287,264,52,19],[395,46,62,16],[541,316,67,18]],
    [[80,248,57,23],[218,63,48,22],[351,93,35,11],[517,281,73,19]],
    [[123,72,51,28],[343,300,50,17],[521,90,54,13]]
  ];
  const terrainCache=new Map(), sprites=new Map();
  function surface(w,h){const s=document.createElement('canvas');s.width=w;s.height=h;return s;}
  function rect(c,x,y,w,h,fill){c.fillStyle=fill;c.fillRect(x,y,w,h);}
  function poly(c,coords,fill){c.fillStyle=fill;c.beginPath();c.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);c.closePath();c.fill();}
  function line(c,coords,stroke,width=1){c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.beginPath();c.moveTo(coords[0],coords[1]);for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);c.stroke();}
  function seed(n){let a=n>>>0;return ()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/4294967296;};}
  function hash(x,y,s){let n=Math.imul(x+127,374761393)+Math.imul(y+47,668265263)+s*1799;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
  function noise(x,y,s){let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);const a=hash(ix,iy,s),b=hash(ix+1,iy,s),d=hash(ix,iy+1,s),e=hash(ix+1,iy+1,s);return (a+(b-a)*fx)*(1-fy)+(d+(e-d)*fx)*fy;}
  function patch(c,x,y,rx,ry,col,rng){const coords=[];let a=0;for(let i=0;i<14;i++,a+=TAU/14){const factor=.78+rng()*.32;coords.push(Math.round(x+Math.cos(a)*rx*factor),Math.round(y+Math.sin(a)*ry*factor));}poly(c,coords,col);}
  function tree(c,x,y,s,p,v){
    c.save();c.translate(Math.round(x),Math.round(y));c.scale(s,s);
    poly(c,[-8,1,-6,-3,3,-6,13,-2,11,4,4,6,-5,5],'#182a2944');
    rect(c,-1,-6,3,10,p.bark);rect(c,1,1,2,3,p.stone[0]);
    poly(c,[0,-26,4,-19,3,-17,7,-13,5,-13,10,-7,8,-6,12,-2,7,0,4,0,3,2,-2,0,-7,1,-6,-2,-11,-2,-7,-7,-9,-7,-4,-14,-6,-14,-1,-21],p.pine[0]);
    poly(c,[-1,-24,3,-18,2,-16,6,-13,4,-11,8,-7,6,-6,9,-3,4,-2,1,-3,-1,-2,-6,-3,-5,-5,-9,-4,-5,-9,-7,-9,-3,-14,-4,-15,0,-21],p.pine[1]);
    poly(c,[-1,-22,1,-18,-1,-16,3,-14,0,-12,3,-11,-1,-10,4,-7,0,-7,2,-5,-4,-5,-7,-4,-5,-7,-5,-8,-2,-11,-5,-10,-2,-16,-3,-16],p.pine[2]);
    poly(c,[-1,-24,1,-20,0,-19,1,-17,-4,-15,-2,-18,-2,-19],p.pine[4]);
    poly(c,[-3,-14,0,-16,1,-15,0,-14,2,-13,-1,-12,-5,-11],p.pine[3]);
    poly(c,[-5,-8,-2,-10,-2,-9,1,-9,-2,-7,-6,-6],p.pine[3]);if(v>.5)rect(c,1,-4,3,1,p.pine[2]);c.restore();
  }
  function rock(c,x,y,s,p){c.save();c.translate(Math.round(x),Math.round(y));c.scale(s,s);poly(c,[-8,-1,-6,-5,-1,-7,4,-7,9,-2,8,2,5,4,-4,4],p.stone[0]);poly(c,[-7,-2,-5,-5,0,-7,4,-6,7,-3,6,1,2,2,-5,1],p.stone[1]);poly(c,[-5,-4,0,-7,4,-6,4,-4,0,-3,-2,-1,-6,-2],p.stone[2]);line(c,[-4,-4,0,-6,4,-6],p.stone[3]);c.restore();}
  function tuft(c,x,y,p,variant){line(c,[x-3,y-2,x-1,y-1,x,y+1,x,y-4],p.fleck[3],1);rect(c,x+1,y-2,1,2,p.fleck[0]);if(variant>.75)rect(c,x+2,y-3,1,1,p.fleck[1]);}
  // Coordinates use the 640 × 360 terrain artwork, drawn at twice that size in play.
  function watercourse(stage,field){
    if(stage===0&&field===1)return {vertical:true,width:19,at:y=>274+74*Math.sin(y/76+.75)};
    if(stage===1&&field===1)return {vertical:false,width:24,at:x=>117+68*Math.sin(x/115-.52)};
    if(stage===1&&field===2)return {vertical:false,width:51,at:x=>27+25*Math.sin(x/97+.6)};
    if(stage===3&&field===1)return {vertical:true,width:34,at:y=>344+82*Math.sin(y/91-.42)};
    return null;
  }
  function drawWatercourse(c,course,p,ice,rng){
    const length=course.vertical?360:640;
    const xy=(t,side)=>course.vertical?[course.at(t)+side,t]:[t,course.at(t)+side];
    const shore=[];
    for(let t=-12;t<=length+12;t+=8){
      shore.push({t,width:course.width*(.88+.13*Math.sin(t/49))+rng()*2});
    }
    for(const [fraction,color] of [[1.15,p.verge],[1,p.water[2]],[.83,p.water[1]],[.53,p.water[0]]]){
      const edge=[];
      for(const k of shore)edge.push(...xy(k.t,-k.width*fraction));
      for(let i=shore.length-1;i>=0;i--)edge.push(...xy(shore[i].t,shore[i].width*fraction));
      poly(c,edge,color);
    }
    c.save();c.globalAlpha=.5;
    for(let j=0;j<length/2;j++){
      const [x,y]=xy(rng()*length,(rng()-.5)*course.width*1.59);
      if(ice&&j%5===0){
        const bend=2+rng()*4;line(c,[x-6,y-1,x-2,y+2,x+4,y+bend,x+9,y+bend+1],p.fleck[0],1);
        line(c,[x-2,y+2,x+2,y-1,x+4,y-1],p.fleck[0],1);
      }else rect(c,x|0,y|0,2+rng()*6,1,p.water[2]);
    }
    c.restore();
  }
  function willow(c,x,y,s,p,rng){
    c.save();c.translate(x,y);c.scale(s,s);
    patch(c,3,2,16,4,'#243c354c',rng);
    line(c,[0,1,-1,-9,3,-16],p.bark,3);
    for(const [ax,ay,rx] of [[-5,-12,9],[5,-15,9],[-1,-19,10]]){
      patch(c,ax,ay,rx,6,p.pine[2],rng);
      for(let j=0;j<6;j++){
        const px=ax+(rng()-.5)*rx*1.8,drop=4+rng()*8;
        line(c,[px,ay,px-2,ay+3,px-2,ay+drop],j%2?p.pine[3]:p.pine[4],1.4);
      }
    }
    c.restore();
  }
  function flowerBeds(c,p,rng){
    const beds=[[46,56,139,48],[219,255,159,62],[360,49,138,51],[481,273,126,49]];
    for(const [x,y,w,h] of beds){
      for(let r=0;r<h;r+=5){
        const inset=Math.sin(r/h*PI)*11;
        const a=x-inset+r*.21,b=x+w+inset+r*.21;
        c.globalAlpha=.62;
        line(c,[a,y+r,b,y+r-3],p.pine[2],2);
        for(let k=a;k<b;k+=2+rng()*3){
          const py=y+r+(rng()-.5)*3-(k-a)/(b-a)*3;
          rect(c,k|0,py|0,2,2,r%3===0?'#d6b69a':'#abb984');
        }
      }
    }
    c.globalAlpha=1;
  }
  function buildGround(stage,field,sites){
    const mapId=stage*3+field;
    const c=surface(640,360),ctx=c.getContext('2d');const p=palettes[stage],rng=seed(50179+stage*375+field*9067);
    const im=ctx.createImageData(640,360);const rgb=p.land.map(c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
    for(let y=0;y<360;y++)for(let x=0;x<640;x++){
      const n=noise(x/51,y/41,stage+1+field*37)*.62+noise(x/15,y/12,stage+177+field*71)*.26+noise(x/3.3,y/3.8,42+mapId)*.12;
      const k=Math.max(0,Math.min(5,Math.floor(n*7.3-.7)));const shade=rgb[k];const q=(y*640+x)*4;
      im.data[q]=shade[0];im.data[q+1]=shade[1];im.data[q+2]=shade[2];im.data[q+3]=255;
    }ctx.putImageData(im,0,0);
    for(let i=0;i<5600;i++){const x=rng()*640|0,y=rng()*360|0;ctx.globalAlpha=.18+rng()*.28;rect(ctx,x,y,1+(rng()*3|0),1,p.fleck[rng()*4|0]);}ctx.globalAlpha=1;
    const pathCanvas=surface(640,360),mask=pathCanvas.getContext('2d',{willReadFrequently:true});mask.lineCap='round';mask.lineJoin='round';
    const pointsOfInterest=sites.map(s=>[s.x/2,s.y/2]);
    const course=watercourse(stage,field);
    if(course)drawWatercourse(ctx,course,p,stage===3,rng);
    if(stage===0&&field===2)flowerBeds(ctx,p,rng);
    if(stage===2&&field>0){
      // Slabs flank the ridgeline. On the canyon field a warmer belt of fallen leaves
      // traces the two scarps, keeping the central combat lane unobstructed.
      ctx.save();
      for(const [x,y,len] of foothillRidges[field]){
        const cx=x+len*.41,cy=y-13;
        ctx.globalAlpha=.62;
        patch(ctx,cx,cy,len*.6,25,field===1?'#747368':'#806148',rng);
        patch(ctx,cx+3,cy-5,len*.5,17,field===1?'#8c8774':'#8e6944',rng);
        ctx.globalAlpha=.5;
        for(let k=0;k<70;k++){
          const a=rng()*TAU,r=Math.sqrt(rng()),px=cx+Math.cos(a)*len*.53*r,py=cy+Math.sin(a)*21*r;
          rect(ctx,px|0,py|0,2+rng()*3,1,field===1?p.stone[k%4]:(k%3?'#ad8050':'#bc925c'));
        }
      }
      ctx.restore();
    }
    if((stage===1||stage===3)&&field===2){
      for(const s of sites)if(s.type==='airfield'||s.type==='hq'){
        const x=s.x/2,y=s.y/2;
        ctx.save();ctx.translate(x,y);ctx.rotate(stage===1?-.11:.075);
        ctx.globalAlpha=.52;rect(ctx,-76,-20,153,42,p.rim);
        rect(ctx,-75,-18,151,38,p.road[0]);ctx.globalAlpha=.65;
        for(let k=-68;k<=67;k+=14)rect(ctx,k,-1,8,1,p.fleck[1]);
        for(const k of [-65,62])for(const j of [-11,-7,5,9])rect(ctx,k,j,5,1,p.fleck[1]);
        ctx.restore();
      }
    }
    const bends=roadBends[stage][field], road=[[-18,180],[29,180],...bends.map((y,i)=>[138+i*120,y]),[618,180],[659,180]];
    function roadY(x){
      let i=1;while(i<road.length-1&&road[i][0]<x)i++;
      const a=road[i-1],b=road[i];
      return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);
    }
    function path(width,color,ox=0,oy=0,layer=mask){
      layer.save();layer.translate(ox,oy);layer.strokeStyle=color;layer.lineWidth=width;
      layer.beginPath();layer.moveTo(...road[0]);
      for(let i=1;i<road.length;i++){
        const a=road[i-1],b=road[i],before=road[Math.max(i-2,0)],after=road[Math.min(i+1,road.length-1)];
        layer.bezierCurveTo(a[0]+(b[0]-before[0])/6,a[1]+(b[1]-before[1])/6,
          b[0]-(after[0]-a[0])/6,b[1]-(after[1]-a[1])/6,b[0],b[1]);
      }
      layer.stroke();
      pointsOfInterest.forEach(([x,y],i)=>{
        const sx=x-49,sy=roadY(sx);
        layer.lineWidth=width*(i%2?.64:.76);layer.beginPath();layer.moveTo(sx,sy);
        layer.bezierCurveTo(sx+13,sy,sx+13,y,x,y);layer.stroke();
      });
      layer.restore();
    }
    path(30,'#212121');path(27,'#616161');path(24,'#9a9a9a');path(21,'#cccccc');path(16,'#ffffff');
    const roadMask=mask.getImageData(0,0,640,360).data;
    const ground=ctx.getImageData(0,0,640,360);
    const roadRGB=p.road.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
    for(let y=0;y<360;y++)for(let x=0;x<640;x++){
      const j=(y*640+x)*4;
      const offX=Math.round((noise(x/7,y/7,39)-.5)*6),offY=Math.round((noise(x/7,y/7,46)-.5)*6);
      const read=(Math.max(0,Math.min(359,y+offY))*640+Math.max(0,Math.min(639,x+offX)))*4;
      const strength=(roadMask[read]/255)*(roadMask[read+3]/255);
      if(strength<=0)continue;
      const grain=noise(x/8,y/5,145)*.65+hash(x,y,187)*.35;
      const roadColor=roadRGB[Math.min(2,Math.floor(grain*3))];
      const blend=strength*(.50+grain*.43);
      for(let k=0;k<3;k++)ground.data[j+k]=Math.round(ground.data[j+k]*(1-blend)+roadColor[k]*blend);
    }ctx.putImageData(ground,0,0);
    const isRoad=(x,y)=>roadMask[(Math.max(0,Math.min(359,y|0))*640+Math.max(0,Math.min(639,x|0)))*4+3]>90;
    for(let i=0;i<22000;i++){const x=rng()*640|0,y=rng()*360|0;if(!isRoad(x,y))continue;ctx.globalAlpha=.2+rng()*.43;rect(ctx,x,y,1+(rng()*3|0),1,p.road[rng()*3|0]);if(rng()<.09){rect(ctx,x,y,2,1,p.rim);}}ctx.globalAlpha=1;
    // Patchy old tread grooves stay faint beneath the moving arcade sprites.
    ctx.save();ctx.globalAlpha=.22;ctx.setLineDash([6,5,2,8,14,4]);path(1,p.rim,0,-5,ctx);path(1,p.rim,0,5,ctx);ctx.restore();
    const protectedSpot=(x,y,r)=>pointsOfInterest.some(([a,b])=>((x-a)/1.25)**2+(y-b)**2<r*r)||((x-120)/1.2)**2+((y-204)/1.3)**2<40*40;
    const poolSites=stage===1?marshPools[field]:stage===3&&field===0?[[99,72,38,13],[348,305,50,13]]:[];
    const pools=poolSites.filter(([x,y,rx,ry])=>{
      if(course&&Math.abs((course.vertical?x:y)-course.at(course.vertical?y:x))<course.width+(course.vertical?rx:ry))return false;
      for(let a=-1;a<=1;a+=.5)for(let b=-1;b<=1;b+=.5){
        if(a*a+b*b<=1&&isRoad(x+rx*a,y+ry*b))return false;
      }
      return !protectedSpot(x,y,Math.min(rx,ry)+15);
    });
    for(const [x,y,rx,ry] of pools){patch(ctx,x,y,rx+4,ry+3,p.verge,rng);patch(ctx,x,y,rx,ry,p.water[2],rng);patch(ctx,x,y+1,rx-5,ry-2,p.water[1],rng);patch(ctx,x-3,y+1,rx*.73,ry*.7,p.water[0],rng);
      for(let j=0;j<23;j++){const ax=x+(rng()-.5)*1.5*rx,ay=y+(rng()-.5)*ry;ctx.globalAlpha=.45;rect(ctx,ax|0,ay|0,2+rng()*8|0,1,p.water[2]);}ctx.globalAlpha=1;}
    if(stage===1){
      for(const [cx,cy,rx,ry] of pools)for(let j=0;j<19;j++){
        const ang=rng()*TAU,x=Math.round(cx+Math.cos(ang)*rx*.86),y=Math.round(cy+Math.sin(ang)*ry*.87);
        for(let k=0;k<3;k++){const ax=x+k*2,top=y-3-(rng()*4|0);line(ctx,[ax,y,ax-1,top],p.pine[3],1);rect(ctx,ax-1,top-1,1,2,'#a18e60');}
      }
      if(field===1)for(let x=4;x<640;x+=3+rng()*8){
        const y=course.at(x)+(rng()<.5?-1:1)*(course.width-1+rng()*8);
        if(isRoad(x,y))continue;
        for(let k=0;k<4;k++){
          const xx=x+2*k,yy=y+rng()*2,top=yy-3-rng()*3;
          line(ctx,[xx,yy,xx-1,top],'#84935a',1);rect(ctx,xx-1,top-1,1,1.5,'#ac9867');
        }
      }
    }
    if(stage===2){
      // Low, faceted scarps frame the autumn mountain pass.
      for(const [x,y,len,height] of foothillRidges[field]){
        const ridge=[];
        for(let i=0;i<8;i++)ridge.push([Math.round(x+i*len/7),Math.round(y+Math.sin(i*1.11)*6+(rng()-.5)*9)]);
        for(let i=0;i<7;i++){
          const [a,b]=ridge[i],[d,e]=ridge[i+1],drop=height+rng()*5|0;
          if(isRoad((a+d)*.5,(b+e)*.5)||protectedSpot((a+d)*.5,(b+e)*.5,19))continue;
          poly(ctx,[a,b,d,e,d-2,e+drop,a-2,b+drop],i%3===0?'#5b574c':'#655f51');
          poly(ctx,[a,b,d,e,d-2,e-3,a+2,b-3],i%2?'#9c987d':'#8f8c72');
          line(ctx,[a,b+3,a-1,b+drop-2],p.stone[0],1);
          if(i%2===0)rock(ctx,d-2,e+drop,.29,p);
        }
      }
    }
    if(stage===3&&field===0){
      ctx.save();ctx.globalAlpha=.4;
      for(let i=0;i<44;i++){
        const x=rng()*640,y=rng()*360,len=15+rng()*31;
        if(isRoad(x,y)||protectedSpot(x,y,22))continue;
        ctx.strokeStyle=p.fleck[1];ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x-len*.5,y);
        ctx.quadraticCurveTo(x,y-3,x+len*.5,y-rng()*2);ctx.stroke();
      }
      ctx.restore();
    }
    // Every grove is drawn back-to-front so the canopy overlaps consistently.
    const scattered=[];
    for(let i=0;i<1400;i++){
      const x=rng()*660-10,y=rng()*379-3,edge=Math.min(x,640-x,y,360-y);const meadow=noise(x/71,y/46,mapId+381);
      const riverGap=course?Math.abs((course.vertical?x:y)-course.at(course.vertical?y:x)):Infinity;
      if(isRoad(x,y)||protectedSpot(x,y,29)||riverGap<(course?.width||0)||pools.some(([a,b,rx,ry])=>((x-a)/rx)**2+((y-b)/ry)**2<1))continue;
      if(stage===0&&field===1&&riverGap<course.width+17&&rng()<.18){
        scattered.push({x,y,s:.7+rng()*.24,type:'willow'});continue;
      }
      if(edge<22&&rng()<.49 || meadow>.715&&rng()<.34&&edge<68){scattered.push({x,y,s:.51+rng()*.49,type:stage===2&&rng()<.58?'rock':'tree',v:rng()});}
      else if(rng()<(stage===2?.036:.008)){scattered.push({x,y,s:.32+rng()*.57,type:'rock',v:rng()});}
      else if(rng()<.31){tuft(ctx,x|0,y|0,p,rng());}
    }
    // Handfuls of tiny wildflowers identify spring without masking targets.
    if(stage===0||stage===2) for(let i=0;i<75;i++){let x=rng()*640|0,y=rng()*360|0;if(isRoad(x,y)||protectedSpot(x,y,24))continue;for(let n=0;n<3;n++){let a=x+(rng()*8|0),b=y+(rng()*5|0);rect(ctx,a,b,1,2,p.fleck[0]);rect(ctx,a-1,b-1,2,1,stage===0?(i%3?'#9aa378':'#c5b4a3'):'#ae8d59');}}
    scattered.sort((a,b)=>a.y-b.y);for(const o of scattered){
      if(o.type==='tree')tree(ctx,o.x,o.y,o.s,p,o.v);
      else if(o.type==='willow')willow(ctx,o.x,o.y,o.s,p,rng);
      else rock(ctx,o.x,o.y,o.s,p);
    }
    for(const x of [13,626])for(const y of [162,198]){
      rect(ctx,x+1,y,5,2,'#243a35');rect(ctx,x,y-2,4,4,'#70877a');rect(ctx,x,y-3,4,2,'#a8d1a0');
    }
    return c;
  }
  function terrain(c,stage,w,h,time,field=0,sites=[]){
    stage=Math.max(0,Math.min(3,stage|0));field=Math.max(0,Math.min(2,field|0));
    const key=(stage*3+field)*2+(sites.length?1:0);
    if(!terrainCache.has(key))terrainCache.set(key,buildGround(stage,field,sites));
    c.save();c.imageSmoothingEnabled=false;c.drawImage(terrainCache.get(key),0,0,w,h);c.restore();
  }
  function treads(c,y,width,step){
    poly(c,[-22,y+2,-19,y,17,y,21,y+2,21,y+8,18,y+10,-19,y+10,-22,y+7],ink);
    rect(c,-18,y+1,35,8,'#364748');rect(c,-17,y+2,33,2,'#6d7b71');
    for(let x=-18+step;x<=16;x+=5){rect(c,x,y+1,2,7,'#273738');rect(c,x,y+1,2,2,'#849087');rect(c,x,y+6,2,2,'#506160');}
    rect(c,-15,y+8,29,1,'#202f30');
  }
  function drawHull(c,role,p,mech,moving){
    if(mech){
      const step=moving?2:0;
      for(const side of [-1,1]){c.save();c.scale(1,side);const dx=side*step;
        poly(c,[-11+dx,6,-4+dx,8,-6+dx,14,-12+dx,17,-17+dx,15,-16+dx,10],ink);
        poly(c,[-12+dx,10,-7+dx,9,-9+dx,13,-13+dx,14,-15+dx,13],metal);
        poly(c,[-17+dx,11,-12+dx,12,-12+dx,17,-16+dx,19,-24+dx,18,-25+dx,15,-22+dx,12],ink);
        poly(c,[-20+dx,13,-15+dx,13,-14+dx,16,-18+dx,17,-23+dx,16],p.low);
        rect(c,-23+dx,14,3,2,p.high);c.restore();}
      poly(c,[-16,-7,-10,-14,3,-14,11,-8,11,8,3,14,-10,14,-16,7],ink);
      poly(c,[-13,-6,-8,-11,2,-11,7,-6,8,6,2,11,-8,10,-13,6],p.deep);
      poly(c,[-11,-4,-7,-10,1,-10,7,-5,6,5,-1,9,-8,7],p.mid);
      rect(c,-11,-5,4,10,steel);rect(c,-11,-5,2,8,metal);return;
    }
    treads(c,-17,40,moving?2:0);treads(c,7,40,moving?2:0);
    poly(c,[-20,-9,-15,-14,13,-14,20,-9,22,-4,22,6,16,12,-15,13,-20,9],ink);
    poly(c,[-18,-8,-14,-12,12,-12,18,-8,20,-4,20,5,15,10,-14,11,-18,8],p.deep);
    poly(c,[-17,-7,-13,-11,12,-11,17,-7,18,-3,17,4,13,8,-14,8,-17,5],p.mid);
    poly(c,[9,-10,13,-10,18,-6,19,-3,17,0,14,-4,9,-6],p.high);
    poly(c,[9,6,15,3,18,0,18,5,14,9,8,9],p.low);
    rect(c,-18,-7,9,14,p.deep);rect(c,-17,-6,7,12,'#344348');
    for(let i=0;i<4;i++){rect(c,-16,-5+i*3,5,1,'#718279');rect(c,-16,-4+i*3,4,1,'#223334');}
    rect(c,-12,-11,8,2,p.high);rect(c,-10,8,7,1,p.low);rect(c,16,-8,3,2,'#f3e4a3');rect(c,16,6,3,2,'#f3e4a3');
    if(role===1){rect(c,-15,-14,10,3,steel);rect(c,-14,-14,8,1,silver);rect(c,-16,10,10,3,p.deep);}
    if(role===2){for(const side of [-1,1]){const y=side<0?-15:9;rect(c,-10,y,17,6,ink);rect(c,-9,y+1,15,4,p.low);for(let k=0;k<3;k++)rect(c,-8+k*5,y+1,2,3,p.high);}}
    if(role===3){for(const y of [-14,8]){rect(c,-19,y,12,8,ink);rect(c,-18,y+1,10,6,p.low);rect(c,-18,y+1,10,1,p.high);rect(c,-14,y+1,2,6,'#d3d7a0');}}
  }
  function gun(c,role,p,mech){
    if(mech){
      for(const side of [-1,1]){c.save();c.scale(1,side);poly(c,[-4,10,5,9,12,13,15,19,11,22,4,21,0,17,-5,17],ink);
        poly(c,[-4,11,3,10,9,13,10,17,6,19,1,16,-4,16],p.low);poly(c,[-3,11,3,10,8,13,7,15,3,16,-2,14],p.high);
        rect(c,8,16,10,6,ink);rect(c,9,16,7,4,steel);rect(c,10,16,6,1,metal);
        rect(c,14,16,17,5,ink);rect(c,15,16,15,3,metal);rect(c,20,16,8,3,p.low);rect(c,25,15,5,5,steel);rect(c,29,16,2,3,p.shine);
        if(role===1){rect(c,17,20,15,3,ink);rect(c,18,20,12,1,silver);rect(c,25,19,5,3,p.low);}
        if(role===2){poly(c,[0,12,6,10,12,13,14,21,9,24,3,21],ink);poly(c,[2,13,6,12,10,14,12,20,9,22,5,20],p.mid);line(c,[4,14,7,13,10,16],p.shine,1);}
        if(role===3){rect(c,14,15,12,7,p.deep);rect(c,16,15,7,2,p.mid);rect(c,17,17,2,4,'#e8f5cd');rect(c,15,18,6,2,'#e8f5cd');}
        c.restore();}
      poly(c,[-7,-7,-2,-10,7,-8,12,-4,12,5,7,9,0,9,-6,6],ink);
      poly(c,[-5,-5,-1,-8,5,-7,10,-4,10,3,5,6,0,7,-5,4],p.mid);
      poly(c,[0,-7,5,-6,9,-3,8,-1,5,-2,0,-2],p.high);
      rect(c,6,-4,4,9,ink);rect(c,8,-3,2,7,'#a9f6e2');rect(c,-5,-4,3,8,steel);return;
    }
    // Turret outline and barrels are laid under the armored cupola.
    if(role===1){for(const y of [-5,3]){rect(c,6,y,25,4,ink);rect(c,8,y,20,2,metal);rect(c,15,y,8,2,p.deep);rect(c,26,y-1,7,5,steel);rect(c,30,y,3,2,silver);}}
    else if(role===2){rect(c,8,-4,20,8,ink);rect(c,9,-3,17,5,p.low);rect(c,16,-3,9,2,silver);rect(c,23,-5,5,9,steel);rect(c,27,-3,3,5,'#adccff');}
    else if(role===3){rect(c,7,-3,17,6,ink);rect(c,9,-2,12,3,metal);rect(c,18,-3,6,5,steel);rect(c,22,-2,3,3,p.shine);}
    else {rect(c,5,-4,26,8,ink);rect(c,8,-3,19,5,'#7b8880');rect(c,9,-3,19,2,silver);rect(c,12,-4,6,7,p.deep);rect(c,13,-4,4,2,p.high);rect(c,26,-5,8,10,ink);rect(c,27,-4,6,7,steel);rect(c,27,-4,5,2,silver);rect(c,32,-2,2,4,'#222f31');}
    poly(c,[-12,-6,-8,-11,4,-11,12,-6,13,5,5,10,-8,10,-13,5],ink);
    poly(c,[-11,-5,-7,-9,3,-9,10,-5,11,4,4,8,-7,8,-11,4],p.deep);
    poly(c,[-10,-5,-6,-8,3,-8,9,-5,9,3,3,6,-6,6,-10,3],p.mid);
    poly(c,[-8,-5,-5,-7,3,-7,8,-4,6,-2,2,-4,-4,-4],p.high);
    if(role===0){poly(c,[-6,-3,0,-3,5,0,0,4,-6,4,-7,1],p.low);line(c,[-2,-3,2,0,-2,3],p.shine,2);}
    if(role===1){rect(c,-6,-3,9,6,p.deep);for(const y of [-3,0,3])rect(c,-5,y,6,1,p.shine);}
    if(role===2){poly(c,[-4,-5,3,-4,6,0,2,4,-2,5,-6,1],p.deep);line(c,[-4,-3,1,-3,3,0,0,3,-4,2,-4,-3],p.shine,1.6);}
    if(role===3){rect(c,-5,-4,3,9,'#f0fae3');rect(c,-8,-1,9,3,'#f0fae3');line(c,[-9,-7,-14,-12],steel,1);rect(c,-15,-13,2,2,p.shine);}
    rect(c,5,5,3,2,'#cfebc7');
  }
  function sprite(key,angle,draw){const dir=((Math.round(angle/TAU*64)%64)+64)%64;key+=':'+dir;if(!sprites.has(key)){const c=surface(76,76),g=c.getContext('2d');g.translate(38,38);g.rotate(dir*TAU/64);draw(g);sprites.set(key,c);}return sprites.get(key);}
  function pixelVehicle(c,x,y,bodyAngle=0,aimAngle=0,role=0,opts={}){
    role=Math.max(0,Math.min(3,role|0));const p=opts.enemy?red:roles[role],mech=Boolean(opts.robot),track=Boolean(opts.moving&&Math.sin((opts.t||0)*18)>0);
    const prefix=(opts.enemy?'e':'a')+role+Number(mech);const hull=sprite(prefix+'h'+Number(track),bodyAngle,g=>drawHull(g,role,p,mech,track));const top=sprite(prefix+'g',aimAngle,g=>gun(g,role,p,mech));
    c.save();c.translate(x,y);c.scale(opts.scale||1,opts.scale||1);c.imageSmoothingEnabled=false;
    c.save();c.rotate(bodyAngle);c.globalAlpha=.45;c.fillStyle='#102320';c.beginPath();c.ellipse(1,4,mech?23:24,mech?17:18,0,0,TAU);c.fill();c.restore();
    c.drawImage(hull,-38,-38);c.drawImage(top,-38,-38);
    if(opts.flash>.04){c.globalAlpha=Math.min(.55,opts.flash);c.fillStyle='#fff5c9';c.beginPath();c.arc(0,0,10,0,TAU);c.fill();}
    c.restore();
  }
  // A single world-space rig drives the cutout, the hand projectile and the impact.
  const photoForms = [];
  const portraitViews = new Map();
  const formHeights = [42,62,68,73,77];
  const formWidths = [85,90,85,79,91];
  const punchReaches = [0,0,39,41,43];

  function readLevel(value) {
    return Math.max(1,Math.min(5.5,Math.round((Number(value)||1)*2)/2));
  }
  function photoAsset(level) {
    level=Math.floor(readLevel(level));
    if(photoForms[level])return photoForms[level];
    const src=window.FormAssets?.[level-1];
    if(!src?.body || !src.width || !src.height)return null;
    const scale=Math.min(formHeights[level-1]/src.height,formWidths[level-1]/src.width);
    const a={
      level,w:src.width*scale,h:src.height*scale,
      anchor:src.anchor||[.5,.57],muzzle:src.muzzle,machineMuzzle:src.machineMuzzle,arms:[],legs:[],ready:false
    };
    photoForms[level]=a;
    const loaded=[];
    function imageLayer(url){
      const image=new Image();
      loaded.push(new Promise((resolve,reject)=>{
        image.onload=()=>resolve();
        image.onerror=()=>reject(new Error('form image'));
      }));
      image.src=url;
      return image;
    }
    a.body=imageLayer(src.body);
    if(src.modernBody)a.modernBody=imageLayer(src.modernBody);
    a.backdrop=imageLayer(src.photo);
    if(src.walkingBody && src.legs?.length===2){
      a.walkingBody=imageLayer(src.walkingBody);
      a.legs=src.legs.map(leg=>({...leg,thigh:imageLayer(leg.thigh),shin:imageLayer(leg.shin),foot:imageLayer(leg.foot)}));
    }
    if(src.barrel && src.barrelPivot && src.muzzle){
      a.barrel=imageLayer(src.barrel);
      a.barrelPivot=src.barrelPivot;
    }
    a.arms=(src.arms||[]).map(part=>({...part,layer:imageLayer(part.image)}));
    Promise.all(loaded).then(()=>{
      a.ready=true;
      for(const [ctx,v] of portraitViews)if(Math.floor(v.level)===level)portrait(ctx,v.role,v.level);
      if(photoForms.filter(f=>f?.ready).length===5)window.dispatchEvent(new Event('formsready'));
    }).catch(()=>{ a.ready=false; });
    return a;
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
  // The nearer cutout (arm 0) is the robot's right arm in the source photographs.
  const rightShoulders={3:[.22,.22],4:[.285,.18],5:[.235,.19]};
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
  function layer(c,a,img,angle) {
    c.save();
    if(Math.cos(angle)<0)c.scale(-1,1);
    c.drawImage(img,-a.anchor[0]*a.w,-a.anchor[1]*a.h,a.w,a.h);
    c.restore();
  }
  function barrelTip(a,angle) {
    const base=photoPoint(a,a.barrelPivot,angle),tip=photoPoint(a,a.muzzle,angle);
    const radius=Math.hypot(tip.x-base.x,tip.y-base.y);
    // The camera sees the turret obliquely, so forward/backward shots foreshorten the barrel.
    return {x:base.x+radius*Math.cos(angle),y:base.y+radius*Math.sin(angle)*.64};
  }
  function drawBarrel(c,a,angle,bodyOffset) {
    const base=photoPoint(a,a.barrelPivot,angle),tip=photoPoint(a,a.muzzle,angle);
    const end=barrelTip(a,angle),dx=tip.x-base.x,dy=tip.y-base.y;
    const destX=end.x-base.x-bodyOffset.x,destY=end.y-base.y-bodyOffset.y;
    c.save();c.translate(base.x,base.y);
    c.rotate(Math.atan2(destY,destX));
    c.scale(Math.hypot(destX,destY)/Math.max(.01,Math.hypot(dx,dy)),1);
    c.rotate(-Math.atan2(dy,dx));c.translate(-base.x,-base.y);
    layer(c,a,a.barrel,angle);c.restore();
  }
  const strideLengths=[0,49,53,59,62];
  const stanceFraction=.54;
  function footstepLength(level){return strideLengths[Math.max(2,Math.floor(readLevel(level)))-1]/2;}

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
  function segmentPose(c,a,img,angle,origin,end,startPose,endPose){
    const sx=end.x-origin.x,sy=end.y-origin.y;
    const dx=endPose.x-startPose.x,dy=endPose.y-startPose.y;
    c.save();c.translate(startPose.x,startPose.y);c.rotate(Math.atan2(dy,dx));
    c.scale(Math.hypot(dx,dy)/Math.max(.01,Math.hypot(sx,sy)),1);
    c.rotate(-Math.atan2(sy,sx));c.translate(-origin.x,-origin.y);
    layer(c,a,img,angle);c.restore();
  }
  function legPose(a,leg,angle,gait){
    const hip=photoPoint(a,leg.hip,angle),knee=photoPoint(a,leg.knee,angle);
    const ankle=photoPoint(a,leg.ankle,angle),toe=photoPoint(a,leg.toe,angle);
    const phase=(gait.phase+(leg.near?0:.5))%1,planted=phase<stanceFraction;
    const swing=planted?0:(phase-stanceFraction)/(1-stanceFraction);
    const span=gait.stride*stanceFraction;
    // During stance the foot travels backwards at precisely the chassis's world speed.
    const along=planted?span*.5-phase*gait.stride : span*(swing*swing*(3-2*swing)-.5);
    const lift=Math.sin(Math.PI*swing)*a.h*(leg.near?.16:.14);
    const hipPose={x:hip.x+gait.sway.x,y:hip.y+gait.sway.y};
    const groundX=ankle.x+gait.weight*((hip.x-ankle.x)*.39+along*gait.dx);
    const groundY=ankle.y+gait.weight*(along*gait.dy-Math.abs(gait.dy)*a.h*.052);
    const anklePose={x:groundX,y:groundY-lift*gait.weight};

    // Two-bone inverse kinematics. Use the photographed knee's bend direction.
    const vx=anklePose.x-hipPose.x,vy=anklePose.y-hipPose.y;
    const gap=Math.max(.01,Math.hypot(vx,vy)),ux=vx/gap,uy=vy/gap;
    const thighLength=Math.hypot(knee.x-hip.x,knee.y-hip.y);
    const shinLength=Math.hypot(ankle.x-knee.x,ankle.y-knee.y);
    const perspective=Math.max(1,gap/(thighLength+shinLength)*1.004);
    const thigh=thighLength*perspective,shin=shinLength*perspective;
    const bend=(ankle.x-hip.x)*(knee.y-hip.y)-(ankle.y-hip.y)*(knee.x-hip.x);
    const projection=Math.max(-thigh,Math.min(thigh,(thigh*thigh-shin*shin+gap*gap)/(2*gap)));
    const side=Math.sign(bend)||1,fold=side*Math.sqrt(Math.max(0,thigh*thigh-projection*projection));
    const kneePose={x:hipPose.x+ux*projection-uy*fold,y:hipPose.y+uy*projection+ux*fold};
    const pitch=(.34*Math.sin(TAU*swing)-.1*Math.sin(Math.PI*swing))*gait.weight*(Math.cos(angle)<0?-1:1);
    const tx=toe.x-ankle.x,ty=toe.y-ankle.y;
    const toePose={x:anklePose.x+tx*Math.cos(pitch)-ty*Math.sin(pitch),
      y:anklePose.y+tx*Math.sin(pitch)+ty*Math.cos(pitch)};
    return {leg,hip,knee,ankle,toe,hipPose,kneePose,anklePose,toePose,groundY,groundX,lift};
  }
  function drawLeg(c,a,pose,angle){
    const {leg,hip,knee,ankle,toe,hipPose,kneePose,anklePose,toePose}=pose;
    const r=a.h*.033;
    c.fillStyle=ink;
    for(const joint of [hipPose,kneePose,anklePose]){
      c.beginPath();c.arc(joint.x,joint.y,r,0,TAU);c.fill();
    }
    segmentPose(c,a,leg.thigh,angle,hip,knee,hipPose,kneePose);
    segmentPose(c,a,leg.shin,angle,knee,ankle,kneePose,anklePose);
    segmentPose(c,a,leg.foot,angle,ankle,toe,anklePose,toePose);
  }
  function armPose(a,arm,side,angle,extension,role,bodyOffset,punchTarget,shot){
    const base=photoPoint(a,arm.pivot,angle);
    const rest=photoPoint(a,arm.tip,angle);
    const hand=shot?firingHand(a,role,angle,shot):handPoint(a.level,side,extension,role,angle,punchTarget);
    const world=aimWorld(hand.x,hand.y,angle);
    const end={x:world.x-bodyOffset.x,y:world.y-bodyOffset.y};
    const dx=end.x-base.x,dy=end.y-base.y;
    const span=Math.max(.01,Math.hypot(dx,dy));
    const original=Math.max(.01,Math.hypot(rest.x-base.x,rest.y-base.y));
    let length=Math.min(span,original*1.12);
    const root={x:end.x-dx*length/span,y:end.y-dy*length/span};
    let shoulder=null;
    if(shot){
      const t=Math.min(1,shot.aimLift),lift=t*t*(3-2*t);
      const cs=Math.cos(angle),sn=Math.sin(angle),facing=cs<0?-1:1;
      const source=Math.atan2(dy,dx);
      // In the oblique view, an elbow aimed into the depth of the scene stays out
      // to the side. Foreshortening the forearm keeps its wrist at the muzzle.
      const target=Math.atan2(sn*.56-.10,cs+facing*Math.abs(sn)*.34);
      const turn=Math.atan2(Math.sin(target-source),Math.cos(target-source));
      const pitch=source+turn*lift;
      length+=(original*(1.16-Math.abs(sn)*.48)-length)*lift;
      root.x=end.x-Math.cos(pitch)*length;
      root.y=end.y-Math.sin(pitch)*length;
      const pivot=photoPoint(a,rightShoulders[a.level],angle);
      shoulder={x:base.x+(pivot.x-base.x)*lift*.20,y:base.y+(pivot.y-base.y)*lift*.20};
    }
    return {arm,base,rest,root,end,length,original,extension,shoulder,aimLift:shot?.aimLift||0};
  }
  function armSleeve(c,pose,role,a,angle){
    const base=pose.shoulder||pose.base,root=pose.root;
    const dx=root.x-base.x,dy=root.y-base.y;
    const length=Math.hypot(dx,dy);
    if(length<1)return;
    c.save();c.translate(base.x,base.y);c.rotate(Math.atan2(dy,dx));
    // Recessed steel joint plus faceted shoulder and elbow armor.
    const bend=Math.min(4,length*.19);
    line(c,[0,0,length*.47,bend,length,0],ink,5.5);
    line(c,[0,0,length*.47,bend,length,0],steel,3.5);
    line(c,[length*.27,bend*.75-1,length*.55,bend-1,length*.77,1],metal,1);
    poly(c,[0,-2,length*.20,-2,length*.40,bend-1,length*.33,bend+2,0,2],pose.shoulder?'#635044':roles[role].low);
    if(pose.shoulder && length>6){
      // Use the same photographed armor as the forearm for the upper link.
      // Only the proximal portion is sampled, leaving the fist on the wrist.
      const sample={x:pose.base.x+(pose.rest.x-pose.base.x)*.68,y:pose.base.y+(pose.rest.y-pose.base.y)*.68};
      c.save();c.beginPath();c.moveTo(0,-2.6);c.lineTo(length*.17,-4.1);
      c.lineTo(length*.72,-2.45);c.lineTo(length, -2);c.lineTo(length,2.2);
      c.lineTo(length*.7,3.5);c.lineTo(length*.18,4.3);c.lineTo(0,2.5);c.closePath();c.clip();
      segmentPose(c,a,pose.arm.layer,angle,pose.base,sample,{x:0,y:0},{x:length,y:0});c.restore();
      for(const x of [length*.2,length*.72]){
        line(c,[x+1,-2.5,x-.3,2.8],'#302b27',1.4);
        line(c,[x+2,-2.1,x+.7,2.3],'#89796b',.65);
      }
    }
    c.restore();
  }
  function drawArm(c,a,pose,angle,role){
    const {arm,base,rest,root,end,length,original,extension}=pose;
    c.save();
    c.translate(root.x,root.y);
    c.rotate(Math.atan2(end.y-root.y,end.x-root.x)-Math.atan2(rest.y-base.y,rest.x-base.x));
    c.scale(length/original,length/original);
    c.translate(-base.x,-base.y);
    layer(c,a,arm.layer,angle);
    c.restore();
    if(pose.aimLift){
      c.save();c.translate(end.x,end.y);c.rotate(angle);
      c.globalAlpha*=pose.aimLift;
      // A small recessed port sits in the armored palm, at the shot origin.
      c.fillStyle='#282524';c.beginPath();c.ellipse(-.45,0,1.55,2.55,0,0,TAU);c.fill();
      line(c,[-.65,-1.8,.1,-1.5,.35,1.1],'#b6a38a',.7);
      c.fillStyle=roles[role].shine;c.beginPath();c.ellipse(0,0,.6,1.05,0,0,TAU);c.fill();
      c.restore();
    }
    if(extension>.50){
      const intensity=(extension-.50)*2;
      // The open photoreal palm curls into an armored fist at the end of the jab.
      c.save();c.translate(end.x,end.y);c.rotate(angle);
      c.globalAlpha=Math.min(1,intensity*1.6);
      poly(c,[-7,-2.4,-5,-3.5,-1,-3.1,1,-1.6,1,1.8,-1,3,-5.5,2.5],ink);
      poly(c,[-6,-1.8,-4.5,-2.5,-1.2,-2.2,0,-1,0,1.5,-4,1.8,-6,.7],roles[role].low);
      line(c,[-4.8,-1.8,-1.6,-1.9,0,-.8],metal,1);
      c.restore();
      const color=roles[role].shine;
      const cs=Math.cos(angle),sn=Math.sin(angle);
      c.save();
      c.globalAlpha=intensity*.72;c.lineCap='round';
      for(const spread of [-3.0,3.0]){
        line(c,[end.x-cs*8-sn*spread,end.y-sn*8+cs*spread,
                end.x-cs*2-sn*spread,end.y-sn*2+cs*spread],color,.9);
      }
      c.restore();
    }
  }
  const insigniaUV=[[.32,.55],[.19,.34],[.24,.19],[.29,.18],[.25,.22]];
  function roleInsignia(c,a,angle,role){
    const p=photoPoint(a,insigniaUV[a.level-1],angle);
    c.save();c.translate(p.x,p.y);c.scale(Math.cos(angle)<0?-1:1,1);c.rotate(-.17);
    if(role===4){
      poly(c,[-6,-4,5,-4,4,1,-1,5,-5,1],'#4f2027');
      poly(c,[-5,-3,4,-3,2,0,-1,3,-4,0],'#ed4655');
      line(c,[-4,-1,-1,1.7,2,-1],'#ffe0b9',1);
      c.restore();return;
    }
    poly(c,[-4,-1.4,3,-1.4,2,1.6,-5,1.6],'#172524');
    poly(c,[-3.3,-1.6,-.8,-1.6,-1.8,.7,-4.3,.7],roles[role].high);
    poly(c,[.35,-1.6,2.85,-1.6,1.85,.7,-.65,.7],roles[role].mid);c.restore();
  }
  function ground(c,a,role,phase,moving){
    const baseY=(1-a.anchor[1])*a.h-3;
    const rx=Math.max(16,a.w*(a.level===1?.32:.27));
    c.fillStyle='rgba(12,23,23,.45)';
    c.beginPath();c.ellipse(0,baseY,rx,6.2,0,0,TAU);c.fill();
    if(role===4){
      c.fillStyle='rgba(148,29,44,.48)';c.fill();
      for(const side of [-1,1]){
        c.save();c.scale(side,1);
        poly(c,[rx+5,baseY-2,rx+10,baseY-2,rx+6,baseY+3,rx+2,baseY+3],'#ff625f');
        c.restore();
      }
    }
    c.lineWidth=1.25;c.strokeStyle=roles[role].high;
    for(const start of [.16*PI,1.15*PI]){
      c.beginPath();c.ellipse(0,baseY+1.2,rx+2.4,6.2,0,start,start+.67*PI);c.stroke();
    }
    if(moving && a.level>=2){
      const strength=Math.max(0,Math.cos(phase*2));
      c.fillStyle='rgba(200,207,172,'+(.18*strength)+')';
      c.beginPath();c.ellipse(-rx*.55,baseY+2,4+2*strength,1.4,0,0,TAU);c.fill();
    }
  }
  function muzzleFlash(c,tip,angle,role,strength,robot) {
    const size=Math.min(1,strength*12);
    if(size<.02)return;
    c.save();c.translate(tip.x,tip.y);c.rotate(angle);
    c.globalAlpha=size*.91;
    const glow=c.createRadialGradient(0,0,0,0,0,10);
    glow.addColorStop(0,robot?roles[role].shine:'#ffeeb0');
    glow.addColorStop(.32,robot?roles[role].high:'#ffb75f');
    glow.addColorStop(1,'rgba(255,227,174,0)');
    c.fillStyle=glow;c.fillRect(-10,-10,20,20);
    poly(c,[-2,0,1,-2,5,-1,12,0,5,1,1,2],'#fff8d8');
    c.restore();
  }
  // The conversion kits share the donor photographs' metal finish. Cache their
  // articulated pieces individually; wings and auxiliary running gear move in play.
  const kitParts=new Map();
  function machinedPanel(c,points,bronze=true){
    const xs=[],ys=[];
    for(let i=0;i<points.length;i+=2){xs.push(points[i]);ys.push(points[i+1]);}
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
    const grad=c.createLinearGradient(x,y,x+w*.65,y+h);
    const colors=bronze?['#ebc493','#996e46','#6f4d36','#463a32']:['#b5b9ac','#767b75','#505852','#2d3231'];
    colors.forEach((v,i)=>grad.addColorStop([0,.32,.72,1][i],v));
    poly(c,points,grad);
    c.save();c.clip();
    const donor=photoAsset(bronze?3:1),img=donor?.body;
    if(img?.complete&&img.naturalWidth){
      // A photographed glacis supplies machining marks, weathering and panel seams.
      c.globalAlpha=bronze?.64:.57;
      const crop=bronze?[.14,.100,.19,.14]:[.20,.59,.33,.20];
      c.drawImage(img,img.width*crop[0],img.height*crop[1],img.width*crop[2],img.height*crop[3],x,y,w,h);
    }
    c.restore();
    line(c,[...points,points[0],points[1]],'#272821',.58);
    line(c,points.slice(0,Math.min(6,points.length)),bronze?'#c3a786':'#9caaa1',.42);
  }
  function wheelHub(c,x,y,r){
    c.save();c.translate(x,y);
    for(const [fraction,color] of [[1,'#282b2a'],[.84,'#9b9989'],[.66,'#504e46'],[.35,'#b9a886'],[.16,'#393b37']]){
      c.fillStyle=color;c.beginPath();c.arc(0,0,r*fraction,0,TAU);c.fill();
    }
    for(let i=0;i<6;i++){c.rotate(PI/3);line(c,[r*.4,0,r*.65,-.45],'#323932',r*.13);}
    c.restore();
  }
  function buildKitPart(c,name,role){
    const signal=roles[role].high;
    if(name==='pod'){
      machinedPanel(c,[-9,-10,-1,-13,9,-10,13,-2,9,8,0,11,-9,7,-12,-1],false);
      machinedPanel(c,[-13,-10,-5,-17,6,-16,15,-10,13,-2,7,2,-7,0,-14,-5]);
      machinedPanel(c,[-10,1,-3,3,4,2,9,8,6,15,-1,13,-8,9],true);
      for(let i=0;i<4;i++)line(c,[-7+i*3,-12,-8+i*3,-7],'#4e4840',1.3);
      wheelHub(c,6,5,3.1);line(c,[3,-5,8,-5,10,-3],signal,1);
    }else if(name==='shield'){
      machinedPanel(c,[-12,-15,-5,-22,7,-20,15,-12,13,7,4,21,-5,17,-13,7],false);
      machinedPanel(c,[-10,-13,-4,-18,5,-17,12,-11,10,3,3,16,-3,12,-9,4]);
      machinedPanel(c,[-8,-11,-3,-15,1,-15,-2,-4,-7,5,-9,0],false);
      machinedPanel(c,[3,-14,8,-11,8,0,3,11,0,7,3,-2],false);
      line(c,[-8,-9,-2,-12,6,-11],signal,1.6);
      line(c,[-7,-6,-2,-8,1,-7],'#d4b08d',.8);
      for(const [x,y] of [[-9,-12],[10,-10],[-6,5],[7,4],[1,12]]){
        c.fillStyle='#292e2a';c.fillRect(x-.65,y-.65,1.3,1.3);c.fillStyle='#c6bb9e';c.fillRect(x-.65,y-.65,.8,.55);
      }
    }else if(name==='fin'){
      machinedPanel(c,[-6,8,-6,-11,4,-30,12,-36,17,-33,11,-13,7,5,2,11],false);
      machinedPanel(c,[-5,0,-4,-12,6,-29,13,-32,8,-17,2,2]);
      machinedPanel(c,[2,5,5,-8,13,-23,17,-25,13,-10,9,5,5,9],true);
      for(let i=0;i<4;i++)line(c,[1+i*1.9,-12-i*3,5+i*1.8,-14-i*3],'#554632',.8);
      line(c,[7,-23,10,-28,13,-30],signal,1.1);wheelHub(c,-.6,3.6,4.1);
    }else if(name==='foldedVane'){
      // A short shoulder fairing curls over the hinge into a downturned blade.
      machinedPanel(c,[-3,0,1,-5,8,-7,13,-5,16,0,15,9,12,23,7,14,5,4,-1,5],false);
      machinedPanel(c,[0,-2,4,-5,8,-5,12,-3,14,1,12,6,8,4,5,1,1,2]);
      machinedPanel(c,[8,5,12,7,15,2,14,10,12,20,9,13],true);
      line(c,[9,6,11,9,12,14],'#cfb592',.55);
      line(c,[6,-4,9,-4,12,-2],signal,.7);
      wheelHub(c,1,1,2.6);
    }else if(name==='wingRoot'){
      machinedPanel(c,[-3,2,-2,-4,4,-7,12,-7,19,-4,21,-1,18,5,11,7,4,4],false);
      machinedPanel(c,[0,-2,4,-5,11,-6,18,-3,16,0,10,2,4,1]);
      machinedPanel(c,[5,2,10,3,18,0,17,4,11,6,7,4],false);
      for(const x of [7,10,13])line(c,[x,-4.4,x+1.7,-2.3],'#5b4b38',.7);
      wheelHub(c,1,0,3.2);
    }else if(name==='wingTip'){
      // A cranked leading edge and tapered outer panel keep the tip below the hinge.
      machinedPanel(c,[-2,2,0,-4,5,-5,13,-1,17,3,21,16,22,23,14,16,8,6,0,8],false);
      machinedPanel(c,[0,-2,5,-4,12,0,16,4,19,15,13,9,8,4,2,4]);
      machinedPanel(c,[9,6,12,8,18,16,21,21,15,16,11,10],false);
      line(c,[4,-2,9,0,13,3],signal,.7);
      line(c,[17,11,19,17,21.4,21.7],'#bdb7a8',.45);
      wheelHub(c,1,1,2.2);
    }else if(name==='turbine'){
      machinedPanel(c,[-5,-8,0,-11,5,-7,6,4,3,8,-4,7,-7,3],false);
      wheelHub(c,0,-2,4.7);line(c,[-3,5,2.8,5],signal,1.3);
    }
  }
  function kitPart(c,name,x,y,rotation,sx,sy,role){
    const key=name+role;
    let part=kitParts.get(key);
    if(!part){
      const s=surface(504,504),g=s.getContext('2d');g.translate(240,240);g.scale(6,6);
      buildKitPart(g,name,role);part=s;
      if(photoAsset(1)?.ready&&photoAsset(3)?.ready)kitParts.set(key,part);
    }
    c.save();c.translate(x,y);c.rotate(rotation);c.scale(sx,sy);
    c.drawImage(part,-40,-40,84,84);c.restore();
  }
  function conversionKit(c,level,angle,role,opts,front,poses){
    if(Number.isInteger(level))return;
    const facing=Math.cos(angle)<0?-1:1,clock=opts.t||0;
    c.save();c.scale(facing,1);
    if(level===2.5){
      if(front){
        kitPart(c,'pod',-13,-10,-.16,.95,.89,role);
        kitPart(c,'turbine',-4,-24,1.35,.77,.75,role);
      }else kitPart(c,'pod',20,-11,.39,1.02,.94,role);
    }else if(level===3.5){
      if(front){
        const arm=poses?.[1],rest=photoPoint(photoAsset(3),photoAsset(3).arms[1].tip,0);
        const x=arm?(arm.root.x*.66+arm.end.x*.34)*facing:rest.x;
        const y=arm?arm.root.y*.66+arm.end.y*.34:rest.y-3;
        kitPart(c,'shield',x+9,y+.5,-.24,.98,.97,role);
        kitPart(c,'pod',-25,-22,-.15,.72,.64,role);
      }else kitPart(c,'fin',-16,-14,-.39,.57,.62,role);
    }else if(level===4.5){
      if(front)kitPart(c,'pod',-13,-22,-.28,.72,.66,role);
      else for(const side of [-1,1]){
        const near=side<0;
        kitPart(c,'foldedVane',side*(near?12.5:10.5),near?-31:-29,side*.04,side*(near?1:.89),near?1:.93,role);
        kitPart(c,'turbine',side*12,-9,-side*.1,.8,.95,role);
      }
    }else if(level===5.5 && !front){
      const open=Boolean(opts.airborne),beat=open?Math.sin(clock*3.1)*.035:0;
      for(const side of [-1,1]){
        const near=side<0;
        c.save();c.translate(side*(near?14:12),near?-30:-31);c.scale(side*(near?1:.92),near?1:.94);
        c.rotate(open?-.13+beat:.31);
        kitPart(c,'wingRoot',0,0,0,1,1,role);
        c.translate(16.2,.3);c.rotate(open?.13+beat*.65:.37);
        kitPart(c,'wingTip',0,0,0,1,1,role);c.restore();
        if(open){
          const x=side*10;const height=11+2*Math.sin(clock*9+side);
          const plume=c.createLinearGradient(x,-8,x,2+height);
          plume.addColorStop(0,'#f5f4d5');plume.addColorStop(.22,'#a1ebedcf');plume.addColorStop(1,'#70bfec00');
          poly(c,[x-3,-8,x+2,-8,x+1,1+height*.7,x,2+height,x-2,-1],plume);
        }
        kitPart(c,'turbine',side*10,-16,side*.08,.88,1.1,role);
      }
    }
    c.restore();
  }
  function renderForm(c,a,angle,role,opts){
    c.save();c.imageSmoothingEnabled=true;
    const form=readLevel(opts.level??a.level);
    const gait=opts.portrait||opts.airborne?null:walkingGait(a,opts,role);
    const hand=opts.hand??opts.handSide??1;
    const punch=Math.max(0,Math.min(1,opts.punch||0));
    if(!opts.portrait&&!opts.airborne)ground(c,a,role,(gait?.phase||0)*TAU,!!gait);
    const lunge=opts.portrait?0:punch*9;
    const offset={x:(gait?.sway.x||0)+Math.cos(angle)*lunge,y:(gait?.sway.y||0)+Math.sin(angle)*lunge};
    // During a standing jab the hip drives forward while both boots stay planted.
    const legMotion=gait?{...gait,sway:offset}:(punch>0||opts.airborne)&&a.walkingBody?
      {phase:0,stride:0,dx:0,dy:0,weight:0,sway:offset}:null;
    const legs=legMotion?a.legs.map(leg=>legPose(a,leg,angle,legMotion)):[];
    if(opts.airborne)for(const p of legs){
      const facing=Math.cos(angle)<0?-1:1,tuck=p.leg.near?1:.78;
      p.kneePose.x+=facing*4*tuck;p.kneePose.y-=4*tuck;
      p.anklePose.x-=facing*6*tuck;p.anklePose.y-=10*tuck;
      p.toePose.x-=facing*7*tuck;p.toePose.y-=10*tuck;
    }
    for(const p of legs){
      if(opts.airborne)break;
      c.fillStyle='rgba(12,23,23,'+(.28-.009*p.lift)+')';
      c.beginPath();c.ellipse(p.groundX+(p.toe.x-p.ankle.x)*.35,p.groundY+(p.toe.y-p.ankle.y)*.65,
        a.h*.09,1.65,0,0,TAU);c.fill();
    }
    c.save();c.translate(offset.x,offset.y);conversionKit(c,form,angle,role,opts,false);c.restore();
    for(const p of legs)drawLeg(c,a,p,angle);
    c.save();c.translate(offset.x,offset.y);
    const poses=[];
    if(!opts.portrait){
      for(let i=0;i<a.arms.length;i++){
        const side=i===0?-1:1;
        const active=side===hand;
        const shot=i===0 && !punch && !opts.punchTarget && opts.aimLift>0?opts:null;
        const pose=armPose(a,a.arms[i],side,angle,active?punch:0,role,offset,active?opts.punchTarget:null,shot);
        poses.push(pose);
        if(!shot)armSleeve(c,pose,role);
      }
    }
    const body=form===1.5&&a.modernBody?a.modernBody:a.body;
    layer(c,a,legMotion?a.walkingBody:body,angle);
    conversionKit(c,form,angle,role,opts,true,poses);
    if(a.barrel){
      if(opts.portrait)layer(c,a,a.barrel,angle);
      else drawBarrel(c,a,angle,offset);
    }
    if(opts.portrait){
      for(const arm of a.arms)layer(c,a,arm.layer,angle);
    }else{
      const front=punch>0?(hand<0?0:1):0;
      for(const index of [1-front,front]){
        if(!poses[index])continue;
        if(poses[index].shoulder)armSleeve(c,poses[index],role,a,angle);
        drawArm(c,a,poses[index],angle,role);
      }
      roleInsignia(c,a,angle,role);
    }
    c.restore();
    if(!opts.portrait && opts.flash>0){
      const muzzle=weaponPoint(a.level,hand,role,angle,opts);
      muzzleFlash(c,aimWorld(muzzle.x,muzzle.y,angle),angle,role,opts.flash,a.level>=3);
    }
    c.restore();
  }
  function vehicle(c,x,y,bodyAngle=0,aimAngle=0,role=0,opts={}){
    role=opts.enemy&&opts.level>1?4:Math.max(0,Math.min(3,role|0));
    const requested=readLevel(opts.level||(opts.robot?3:1));
    const level=requested===5&&(opts.winged||opts.flightUnlocked||opts.airborne)?5.5:requested;
    const a=(!opts.enemy||opts.level>1) && photoAsset(level);
    if(!a?.ready){
      pixelVehicle(c,x,y,bodyAngle,aimAngle,role,{...opts,robot:level>=3});return;
    }
    c.save();c.translate(x,y);c.scale(opts.scale||1,opts.scale||1);
    renderForm(c,a,aimAngle,role,{...opts,level});c.restore();
  }

  const kitHitMasks=new Map();
  function hostileFormHit(level,dx,dy,angle,scale,airborne=true){
    const a=photoAsset(level);
    if(!a?.ready)return false;
    const useModernBody=level===1.5&&a.modernBody;
    const maskKey=useModernBody?'modernHitMask':'hitMask';
    if(!a[maskKey]){
      const w=Math.ceil(a.w),h=Math.ceil(a.h);
      const g=surface(w,h).getContext('2d',{willReadFrequently:true});
      g.drawImage(useModernBody?a.modernBody:a.body,0,0,w,h);
      for(const arm of a.arms)g.drawImage(arm.layer,0,0,w,h);
      a[maskKey]=g.getImageData(0,0,w,h);
    }
    const x=dx/scale,y=dy/scale,mask=a[maskKey];
    if(!Number.isInteger(level)){
      const key=level+':'+Boolean(airborne),w=180,h=144;
      if(!kitHitMasks.has(key)){
        const g=surface(w,h).getContext('2d',{willReadFrequently:true});g.translate(w/2,h/2);
        for(const front of [false,true])conversionKit(g,level,0,4,{airborne},front);
        kitHitMasks.set(key,g.getImageData(0,0,w,h).data);
      }
      const px=Math.round((Math.cos(angle)<0?-x:x)+w/2),py=Math.round(y+h/2),data=kitHitMasks.get(key);
      for(let oy=-2;oy<=2;oy+=2)for(let ox=-2;ox<=2;ox+=2){
        const ix=px+ox,iy=py+oy;
        if(ix>=0&&iy>=0&&ix<w&&iy<h&&data[(iy*w+ix)*4+3]>55)return true;
      }
    }
    const u=Math.round(((Math.cos(angle)<0?-x:x)/a.w+a.anchor[0])*mask.width);
    const v=Math.round((y/a.h+a.anchor[1])*mask.height);
    // The silhouette includes helmet, torso, palms and boots. Allow an edge margin for gait.
    for(let oy=-3;oy<=3;oy++)for(let ox=-3;ox<=3;ox++){
      const sx=u+ox,sy=v+oy;
      if(sx>=0&&sy>=0&&sx<mask.width&&sy<mask.height&&mask.data[(sy*mask.width+sx)*4+3]>64)return true;
    }
    if(!a.barrel)return false;
    const base=photoPoint(a,a.barrelPivot,angle),tip=barrelTip(a,angle);
    const vx=tip.x-base.x,vy=tip.y-base.y;
    const t=Math.max(0,Math.min(1,((x-base.x)*vx+(y-base.y)*vy)/(vx*vx+vy*vy||1)));
    return Math.hypot(x-base.x-t*vx,y-base.y-t*vy)<5;
  }

  function smoothRange(lo,hi,t){
    const u=Math.max(0,Math.min(1,(t-lo)/(hi-lo)));
    return u*u*(3-2*u);
  }
  function lightArc(c,y,rx,ry,front,color,power){
    const start=front?0:PI;
    c.beginPath();c.ellipse(0,y,rx,ry,0,start,start+PI);
    c.lineCap='round';
    c.strokeStyle=color.high;c.lineWidth=4;c.globalAlpha=power*.27;c.stroke();
    c.strokeStyle=color.shine;c.lineWidth=1.2;c.globalAlpha=power*.96;c.stroke();
  }
  function transformationColumn(c,groundY,radius,progress,height,role,front=false){
    const charge=smoothRange(.015,.16,progress),afterglow=1-smoothRange(.69,1,progress);
    const strength=charge*afterglow;
    const ascent=smoothRange(.025,.48,progress),reach=height*ascent;
    if(strength<=0||reach<.5)return;
    const top=groundY-reach,spread=radius*(.90+.10*charge);
    c.save();
    c.globalCompositeOperation='lighter';c.lineCap='round';
    if(!front){
      // An upright white shaft rises from the feet. Its width stays around the
      // transforming unit; beamHeight uses this character-local coordinate system.
      const veil=c.createLinearGradient(0,groundY+3,0,top);
      veil.addColorStop(0,'rgba(255,255,255,.24)');
      veil.addColorStop(.18,'rgba(245,251,255,.18)');
      veil.addColorStop(.80,'rgba(245,251,255,.09)');
      veil.addColorStop(1,'rgba(255,255,255,0)');
      c.globalAlpha=strength;c.fillStyle=veil;
      c.beginPath();c.moveTo(-spread,groundY+3);c.lineTo(-spread*.69,top);
      c.lineTo(spread*.69,top);c.lineTo(spread,groundY+3);c.closePath();c.fill();
      const core=c.createLinearGradient(0,groundY+2,0,top);
      core.addColorStop(0,'rgba(255,255,255,.75)');
      core.addColorStop(.12,'rgba(255,255,255,.95)');
      core.addColorStop(.82,'rgba(248,253,255,.72)');
      core.addColorStop(1,'rgba(255,255,255,0)');
      // Several narrow rays leave readable gaps between the light and armour.
      for(let i=-2;i<=2;i++){
        const offset=i*spread*.31,width=i===0?3.8:1.4+(Math.abs(i)===1?.5:0);
        const lean=Math.sin(role*.9+i*1.7)*1.1;
        c.globalAlpha=strength*(i===0?.95:.42);c.fillStyle=core;
        c.beginPath();c.moveTo(offset-width,groundY+1);
        c.lineTo(offset*.82+lean-width*.42,top);
        c.lineTo(offset*.82+lean+width*.42,top);
        c.lineTo(offset+width,groundY+1);c.closePath();c.fill();
      }
      c.save();c.translate(0,groundY);c.scale(1,.23);
      const glow=c.createRadialGradient(0,0,0,0,0,spread*1.35);
      glow.addColorStop(0,'rgba(255,255,255,.62)');glow.addColorStop(.42,'rgba(245,251,255,.25)');
      glow.addColorStop(.78,'rgba(245,251,255,.10)');glow.addColorStop(1,'rgba(255,255,255,0)');
      c.globalAlpha=strength;c.fillStyle=glow;c.fillRect(-spread*1.4,-spread*1.4,spread*2.8,spread*2.8);c.restore();
    }else{
      c.globalAlpha=strength*.82;c.strokeStyle='#ffffff';c.lineWidth=1.25;
      c.beginPath();c.ellipse(0,groundY,spread*.92,spread*.21,0,0,PI);c.stroke();
    }
    // Deterministic upward streaks continue through the shaft's brief afterglow.
    for(let i=0;i<22;i++){
      const angle=i*2.39996+role*.71,near=Math.sin(angle)>=0;
      if(near!==front)continue;
      const launch=.025+(i%7)*.037,flight=(progress-launch)/(.70+(i%3)*.07);
      if(flight<=0||flight>=1)continue;
      const pulse=Math.sin(PI*flight)*strength;
      const px=Math.cos(angle)*spread*(.82-.10*flight)+Math.sin(flight*5+angle)*1.9;
      const py=groundY+Math.sin(angle)*spread*.19-height*Math.pow(flight,1.15);
      const tail=3+10*pulse+height*.011*flight;
      c.globalAlpha=pulse*.52;line(c,[px,py+tail,px,py],'#effaff',.8);
      c.globalAlpha=pulse*.90;c.fillStyle='#ffffff';c.fillRect(px-.75,py-1.0,1.5,2.0);
    }
    c.restore();
  }
  function transformVehicle(c,x,y,bodyAngle,aimAngle,role,opts,fromLevel,toLevel,progress){
    if(progress<=0 || progress>=1 || fromLevel===toLevel){
      const level=progress<=0?fromLevel:toLevel;
      vehicle(c,x,y,bodyAngle,aimAngle,role,{...opts,winged:level>=5.5,flightUnlocked:level>=5.5,level,robot:level>=3});return;
    }
    const before=photoAsset(fromLevel),after=photoAsset(toLevel),color=roles[role];
    const sole=a=>a?(1-a.anchor[1])*a.h:28;
    const crown=a=>a?-a.anchor[1]*a.h:-37;
    const p=progress,rise=smoothRange(.12,.86,p);
    const groundY=sole(before)+(sole(after)-sole(before))*rise-2;
    const moving=opts.gaitWeight??(opts.moving?1:0);
    const low=Math.max(sole(before),sole(after))+9+moving*19;
    const high=Math.min(crown(before),crown(after),-38)-10-(opts.punch?10:0);
    const cut=low+(high-low)*rise;
    const waveY=Math.min(groundY,cut);
    const radius=Math.max(26,Math.max(before?.w||70,after?.w||70)*.40+3);
    const charge=smoothRange(0,.15,p),fade=1-smoothRange(.77,1,p);
    const power=charge*fade,rx=radius*(.65+.35*charge),ry=rx*.22;
    const waveR=rx*(1+.09*Math.sin(PI*rise)-.11*rise);
    const scale=opts.scale||1;
    c.save();c.translate(x,y);c.scale(scale,scale);

    // Callers can extend the shaft beyond their viewport in character-local units.
    const beamHeight=Number.isFinite(opts.beamHeight)?Math.max(180,Math.min(4000,opts.beamHeight)):700;
    if(!opts.enemy)transformationColumn(c,groundY,rx,p,beamHeight,role);

    // Light originates on the terrain. Only the parts behind the unit are painted here.
    c.save();c.globalCompositeOperation='lighter';
    c.save();c.translate(0,groundY);c.scale(1,.25);
    const halo=c.createRadialGradient(0,0,0,0,0,rx*1.42);
    halo.addColorStop(0,color.high+'49');halo.addColorStop(.61,color.high+'51');
    halo.addColorStop(.80,color.high+'27');halo.addColorStop(1,color.high+'00');
    c.globalAlpha=power;c.fillStyle=halo;c.fillRect(-rx*1.5,-rx*1.5,rx*3,rx*3);c.restore();
    lightArc(c,groundY,rx,ry,false,color,power);
    const riseHeight=groundY-waveY;
    if(riseHeight>1){
      const beam=c.createLinearGradient(0,waveY-4,0,groundY+2);
      beam.addColorStop(0,color.shine+'00');beam.addColorStop(.08,color.high+'5b');
      beam.addColorStop(.6,color.high+'24');beam.addColorStop(1,color.high+'72');
      c.fillStyle=beam;c.globalAlpha=power;
      c.beginPath();
      for(let i=0;i<8;i++){
        const a=TAU*(i+.38)/8,ex=Math.cos(a),ez=Math.sin(a);
        const originX=rx*ex,originY=groundY+ry*ez;
        const topX=ex*waveR+2*Math.sin(3*a+rise*4),topY=waveY+ry*ez;
        const width=1.5+(i%3)*.7;
        c.moveTo(originX-width,originY);
        c.quadraticCurveTo(originX*.98-width*.6,originY-riseHeight*.55,topX-.5,topY);
        c.lineTo(topX+1,topY);c.lineTo(originX+width,originY);c.closePath();
      }
      c.fill();
    }
    lightArc(c,waveY,waveR,ry*.83,false,color,power);
    c.restore();

    // The two clips meet at the same height, so opaque terrain never shows through the wipe.
    const drawForm=level=>vehicle(c,0,0,bodyAngle,aimAngle,role,{...opts,scale:1,winged:level>=5.5,flightUnlocked:level>=5.5,level,robot:level>=3});
    if(rise===0)drawForm(fromLevel);
    else if(rise===1)drawForm(toLevel);
    else{
      c.save();c.beginPath();c.rect(-140,-140,280,cut+140);c.clip();drawForm(fromLevel);c.restore();
      c.save();c.beginPath();c.rect(-140,cut,280,140-cut);c.clip();drawForm(toLevel);c.restore();
    }

    c.save();c.globalCompositeOperation='lighter';
    lightArc(c,groundY,rx,ry,true,color,power*(1-.48*rise));
    if(riseHeight>1)lightArc(c,waveY,waveR,ry*.83,true,color,power);
    // Individual motes lift off the rim, trail downwards and extinguish above the head.
    for(let i=0;i<15;i++){
      const a=i*2.39996+role*.71;
      const launch=.035+(i%5)*.05,flight=(p-launch)/(.63+(i%3)*.065);
      if(flight<=0||flight>=1)continue;
      const glow=Math.sin(PI*flight)*power;
      const spread=rx*(.86+.12*Math.sin(a*2+flight*4));
      const sx=spread*Math.cos(a)+2*Math.sin(flight*5+a);
      const sy=groundY+ry*Math.sin(a)-(groundY-high+7)*flight;
      const length=2.5+8*glow;
      c.globalAlpha=glow*.42;
      line(c,[sx-.7,sy+length,sx,sy],color.high,.85);
      c.globalAlpha=glow*.88;
      c.fillStyle=i%3?color.shine:'#fff9da';c.fillRect(sx-.75,sy-.7,1.5,1.6);
    }
    c.restore();
    if(!opts.enemy)transformationColumn(c,groundY,rx,p,beamHeight,role,true);
    c.restore();
  }

  function tank(c,x,y,h,a,role,robot,t,enemy=false){vehicle(c,x,y,h,a,role,{robot,t,enemy});}
  function infantry(c,x,y,angle,t=0,motion={},scale=1){
    c.save();c.translate(x,y);c.scale(scale,scale);c.rotate(angle);
    const weight=motion.gaitWeight??(motion.moving?1:0);
    const cycle=(motion.gaitDistance||0)/25;
    for(let leg=0;leg<2;leg++){
      const side=leg===0?-1:1;
      const phase=(cycle+leg*.5)%1;
      const forward=phase<.5 ? .25-phase : -.25*Math.cos((phase-.5)*TAU);
      const lift=phase>.5?Math.sin((phase-.5)*TAU)*weight:0;
      const bootX=-3+25*forward*weight, bootY=side*(4.4+lift);
      const kneeX=(bootX-1)*.5+1.7*lift, kneeY=side*(3.3+lift);
      line(c,[-2,side*2.6,kneeX,kneeY,bootX,bootY],ink,3.2);
      line(c,[-2,side*2.6,kneeX,kneeY,bootX,bootY],red.deep,1.7);
      rect(c,bootX-1.7,bootY-1.6,4.7,3.2,ink);
      rect(c,bootX,bootY-1.2,2.8,1.7,'#82776b');
    }
    c.translate(0,Math.sin(cycle*TAU)*.6*weight);
    poly(c,[-6,-4,-2,-7,3,-6,6,-3,6,4,1,7,-5,5],ink);rect(c,-4,-4,8,9,red.deep);rect(c,-4,-5,6,3,red.high);rect(c,2,3,9,3,'#293539');rect(c,6,3,5,1,silver);
    poly(c,[-2,-3,2,-4,5,-1,4,3,0,4,-3,1],red.mid);rect(c,3,-1,2,3,'#ffce9e');
    if(motion.tier>1){
      for(const side of [-1,1]){
        c.save();c.scale(1,side);poly(c,[-5,4,-2,3,2,5,0,9,-4,8],ink);
        poly(c,[-4,5,-2,4,1,5,0,7,-3,7],'#bb5662');rect(c,-3,5,3,1,'#ffbd8b');c.restore();
      }
      poly(c,[-3,-2,-1,-4,4,-3,6,0,4,3,0,3],ink);rect(c,1,-2,4,2,'#ffad74');
    }
    c.restore();
  }
  function drone(c,x,y,angle,t=0,tier=1,scale=1){c.save();c.translate(x,y);c.scale(scale,scale);c.fillStyle='#16272455';c.beginPath();c.ellipse(3,7,11,5,0,0,TAU);c.fill();c.translate(0,Math.sin(t*4)*1.2-2);c.rotate(angle);line(c,[-9,-9,9,9],ink,4);line(c,[-9,9,9,-9],ink,4);
    for(const a of [-1,1])for(const b of [-1,1]){c.save();c.translate(a*8,b*8);c.strokeStyle='#593f40';c.lineWidth=2;c.beginPath();c.arc(0,0,5,0,TAU);c.stroke();c.rotate(t*17);rect(c,-5,-1,10,2,'#b19184');rect(c,-1,-1,2,2,'#ffbf93');c.restore();}
    poly(c,[-7,-3,0,-6,7,-2,7,2,0,6,-7,3],ink);poly(c,[-5,-2,0,-4,5,-1,5,1,0,4,-5,2],red.mid);rect(c,3,-2,2,4,'#ffcca4');
    if(tier>1){
      for(const side of [-1,1])for(const fore of [-1,1]){
        c.strokeStyle='#c76672';c.lineWidth=1.8;c.beginPath();c.arc(side*8,fore*8,6.5,0,TAU);c.stroke();
      }
      poly(c,[-6,-3,-1,-5,5,-3,6,2,1,4,-5,2],ink);
      poly(c,[-4,-2,0,-4,4,-2,4,0,0,2,-3,1],'#c7626b');rect(c,2,-2,3,2,'#ffc58a');
    }
    c.restore();}
  function mine(c,x,y,t=0){c.save();c.translate(x,y);poly(c,[-9,-3,-5,-7,5,-7,9,-3,9,4,4,8,-5,7,-9,3],ink);poly(c,[-7,-2,-4,-5,4,-5,7,-2,7,2,4,5,-4,5,-7,2],'#845a50');rect(c,-4,-3,8,6,'#4c4442');rect(c,-2,-2,4,4,Math.sin(t*5)>0?'#ffb079':'#d16c59');c.restore();}
  function enemy(c,x,y,a,type,t){if(type==='drone')drone(c,x,y,a,t);else if(type==='mine')mine(c,x,y,t);else if(type==='infantry')infantry(c,x,y,a,t);else vehicle(c,x,y,a,a,0,{enemy:true,t,scale:.89,moving:true});}
  function plinth(c,w,h){
    const x=-w/2,y=-h/2;
    poly(c,[x-2,y+8,x+6,y+1,-x-4,y+1,-x+4,y+9,-x+4,-y-2,-x-4,-y+5,x+7,-y+5,x-2,-y-3],'#1f2e30');
    poly(c,[x,y+5,x+6,y,-x-6,y,-x,y+5,-x,-y-5,-x-6,-y,x+6,-y,x,-y-5],'#78837c');
    poly(c,[x+3,y+7,x+8,y+3,-x-8,y+3,-x-3,y+7,-x-4,-y-6,-x-8,-y-3,x+8,-y-3,x+3,-y-7],'#465857');
    for(const ax of [x+6,-x-11])for(const ay of [y+5,-y-7]){rect(c,ax,ay,5,2,'#c4b07d');rect(c,ax+2,ay,1,2,'#3e4c4c');}
  }
  function crate(c,x,y,w=13,h=10){rect(c,x,y,w,h,'#202e30');rect(c,x+1,y+1,w-2,h-3,'#886c54');rect(c,x+1,y+1,w-2,2,'#bd9468');rect(c,x+2,y+3,2,h-5,'#655948');rect(c,x+w-5,y+3,2,h-5,'#655948');}
  function vent(c,x,y,w,h){rect(c,x,y,w,h,'#222e32');for(let k=1;k<h-1;k+=3)rect(c,x+2,y+k,w-4,1,'#71817e');}
  function hangar(c,x,y,w,h){c.save();c.translate(x,y);poly(c,[-w/2,-h/2+6,-w/2+8,-h/2,w/2-8,-h/2,w/2,-h/2+6,w/2,h/2-2,w/2-3,h/2+3,-w/2+4,h/2+3,-w/2,h/2-1],ink);
    rect(c,-w/2+2,-h/2+7,w-4,h-9,'#465758');rect(c,-w/2+4,h/2-9,w-8,10,'#334346');
    poly(c,[-w/2+3,-h/2+6,-w/2+9,-h/2+1,w/2-9,-h/2+1,w/2-3,-h/2+6,w/2-5,h/2-8,-w/2+5,h/2-8],'#7e8d89');
    rect(c,-w/2+6,-h/2+7,w-12,h-16,'#687975');rect(c,-w/2+7,-h/2+4,w-14,2,'#a5b0a2');
    for(let k=-w/2+12;k<w/2-5;k+=10){rect(c,k,-h/2+4,2,h-11,'#4e615f');rect(c,k+2,-h/2+4,1,h-12,'#92a098');}
    rect(c,-8,h/2-9,16,10,ink);for(let i=0;i<3;i++)rect(c,-7,h/2-8+i*3,14,1,'#677370');rect(c,-9,h/2-9,18,2,red.mid);c.restore();}
  function aircraft(c,x,y,a){c.save();c.translate(x,y);c.rotate(a);
    poly(c,[-16,-2,-12,-5,-11,-3,-4,-3,0,-11,5,-11,3,-3,12,-2,17,0,11,3,3,3,5,11,0,11,-5,4,-11,3,-13,5,-16,3,-13,0],ink);
    poly(c,[-14,-2,-8,-2,-4,-2,1,-9,3,-9,2,-2,11,-1,15,0,10,2,2,2,3,8,1,9,-4,2,-10,2,-14,3,-11,0],'#a5b0a5');rect(c,-9,-1,13,3,'#7b8781');rect(c,5,-1,4,2,'#38504f');rect(c,0,-8,3,2,red.mid);rect(c,-3,2,3,2,red.low);c.restore();}
  function makeSite(type){const s=surface(140,116),c=s.getContext('2d');c.translate(70,58);
    if(type==='turret'){
      plinth(c,59,48);poly(c,[-21,-11,-11,-21,11,-21,22,-11,22,9,13,18,-12,18,-21,11],ink);
      poly(c,[-19,-9,-10,-18,10,-18,18,-10,18,8,10,14,-9,14,-18,8],'#6c7976');poly(c,[-15,-9,-8,-15,8,-15,15,-8,15,7,8,12,-7,12,-15,5],'#34454a');
      for(const x of [-23,18]){rect(c,x,-14,5,29,'#263739');rect(c,x,-11,5,3,red.mid);rect(c,x,8,5,3,red.low);}
    }else if(type==='depot'){
      plinth(c,82,54);hangar(c,-8,-3,47,37);vent(c,-22,-14,10,11);rect(c,-15,-4,17,3,red.high);rect(c,-11,-7,2,9,red.mid);
      crate(c,18,-18,14,11);crate(c,18,-6,16,13);crate(c,21,8,11,9);crate(c,-33,13,14,9);crate(c,-18,14,11,8);
    }else if(type==='airfield'){
      plinth(c,102,64);rect(c,-43,-24,86,33,'#364a4c');rect(c,-40,-22,80,1,'#b8c2b2');rect(c,-40,6,80,1,'#a0afa3');
      for(let i=-37;i<38;i+=12)rect(c,i,-8,7,1,'#a6ac98');for(const x of [-39,34])for(let a=-17;a<3;a+=4)rect(c,x,a,5,2,'#bbc1af');
      hangar(c,-21,18,37,18);vent(c,17,14,17,9);aircraft(c,8,-8,-.09);crate(c,1,15,12,8);
      for(let i=-30;i<40;i+=19)rect(c,i,-24,3,2,'#efb473');
    }else{
      plinth(c,97,67);hangar(c,-23,7,31,37);hangar(c,26,5,25,33);
      poly(c,[-23,-14,-15,-26,10,-26,20,-17,20,15,12,24,-15,24,-23,16],ink);
      poly(c,[-21,-12,-14,-23,9,-23,17,-15,17,13,10,19,-13,19,-21,13],'#596b68');
      poly(c,[-17,-12,-12,-20,8,-20,14,-13,13,3,7,9,-12,9,-17,2],'#929e90');
      poly(c,[-12,-12,-8,-17,5,-17,10,-12,9,-2,4,3,-8,3,-12,-2],'#45595a');
      poly(c,[-8,-10,-5,-14,3,-14,6,-10,5,-4,1,-1,-5,-1,-8,-4],red.low);rect(c,-5,-10,8,4,red.high);
      rect(c,-12,11,23,4,ink);for(let k=-10;k<10;k+=5)rect(c,k,12,3,2,'#e69775');rect(c,-9,17,18,7,ink);rect(c,-8,18,16,2,red.mid);
      line(c,[25,-4,25,-29],ink,3);line(c,[25,-28,17,-15,31,-15,25,-28],metal,1);line(c,[18,-23,26,-18,31,-24],red.high,2);rect(c,24,-32,3,3,'#ffb88f');
    }return s;
  }
  function ruin(c,x,y,type){const s=type==='turret'?.7:type==='hq'?1.15:1;c.save();c.translate(x,y);c.scale(s,s);poly(c,[-36,-13,-25,-23,12,-25,34,-16,40,1,29,17,10,23,-23,18,-37,8],'#28343299');
    const r=seed(873+type.length);for(let i=0;i<22;i++){const xx=r()*66-33,yy=r()*32-16;poly(c,[xx-4,yy,xx-1,yy-3,xx+5,yy-3,xx+7,yy+1,xx+2,yy+3,xx-3,yy+3],i%4===0?'#6c6252':'#44504b');}c.restore();}
  function structure(c,x,y,type,opts={},destroyed=false){if(typeof opts==='number')opts={t:opts,destroyed};if(opts.destroyed||opts.health===0){ruin(c,x,y,type);return;}
    const key='site:'+type;if(!sprites.has(key))sprites.set(key,makeSite(type));const t=opts.t||0;
    c.save();c.translate(x,y);c.scale(opts.scale||1,opts.scale||1);c.imageSmoothingEnabled=false;c.drawImage(sprites.get(key),-70,-58);
    if(type==='turret'){const a=typeof opts.angle==='number'?opts.angle:PI+.15*Math.sin(t*.7);
      c.save();c.rotate(a);for(const y0 of [-7,3]){rect(c,6,y0,28,5,ink);rect(c,9,y0,22,3,metal);rect(c,19,y0-1,8,5,'#535e5d');rect(c,30,y0-1,6,6,'#a6b3a7');rect(c,34,y0,2,3,ink);}
      poly(c,[-13,-8,-8,-13,5,-13,13,-7,15,4,7,12,-7,12,-14,5],ink);poly(c,[-11,-7,-6,-10,5,-10,11,-6,11,3,6,8,-6,9,-11,4],red.low);poly(c,[-7,-7,-3,-9,5,-8,9,-5,4,-3,-5,-4],red.high);rect(c,-4,-2,7,6,'#535951');rect(c,-3,-2,5,2,'#b6b69a');c.restore();}
    const beaconOn=Math.sin(t*3.5)>-.1;const xx=type==='hq'?25:type==='airfield'?-47:type==='depot'?32:19,yy=type==='hq'?-32:type==='airfield'?-24:type==='depot'?-20:-14;
    rect(c,xx-1,yy,4,3,beaconOn?'#ffac89':'#b15e56');if(opts.flash>.03){c.globalAlpha=Math.min(.65,opts.flash);rect(c,-13,-8,26,16,'#ffe4bc');}c.restore();}
  function repairCoin(c,coin,time){
    const phase=time*2.8+coin.x*.07+coin.y*.11;
    c.save();c.translate(coin.x,coin.y);
    c.fillStyle='rgba(31,26,13,.55)';c.beginPath();c.ellipse(.8,2,7,2.7,0,0,TAU);c.fill();
    c.translate(0,-5.5-Math.sin(phase)*1.15);
    c.fillStyle='#6a431c';c.beginPath();c.ellipse(.7,1.2,7.1,8,0,0,TAU);c.fill();
    c.fillStyle='#f3bf45';c.beginPath();c.ellipse(-.3,-.4,6.9,7.8,0,0,TAU);c.fill();
    c.strokeStyle='#fff0a0';c.lineWidth=.95;c.beginPath();c.ellipse(-.6,-.7,5.65,6.55,0,0,TAU);c.stroke();
    c.strokeStyle='#b27b2c';c.beginPath();c.ellipse(-.2,-.15,5.25,5.95,0,.05,PI*.84);c.stroke();
    c.fillStyle='#573019';c.font='bold 10.5px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText('₩',-.35,-.1);
    const amount=coin.value.toLocaleString('ko-KR')+'원';
    c.font='bold 9px system-ui, sans-serif';
    const labelWidth=c.measureText(amount).width+10;
    c.fillStyle='#1b241ee8';c.fillRect(-labelWidth/2,10,labelWidth,14);
    c.fillStyle='#ffe8a2';c.fillText(amount,0,17);
    const spark=Math.max(0,Math.sin(phase*.66)-.81)/.19;
    if(spark>0){c.globalAlpha=spark;line(c,[-6.6,-7,-3,-7],'#fffad1',1);line(c,[-4.8,-8.9,-4.8,-5.1],'#fffad1',1);}
    c.restore();
  }
  function smokeCanister(c,g){
    const p=Math.min(1,g.age/g.flight);
    const position=t=>({x:g.sx+(g.x-g.sx)*t,y:g.sy+(g.y-g.sy)*t-14*(1-t)-38*4*t*(1-t)});
    const groundX=g.sx+(g.x-g.sx)*p,groundY=g.sy+(g.y-g.sy)*p;
    const head=position(p);
    c.save();
    c.strokeStyle='rgba(234,237,222,.55)';c.lineWidth=1.2;
    c.beginPath();c.ellipse(g.x,g.y,7.5,4.7,0,0,TAU);c.stroke();
    c.fillStyle='rgba(25,31,33,.36)';c.beginPath();
    c.ellipse(groundX,groundY+2,4.4+2*Math.sin(p*PI),2.4,0,0,TAU);c.fill();
    c.lineCap='round';
    for(let i=3;i>0;i--){
      const a=position(Math.max(0,p-i*.055)),b=position(Math.max(0,p-(i-1)*.055));
      c.globalAlpha=(4-i)*.14;line(c,[a.x,a.y,b.x,b.y],'#f0ead7',1.8);
    }
    c.globalAlpha=1;c.translate(head.x,head.y);
    c.rotate(Math.atan2(g.y-g.sy,g.x-g.sx)+p*PI*2.6);
    poly(c,[-6,-2,-4,-3.8,3.3,-3.8,6,-2,6,1.8,3,3.6,-4,3.6,-6,1.8],'#27302e');
    poly(c,[-4.5,-1.7,-3,-2.6,3.3,-2.6,4.6,-1.3,4.6,1.3,3,2.3,-3.5,2.3,-4.5,1.2],'#77817e');
    rect(c,-2.7,-2.4,2,4.6,'#edb765');line(c,[-3.7,-2.15,2.8,-2.15],'#e1e5d9',.85);
    c.restore();
  }
  // Cache soft, irregular billows so a sustained cloud only needs sprite draws per frame.
  const billows=[];
  function smokeBillow(index){
    if(billows[index])return billows[index];
    const size=104,s=surface(size,size),g=s.getContext('2d'),pixels=g.createImageData(size,size);
    const salt=153+index*41;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1;
      const coarse=noise(u*3+4,v*3+4,salt),fine=noise(u*9+12,v*9+12,salt+5);
      const rim=.76+(coarse-.5)*.45+(fine-.5)*.10;
      const depth=(rim-Math.hypot(u,v))/.39;
      const alpha=smoothRange(0,1,depth);
      const light=139-25*v-10*u+(coarse-.5)*61+(fine-.5)*28;
      const i=(y*size+x)*4;
      pixels.data[i]=light+4;pixels.data[i+1]=light+7;pixels.data[i+2]=light+8;
      pixels.data[i+3]=alpha*223;
    }
    g.putImageData(pixels,0,0);billows[index]=s;return s;
  }
  function smokeCloud(c,g){
    const elapsed=g.age-g.flight;
    const spread=smoothRange(0,.72,elapsed);
    const radius=g.radius*(.21+.79*spread);
    const opacity=Math.min(1,.25+elapsed*3)*(1-smoothRange(g.duration-1.1,g.duration,elapsed));
    const seedPhase=(g.seed%101)*.62;
    c.save();c.translate(g.x,g.y);c.imageSmoothingEnabled=true;
    if(elapsed<.48){
      c.strokeStyle='rgba(219,223,208,'+(.66*(1-elapsed/.48))+')';c.lineWidth=1.5;
      c.beginPath();c.ellipse(0,0,5+43*elapsed,3+27*elapsed,0,0,TAU);c.stroke();
    }
    c.save();c.scale(1,.77);
    const shadow=c.createRadialGradient(0,0,0,0,0,radius*1.05);
    shadow.addColorStop(0,'rgba(30,34,36,.40)');shadow.addColorStop(.69,'rgba(48,55,57,.25)');
    shadow.addColorStop(1,'rgba(50,56,59,0)');c.fillStyle=shadow;c.globalAlpha=opacity;
    c.fillRect(-radius*1.05,-radius*1.05,radius*2.1,radius*2.1);c.restore();
    for(let i=0;i<12;i++){
      const a=i*2.39996+seedPhase,len=Math.sqrt((i+.25)/12);
      const drift=elapsed*.68+i*1.41+seedPhase;
      const x=radius*(Math.cos(a)*len*.67+.037*Math.sin(drift));
      const y=radius*(Math.sin(a)*len*.62-.22+.036*Math.cos(drift*.87));
      const size=radius*(1.52-.27*len+.08*Math.sin(drift*.65));
      c.globalAlpha=opacity*(.68-.12*len);
      c.drawImage(smokeBillow((i+(g.seed>>>0))%4),x-size*.5,y-size*.37,size,size*.84);
    }
    c.restore();
  }
  const kitFrames={
    1.5:{photo:[-43,-29,52,24],bust:[-39,-26,45,7]},
    2.5:{photo:[-37,-38,65,36],bust:[-33,-36,48,10]},
    3.5:{photo:[-42,-43,61,34],bust:[-42,-44,56,7]},
    4.5:{photo:[-37,-47,35,35],bust:[-35,-46,33,-4]},
    5.5:{photo:[-57,-49,55,36],bust:[-57,-49,55,-3]}
  };
  function frameKit(c,level,role,kind,w,h){
    const [left,top,right,bottom]=kitFrames[level][kind];
    const scale=Math.min(w/(right-left),h/(bottom-top));
    c.translate(w/2-(right+left)*scale/2,h/2-(bottom+top)*scale/2);c.scale(scale,scale);
    renderForm(c,photoAsset(level),0,role,{level,portrait:true,airborne:level===5.5,t:.30});
  }
  const kitPreviews=new Map();
  function formPreview(form,role=0,kind='bust'){
    const level=readLevel(form),base=Math.floor(level);
    kind=kind==='photo'?'photo':'bust';
    const rank=(level-1)*2+1,roleIndex=Math.max(0,Math.min(3,role|0));
    const catalogRole=window.CharacterCatalog?.forms?.[rank-1]?.roles?.find(entry=>entry.role===roleIndex);
    if(typeof catalogRole?.[kind]==='string')return catalogRole[kind];
    const source=window.FormAssets?.[base-1];
    if(!source)return '';
    if(!kitFrames[level])return source[kind];
    const key=level+':'+role+':'+kind;
    if(kitPreviews.has(key))return kitPreviews.get(key);
    const a=photoAsset(level);
    if(!a?.ready||!photoAsset(1)?.ready||!photoAsset(3)?.ready||!photoAsset(5)?.ready)return source[kind];
    const w=650,h=kind==='photo'?390:330,can=surface(w,h),c=can.getContext('2d');
    // The clear summit at the upper right of the final reference supplies a
    // natural-aspect backdrop, separate from the photographed robot silhouette.
    const bg=photoAsset(5).backdrop,sw=bg.width*.265,sh=sw*(h+8)/(w+8);
    c.save();c.filter='blur(1.6px)';
    c.drawImage(bg,bg.width*.735,bg.height*.035,sw,sh,-4,-4,w+8,h+8);
    c.restore();
    const atmosphere=c.createLinearGradient(0,0,0,h);
    atmosphere.addColorStop(0,'rgba(37,47,54,.16)');atmosphere.addColorStop(.55,'rgba(52,57,60,.20)');
    atmosphere.addColorStop(1,'rgba(38,43,44,.35)');c.fillStyle=atmosphere;c.fillRect(0,0,w,h);
    c.save();frameKit(c,level,role,kind,w,h);c.restore();
    const url=can.toDataURL('image/png');kitPreviews.set(key,url);return url;
  }
  function portrait(c,role,form=1){
    const level=typeof form==='boolean'?(form?3:1):readLevel(form);
    portraitViews.set(c,{role,level});
    const asset=photoAsset(level);
    const w=c.canvas.width,h=c.canvas.height;
    c.save();
    c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,w,h);
    if(asset?.ready&&kitFrames[level]){
      frameKit(c,level,role,'photo',w,h);
    }else if(asset && asset.ready){
      const scale=Math.min(w/(asset.w+5),h/(asset.h+5));
      c.translate((w-asset.w*scale)/2+asset.anchor[0]*asset.w*scale,
                  (h-asset.h*scale)/2+asset.anchor[1]*asset.h*scale);
      c.scale(scale,scale);
      renderForm(c,asset,0,role,{portrait:true});
    }else{
      const scale=Math.min(w/65,h/50);
      c.translate(w/2,h/2);c.scale(scale,scale);
      pixelVehicle(c,-2,1,-.31,-.48,role,{robot:level>=3});
    }
    c.restore();
  }
  window.Art={terrain,vehicle,transformVehicle,tank,infantry,drone,mine,enemy,structure,portrait,formPreview,handPoint,weaponPoint,hostileFormHit,footstepLength,smokeCanister,smokeCloud,repairCoin};
  if(window.FormAssets)for(let level=1;level<=5;level++)photoAsset(level);
})();

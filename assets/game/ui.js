(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const colors = ['#f5bb57','#55d7cf','#92aafa','#b9d975'];
  const roster = [
    {name:'돌격 전차',tag:'ASSAULT',skill:'돌격 파동',detail:'두꺼운 장갑과 강력한 포탄. 전방으로 돌진하며 주변 적에게 피해를 줍니다.'},
    {name:'속사 전차',tag:'GUNNER',skill:'집중 사격',detail:'한 발의 위력은 낮지만 기관총을 빠르게 연사합니다. 집중 사격으로 연사 속도를 높입니다.'},
    {name:'방어 전차',tag:'GUARDIAN',skill:'방어막',detail:'지뢰와 드론에 강합니다. 방어막을 펼쳐 가까운 아군을 보호합니다.'},
    {name:'지원 전차',tag:'SUPPORT',skill:'정비 펄스',detail:'화력이 가장 낮습니다. 주변 전차를 수리하고 아군의 사격을 지원합니다.'}
  ];
  const season = ['봄','여름','가을','겨울'];
  const seasonIcons = ['SPRING','SUMMER','AUTUMN','WINTER'];
  const squad = byId('units'), guide = byId('guide'), audioButton = byId('audio');
  const cards = [];
  const gallery=byId('gallery'), repairShop=byId('repairShop'), restRoom=byId('restRoom');
  const serviceCards=new Map();
  const fleetButtons=roster.map((unit,index)=>{
    const button=document.createElement('button');
    button.type='button';
    button.onclick=()=>Game.shopSelect(index);
    byId('shopFleet').append(button);
    return button;
  });
  const wingForm=5.5;
  const forms=[
    ['궤도 전차','궤도로 이동하는 기본 기체입니다. 역할에 따라 주포나 속사 기관총으로 교전합니다.'],
    ['현대식 전차','기본 궤도 차체에 낮은 쐐기형 현대식 포탑과 광학 센서를 갖춘 전차입니다.'],
    ['보행 전차','두 다리로 차체를 지탱합니다. 넓은 포탑 양쪽에 기관총과 연막탄 발사기가 보입니다.'],
    ['중장 보행 전차','두 다리 위에 추가 장갑을 올린 보행 전차입니다. 포탑으로 사격합니다.'],
    ['돌격 로봇','넓은 어깨와 굵은 팔을 갖춘 첫 로봇입니다. 오른손으로 포탄을 발사하고 적이 가까이 오면 주먹으로 공격합니다.'],
    ['방패 돌격 로봇','돌격형 팔에 방패 장갑을 더한 기체입니다. 오른손 포격과 근접 주먹 공격을 사용합니다.'],
    ['휴머노이드','팔과 다리가 길어진 휴머노이드입니다. 원거리 포탄과 근접 주먹의 위력이 높아집니다.'],
    ['가변익 휴머노이드','등에 짧은 날개 장갑을 접어 단 지상 기체입니다. 양쪽 날개 끝은 아래를 향합니다.'],
    ['최종 지상 로봇','전차 궤도와 차체 장갑을 어깨와 가슴에 펼친 지상 기체입니다. 개인 성장 1,150점을 얻으면 10단계 비행형으로 변신합니다.'],
    ['비행형 트랜스포머','등에서 짧은 날개가 펼쳐지고 날개 끝은 아래를 향합니다. Q로 이륙한 뒤 오른손 포격으로 지상과 공중 표적을 공격합니다. 비행 중에는 적 공격에 피해를 입지 않습니다.']
  ];
  const shownForm=t=>t.flightUnlocked?wingForm:t.level;
  let current=null,lastPhotoKey='',gallerySelection=1,notified=0,returnToBattle=false;
  const fmt = new Intl.NumberFormat('ko-KR');
  const numeric = n => fmt.format(n);
  const setText = (id, str) => { const el=byId(id); if(el.textContent!==str) el.textContent=str; };
  const shown = (id, value) => {const el=byId(id);if(el.hidden===value)el.hidden=!value;};
  function focusGame() {
    if(!guide.open && !gallery.open && !repairShop.open && !restRoom.open && current?.status==='playing') byId('arena').focus({preventScroll:true});
  }
  function soundControl(){
    const enabled=GameAudio.enabled,title=enabled?'효과음 끄기':'효과음 켜기';
    audioButton.innerHTML=SquadIcons[enabled?'SOUND':'MUTE'];audioButton.title=title;
    audioButton.setAttribute('aria-label',title);audioButton.setAttribute('aria-pressed',String(enabled));
    const input=byId('soundVolume');if(input)input.value=Math.round(GameAudio.volume*100);
  }
  const unlockSound=()=>GameAudio.unlock(),tone=(...args)=>GameAudio.tone(...args),playEvent=(type,data)=>GameAudio.playEvent(type,data);
  function toast(message) {
    if(!message)return;
    byId('toast').textContent=message;shown('toast',true);clearTimeout(notified);
    notified=setTimeout(()=>shown('toast',false),1750);
  }
  byId('route').innerHTML=season.map((name,i)=>'<li>'+SquadIcons[seasonIcons[i]]+'<span class="seasonMark">'+name+'<span class="routeSteps" aria-hidden="true"><i></i><i></i><i></i></span></span></li>').join('');
  roster.forEach((unit,i)=>{
    const btn=document.createElement('button');btn.type='button';btn.className='unit';
    btn.style.setProperty('--tone',colors[i]);btn.title=(i+1)+'번 · '+unit.detail;
    btn.innerHTML='<canvas width="128" height="128" aria-hidden="true"></canvas><div class="unitCopy"><div class="unitHead"><span class="unitType">'+unit.tag+'</span><span class="leaderMark" hidden>주 기체</span><kbd>'+(i+1)+'</kbd></div><h3>'+unit.name+'</h3><div class="unitSkill">'+unit.skill+'</div><div class="unitGrowth"></div><div class="hpbar"><i></i></div><div class="unitState"></div></div>';
    btn.addEventListener('click',()=>{unlockSound();Game.select(i);focusGame();});
    squad.appendChild(btn);
    cards.push({el:btn,portrait:btn.querySelector('canvas'),hp:btn.querySelector('.hpbar i'),status:btn.querySelector('.unitState'),leader:btn.querySelector('.leaderMark'),growth:btn.querySelector('.unitGrowth')});
  });
  function drawRadar(s) {
    const c=byId('radar'),g=c.getContext('2d'),w=c.width,h=c.height;
    g.fillStyle='#172017';g.fillRect(0,0,w,h);
    g.strokeStyle='#303d2b';g.lineWidth=1;
    g.beginPath();for(let x=0;x<=w;x+=25){g.moveTo(x,0);g.lineTo(x,h);}for(let y=0;y<=h;y+=25){g.moveTo(0,y);g.lineTo(w,y);}g.stroke();
    // Contours provide a quiet ground texture underneath the actual unit locations.
    g.save();g.translate(w*.55,h*.5);g.scale(w*.0019,h*.0038);
    for(let j=0;j<8;j++){
      g.beginPath();g.strokeStyle=j%2?'#3b4c32':'#34452d';
      for(let k=0;k<=120;k++){
        const a=k*Math.PI/60;
        const r=31+j*22+Math.sin(a*3+.3+s.stage)*10+Math.cos(a*5-.5)*7+Math.sin(a*7)*3;
        const x=r*Math.cos(a)*1.9,y=r*Math.sin(a);
        if(!k)g.moveTo(x,y);else g.lineTo(x,y);
      }g.closePath();g.stroke();
    }g.restore();
    const map=s.radar;if(!map)return;
    const worldWidth=s.world?.width||1280,worldHeight=s.world?.height||720;
    const pos = p=>[p.x*w/worldWidth,p.y*h/worldHeight];
    const view=Game.viewBounds();
    if(view){
      const left=Math.max(0,view.x)*w/worldWidth,top=Math.max(0,view.y)*h/worldHeight;
      const right=Math.min(worldWidth,view.x+view.w)*w/worldWidth,bottom=Math.min(worldHeight,view.y+view.h)*h/worldHeight;
      if(right>left&&bottom>top){
        g.fillStyle='rgba(229,241,207,.055)';g.fillRect(left,top,right-left,bottom-top);
        g.strokeStyle='rgba(228,239,214,.7)';g.lineWidth=1.6;g.strokeRect(left,top,right-left,bottom-top);
      }
    }
    map.enemies.forEach(p=>{
      const [x,y]=pos(p);g.fillStyle=p.tier>1?'#ffb59b':'#e88472';
      g.beginPath();g.moveTo(x,y-3.8);g.lineTo(x+3.8,y+3.2);g.lineTo(x-3.8,y+3.2);g.fill();
      if(p.airborne){g.strokeStyle='#addfe9';g.lineWidth=1.6;g.beginPath();g.moveTo(x-8,y-3);g.lineTo(x-3,y);g.moveTo(x+3,y);g.lineTo(x+8,y-3);g.stroke();}
      if(p.tier>1){g.strokeStyle='#ffc99b';g.lineWidth=1.5;g.beginPath();g.moveTo(x-4,y-4);g.lineTo(x,y-7.5);g.lineTo(x+4,y-4);g.stroke();}
    });
    if(s.exitOpen){
      g.strokeStyle='#c9ee8d';g.lineWidth=3;g.beginPath();g.moveTo(w-17,h/2-8);g.lineTo(w-9,h/2);g.lineTo(w-17,h/2+8);g.stroke();
    }
    map.facilities.filter(p=>p.alive).forEach(p=>{const [x,y]=pos(p);g.save();g.translate(x,y);g.rotate(Math.PI/4);g.strokeStyle='#ffcf63';g.lineWidth=2;g.strokeRect(-6,-6,12,12);g.fillStyle='#ffc95c';g.fillRect(-2.5,-2.5,5,5);g.restore();});
    (map.shops||[]).forEach(p=>{
      const [x,y]=pos(p);g.fillStyle='#10272a';g.fillRect(x-6,y-6,12,12);
      g.strokeStyle='#8de5de';g.lineWidth=1.6;g.strokeRect(x-6,y-6,12,12);
      g.fillStyle='#baf6ea';g.fillRect(x-1.3,y-4,2.6,8);g.fillRect(x-4,y-1.3,8,2.6);
    });
    (map.restRooms||[]).forEach(p=>{
      const [x,y]=pos(p);g.fillStyle='#273025';g.fillRect(x-6,y-6,12,12);
      g.strokeStyle='#e7db92';g.lineWidth=1.6;g.strokeRect(x-6,y-6,12,12);
      g.fillStyle='#f3e5a5';g.fillRect(x-3.3,y-3.5,2.3,7);g.fillRect(x+1,y-3.5,2.3,7);
    });
    map.allies.forEach((p,i)=>{if(!p.alive)return;const [x,y]=pos(p);g.fillStyle=i===s.selected?'#f3f5cf':'#aacf82';g.fillRect(x-3,y-3,6,6);if(i===s.selected){g.strokeStyle='#e8f0b4';g.lineWidth=1;g.strokeRect(x-6.5,y-6.5,13,13);}});
    g.strokeStyle='#7d946a';g.lineWidth=2;g.beginPath();
    [[3,3,1,1],[w-3,3,-1,1],[3,h-3,1,-1],[w-3,h-3,-1,-1]].forEach(([x,y,dx,dy])=>{g.moveTo(x,y+8*dy);g.lineTo(x,y);g.lineTo(x+8*dx,y);});g.stroke();
  }
  function previewForm(level) {
    gallerySelection=level;
    const s=current,t=s.tanks[s.selected],stats=Game.formStats(s.selected,level),index=stats.rank-1;
    const wing=level===wingForm,active=t.rank===stats.rank,unlocked=t.rank>=stats.rank;
    const image=byId('galleryImage');
    image.src=Art.formPreview(level,s.selected,'bust');
    image.alt=stats.formName+(wing?'의 등 날개와 상반신':level<3?'의 포탑과 상부 차체':'의 머리와 상반신');
    setText('galleryName',stats.formName);
    setText('galleryLevel',stats.rank+'단계 · '+(active?'현재 기체':unlocked?'해금 완료':'미리보기'));
    setText('galleryRole',t.name);setText('galleryHP',numeric(stats.maxHp));setText('galleryHitLimit',wing?'지상 '+stats.hitLimit+'회 · 비행 중 면역':stats.hitLimit+'회');
    setText('galleryPower',numeric(stats.combatPower));setText('galleryDefense',stats.defense+'%');
    setText('galleryWeapons',wing?stats.rangedWeapon+' · 지상 주먹 · 공중 포격':stats.weapons);shown('galleryPunchRow',stats.meleePower>0);setText('galleryPunch',numeric(stats.meleePower));
    setText('galleryDescription',forms[index][1]);
    const required=s.thresholds[index],next=s.thresholds[index+1];
    let hint=level===1?'출격 시 기본 기체':'개인 성장 '+numeric(required)+'점에 '+(wing?'비행 해금':'변신');
    if(!unlocked)hint+=' · '+numeric(Math.max(0,required-t.xp))+'점 남음';
    else if(wing)hint+=' · Q로 이륙·착륙';
    else if(active&&next!=null&&next>t.xp)hint+=' · '+(stats.rank+1)+'단계까지 '+numeric(next-t.xp)+'점';
    setText('galleryHint',hint);
    for(const button of byId('galleryForms').children)button.setAttribute('aria-pressed',String(Number(button.dataset.form)===level));
  }
  forms.forEach(([name],i)=>{
    const level=1+i/2,button=document.createElement('button');
    button.type='button';button.dataset.form=String(level);
    const label=document.createElement('small');label.textContent=(i+1)+'단계';
    button.append(label,document.createTextNode(name));button.onclick=()=>previewForm(level);
    byId('galleryForms').appendChild(button);
  });
  function statusBar(s,t) {
    const role=t.name,form=shownForm(t),photoKey=s.selected+'-'+form;
    if(lastPhotoKey!==photoKey){
      const photo=byId('statusPhoto');photo.src=Art.formPreview(form,s.selected,'photo');photo.alt=Game.formStats(s.selected,form).formName;
      lastPhotoKey=photoKey;
    }
    byId('statusPanel').style.setProperty('--tone',colors[s.selected]);
    setText('statusForm',t.formName);setText('statusRole',role+' · '+t.rank+'단계'+(t.airborne?' · 비행 중':''));
    setText('statusHits',t.hitsTaken+' / '+t.hitLimit+'회');
    setText('statusPower',numeric(t.combatPower));setText('statusDefense',t.defense+'%');
    setText('statusWeapon',t.airborne?t.rangedWeapon:t.weapons);setText('statusMode',t.airborne?'공중 포격':t.attackMode);setText('statusHp',t.hp+' / '+t.maxHp);
    byId('statusMode').dataset.melee=String(t.attackMode==='주먹');
    const hp=byId('statusMeter');hp.max=t.maxHp;hp.value=t.hp;
    const energy=Math.round(t.energy??100);
    setText('statusEnergy',energy+' / 100');byId('energyMeter').value=energy;
  }
  function updateShop(s) {
    const active=s.status==='shopping'&&s.shop;
    if(!active){
      if(repairShop.open)repairShop.close();
      return;
    }
    const shop=s.shop,tank=s.tanks[shop.unitIndex];
    for(const unit of s.tanks){
      const button=fleetButtons[unit.index];
      button.hidden=!unit.owned;
      button.disabled=!unit.alive;
      button.setAttribute('aria-pressed',String(unit.index===shop.unitIndex));
      button.textContent=unit.name+(unit.isLeader?' · 주 기체':'')+' · '+(unit.alive?'체력 '+unit.hp+'/'+unit.maxHp:'격파됨');
    }
    setText('shopTitle',shop.name);
    setText('shopUnit',shop.unitName+' · '+tank.rank+'단계');
    setText('shopWallet',numeric(s.money||0)+'원');
    setText('shopHealth',tank.hp+' / '+tank.maxHp);
    setText('shopDamage',tank.hitsTaken+' / '+tank.hitLimit+'회');
    setText('shopEnergy',Math.round(tank.energy??100)+' / 100');
    setText('shopGreeting',shop.message||'어서 오세요. 정비, 치료, 식사를 도와드리겠습니다. 필요한 서비스를 선택해 주세요.');
    for(const card of serviceCards.values())card.el.hidden=true;
    for(const service of [...shop.services].sort((a,b)=>Number(a.unit!==undefined)-Number(b.unit!==undefined))){
      let card=serviceCards.get(service.id);
      if(!card){
        const el=document.createElement('article');el.className='serviceCard';
        const title=document.createElement('h3'),description=document.createElement('p');
        const button=document.createElement('button');button.type='button';button.className='serviceBuy';
        const reason=document.createElement('small');reason.className='serviceReason';
        button.addEventListener('click',async()=>{
          if(button.disabled||current?.status!=='shopping')return;
          button.disabled=true;unlockSound();
          const bought=await Game.buyService(service.id);
          if(bought)tone(690,920,.14,'sine',.028);
          update(Game.snapshot());
        });
        el.append(title,description,button,reason);byId('shopServices').append(el);
        card={el,title,description,button,reason};serviceCards.set(service.id,card);
      }
      card.el.hidden=false;card.title.textContent=service.name;card.description.textContent=service.description;
      card.button.textContent=numeric(service.price)+(service.unit===undefined?'원 · 이용하기':'원 · 구매하기');
      card.button.disabled=!service.available;
      card.reason.textContent=service.reason||'';
      card.button.setAttribute('aria-label',service.name+' '+numeric(service.price)+'원'+(service.reason?' · '+service.reason:''));
    }
    if(!repairShop.open){repairShop.showModal();byId('leaveShop').focus({preventScroll:true});}
  }
  function updateRestRoom(s){
    if(s.status!=='resting'||!s.restRoom){if(restRoom.open)restRoom.close();return;}
    const tank=s.tanks[s.selected];
    setText('restTitle',s.restRoom.name);setText('restUnit',s.restRoom.unitName+' · '+tank.rank+'단계');
    Art.portrait(byId('restPortrait').getContext('2d'),s.selected,shownForm(tank));
    if(!restRoom.open){restRoom.showModal();byId('leaveRestRoom').focus({preventScroll:true});}
  }
  function update(s) {
    if(!s)return;
    const prior=current;current=s;
    const playing=s.status==='playing', paused=s.status==='paused',shopping=s.status==='shopping',resting=s.status==='resting',ready=s.status==='ready',ending=s.status==='lost'||s.status==='won';
    byId('bay').classList.toggle('waiting',ready);shown('cover',ready);shown('pause',playing||paused);shown('veil',(paused&&!guide.open&&!gallery.open)||ending);shown('hud',playing||paused);
    byId('touch').classList.toggle('on',playing||paused);
    if(!prior||prior.status!==s.status){
      const b=byId('pause');b.innerHTML=SquadIcons[paused?'PLAY':'PAUSE'];b.title=paused?'작전 계속 (P)':'일시정지 (P)';b.setAttribute('aria-label',b.title);
      setText('screenState',({ready:'대기 중',playing:'작전 진행 중',paused:'일시정지',shopping:'정비공장 이용 중',resting:'휴게실 이용 중',won:'작전 성공',lost:'작전 종료'})[s.status]);
      byId('again').disabled=s.status==='won'&&!s.campaign?.nextAvailable;
      if(ending||paused){shown('toast',false);byId('again').querySelector('span').textContent=paused?'작전 계속':s.status==='lost'?'지금 다시 출격':s.campaign?.nextAvailable?'다음 스테이지로':'다음 스테이지 준비 중';}
      setText('rosterNote',s.tanks[s.selected].canChoose?'주 기체 1대를 선택하세요.':'정비소에서 동료 전차를 최대 2대 구매할 수 있습니다.');
    }
    if(paused||ending){
      setText('veilTitle',paused?'일시정지':s.status==='won'?'스테이지 '+(s.campaign?.number||1)+' 완료':'주 기체 격파');
      setText('veilText',paused?'준비되면 현재 위치에서 계속하세요.':s.status==='lost'?s.tanks[s.leaderIndex].name+'가 격파되어 분대가 전멸했습니다. 잠시 후 봄 첫 전장에서 다시 시작합니다.':s.stageName+' · 분대 '+numeric(s.score)+'점 · 시설 '+s.totalObjectives+'개 파괴');
    }
    if(!prior||prior.stage!==s.stage){
      Array.from(byId('route').children).forEach((el,i)=>{
        const here=i===s.seasonIndex;
        el.className=here?'current':i<s.seasonIndex?'done':'';
        if(here)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');
        el.setAttribute('aria-label',season[i]+(here?' · 세 전장 중 '+s.fieldInSeason+'번째':i<s.seasonIndex?' · 완료':''));
        el.querySelectorAll('.routeSteps i').forEach((pip,j)=>{
          const index=i*3+j;
          pip.className=index<s.stage?'done':index===s.stage?'current':'';
        });
      });
      setText('op','스테이지 '+(s.campaign?.number||1)+' · 전장 '+String(s.stage+1).padStart(2,'0')+' / '+s.fieldCount+' · '+s.season+' '+s.fieldInSeason+' / 3');
      setText('stage',s.stageName);
    }
    if(!prior||prior.stage!==s.stage||prior.exitOpen!==s.exitOpen||prior.objectives.done!==s.objectives.done||prior.wave!==s.wave||prior.remaining!==s.remaining){
      let instruction='적 3개 부대를 소탕하고 목표 시설을 파괴하세요.';
      if(s.exitOpen)instruction='오른쪽 끝으로 이동해 다음 전장에 진입하세요.';
      else if(s.remaining===0)instruction='남은 목표 시설을 파괴하세요.';
      else if(s.objectives.done===s.objectives.total)instruction='남은 적 병력을 소탕하세요.';
      setText('order',instruction);
    }
    setText('enemyCount',s.wave+'/'+s.waveCount+'차 · '+s.remaining+'명');
    if(fieldPicker)fieldPicker.disabled=['shopping','resting','lost'].includes(s.status);
    setText('shopMapHint','정비공장 '+(s.radar.shops?.length||0)+'곳 · 휴게실 '+(s.radar.restRooms?.length||0)+'곳 · 입구에 닿으면 입장');
    setText('money',numeric(s.money||0)+'원');
    setText('combatMoney',numeric(s.money||0)+'원');
    setText('goals',s.objectives.done+' / '+s.objectives.total);
    const t=s.tanks[s.selected];
    setText('score',String(s.score).padStart(6,'0'));setText('level',t.name+' · '+t.rank+'단계');
    setText('next',t.flightUnlocked?'비행 해금 · '+numeric(t.xp)+'점':(t.rank+1)+'단계까지 '+numeric(t.xp)+' / '+numeric(t.nextScore)+'점');
    setText('fieldMerit','이번 전장 획득 '+t.fieldXp+' / '+t.fieldCap+'점');
    byId('xp').style.width=Math.round(s.progress*100)+'%';
    statusBar(s,t);
    const role=roster[s.selected];
    setText('activeName',role.name);setText('abilityTitle',role.skill);setText('abilityDetail',role.detail);
    const skillButton=byId('skillUse');shown('skillUse',playing||paused);
    skillButton.disabled=!playing||!!t.cooldownRemaining;
    const abilityLabel=t.cooldownRemaining?'재충전 '+t.cooldownRemaining+'초':'특수 능력 사용';
    if(skillButton.lastElementChild.textContent!==abilityLabel)skillButton.lastElementChild.textContent=abilityLabel;
    const flightButton=byId('flightUse'),touchFlight=byId('touchFlight');
    shown('flightUse',playing||paused);
    const flightLabel=t.airborne?'착륙':t.flightUnlocked?'이륙':'비행 잠김';
    flightButton.disabled=touchFlight.disabled=!playing||!t.flightUnlocked;
    setText('flightLabel',flightLabel);setText('touchFlight',t.airborne?'착륙':'비행');
    flightButton.title=t.flightUnlocked?'Q로 이륙·착륙':'10단계에서 비행 해금 · 개인 성장 1,150점';
    flightButton.setAttribute('aria-pressed',String(t.airborne));touchFlight.setAttribute('aria-pressed',String(t.airborne));
    shown('combatFlight',playing&&t.airborne);setText('combatFlight',t.landing?'착륙 중':'비행 중 · 피격 면역');
    const smokeButton=byId('smokeUse'),touchSmoke=byId('touchSmoke');
    shown('smokeUse',playing||paused);shown('combatSmoke',playing&&t.concealed);
    smokeButton.disabled=touchSmoke.disabled=!playing||!t.smokeReady;
    const smokeLabel=t.smokeCooldownRemaining?'연막 '+t.smokeCooldownRemaining+'초':'연막탄 발사';
    if(smokeButton.lastElementChild.textContent!==smokeLabel)smokeButton.lastElementChild.textContent=smokeLabel;
    setText('touchSmoke',t.smokeCooldownRemaining?'연막 '+t.smokeCooldownRemaining+'초':'연막');
    setText('combatStage',s.season+' '+s.fieldInSeason+'/3 · '+(s.exitOpen?'동쪽 출구 →':'시설 '+s.objectives.done+'/'+s.objectives.total));
    setText('combatUnit',t.rank+'단계 · '+t.name+' '+t.hp+'/'+t.maxHp);
    setText('combatSkill','E · '+(t.cooldownRemaining?t.cooldownRemaining+'초':t.skill));
    for(let i=0;i<cards.length;i++){
      const card=cards[i],tank=s.tanks[i],selected=i===s.selected;
      card.leader.hidden=!tank.isLeader;
      const form=shownForm(tank);
      if(card.form!==form){Art.portrait(card.portrait.getContext('2d'),i,form);card.form=form;}
      const pressed=String(selected);
      if(card.el.getAttribute('aria-pressed')!==pressed)card.el.setAttribute('aria-pressed',pressed);
      card.el.disabled=(!tank.alive&&!tank.canChoose)||ending||paused||shopping||resting;
      card.hp.style.width=Math.max(0,tank.hp/tank.maxHp*100)+'%';
      const growth=tank.rank+'단계'+(tank.airborne?' 비행':'')+' · 성장 '+numeric(tank.xp)+'점';
      if(card.growth.textContent!==growth)card.growth.textContent=growth;
      const stat=!tank.owned?(tank.canChoose?'주 기체로 선택':'미보유 · 정비소 구매'):!tank.alive?'격파됨':(selected?'직접 조종':'AI 동료')+(ready?'':' · 포탄 피해 '+tank.hitsTaken+'/'+tank.hitLimit);
      if(card.status.textContent!==stat)card.status.textContent=stat;
      const label=roster[i].name+(tank.isLeader?', 주 기체':'')+', '+growth+', '+stat+', '+roster[i].detail;
      if(card.el.getAttribute('aria-label')!==label)card.el.setAttribute('aria-label',label);
    }
    drawRadar(s);
    byId('openGallery').disabled=byId('help').disabled=shopping||resting;
    updateShop(s);
    updateRestRoom(s);
  }
  byId('flightUse').onclick=byId('touchFlight').onclick=()=>{unlockSound();Game.toggleFlight();focusGame();};
  byId('skillUse').onclick=()=>{unlockSound();Game.ability();focusGame();};
  byId('smokeUse').onclick=byId('touchSmoke').onclick=()=>{unlockSound();Game.smoke();focusGame();};
  byId('start').onclick=()=>{unlockSound();Game.start();focusGame();};
  byId('again').onclick=()=>{unlockSound();if(current.status==='paused')Game.resume();else if(current.status==='won')Game.nextStage();else Game.restart();focusGame();};
  byId('pause').onclick=()=>{if(current.status==='playing')Game.pause();else Game.resume();focusGame();};
  function openPanel(panel) {
    if(current?.status==='shopping'||current?.status==='resting')return;
    returnToBattle=current?.status==='playing';
    if(returnToBattle)Game.pause();
    panel.showModal();
    if(current)update(current);
  }
  byId('help').onclick=()=>{
    openPanel(guide);
    guide.scrollTop=0;
    byId('closeGuide').focus({preventScroll:true});
  };
  byId('openGallery').onclick=()=>{
    const form=shownForm(current.tanks[current.selected]);previewForm(form);openPanel(gallery);
    byId('galleryForms').children[current.tanks[current.selected].rank-1].focus();
  };
  window.addEventListener('formsready',()=>{
    if(!current)return;
    lastPhotoKey='';cards.forEach(card=>{card.form=null;});update(current);
    if(gallery.open)previewForm(gallerySelection);
  });
  byId('closeGallery').onclick=()=>gallery.close();
  byId('okGuide').onclick=byId('closeGuide').onclick=()=>guide.close();
  function closedPanel() {
    if(returnToBattle&&current.status==='paused')Game.resume();
    returnToBattle=false;
    if(current)update(current);focusGame();
  }
  guide.addEventListener('close',closedPanel);gallery.addEventListener('close',closedPanel);
  byId('closeShop').onclick=byId('leaveShop').onclick=()=>{Game.leaveShop();focusGame();};
  repairShop.addEventListener('cancel',event=>{event.preventDefault();Game.leaveShop();focusGame();});
  // The game's exit action owns the state change. A queued close event may
  // arrive after another facility has opened, so it must never resume combat.
  repairShop.addEventListener('close',()=>{if(!repairShop.open)focusGame();});
  byId('closeRestRoom').onclick=byId('leaveRestRoom').onclick=()=>{Game.leaveRestRoom();focusGame();};
  restRoom.addEventListener('cancel',event=>{event.preventDefault();Game.leaveRestRoom();focusGame();});
  restRoom.addEventListener('close',()=>{if(!restRoom.open)focusGame();});
  audioButton.onclick=()=>{GameAudio.toggle();soundControl();};
  byId('soundVolume').addEventListener('input',event=>{GameAudio.setVolume(Number(event.target.value)/100);soundControl();});
  const bay=document.documentElement;
  const toolbar=document.querySelector('.toolbar');
  const head=document.querySelector('.panelhead');
  head.prepend(toolbar);
  const mission=byId('op').parentElement;
  mission.classList.add('mission');
  mission.append(byId('goals').parentElement.parentElement);
  const account=byId('accountBar');
  account.setAttribute('popover','auto');
  const accountButton=document.createElement('button');
  accountButton.textContent='계정';
  accountButton.setAttribute('popovertarget','accountBar');
  toolbar.append(accountButton);
  const toggle=document.createElement('button');
  toggle.textContent='상세';
  toggle.setAttribute('aria-pressed','false');
  toggle.onclick=()=>{
    const expanded=document.body.classList.toggle('expanded');
    toggle.setAttribute('aria-pressed',String(expanded));
    toggle.textContent=expanded?'간략':'상세';
    focusGame();
  };
  toolbar.append(toggle);
  let fieldPicker;
  if(window.InitialGameFrame.snapshot.canTestFields){
    fieldPicker=document.createElement('select');
    fieldPicker.id='testField';
    fieldPicker.setAttribute('aria-label','테스트 전장 이동');
    fieldPicker.add(new Option('전장 이동',''));
    for(const field of BattlefieldData.fields){
      fieldPicker.add(new Option((field.id+1)+' · '+field.name,String(field.id)));
    }
    for(const campaign of BattlefieldData.catalog.filter(c=>c.status==='planned')){
      const option=new Option(campaign.name+' · 준비 중','');
      option.disabled=true;fieldPicker.add(option);
    }
    fieldPicker.onchange=()=>{
      if(fieldPicker.value==='')return;
      Game.testField(Number(fieldPicker.value));
      fieldPicker.value='';focusGame();
    };
    toolbar.append(fieldPicker);
  }
  if(!bay.requestFullscreen&&!bay.webkitRequestFullscreen)shown('full',false);
  byId('full').onclick=async()=>{
    try{
      if(document.fullscreenElement||document.webkitFullscreenElement)await(document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen());
      else await(bay.requestFullscreen?bay.requestFullscreen():bay.webkitRequestFullscreen());
    }catch(_){toast('이 창에서는 브라우저의 전체 화면 단축키 F11을 이용하세요.');}
    focusGame();
  };
  function fullscreenChanged(){
    const full=Boolean(document.fullscreenElement||document.webkitFullscreenElement);
    byId('full').innerHTML=SquadIcons[full?'SMALL':'FULL'];
    byId('full').title=full?'전체 화면 종료':'전체 화면';byId('full').setAttribute('aria-label',byId('full').title);
  }
  document.addEventListener('fullscreenchange',fullscreenChanged);document.addEventListener('webkitfullscreenchange',fullscreenChanged);
  function heldButton(btn,key){
    const end=()=>Game.setInput(key,false);
    btn.addEventListener('pointerdown',ev=>{ev.preventDefault();btn.setPointerCapture(ev.pointerId);Game.setInput(key,true);});
    ['pointerup','pointercancel','lostpointercapture'].forEach(name=>btn.addEventListener(name,end));
  }
  byId('touch').querySelectorAll('[data-key]').forEach(btn=>heldButton(btn,btn.dataset.key));
  heldButton(byId('touchFire'),'fire');byId('touchSkill').onclick=()=>Game.ability();
  soundControl();
  window.GameUI={
    update,
    event(type,data={}) {
      playEvent(type,data);
      if(['objective','clear','stage','wave','upgrade','ability','switch','notice','flight'].includes(type)&&current?.status==='playing'){
        if(type==='stage'&&data.initial)toast('빈 땅을 왼쪽 클릭하면 이동하고, 적을 왼쪽 클릭하면 공격합니다.');
        else toast(data.message);
      }
    },
    initialize(){update(Game.snapshot());}
  };
})();

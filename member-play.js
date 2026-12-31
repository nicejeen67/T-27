const label=document.querySelector('#webSave'),button=document.querySelector('#manualSave');
try{
 const {user,record:initial}=await T27('load');
 document.querySelector('#playerName').textContent=user.displayName+'님';
 document.body.hidden=false;
 const [{createGameRuntime},{createMapRepository}]=await Promise.all([import('./runtime.js'),import('./maps.js')]);
 const maps=await createMapRepository(),id=user.id;
 let record=initial,version=record?.revision||0,pending=null,running=null,conflict=false,leaving=false,connected=false;
 function show(text){label.textContent=text}
 async function flush(final=false){
  if(conflict)throw Error('다른 창에서 저장했습니다. 새로고침하세요.');
  if(running)await running;
  if(running||!pending)return;
  running=(async()=>{
   while(pending){
    const next=pending;
    const result=await T27('save',{revision:version,progress:next},final&&JSON.stringify(next).length<45000);
    version=result.revision;
    if(next===pending)pending=null;
    show('저장 완료 · '+new Date(result.updated_at).toLocaleTimeString('ko-KR'));
   }
  })();
  try{await running}catch(e){
   if(e.status===409)conflict=true;
   show(e.message);throw e;
  }finally{running=null}
 }
 const db={
  getUserById:()=>user,loadProgress:()=>record,
  saveProgress(_, {checkpoint,summary,expectedRevision}){
   if(conflict)throw Error('저장 충돌');
   const updatedAt=new Date().toISOString(),revision=expectedRevision+1;
   record={checkpoint,summary,updatedAt,revision};
   pending={checkpoint,summary};
   show('저장 중…');
   flush(document.hidden).catch(()=>{});
   return {revision,updatedAt};
  }
 };
 const runtime=createGameRuntime({db,maps});
 window.IronAPI={
  session:async()=>({user}),
  async get(p){if(p==='/api/maps')return runtime.mapsFor(id);if(p==='/api/game/frame')return runtime.getFrame(id);throw Error(p)},
  async post(p,body){
   if(p==='/api/game/connect'){const frame=runtime.connectUser(id);connected=true;button.disabled=false;return frame}
   if(p==='/api/game/action')return runtime.dispatch(id,body);
   if(p==='/api/game/save'){const r=runtime.save(id);await flush();return r}
   throw Error(p);
  }
 };
 show('회원 기록 불러옴');
 button.onclick=async()=>{try{await IronAPI.post('/api/game/save')}catch(e){show(e.message)}};
 const exits=[...document.querySelectorAll('[data-exit]')];
 const notice=document.querySelector('#exitNotice');
 let exiting=false;
 async function exitToDeck(){
  if(exiting)return;
  exiting=true;
  notice.hidden=true;
  for(const el of exits){el.disabled=true;el.textContent='저장 중…'}
  try{
   if(connected){
    await window.Game?.pause();
    await IronAPI.post('/api/game/save');
    await flush();
   }
   leaving=true;
   if(sessionStorage.getItem('playdeck.gameWindow')==='1'){
 sessionStorage.removeItem('playdeck.gameWindow');
 window.close();
 setTimeout(()=>location.replace('/eareal-play/games/index.html'),250);
}else location.replace('/eareal-play/games/index.html');
  }catch(e){
   exiting=false;leaving=false;
   for(const el of exits){el.disabled=false;el.textContent='게임 종료'}
   notice.textContent='저장 실패 · '+e.message;
   notice.hidden=false;show(notice.textContent);
  }
 }
 exits.forEach(el=>el.onclick=exitToDeck);
 const script=document.createElement('script');script.src='./assets/game/bootstrap.js';document.body.append(script);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&connected&&!leaving)runtime.save(id)});
 addEventListener('pagehide',()=>{if(!leaving&&connected)runtime.disconnectUser(id)});
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
}catch(e){
 const p=document.createElement('p'),a=document.createElement('a');p.textContent=e.message;a.href='/eareal-play/games/index.html';a.textContent='게임 목록으로 돌아가기';
 document.body.replaceChildren(p,a);document.body.hidden=false;
}

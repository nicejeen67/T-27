const label=document.querySelector('#webSave'),button=document.querySelector('#manualSave');
try {
 const [{createGameRuntime},{createMapRepository}]=await Promise.all([import('./runtime.js'),import('./maps.js')]);
 const maps=await createMapRepository();
 const key='t27.web.v1';
 let record=JSON.parse(localStorage.getItem(key)||'null');
 const db={
  loadProgress(){return record},
  saveProgress(id,{checkpoint,summary,expectedRevision}){
   const current=JSON.parse(localStorage.getItem(key)||'null');
   if((current?.revision||0)!==expectedRevision){
    label.textContent='다른 탭에서 저장했습니다. 새로고침하세요.';
    throw Error(label.textContent);
   }
   const updatedAt=new Date().toISOString(),revision=expectedRevision+1;
   try{localStorage.setItem(key,JSON.stringify({checkpoint,summary,updatedAt,revision}))}
   catch(e){label.textContent='브라우저 저장 공간을 확인하세요.';throw e}
   record={checkpoint,summary,updatedAt,revision};
   label.textContent='이 브라우저에 저장됨 · '+new Date().toLocaleTimeString('ko-KR');
   return {revision,updatedAt};
  }
 };
 const runtime=createGameRuntime({db,maps});
 const id='web';
 window.IronAPI={
  session:async()=>({user:{id,displayName:'지휘관'}}),
  async get(p){if(p==='/api/maps')return runtime.mapsFor(id);if(p==='/api/game/frame')return runtime.getFrame(id);throw Error(p)},
  async post(p,body){
   if(p==='/api/game/connect')return runtime.connectUser(id);
   if(p==='/api/game/action')return runtime.dispatch(id,body);
   if(p==='/api/game/save')return runtime.save(id);
   throw Error(p);
  }
 };
 label.textContent='이 브라우저에 자동 저장';
 button.onclick=()=>runtime.save(id);
 const script=document.createElement('script');
 script.src='./assets/game/bootstrap.js';
 script.onload=()=>{button.disabled=false};
 document.body.append(script);
 addEventListener('pagehide',()=>runtime.disconnectUser(id));
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
}catch(e){label.textContent='불러오기 실패 · '+e.message;console.error(e)}

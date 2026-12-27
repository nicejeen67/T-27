(() => {
  'use strict';
  const script=src=>new Promise((resolve,reject)=>{
    const el=document.createElement('script');el.src=src;el.onload=resolve;
    el.onerror=()=>reject(new Error('게임 파일을 불러오지 못했습니다. 새로고침해 주세요.'));document.body.append(el);
  });
  const json=async path=>{const response=await fetch(path,{credentials:'same-origin'});if(!response.ok)throw new Error('게임 자료를 불러오지 못했습니다. 다시 로그인해 주세요.');return response.json();};
  const boot=async()=>{
    const start=document.getElementById('start');start.disabled=true;
    const session=await IronAPI.session();if(!session.user){location.replace('/');return;}
    const [map,forms,catalog]=await Promise.all([IronAPI.get('/api/maps'),json('/assets/characters/base-forms.json'),json('/assets/characters/catalog.json')]);
    window.BattlefieldData=map;window.FormAssets=forms;window.CharacterCatalog=catalog;
    window.InitialGameFrame=await IronAPI.post('/api/game/connect',{});
    for(const name of ['world-renderer.js','art.js','sound.js','ui.js','client.js'])await script('/assets/game/'+name);
    GameUI.initialize();start.disabled=false;
  };
  boot().catch(error=>{
    const box=document.createElement('div');box.className='bootError';box.setAttribute('role','alert');
    const title=document.createElement('h2');title.textContent='게임에 연결하지 못했습니다.';
    const text=document.createElement('p');text.textContent=error.message;
    const link=document.createElement('a');link.href='/';link.textContent='로그인 화면으로 돌아가기';
    box.append(title,text,link);document.body.prepend(box);
  });
})();

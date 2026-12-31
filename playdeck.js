(()=>{
 const key='eareal.edge.player',main='/eareal-play/games/index.html';
 const ticket=sessionStorage.getItem(key);
 function signIn(){location.replace(main+'#login-t27');throw Error('PLAYDECK에서 로그인해 주세요.')}
 async function call(action,fields={},keepalive=false){
  if(!ticket||ticket!==sessionStorage.getItem(key))return signIn();
  if(action==='load'){
   const {edgeFetch}=await import('/eareal-play/client.js?v=field1');
   const check=await edgeFetch('/api/me');
   if(check.status===401||check.status===403)return signIn();
   if(!check.ok)throw Error('메인 계정에 연결할 수 없습니다.');
   const me=await check.json();
   if(!me.id||me.mustChange)return signIn();
  }
  const response=await fetch('https://qmrllyxywogwwoenxajb.supabase.co/rest/v1/rpc/playdeck_t27_v1',{
    method:'POST',headers:{apikey:'sb_publishable_EgVso9yyYAL1l5eP9cN-yQ_Eg3Dt0_c','Content-Type':'application/json'},
    body:JSON.stringify({ticket,op:action,args:fields}),keepalive,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000)
  });
  const data=await response.json();
  if(response.status===401&&action==='load')return signIn();
  if(!response.ok)throw Object.assign(Error(data.message||'서버에 연결할 수 없습니다.'),{status:response.status});
  return data;
 }
 window.T27=call;
})();
(()=>{
 const url='https://kkaujdvqcbuhcztryhuq.supabase.co/functions/v1/t27-player';
 const key='t27.auth.1';
 async function call(action,fields={},keepalive=false){
  const token=sessionStorage.getItem(key);
  if(!token&&!['login','register'].includes(action)){
   if(action==='session')return {user:null};
   location.replace('./');throw Error('로그인해 주세요.');
  }
  const headers={'Content-Type':'application/json'};
  if(token)headers['x-t27-session']=token;
  const res=await fetch(url,{method:'POST',body:JSON.stringify({...fields,action}),headers,keepalive,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000)});
  const data=await res.json();
  if(res.status===401&&token){
   sessionStorage.removeItem(key);
   if(action==='session')return {user:null};
   location.replace('./');
  }
  if(!res.ok){const error=Error(data.message||'서버에 연결할 수 없습니다.');error.status=res.status;throw error}
  if(action==='login')sessionStorage.setItem(key,data.token);
  if(action==='logout')sessionStorage.removeItem(key);
  return data;
 }
 window.T27=call;
 window.IronAPI={session:()=>call('session'),post:(p,data)=>call(p.split('/').pop(),data)};
})();

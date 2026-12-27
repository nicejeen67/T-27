import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash,randomUUID} from 'node:crypto';

const tables=['users','user_progress','characters','wallet_ledger','audit_log'];
const digest=data=>createHash('sha256').update(data).digest('hex');

export async function connectCloud(sql,key,request=fetch){
  if (!key) return null;
  const url='https://kkaujdvqcbuhcztryhuq.supabase.co/rest/v1/t27_save';
  async function api(method,query,body){
    const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
    if(key.startsWith('eyJ')) headers.Authorization='Bearer '+key;
    const response=await request(url+query,{method,headers,body:JSON.stringify(body),
      redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('T-27 Supabase HTTP '+response.status);
    return response.json();
  }
  sql.exec('CREATE TABLE IF NOT EXISTS cloud_state(slot INTEGER PRIMARY KEY, revision TEXT, digest TEXT)');
  const remember=sql.prepare('INSERT OR REPLACE INTO cloud_state VALUES(1,?,?)');
  const local=sql.prepare('SELECT * FROM cloud_state WHERE slot=1').get();
  const [remote]=await api('GET','?slot=eq.1');
  let revision=remote?.revision, last=local?.digest;
  function snapshot(){
    sql.exec('BEGIN');
    try{
      return JSON.stringify(Object.fromEntries(tables.map(t=>[t,sql.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()])));
    }finally{sql.exec('COMMIT')}
  }
  if(local?.revision!==revision){
    if(!remote || tables.some(t=>sql.prepare('SELECT 1 FROM '+t+' LIMIT 1').get()))
      throw Error('T-27 저장본 충돌. 로컬 DB와 원격 데이터를 보존하고 중단합니다.');
    const rows=JSON.parse(gunzipSync(Buffer.from(remote.payload,'base64'),{maxOutputLength:128*1024*1024}));
    sql.exec('BEGIN IMMEDIATE; PRAGMA defer_foreign_keys=ON');
    try{
      for(const t of tables){
        const cols=sql.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name);
        const insert=sql.prepare('INSERT INTO '+t+' VALUES('+cols.map(()=>'?').join(',')+')');
        for(const row of rows[t])insert.run(...cols.map(c=>row[c]));
      }
      last=digest(JSON.stringify(rows));
      remember.run(revision,last);
      sql.exec('COMMIT');
    }catch(e){sql.exec('ROLLBACK');throw e}
  }
  async function sync(){
    const data=snapshot(),hash=digest(data);
    if(last===hash)return;
    if(Buffer.byteLength(data)>128*1024*1024)throw Error('T-27 backup size limit');
    const next=randomUUID();
    const result=await api(revision?'PATCH':'POST','?select=revision'+(revision?'&slot=eq.1&revision=eq.'+revision:''),
      {slot:1,revision:next,payload:gzipSync(data).toString('base64'),saved_at:new Date().toISOString()});
    if(result[0]?.revision!==next)throw Error('T-27 cloud revision conflict');
    remember.run(next,hash);
    last=hash;revision=next;
  }
  await sync();
  let pending;
  const timer=setInterval(()=>{
    if(!pending)pending=sync().catch(e=>console.error('T-27 backup failed',e.message)).finally(()=>pending=null);
  },15000);
  timer.unref();
  return async()=>{clearInterval(timer);await pending;await sync()};
}

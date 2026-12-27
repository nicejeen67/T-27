import path from 'node:path';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createDatabase} from './database.mjs';
import {createHttpServer,validateConfig} from './http-server.mjs';
import {createMapRepository} from './maps.mjs';
import {createGameRuntime} from './game-runtime.mjs';

if(Number(process.versions.node.split('.')[0])<24)throw new Error('Node.js 24 이상이 필요합니다.');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dbPath=path.resolve(root,process.env.IRON_DB_PATH||'data/private/iron-squad.sqlite');
const publicDir=path.join(root,'public'),relative=path.relative(publicDir,dbPath);
if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))throw new Error('DB를 public 폴더 안에 저장할 수 없습니다.');
const config=validateConfig({host:process.env.IRON_HOST||'127.0.0.1',port:Number(process.env.IRON_PORT||3000),
  publicOrigin:process.env.IRON_PUBLIC_ORIGIN||undefined,secureCookies:process.env.IRON_COOKIE_SECURE==='true',allowRemote:process.env.IRON_ALLOW_REMOTE==='true'});
const autoOpen=process.platform==='win32'&&process.argv.includes('--open-browser');
function openBrowser(){
  const url=new URL(config.publicOrigin);
  if(!['http:','https:'].includes(url.protocol))return;
  const browser=spawn('explorer.exe',[url.href],{windowsHide:true,stdio:'ignore'});
  browser.on('error',()=>console.error('브라우저에서 직접 열어 주세요:',url.href));
  browser.unref();
}
if(autoOpen&&['127.0.0.1','[::1]','localhost'].includes(new URL(config.publicOrigin).hostname)){
  const page=await fetch(config.publicOrigin+'/index.html',{redirect:'error',signal:AbortSignal.timeout(2000)})
    .then(response=>response.ok?response.text():'').catch(()=>'');
  if(page.includes('<title>T-27 · 로그인</title>')){
    console.log('이미 실행 중인 서버를 엽니다:',config.publicOrigin);
    openBrowser();
    process.exit(0);
  }
}
fs.mkdirSync(path.dirname(dbPath),{recursive:true});
const db=createDatabase({filePath:dbPath}),maps=createMapRepository(path.join(root,'mpa'));
const flushCloud=await db.connectCloud(process.env.T27_SUPABASE_KEY);
const runtime=createGameRuntime({db,maps});
const server=await createHttpServer({db,runtime,publicDir,mapProvider:userId=>runtime.mapsFor(userId),config});
let stopping=false;
const stop=async()=>{
  if(stopping)return;stopping=true;
  server.close();
  try{runtime.shutdown();await flushCloud?.();db.close();}catch(error){console.error('종료 저장 오류:',error.message);process.exitCode=1;}
  server.closeIdleConnections();
  setTimeout(()=>process.exit(process.exitCode||0),1200).unref();
};
process.on('SIGINT',stop);process.on('SIGTERM',stop);
server.on('error',error=>{console.error('서버 실행 오류:',error.code==='EADDRINUSE'?'다른 프로그램이 같은 포트를 사용 중입니다.':error.message);stop();process.exitCode=1;});
server.listen(config.port,config.host,()=>{
  console.log('T-27 서버가 실행되었습니다.');
  console.log('브라우저에서 열기: '+config.publicOrigin);
  console.log('관리자 생성: node scripts/create-admin.mjs');
  console.log('종료: Ctrl+C (회원 진행 상태를 저장합니다.)');
  if(autoOpen)openBrowser();
});

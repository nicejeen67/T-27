import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createMapRepository } from '../server/maps.mjs';
import { createEngine } from '../algorithms/engine.mjs';
import { createGameRuntime } from '../server/game-runtime.mjs';
import { createDatabase } from '../server/database.mjs';

const maps=createMapRepository(fileURLToPath(new URL('../mpa',import.meta.url)));
function game(id='stage-01'){
  // Stage 02 is unpublished. Reuse the playable fields to test squad transfer.
  const map=maps.load('stage-01');
  return createEngine({maps:map.fields,campaign:{...map.campaign,id}});
}
const active=g=>g.snapshot().tanks.filter(t=>t.alive).map(t=>t.index);
test('정비 대상만 수리·치료하고 전장 조종 기체를 유지한다',()=>{
  const g=game();
  shop(g,18000);
  g.dispatch({type:'buy',service:'tank-2'});
  const saved=g.checkpoint();
  Object.assign(saved.tanks[2],{hp:50,hitsTaken:2});
  g.restore(saved);
  assert.throws(()=>g.dispatch({type:'shopSelect',index:1}));
  g.dispatch({type:'shopSelect',index:2});
  assert.equal(g.snapshot().shop.unitIndex,2);
  assert.throws(()=>g.dispatch({type:'buy',service:'repair',unitIndex:0}));
  g.dispatch({type:'buy',service:'repair',unitIndex:2});
  assert.equal(g.snapshot().tanks[2].hitsTaken,0);
  g.restore(g.checkpoint());
  g.dispatch({type:'buy',service:'treatment',unitIndex:2});
  assert.equal(g.snapshot().money,0);
  assert.equal(g.snapshot().tanks[2].hp,g.snapshot().tanks[2].maxHp);
  g.dispatch({type:'leaveShop'});
  assert.equal(g.snapshot().selected,0);
});

test('전멸 시 두 번만 증원하고 3차 소탕과 시설 파괴가 끝나야 출구가 열린다',()=>{
  const g=game();
  g.dispatch({type:'start'});
  const budget=g.snapshot().enemyBudget;
  let previous=[];
  for(let wave=1;wave<=3;wave++){
    const cp=g.checkpoint();
    assert.equal(cp.state.wave,wave);
    assert.equal(g.snapshot().remaining,budget);
    assert.equal(g.snapshot().exitOpen,false);
    const positions=cp.enemies.filter(e=>e.type!=='mine').map(e=>[e.x,e.y]);
    assert.notDeepEqual(positions,previous);
    previous=positions;
    for(const e of cp.enemies)if(e.type!=='mine')e.hp=0;
    cp.sites.forEach(s=>s.hp=0);
    g.restore(cp);
    g.dispatch({type:'resume'});
    g.advance(.04);
  }
  assert.equal(g.snapshot().exitOpen,true);
  assert.equal(g.snapshot().remaining,0);
  assert.equal(g.snapshot().wave,3);
  assert.ok(g.scene().enemies.some(e=>e.type==='mine'));
});

test('테스트 계정만 12개 전장을 자유롭게 이동하고 접속 후 위치를 유지한다',()=>{
  const db=createDatabase({filePath:':memory:'});
  const runtime=createGameRuntime({db,maps,autoTick:false});
  try{
    const member=username=>db.createUser({username,displayName:username,passwordHash:'test-only',status:'approved'}).id;
    const tester=member('sin1717'),normal=member('other-user');
    assert.equal(runtime.connectUser(tester).snapshot.canTestFields,true);
    assert.ok(!runtime.connectUser(normal).snapshot.canTestFields);
    const jump=index=>({type:'testField',index});
    assert.throws(()=>runtime.dispatch(normal,jump(5)),{status:403});
    assert.throws(()=>runtime.dispatch(tester,jump(12)));
    assert.throws(()=>runtime.dispatch(tester,{...jump(3),money:5}));
    for(const i of [11,0,1,2,3,4,5,6,7,8,9,10]){
      const s=runtime.dispatch(tester,jump(i)).snapshot;
      assert.equal(s.stage,i);
      assert.equal(s.wave,1);
      assert.equal(s.status,'playing');
    }
    assert.equal(db.loadProgress(tester).checkpoint.state.stage,10);
    assert.equal(db.loadProgress(normal).checkpoint.state.stage,0);
  }finally{runtime.shutdown();db.close();}
});
test('주변 코인은 조종 기체 기준 반경 안에서 한 번만 합산한다',()=>{
  const g=game(),cp=g.checkpoint();
  const {x,y}=cp.tanks[0];
  cp.state.status='paused';
  cp.repairCoins=[{x:x+80,y,value:1000},{x:x+150,y:y+200,value:5000},{x:x+251,y,value:10000}];
  g.restore(cp);
  const collect=()=>g.dispatch({type:'collectCoins'});
  collect();
  assert.equal(g.snapshot().money,0);
  g.dispatch({type:'resume'});
  assert.throws(()=>g.dispatch({type:'collectCoins',radius:9999}));
  collect();
  assert.equal(g.snapshot().money,6000);
  assert.deepEqual(g.scene().repairCoins,[cp.repairCoins[2]]);
  collect();
  assert.equal(g.snapshot().money,6000);
});
function shop(g,money){
  const cp=g.checkpoint();
  cp.state.status='shopping';
  cp.activeShopId=maps.load('stage-01').fields[0].shops[0].id;
  cp.state.money=money;
  g.restore(cp);
}

test('한 대로 출격하고 미구매 기체로 교대할 수 없다',()=>{
  const g=game();
  assert.deepEqual(active(g),[0]);
  g.dispatch({type:'select',index:2});
  assert.deepEqual(active(g),[2]);
  g.dispatch({type:'start'});
  g.dispatch({type:'select',index:1});
  g.dispatch({type:'buy',service:'tank-1'});
  assert.equal(g.snapshot().selected,2);
  const before=g.scene().tanks.map(t=>t.x);
  g.dispatch({type:'input',key:'right',pressed:true});
  g.advance(.1);
  assert.deepEqual(g.scene().tanks.filter(t=>t.x!==before[t.index]).map(t=>t.index),[2]);
});

test('전차 구매 시 잔액, 중복, 편성 한도를 확인하고 저장 및 스테이지 이동 후에도 유지한다',()=>{
  const g=game();
  const buy=i=>g.dispatch({type:'buy',service:'tank-'+i});
  shop(g,9999);
  buy(1);
  assert.equal(g.snapshot().money,9999);
  assert.deepEqual(active(g),[0]);
  shop(g,30000);
  buy(0);buy(1);buy(1);buy(3);buy(2);
  assert.equal(g.snapshot().money,10000);
  assert.deepEqual(active(g),[0,1,3]);
  g.dispatch({type:'leaveShop'});
  g.dispatch({type:'select',index:3});
  assert.equal(g.snapshot().selected,3);
  const saved=g.checkpoint(),restored=game(),next=game('stage-02');
  restored.restore(saved);
  next.carrySquad(saved);
  for(const engine of [restored,next]){
    assert.deepEqual(active(engine),[0,1,3]);
    assert.equal(engine.snapshot().money,10000);
    assert.equal(engine.snapshot().selected,3);
    assert.equal(engine.scene().tanks[2].destroyedStage,null);
  }
});

test('이전 네 대 저장본은 주 기체만 출격하고 성장과 보유금을 보존한다',()=>{
  const g=game(),cp=g.checkpoint();
  for(const t of cp.tanks){delete t.owned;t.hp=t.maxHp;}
  cp.selected=1;cp.state.status='playing';cp.state.money=14000;cp.tanks[1].xp=75;
  g.restore(cp);
  assert.deepEqual(active(g),[0]);
  assert.equal(g.snapshot().selected,0);
  assert.equal(g.snapshot().money,14000);
  assert.equal(g.snapshot().tanks[1].xp,75);
});

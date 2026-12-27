import {performance} from 'node:perf_hooks';
import {createEngine} from '../algorithms/engine.mjs';

/** One authoritative simulation per account. Client clocks and progress are never accepted. */
export function createGameRuntime({db,maps,autoTick=true}){
  const games=new Map();
  let lastTick=performance.now(),closed=false;
  const fault=(code,message,status=409)=>Object.assign(new Error(message),{code,status});
  function makeGame(userId,campaignId,previous=null){
    const map=maps.load(campaignId);
    const game={userId,campaignId,engine:null,events:[],eventId:0,sequence:0,revision:previous?.revision||0,
      updatedAt:previous?.updatedAt||null,completedStages:previous?.summary.completedStages||[],lastSeen:performance.now(),lastSaved:performance.now(),
      active:true,dirty:false,reasons:new Set(),error:null};
    game.canTestFields=db.getUserById(userId)?.username.toLowerCase()==='sin1717';
    game.engine=createEngine({maps:map.fields,campaign:map.campaign,onEvent(type,data){
      game.events.push({id:++game.eventId,type,data});if(game.events.length>80)game.events.shift();
      if(['pickup','purchase','upgrade','stage','wave','clear','won','lost'].includes(type)){
        game.dirty=true;game.reasons.add(type==='purchase'?'service:'+data.service:type);
      }
    }});
    if(previous)game.engine.restore(previous.checkpoint);
    return game;
  }
  function summary(game){
    const current=game.engine.summary();
    current.completedStages=[...new Set([...game.completedStages,...current.completedStages])];
    return current;
  }
  function saveGame(game,reason='autosave'){
    if(game.error)throw game.error;
    const current=summary(game),checkpoint=game.engine.checkpoint();
    const saved=db.saveProgress(game.userId,{checkpoint,summary:current,expectedRevision:game.revision,reason});
    game.revision=saved.revision;game.updatedAt=saved.updatedAt;game.lastSaved=performance.now();
    game.dirty=false;game.reasons.clear();game.completedStages=current.completedStages;
    return {...saved,summary:current};
  }
  function requireGame(userId){
    const game=games.get(userId);
    if(!game)throw fault('GAME_NOT_CONNECTED','게임에 다시 접속해 주세요.');
    if(game.error)throw game.error;
    game.lastSeen=performance.now();game.active=true;
    return game;
  }
  function frame(game){
    const snapshot=game.engine.snapshot();
    if(game.canTestFields)snapshot.canTestFields=true;
    snapshot.campaign={...maps.info(game.campaignId),completed:snapshot.status==='won'};
    return {sequence:++game.sequence,serverTime:Date.now(),snapshot,scene:game.engine.scene(),events:game.events,
      save:{revision:game.revision,updatedAt:game.updatedAt}};
  }
  function connectUser(userId){
    if(closed)throw fault('SERVER_STOPPING','서버가 종료 중입니다.',503);
    let game=games.get(userId);
    if(!game){
      const previous=db.loadProgress(userId);
      game=makeGame(userId,previous?.summary.campaignId||maps.initialStageId,previous);games.set(userId,game);
      if(!previous)saveGame(game,'first_connection');
    }
    game.lastSeen=performance.now();game.active=true;
    return frame(game);
  }
  function dispatch(userId,action){
    const game=requireGame(userId);
    if(action?.type==='testField'){
      if(!game.canTestFields)throw fault('FORBIDDEN','테스트 전용 기능입니다.',403);
      if(Object.keys(action).length!==2||!Number.isInteger(action.index))throw fault('INVALID_ACTION','전장 번호를 확인하세요.',400);
      game.engine.testField(action.index);
      saveGame(game,'test_field');
      return frame(game);
    }
    if(action?.type==='nextStage'){
      if(Object.keys(action).length!==1)throw fault('INVALID_ACTION','스테이지 정보는 서버에서 결정합니다.',400);
      if(game.engine.snapshot().status!=='won')throw fault('STAGE_INCOMPLETE','현재 스테이지를 먼저 완료해 주세요.');
      const next=maps.info(game.campaignId)?.nextStageId;
      if(!next||maps.info(next)?.status!=='ready')throw fault('STAGE_NOT_READY','다음 스테이지는 준비 중입니다.');
      const previous=game.engine.checkpoint();
      const replacement=makeGame(userId,next);replacement.revision=game.revision;replacement.updatedAt=game.updatedAt;
      replacement.completedStages=summary(game).completedStages;replacement.engine.carrySquad(previous);
      games.set(userId,replacement);saveGame(replacement,'next_stage');return frame(replacement);
    }
    game.engine.dispatch(action);
    if(game.dirty)saveGame(game,[...game.reasons].join(',').slice(0,100));
    else if(['pause','buy','leaveShop','leaveRestRoom'].includes(action.type))saveGame(game,action.type);
    return frame(game);
  }
  function tick(){
    const now=performance.now(),dt=Math.min(.1,Math.max(0,(now-lastTick)/1000));lastTick=now;
    for(const game of games.values()){
      if(game.error)continue;
      try{
        if(game.active&&now-game.lastSeen>2500){game.engine.suspend();game.active=false;saveGame(game,'connection_lost');}
        if(!game.active){if(now-game.lastSeen>60_000)games.delete(game.userId);continue;}
        game.engine.advance(dt);
        if(game.dirty)saveGame(game,[...game.reasons].join(',').slice(0,100));
        else if(now-game.lastSaved>=5000)saveGame(game,'autosave');
      }catch(error){
        game.engine.suspend();game.error=fault('GAME_RUNTIME_ERROR','전투 또는 저장 처리 중 오류가 발생해 일시정지했습니다. 서버 관리자에게 문의해 주세요.',503);
        console.error('Game runtime paused after an error:',error?.message||error);
      }
    }
  }
  const timer=autoTick?setInterval(tick,1000/30):null;
  timer?.unref();
  return Object.freeze({
    connectUser,getFrame:userId=>frame(requireGame(userId)),dispatch,
    save(userId){return saveGame(requireGame(userId),'manual_save');},
    disconnectUser(userId){const game=games.get(userId);if(game){game.engine.suspend();game.active=false;game.lastSeen=performance.now();return saveGame(game,'disconnect');}return null;},
    adminDetail(userId){const game=games.get(userId);if(game&&!game.error)saveGame(game,'admin_read');return db.loadProgress(userId);},
    mapsFor(userId){const game=games.get(userId);const record=game?null:db.loadProgress(userId);return maps.payload(game?.campaignId||record?.summary.campaignId||maps.initialStageId);},
    shutdown(){closed=true;if(timer)clearInterval(timer);for(const game of games.values()){game.engine.suspend();if(!game.error)saveGame(game,'server_shutdown');}games.clear();},
    tick
  });
}

const readFile=async f=>{const r=await fetch('./mpa/'+f);if(!r.ok)throw Error(f);return r.json()};
export async function createMapRepository(){
 const files={'catalog.json':await readFile('catalog.json')};
 await Promise.all(files['catalog.json'].stages.map(async s=>{
 const m=files[s.manifest]=await readFile(s.manifest);
 if(m.status==='ready')await Promise.all(m.fields.map(async field=>{const f=m.id+'/'+field.file;files[f]=await readFile(f)}));
 }));
 const read=f=>files[f];
  const catalog=read('catalog.json');
  if(catalog.schemaVersion!==1||!Array.isArray(catalog.stages))throw new Error('스테이지 목록 형식이 올바르지 않습니다.');
  const records=new Map(),loaded=new Map();
  for(const record of catalog.stages){
    if(!/^stage-\d{2,4}$/.test(record.id)||record.manifest!==record.id+'/manifest.json'||records.has(record.id))throw new Error('스테이지 경로가 올바르지 않습니다.');
    const manifest=read(record.manifest);
    if(manifest.id!==record.id||!['ready','planned'].includes(manifest.status))throw new Error('스테이지 정보가 일치하지 않습니다.');
    records.set(record.id,manifest);
  }
  const info=id=>{
    const stage=records.get(id);if(!stage)return null;
    return {id:stage.id,number:stage.number,name:stage.name,status:stage.status,description:stage.description,
      nextStageId:stage.nextStageId,nextAvailable:records.get(stage.nextStageId)?.status==='ready',fieldCount:stage.fields.length,
      plannedEnvironment:stage.plannedEnvironment||[]};
  };
  const load=id=>{
    const manifest=records.get(id);
    if(manifest?.status!=='ready')throw Object.assign(new Error('아직 준비 중인 스테이지입니다.'),{status:409,code:'STAGE_NOT_READY'});
    if(!loaded.has(id)){
      if(!manifest.fields.length||manifest.fields.length>12)throw new Error('스테이지에는 1~12개의 전장이 필요합니다.');
      const fields=manifest.fields.map((entry,index)=>{
        if(!/^field-\d{2}\.json$/.test(entry.file))throw new Error('전장 파일 경로가 올바르지 않습니다.');
        const field=read(id+'/'+entry.file);
        if(field.id!==index||field.width!==4096||field.height!==2250||!field.palette||!Array.isArray(field.decor)||!Array.isArray(field.shops)||!Array.isArray(field.restRooms))throw new Error('전장 데이터 형식이 올바르지 않습니다: '+entry.file);
        return field;
      });
      loaded.set(id,{campaign:info(id),fields});
    }
    return loaded.get(id);
  };
  const payload=(id=catalog.initialStageId)=>({...load(id),catalog:[...records.keys()].map(info)});
  load(catalog.initialStageId);
  return Object.freeze({initialStageId:catalog.initialStageId,info,load,payload});
}

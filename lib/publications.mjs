const kinds=['news','documents','contacts'];
export const publicationRights=['news.write','news.publish','news.delete','documents.write','documents.publish','documents.delete','contacts.write','contacts.publish','contacts.delete'];
export function defaultPublicationRights(rank){return rank===12?publicationRights:rank===11?publicationRights.filter(x=>!x.endsWith('.delete')):rank===10?['news.write']:[];}
const clean=(v,n)=>String(v??'').trim().slice(0,n);
export function publicationPayload(kind,b){
 if(!kinds.includes(kind)||!b||typeof b!=='object')throw Error('Некоректний розділ');
 const title=clean(b.title,180);if(!title)throw Error('Вкажіть назву');
 if(kind==='documents'){
  if(b.secret!=='Публічно'||b.archived)throw Error('Доступні лише відкриті документи');
  return {title,secret:'Публічно',number:clean(b.number,40),kind:clean(b.kind,80),body:clean(b.body,18000),date:clean(b.date,40),signer:clean(b.signer,100),signerPosition:clean(b.signerPosition,100),signature:clean(b.signature,140),signatureStyle:clean(b.signatureStyle,30)};
 }
 if(kind==='contacts'){
  const href=clean(b.href,1000);if(href&&!/^https:\/\/[^\s]+$|^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$|^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(href))throw Error('Некоректне посилання');
  return {title,subtitle:clean(b.subtitle,160),href};
 }
 const image=clean(b.image,180000);if(image&&!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)&&!/^https:\/\/[^\s]+$/.test(image))throw Error('Некоректне фото');
 return {title,body:clean(b.body,18000),image,date:clean(b.date,40)};
}
export async function publicationHandler({path,req,res,db,find,reply,requireUser,body,fail,audit}){
 const publicRead=path==='/api/publications'&&req.method==='GET';
 if(publicRead){const rows=await db('fib_publications',{kind:'in.(news,documents,contacts)',published:'eq.true',select:'kind,id,payload,updated_at',order:'updated_at.desc',limit:500});return reply(res,200,{items:rows.filter(x=>x.kind!=='documents'||x.payload?.secret==='Публічно')});}
 if(path!=='/api/staff/publications'&&path!=='/api/staff/publications/permissions')return false;
 const p=await requireUser(req,res);const setting=await find('fib_publications',{kind:'eq.permissions',id:'eq.roles'});const roles=setting?.payload||{};const rights=rank=>rank===12?publicationRights:Array.isArray(roles[String(rank)])?roles[String(rank)].filter(x=>publicationRights.includes(x)):defaultPublicationRights(rank);
 if(path.endsWith('/permissions')){if(p.rank!==12)fail(403,'Доступ обмежено');if(req.method==='GET')return reply(res,200,{roles:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,rights(i+1)]))});if(req.method!=='POST')fail(405,'Дія недоступна');const b=await body(req),rank=Number(b.rank);if(!Number.isInteger(rank)||rank<1||rank>=12||!Array.isArray(b.rights)||b.rights.some(x=>!publicationRights.includes(x)))fail(400,'Некоректні дозволи');await db('fib_publications',{on_conflict:'kind,id'},{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',data:{kind:'permissions',id:'roles',payload:{...roles,[rank]:[...new Set(b.rights)]},published:false,updated_at:new Date().toISOString()}});await audit(p,'Оновлено дозволи публікацій',String(rank));return reply(res,200,{ok:true});}
 const access=rights(p.rank);if(!access.length)fail(403,'Доступ обмежено');
 if(req.method==='GET'){const rows=await db('fib_publications',{kind:'in.(news,documents,contacts)',order:'updated_at.desc',limit:500});return reply(res,200,{items:rows.filter(x=>access.some(a=>a.startsWith(x.kind+'.'))).map(x=>({kind:x.kind,id:x.id,payload:x.payload,published:x.published,updated_at:x.updated_at})),rights:access});}
 if(req.method!=='POST')fail(405,'Дія недоступна');const b=await body(req),kind=b.kind,id=String(b.id||'');if(!kinds.includes(kind)||!/^[a-zA-Z0-9_-]{1,90}$/.test(id))fail(400,'Некоректний запис');const filter={kind:'eq.'+kind,id:'eq.'+id};const old=await find('fib_publications',filter);
 if(b.action==='delete'){if(!access.includes(kind+'.delete'))fail(403,'Доступ обмежено');await db('fib_publications',filter,{method:'DELETE',prefer:'return=minimal'});}
 else if(b.action==='publish'||b.action==='unpublish'){if(!access.includes(kind+'.publish'))fail(403,'Доступ обмежено');if(!old)fail(404,'Запис не знайдено');await db('fib_publications',filter,{method:'PATCH',data:{published:b.action==='publish',updated_at:new Date().toISOString()}});}
 else if(b.action==='save'){if(!access.includes(kind+'.write'))fail(403,'Доступ обмежено');if(old?.published&&!access.includes(kind+'.publish'))fail(403,'Для зміни опублікованого запису потрібен дозвіл публікації');let payload;try{payload=publicationPayload(kind,b.payload)}catch(e){fail(400,e.message)}await db('fib_publications',{on_conflict:'kind,id'},{method:'POST',prefer:'resolution=merge-duplicates,return=minimal',data:{kind,id,payload,published:false,updated_at:new Date().toISOString()}});}
 else fail(400,'Невідома дія');await audit(p,'Публічний сайт: '+b.action,kind+':'+id);return reply(res,200,{ok:true});
}

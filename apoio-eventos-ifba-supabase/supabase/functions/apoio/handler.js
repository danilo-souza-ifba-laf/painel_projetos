import {apply,inPeriod,check} from './core.js';
import {documentHtml} from './documents.js';
import {synchronize} from './google.js';

const collections=['applications','periods','funds','movements','documents'];
const allowed=new Set(['state','doc','sync','bank','review','rectify','period','fund','transfer','publish','homologate','pay']);
async function rpc(env,name,body){
 const key=JSON.parse(env.SUPABASE_SECRET_KEYS||'{}').default||env.SUPABASE_SERVICE_ROLE_KEY;
 const headers={apikey:key,'Content-Type':'application/json'};
 if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 const response=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/'+name,{
  method:'POST',headers,body:JSON.stringify(body)
 });
 if(!response.ok){
  const detail=await response.json().catch(()=>({}));
  if(detail.code==='40001')throw Error('Os dados mudaram. Atualize o painel antes de salvar.');
  throw Error('Falha ao acessar o banco. Confira a migração SQL e a configuração da função.');
 }
 return response.json();
}
export async function handle(req,env){
 const origin=req.headers.get('Origin');
 const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const respond=(value,status=200)=>Response.json(value,{status,headers});
 if(origin){
  if(!(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).includes(origin))return respond({error:'Origem não autorizada.'},403);
  headers['Access-Control-Allow-Origin']=origin;
 }
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond({error:'Método inválido.'},405);
 const authorization=req.headers.get('Authorization');
 if(!authorization?.startsWith('Bearer '))return respond({error:'Entre para acessar.'},401);
 try{
  const identity=await fetch(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:JSON.parse(env.SUPABASE_PUBLISHABLE_KEYS||'{}').default||env.SUPABASE_ANON_KEY,Authorization:authorization}});
  if(!identity.ok)return respond({error:'Sessão expirada. Entre novamente.'},401);
  const user=await identity.json(),unit=user.app_metadata?.apoio_eventos_unidade;
  if(!['proen','prpgi','proex'].includes(unit))return respond({error:'Conta sem acesso a este edital.'},403);
  const {op,...b}=await req.json();
  check(allowed.has(op),'Operação inválida.');
  const {records,version}=await rpc(env,'apoio_ler',{});
  const s=Object.fromEntries(collections.map(k=>[k,[]]));s.config={};
  const before=new Map();
  for(const {kind,data} of records){
   if(kind==='config')s.config=data;else s[kind].push(data);
   before.set(kind+'/'+(kind==='config'?'main':data.id),JSON.stringify(data));
  }
  s.applications.sort((a,b)=>a.date.localeCompare(b.date));s.movements.sort((a,b)=>b.date.localeCompare(a.date));s.periods.sort((a,b)=>b.end.localeCompare(a.end));
  if(op==='doc'){
   const preview=String(b.id).startsWith('preview-');
   const doc=preview?null:s.documents.find(d=>d.id===b.id);
   const p=s.periods.find(p=>p.id===(preview?b.id.slice(8):doc?.periodId));check(p,'Documento indisponível.');
   const rows=s.applications.filter(a=>inPeriod(a,p));
   if(preview)check(p.status==='analise'&&rows.length&&rows.every(a=>a.decision),'Conclua as análises do período.');
   return respond({html:documentHtml(doc||{title:'Resultado preliminar',kind:'result',rows},p)});
  }
  if(op==='state'){const {documents,config,...rest}=s;return respond({...rest,...config,user:unit,version})}
  if(!(op==='sync'&&b.preview))check(version===b.version,'Os dados mudaram. Atualize o painel antes de salvar.');
  let result={ok:true};
  if(op==='sync'){result=await synchronize(s,b,env);if(b.preview)return respond(result)}else apply(s,op,b,unit);
  const changes=[];
  for(const kind of [...collections,'config']){
   for(const data of kind==='config'?[s.config]:s[kind]){
    const id=kind==='config'?'main':data.id;
    if(JSON.stringify(data)!==before.get(kind+'/'+id))changes.push({kind,id,data});
   }
  }
  await rpc(env,'apoio_gravar',{esperada:version,alteracoes:changes});
  return respond(result);
 }catch(e){return respond({error:e.message},400)}
}

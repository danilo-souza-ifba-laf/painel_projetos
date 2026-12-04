import assert from 'node:assert/strict';
import { handle } from '../supabase/functions/apoio/handler.js';
const records=new Map();
let version=0;
const env={SUPABASE_URL:'https://teste.example',SUPABASE_ANON_KEY:'teste',SUPABASE_SERVICE_ROLE_KEY:'teste',ALLOWED_ORIGINS:'https://painel.example'};
globalThis.fetch=async(url,opts)=>{
 if(url.includes('sheets.googleapis.com'))return Response.json({values:sheet});
 if(url.endsWith('/auth/v1/user'))return Response.json({app_metadata:{apoio_eventos_unidade:opts.headers.Authorization==='Bearer ok'?'proen':null}});
 if(url.endsWith('/apoio_ler'))return Response.json({records:[...records.values()],version});
 assert.ok(url.endsWith('/apoio_gravar'));
 const b=JSON.parse(opts.body);
 if(b.esperada!==version)return Response.json({code:'40001'},{status:409});
 for(const r of b.alteracoes)records.set(r.kind+'/'+r.id,r);
 return Response.json(++version);
};
async function call(route,body={},code=200,token='ok'){
 const doc=route.startsWith('doc?');
 const r=await handle(new Request('https://teste.example/functions/v1/apoio',{method:'POST',headers:{Authorization:token?'Bearer '+token:'',Origin:'https://painel.example'},body:JSON.stringify({version,op:doc?'doc':route,...(doc?{id:route.slice(7)}:{}),...body})}),env);
 const data=await r.json();assert.equal(r.status,code,JSON.stringify(data));return doc?data.html:data;
}
await call('state',{},401,'');await call('state',{},403,'outsider');
await call('fund',{version:-1},400);
const sheet=[['carimbo','linha','nome','evento','cpf','banco','agencia','conta','tipo'],['02/09/2026 13:05:00','Linha 1','Estudante teste','Evento teste','01234567890','Banco teste','0001','00001','Corrente'],['30/09/2026 23:59:59','1','Outro estudante','Outro evento']];

const sync={accessToken:'test',range:'Teste!A:I',mapping:{date:'carimbo',line:'linha',name:'nome',event:'evento',cpf:'cpf',bank:'banco',agency:'agencia',account:'conta',accountType:'tipo'}};
assert.equal((await call('sync',{...sync,preview:true})).headers.length,9);
assert.equal((await call('sync',sync)).imported,2);assert.equal((await call('sync',sync)).imported,0);
const ne='2026NE000001',ne2='2026NE000002';
await call('fund',{line:1,ne,kind:'inicial',amount:100});await call('fund',{line:1,ne,kind:'inicial',amount:120},400);
await call('fund',{line:1,ne:ne2,kind:'aporte',amount:100});await call('transfer',{fromLine:1,toLine:2,ne:ne2,amount:10});
await call('period',{line:1,start:'2026-09-01',end:'2026-09-30'});
const s=await call('state');const p=s.periods[0].id,[a,b]=s.applications;
await call('publish',{periodId:p},400);
await call('review',{id:a.id,periodId:p,decision:'deferido',amount:195},400);
await call('review',{id:a.id,periodId:p,decision:'deferido',amount:120});
await call('review',{id:b.id,periodId:p,decision:'indeferido'},400);
await call('review',{id:b.id,periodId:p,decision:'indeferido',reason:'Documentação incompleta'});
const preview=await call('doc?id=preview-'+p);assert.match(preview,/Documentação incompleta/);assert.ok(!preview.includes('01234567890'));
await call('publish',{periodId:p});await call('rectify',{id:a.id,periodId:p,decision:'parcial',amount:110},400);
await call('rectify',{id:a.id,periodId:p,decision:'parcial',amount:110,justification:'Recurso analisado'});
await call('homologate',{periodId:p});const allocation={periodId:p,allocations:[{ne,amount:80},{ne:ne2,amount:30}]};
await call('pay',allocation);await call('pay',allocation,400);
const end=await call('state');assert.equal(end.periods[0].documents.length,4);assert.equal(end.funds.find(f=>f.line===1&&f.ne===ne).balance,20);
const pay=await call('doc?id='+end.periods[0].documents.at(-1).id);assert.match(pay,/01234567890/);assert.match(pay,/2026NE000002/);
console.log('OK — fluxo, documentos, permissões e bloqueio de versão em ambiente simulado.');

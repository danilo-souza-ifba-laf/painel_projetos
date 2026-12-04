import {check,str,day,inPeriod} from './core.js';
const SHEET='1y8yVxZY_HH4yczpvErUmwMGLFRM5SHqtelX2PkVIQjQ';
const encoder=new TextEncoder();
const base64url=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
async function googleToken(env,manual){
 if(manual)return str(manual);
 check(env.GOOGLE_SERVICE_ACCOUNT_JSON,'Informe um token Google com acesso de leitura à planilha ou configure a conta de serviço.');
 const service=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON),now=Math.floor(Date.now()/1000);
 const enc=o=>base64url(encoder.encode(JSON.stringify(o)));
 const uri='https://oauth2.googleapis.com/token';
 const payload=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iss:service.client_email,scope:'https://www.googleapis.com/auth/spreadsheets.readonly',aud:uri,iat:now,exp:now+3600});
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(service.private_key.replace(/-----[^-]+-----|\s+/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const assertion=payload+'.'+base64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(payload)));
 const resp=await fetch(uri,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 check(resp.ok,'O Google recusou a credencial da conta de serviço.');return (await resp.json()).access_token;
}
const normalize=s=>str(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const guesses={date:/carimbo|timestamp|data.*submiss|data.*inscri/,line:/linha.*(fomento|inscri|apoio)|^linha$/,name:/nome completo.*(estudante|discente)|^nome completo$|^nome do/,event:/nome.*evento|titulo.*evento|^evento$/,eventPeriod:/periodo.*evento/,type:/abrangencia|localidade|tipo.*evento/,mode:/individual.*equipe|modalidade.*participacao|^modalidade$/,cpf:/^cpf/,bank:/^banco|instituicao bancaria/,agency:/agencia/,account:/^numero.*conta|^conta$/,accountType:/tipo.*conta/};
function stamp(raw){
 const m=str(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d\d)(?::(\d\d))?)?$/);
 if(m)return day(m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'))+'T'+(m[4]||'0').padStart(2,'0')+':'+(m[5]||'00')+':'+(m[6]||'00');
 check(/^\d{4}-\d\d-\d\d(?:$|[T ])/ .test(str(raw)),'Formato da data de inscrição não reconhecido.');day(raw.slice(0,10));return raw.replace(' ','T');
}
export async function synchronize(s,b,env){
 const token=await googleToken(env,b.accessToken),headers={Authorization:'Bearer '+token};
 let range=str(b.range||s.config.range);
 const root='https://sheets.googleapis.com/v4/spreadsheets/'+SHEET;
 if(!range){const meta=await fetch(root+'?fields=sheets(properties(title))',{headers});check(meta.ok,'O Google recusou a leitura da planilha. Verifique as permissões e a API Sheets.');const title=(await meta.json()).sheets[0].properties.title;range="'"+title.replaceAll("'","''")+"'!A:ZZ";}
 const res=await fetch(root+'/values/'+encodeURIComponent(range),{headers});
 check(res.ok,'Falha na leitura do intervalo. Verifique a aba, o token e o compartilhamento da planilha.');
 const [first,...data]=(await res.json()).values||[];check(first?.length,'Intervalo sem cabeçalhos.');
 const seenHeaders=new Map(),cols=first.map((h,i)=>{let k=str(h)||'Coluna '+(i+1);let n=(seenHeaders.get(k)||0)+1;seenHeaders.set(k,n);return n===1?k:k+' ['+n+']'});
 const suggested=Object.fromEntries(Object.entries(guesses).map(([k,re])=>[k,cols.find(h=>re.test(normalize(h)))||'']));
 const mapping={...suggested,...s.config.mapping,...b.mapping};
 if(b.preview)return {headers:cols,mapping,range};
 for(const k of ['date','line','name','event'])check(cols.includes(mapping[k]),'Confira o mapeamento do campo '+k+'.');
 for(const h of Object.values(mapping))check(!h||cols.includes(h),'Cabeçalho ausente na planilha: '+h);
 const existing=new Map(s.applications.map(a=>[a.id,a])),seen=new Set();let imported=0,updated=0,locked=0;
 for(const [index,row] of data.entries()){
   if(!row.some(x=>str(x)))continue;
   const raw=Object.fromEntries(cols.map((c,i)=>[c,str(row[i])])),v=k=>str(raw[mapping[k]]);
   const date=stamp(v('date')),lineText=normalize(v('line')),line=Number(lineText.match(/\b0?([123])\b/)?.[1])||(/proen|tecnico.cientifica/.test(lineText)?1:/prpgi|congresso/.test(lineText)?2:/proex|esportiva/.test(lineText)?3:0);
   check(line&&v('name')&&v('event'),'Confira a linha '+(index+2)+' da planilha: identificação, evento ou linha de fomento ausentes.');
   const stable=[date,normalize(v('name')),line].join('|');
   const id=base64url(await crypto.subtle.digest('SHA-256',encoder.encode(stable)));
   check(!seen.has(id),'Há submissões com a mesma data, hora, linha e estudante na planilha. Revise a origem antes de sincronizar.');seen.add(id);
   const old=existing.get(id);
   const frozen=s.periods.some(p=>p.status!=='analise'&&inPeriod({date,line},p));
   if(frozen){if(!old)throw Error('Uma nova inscrição pertence a um período já publicado. Confira as datas e a planilha de origem.');locked++;continue}
   if(old?.decision){locked++;continue}
   const app={id,date,line,name:v('name'),event:v('event'),eventPeriod:v('eventPeriod'),type:v('type'),mode:v('mode'),raw,decision:'',amount:0,reason:'',history:[],members:[{name:v('name'),cpf:v('cpf'),bank:v('bank'),agency:v('agency'),account:v('account'),type:v('accountType'),amount:0}]};
   if(old){if(JSON.stringify(old)!==JSON.stringify(app)){Object.assign(old,app);updated++}}else{s.applications.push(app);imported++}
 }
 Object.assign(s.config,{mapping,range,lastSync:new Date().toISOString()});return {imported,updated,locked,range,mapping};
}

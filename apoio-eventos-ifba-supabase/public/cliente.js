const cfg=window.APOIO_CONFIG||{};
const sessionKey='apoio:'+String(cfg.url||'').trim().replace(/\/+$/,'');
function projectOrigin(){
 if(location.protocol==='file:')throw Error('Abra o painel pela hospedagem HTTPS ou por http://localhost:8080. A abertura direta do HTML não identifica a origem do site.');
 let url;
 try{url=new URL(String(cfg.url||'').trim())}catch{throw Error('Informe a Project URL do Supabase em config.js.')}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname.replace(/\/+$/,'')||url.hostname==='supabase.com'||url.hostname==='app.supabase.com'||url.hostname==='seu-projeto.supabase.co')
  throw Error('Use a Project URL em config.js, por exemplo https://IDENTIFICADOR.supabase.co, sem o caminho do Dashboard ou da API.');
 if(typeof cfg.publicKey!=='string'||!cfg.publicKey.trim()||cfg.publicKey.includes('SUA_CHAVE_PUBLICAVEL')||/\s/.test(cfg.publicKey.trim()))throw Error('Confira a chave publicável do projeto em config.js.');
 return url.origin;
}
async function requestService(origin,route,options,isAuth){
 try{return await fetch(origin+route,options)}
 catch{throw Error(isAuth
  ? 'O navegador não conseguiu acessar o Supabase Auth em '+origin+'. Confira a Project URL em config.js e se o projeto está ativo. Verifique também a conexão e eventuais bloqueios do navegador.'
  : 'O painel não conseguiu acessar a função apoio em '+origin+'. Confira o deploy da função e inclua '+location.origin+' em ALLOWED_ORIGINS. Uma falha de rede também pode impedir a conexão.');}
}
function saveSession(data){
 if(data)sessionStorage.setItem(sessionKey,JSON.stringify({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+1000*(data.expires_in||3600)}));
 else sessionStorage.removeItem(sessionKey);
}
async function authRequest(path,body,token){
 const headers={apikey:cfg.publicKey.trim(),'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const r=await requestService(projectOrigin(),'/auth/v1/'+path,{method:'POST',headers,body:JSON.stringify(body)},true);
 if(!r.ok){
  const detail=await r.json().catch(()=>({}));
  if(detail.error_code==='invalid_credentials')throw Error('Usuário ou senha incorretos.');
  if(r.status===429)throw Error('Há muitas tentativas de acesso. Aguarde antes de tentar novamente.');
  throw Error('Supabase Auth respondeu HTTP '+r.status+'. '+(detail.msg||detail.message||detail.error_description||'Confira a configuração da conta e do projeto.'));
 }
 return r.status===204?{}:r.json().catch(()=>({}));
}
let refreshing;
async function accessToken(){
 const session=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
 if(!session)throw Error('Entre para acessar o sistema.');
 if(session.expires_at>Date.now()+60000)return session.access_token;
 if(!refreshing)refreshing=authRequest('token?grant_type=refresh_token',{refresh_token:session.refresh_token}).then(s=>{saveSession(s);return s.access_token}).catch(e=>{saveSession(null);throw e}).finally(()=>{refreshing=null});
 return refreshing;
}
async function api(path,data={}){
 const origin=projectOrigin();
 if(path==='login'){
  const unit=String(data.login).trim().toLowerCase();
  if(!Object.hasOwn(cfg.emails,unit))throw Error('Usuário ou senha incorretos.');
  saveSession(await authRequest('token?grant_type=password',{email:cfg.emails[unit],password:data.password}));return;
 }
 if(path==='logout'){
  try{await authRequest('logout?scope=local',{},await accessToken())}finally{saveSession(null);login()}return;
 }
 let token;try{token=await accessToken()}catch(e){if(path!=='state'){D.close();login()}throw e}
 const r=await requestService(origin,'/functions/v1/apoio',{method:'POST',headers:{apikey:cfg.publicKey.trim(),Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...data,op:path,version:state.version})});
 const value=await r.json().catch(()=>({error:'Resposta inválida do Supabase.'}));
 if(r.status===401){saveSession(null);if(path!=='state'){D.close();login()}}
 if(!r.ok)throw Error('Função apoio (HTTP '+r.status+'). '+(value.error||value.message||'Confira a implantação da função.'));
 return value;
}
async function openDoc(id){
 const win=window.open('about:blank','_blank');if(!win)throw Error('Permita abrir o documento em uma nova aba.');
 win.opener=null;
 try{const doc=await api('doc',{id});const url=URL.createObjectURL(new Blob([doc.html],{type:'text/html;charset=utf-8'}));win.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),60000)}catch(e){win.close();throw e}
}

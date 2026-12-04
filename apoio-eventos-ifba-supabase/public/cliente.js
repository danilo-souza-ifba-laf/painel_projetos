const cfg=window.APOIO_CONFIG;
const sessionKey='apoio:'+cfg.url;
function saveSession(data){
 if(data)sessionStorage.setItem(sessionKey,JSON.stringify({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+1000*(data.expires_in||3600)}));
 else sessionStorage.removeItem(sessionKey);
}
async function authRequest(path,body,token){
 const headers={apikey:cfg.publicKey,'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const r=await fetch(cfg.url+'/auth/v1/'+path,{method:'POST',headers,body:JSON.stringify(body)});
 if(!r.ok)throw Error('Não foi possível autenticar. Confira o usuário, a senha e a configuração do projeto.');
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
 if(cfg.url.includes('SEU-PROJETO')||!cfg.publicKey||cfg.publicKey==='SUA_CHAVE_PUBLICAVEL')throw Error('Preencha public/config.js com os dados públicos do projeto Supabase.');
 if(path==='login'){
  const unit=String(data.login).trim().toLowerCase();
  if(!Object.hasOwn(cfg.emails,unit))throw Error('Usuário ou senha incorretos.');
  saveSession(await authRequest('token?grant_type=password',{email:cfg.emails[unit],password:data.password}));return;
 }
 if(path==='logout'){
  try{await authRequest('logout?scope=local',{},await accessToken())}finally{saveSession(null);login()}return;
 }
 let token;try{token=await accessToken()}catch(e){if(path!=='state'){D.close();login()}throw e}
 const r=await fetch(cfg.url+'/functions/v1/apoio',{method:'POST',headers:{apikey:cfg.publicKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...data,op:path,version:state.version})});
 const value=await r.json().catch(()=>({error:'Resposta inválida do Supabase.'}));
 if(r.status===401){saveSession(null);if(path!=='state'){D.close();login()}}
 if(!r.ok)throw Error(value.error||'Verifique a implantação da função apoio.');
 return value;
}
async function openDoc(id){
 const win=window.open('about:blank','_blank');if(!win)throw Error('Permita abrir o documento em uma nova aba.');
 win.opener=null;
 try{const doc=await api('doc',{id});const url=URL.createObjectURL(new Blob([doc.html],{type:'text/html;charset=utf-8'}));win.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),60000)}catch(e){win.close();throw e}
}

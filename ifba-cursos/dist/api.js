/* Cliente REST para Supabase Auth e PostgREST. Sem dependências externas. */
window.IFBA = (() => {
  'use strict';
  const config = window.IFBA_CONFIG || {};
  const base = (config.supabaseUrl || '').replace(/\/$/, '');
  const key = config.supabaseKey || '';
  const configured = !!(base && key);
  const sessionKey = 'ifba-manager-session:' + base;
  let session = null, refreshing = null;
  try { session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null'); } catch {}
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = value => { try { const u = new URL(value); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  function validateConfig() {
    if (!configured) throw new Error('Configure a URL e a chave pública em config.js.');
    const u = new URL(base);
    if (u.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(u.hostname)) throw new Error('O Supabase deve usar HTTPS.');
    if (key.startsWith('sb_secret_')) throw new Error('Chave secreta não é permitida no navegador. Use a chave pública.');
    if (key.startsWith('eyJ')) { try { if (JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role === 'service_role') throw new Error('SERVICE_ROLE'); } catch (e) { if (e.message === 'SERVICE_ROLE') throw new Error('service_role não é permitida no navegador.'); } }
  }
  function setSession(data) { session = data ? {...data, expires_at: data.expires_at || Math.floor(Date.now()/1000) + data.expires_in} : null; try { if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session)); else sessionStorage.removeItem(sessionKey); } catch {} }
  async function raw(path, options = {}, token) {
    validateConfig();
    const headers = {apikey:key, ...options.headers};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {...options, headers, signal: AbortSignal.timeout(25000)});
    const txt = await response.text(); let data;
    try { data = txt ? JSON.parse(txt) : null; } catch { throw new Error('Resposta inválida do Supabase.'); }
    if (!response.ok) { const error = new Error(data?.message || data?.msg || data?.error_description || 'Falha na conexão com Supabase.'); error.status = response.status; throw error; }
    return data;
  }
  async function token() {
    if (!session) throw new Error('Entre novamente para continuar.');
    if (session.expires_at < Date.now()/1000 + 60) {
      if (!refreshing) refreshing = raw('/auth/v1/token?grant_type=refresh_token', {method:'POST', body:JSON.stringify({refresh_token:session.refresh_token})}).then(setSession).catch(e=>{setSession(null);throw e;}).finally(()=>refreshing=null);
      await refreshing;
    }
    return session.access_token;
  }
  async function login(email,password) { const s=await raw('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});setSession(s);return s.user; }
  async function logout() { try { if (session) await raw('/auth/v1/logout',{method:'POST'},await token()); } finally {setSession(null);} }
  async function rpc(name,args={}) { return raw('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)},await token()); }
  async function listCourses(manager=false) {
    const auth = manager ? await token() : undefined;
    let all=[];
    for(let offset=0;;offset+=500) {
      const batch=await raw('/rest/v1/catalog_courses?select=*&order=name.asc,id.asc&limit=500&offset='+offset+(manager?'':'&publication_status=eq.published'),{},auth);
      all.push(...batch); if(batch.length<500) return all;
    }
  }
  return {config,configured,esc,safeUrl,login,logout,rpc,listCourses,token,hasSession:()=>!!session,user:()=>session?.user,raw};
})();

export const lines=['','Competição técnico-científica','Participação em congressos e eventos científicos','Participação em competições esportivas e ações culturais'];
export const labels={deferido:'Deferido',parcial:'Deferido parcialmente',indeferido:'Indeferido'};
export function check(ok,message){if(!ok)throw new Error(message)}
export const str=v=>String(v??'').trim();
export const cents=v=>Math.round(Number(v)*100);
export function money(v){const n=Number(v);check(Number.isFinite(n)&&n>0&&Number.isSafeInteger(cents(n))&&Math.abs(n*100-cents(n))<0.00001,'Informe um valor positivo em reais, com até duas casas decimais.');return cents(n)/100}
export function day(v){check(/^\d{4}-\d\d-\d\d$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Data inválida.');return v}
export const inPeriod=(a,p)=>a.line===p.line&&a.date.slice(0,10)>=p.start&&a.date.slice(0,10)<=p.end;
export function accounts(s,line){const funds=s.funds.filter(f=>f.line===line),apps=s.applications.filter(a=>a.line===line);return {available:(funds.reduce((n,f)=>n+cents(f.total),0)-apps.reduce((n,a)=>n+cents(a.amount||0),0))/100}}
export function apply(s,op,b,user){
 const at=new Date().toISOString(),id=()=>crypto.randomUUID(),line=Number(b.line??b.fromLine);
 const validLine=n=>check([1,2,3].includes(n),'Selecione uma linha de fomento.');
 const findFund=(l,ne)=>s.funds.find(f=>f.line===l&&f.ne===ne);
 function credit(l,ne,delta){let f=findFund(l,ne);if(!f){f={id:id(),line:l,ne,total:0,balance:0};s.funds.push(f)} f.total=(cents(f.total)+delta)/100;f.balance=(cents(f.balance)+delta)/100}
 if(op==='fund'||op==='transfer'){
   validLine(line);const ne=str(b.ne).toUpperCase(),amount=money(b.amount);
   check(/^\d{4}NE\d{6}$/.test(ne),'Use o número do empenho no formato AAAANE000000.');
   if(op==='fund'){
     check(['inicial','aporte'].includes(b.kind),'Tipo de crédito inválido.');
     check(b.kind!=='inicial'||!s.movements.some(m=>m.line===line&&m.kind==='inicial'),'O saldo inicial desta linha já foi registrado. Utilize aporte.');
     credit(line,ne,cents(amount));
   }else{
     const to=Number(b.toLine);validLine(to);check(line!==to,'Escolha duas linhas diferentes.');
     check(accounts(s,line).available>=amount&&findFund(line,ne)?.balance>=amount,'Saldo livre insuficiente na linha ou no empenho.');
     credit(line,ne,-cents(amount));credit(to,ne,cents(amount));
   }
   s.movements.unshift({id:id(),date:at,at,line,toLine:Number(b.toLine)||null,ne,amount,note:str(b.note),kind:op==='fund'?b.kind:'remanejamento',user});return;
 }
 if(op==='period'){
   validLine(line);const start=day(b.start),end=day(b.end);check(start<=end,'A data final deve ser igual ou posterior à inicial.');
   check(!s.periods.some(p=>p.line===line&&p.start<=end&&p.end>=start),'Já existe um período coincidente nesta linha.');
   s.periods.unshift({id:id(),line,start,end,status:'analise',documents:[],user});return;
 }
 const p=s.periods.find(p=>p.id===b.periodId);check(p,'Selecione o período de análise.');
 const rows=s.applications.filter(a=>inPeriod(a,p)).sort((a,b)=>a.date.localeCompare(b.date));
 function snapshot(kind,title,allocations=[]){
   const doc={id:id(),title,kind,periodId:p.id,user,date:at,allocations,rows:rows.map(a=>({name:a.name,event:a.event,eventPeriod:a.eventPeriod,type:a.type,mode:a.mode,decision:a.decision,reason:a.reason,amount:a.amount,members:(a.members||[]).map(m=>kind==='payment'?{...m}:{name:m.name,amount:m.amount})}))};
   s.documents.push(doc);p.documents.push({id:doc.id,title,date:at});
 }
 if(op==='bank'){
   check(p.status==='homologado','Atualização bancária disponível após homologação e antes do encaminhamento.');
   const a=rows.find(a=>a.id===b.id);check(a?.amount>0&&Array.isArray(b.members)&&b.members.length===a.members.length,'Beneficiários incompatíveis.');
   const before=structuredClone(a.members);
   a.members=a.members.map((m,i)=>{const x=b.members[i];check(x.name===m.name&&cents(x.amount)===cents(m.amount),'Preserve os beneficiários e valores homologados.');return {...m,...Object.fromEntries(['cpf','bank','agency','account','type'].map(k=>[k,str(x[k])]))}});
   a.history.push({date:at,user,justification:'Atualização cadastral para pagamento',before,after:structuredClone(a.members)});return;
 }
 if(op==='review'||op==='rectify'){
   const rectify=op==='rectify';check(p.status===(rectify?'publicado':'analise'),'A etapa atual impede esta alteração.');
   const a=rows.find(x=>x.id===b.id);check(a,'A inscrição não pertence ao período.');
   check(!rectify||str(b.justification),'Informe a justificativa da retificação.');
   check(Object.hasOwn(labels,b.decision),'Selecione a situação da inscrição.');
   const denied=b.decision==='indeferido',amount=denied?0:money(b.amount);
   check(!denied||str(b.reason),'Informe o motivo do indeferimento.');
   check(cents(amount)<=cents(accounts(s,p.line).available)+cents(a.amount||0),'O valor excede o saldo disponível na linha.');
   const monthly= s.applications.filter(x=>x.id!==a.id&&x.line===a.line&&x.date.slice(0,7)===a.date.slice(0,7)).reduce((n,x)=>n+cents(x.amount||0),cents(amount));
   check(!amount||monthly<=350000||str(b.exceptionReason),'O total mensal da linha supera R$ 3.500,00. Registre a justificativa da comissão.');
   let members=(b.members?.length?b.members:a.members||[]).map(m=>Object.fromEntries(['name','cpf','bank','agency','account','type','amount'].map(k=>[k,k==='amount'?(denied?0:Number(m.amount||0)):str(m[k])])));
   if(!denied){check(members.length&&members.every(m=>m.name),'Identifique cada beneficiário.');if(members.length===1)members[0].amount=amount;
     check(members.reduce((n,m)=>n+cents(money(m.amount)),0)===cents(amount),'A soma dos valores individuais deve corresponder ao deferimento.');}
   const update={decision:b.decision,amount,reason:str(b.reason),exceptionReason:str(b.exceptionReason),members};
   (a.history??=[]).push({date:at,user,decision:update.decision,amount,reason:update.reason,justification:str(b.justification),before:{decision:a.decision,amount:a.amount,reason:a.reason,members:a.members},after:update});
   Object.assign(a,update);
   if(rectify)snapshot('result','Resultado retificado · versão '+(p.documents.length+1));return;
 }
 if(op==='publish'){check(p.status==='analise'&&rows.length&&rows.every(a=>Object.hasOwn(labels,a.decision)),'Conclua a análise de todas as inscrições deste período.');p.status='publicado';snapshot('result','Resultado preliminar');return}
 if(op==='homologate'){check(p.status==='publicado','Publique o resultado antes de homologar.');p.status='homologado';snapshot('result','Resultado final homologado');return}
 check(op==='pay'&&p.status==='homologado','O pagamento exige resultado homologado e ainda não encaminhado.');
 const total=rows.reduce((n,a)=>n+cents(a.amount||0),0);
 check(total>0&&Array.isArray(b.allocations)&&b.allocations.length,'Selecione os empenhos para o encaminhamento.');
 check(rows.filter(a=>a.amount>0).every(a=>a.members.every(m=>[m.name,m.cpf,m.bank,m.agency,m.account,m.type].every(x=>str(x))&&str(m.cpf).replace(/\D/g,'').length===11)),'Complete os dados bancários e CPF de cada beneficiário antes do pagamento.');
 const alloc=b.allocations.map(k=>({ne:str(k.ne),amount:money(k.amount)}));
 check(new Set(alloc.map(k=>k.ne)).size===alloc.length&&alloc.reduce((n,k)=>n+cents(k.amount),0)===total,'O total distribuído entre empenhos deve corresponder ao total homologado.');
 for(const k of alloc){const f=findFund(p.line,k.ne);check(f&&f.balance>=k.amount,'Saldo insuficiente no empenho '+k.ne);f.balance=(cents(f.balance)-cents(k.amount))/100;s.movements.unshift({id:id(),date:at,line:p.line,ne:k.ne,amount:k.amount,kind:'encaminhamento',periodId:p.id,user})}
 p.status='pagamento';snapshot('payment','Solicitação de pagamento',alloc);
}

import {lines,labels} from './core.js';
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reais=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const shortDate=s=>s.slice(0,10).split('-').reverse().join('/');
export function documentHtml(doc,p){
 const esc=escapeHtml,pay=doc.kind==='payment',rows=doc.rows;
 function table(headers,contents){return '<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+contents.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
 const period=shortDate(p.start)+' a '+shortDate(p.end);
 const line='Linha '+p.line+' – '+lines[p.line];
 let content='<p>Edital de Fluxo Contínuo PROEN/PRPGI/PROEX nº 11/2026</p><h2>'+esc(line)+'</h2>';
 if(pay){
  content+='<p>Ao Departamento Financeiro e à DGCOF,</p><p>Solicitamos o pagamento dos auxílios homologados referentes às inscrições recebidas de '+period+', mediante emissão de ordem bancária individualizada em favor dos estudantes abaixo.</p>';
  content+=table(['Nota de empenho','Valor a utilizar'],doc.allocations.map(k=>[k.ne,reais(k.amount)]));
  content+=table(['Nome','CPF','Banco','Agência','Conta','Tipo','Valor'],rows.filter(a=>a.amount>0).flatMap(a=>a.members.map(m=>[m.name,m.cpf,m.bank,m.agency,m.account,m.type,reais(m.amount)])));
 }else{
  content+='<p>Análise das solicitações recebidas de '+period+'.</p>';
  for(const team of [false,true]){
   const set=rows.filter(a=>(/equipe|grupo|coletiv/i.test(a.mode)||a.members.length>1)===team);if(!set.length)continue;
   content+='<h3>Propostas '+(team?'em equipe':'individuais')+'</h3>'+table(['Nome','Evento','Período','Tipo','Situação','Valor','Motivo'],set.map(a=>[team?(a.members.map(m=>m.name).join(', ')||a.name):a.name,a.event,a.eventPeriod,a.type,labels[a.decision],a.amount?reais(a.amount):'—',a.reason]));
  }
 }
 content+='<p><strong>Total '+(pay?'para encaminhamento':'deferido')+' · '+reais(rows.reduce((n,a)=>n+a.amount,0))+'</strong></p><p>Pró-Reitoria responsável · '+['','PROEN','PRPGI','PROEX'][p.line]+'</p>';
 return '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.title)+'</title><style>body{font:16px Georgia,serif;color:#17251e;margin:30px auto;max-width:1000px;padding:0 20px}nav{background:#edf4ef;padding:12px;display:flex;align-items:center;gap:12px}button{font:inherit;padding:6px 12px;cursor:pointer}h1{font-size:24px}h2{font-size:19px}th,td{padding:7px;border:1px solid #999;overflow-wrap:anywhere}th{background:#edf4ef}table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14px}tr{break-inside:avoid}@media print{nav{display:none}body{margin:0;padding:0}}</style><nav><button onclick="print()">Imprimir / PDF</button><button onclick="const r=document.createRange();r.selectNodeContents(document.querySelector(\'main\'));const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand(\'copy\');">Copiar para o SEI</button></nav><main><p>Instituto Federal de Educação, Ciência e Tecnologia da Bahia</p><h1>'+esc(doc.title)+'</h1>'+content+'</main></html>';
}

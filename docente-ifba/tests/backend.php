<?php
putenv('DB_DSN=sqlite::memory:');require __DIR__.'/../src/core.php';
db()->exec(file_get_contents(__DIR__.'/../schema.sql'));
function check($yes,$message){if(!$yes)throw new RuntimeException($message);}
$e=validateImport(json_decode(file_get_contents(__DIR__.'/../data/efetivos.json'),true),'efetivo');
$s=validateImport(json_decode(file_get_contents(__DIR__.'/../data/substitutos.json'),true),'substituto');
db()->beginTransaction();importRows($e,'efetivo','teste');importRows($s,'substituto','teste');db()->commit();
check(count(records())===2070,'Total incorreto');check(plan($e,'efetivo',records())['unchanged']===1743,'Reimportação não idempotente');
$id='efetivo:'.$e[0]['matricula'];query('UPDATE records SET overrides=? WHERE id=?',[jsonval(['disciplina'=>'AJUSTE']),$id]);$e[0]['disciplina']='NOVA ORIGEM';
check(count(plan($e,'efetivo',records())['conflicts'])===1,'Conflito não identificado');
importRows($e,'efetivo','teste');$r=record(query('SELECT * FROM records WHERE id=?',[$id])->fetch(PDO::FETCH_ASSOC));check(effective($r)['disciplina']==='AJUSTE','Ajuste perdido');
check(plan(array_slice($e,1),'efetivo',records())['missing']===1,'Ausente não identificado');
importRows(array_slice($e,1),'efetivo','teste');check(count(records())===2070,'Registro excluído');
check((int)query('SELECT missing FROM records WHERE id=?',[$id])->fetchColumn()===1,'Sinalização ausente');
try{validateImport([$e[0],$e[0]],'efetivo');throw new RuntimeException('Duplicidade aceita');}catch(DomainException $expected){}
echo "Backend: importação, idempotência, conflito, preservação, ausência e duplicidade OK.\n";

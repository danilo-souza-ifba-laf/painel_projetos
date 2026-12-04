<?php
declare(strict_types=1);
const FIELDS = ['nome','cidade_lotacao','disciplina','titulacao','cargo','data_de_admissao','jornada_de_trabalho','prazo_de_vencimento','origem','base_legal'];
function db(): PDO {
 static $db; if ($db) return $db;
 $dsn=getenv('DB_DSN'); if (!$dsn) throw new RuntimeException('Configure DB_DSN antes de iniciar.');
 $db=new PDO($dsn,getenv('DB_USER')?:null,getenv('DB_PASSWORD')?:null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]); return $db;
}
function jsonval($x): string { return json_encode($x,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR); }
function query(string $sql,array $p=[]): PDOStatement { $s=db()->prepare($sql);$s->execute($p);return $s; }
function fail(string $m,int $code=422): never { http_response_code($code); throw new DomainException($m); }
function norm(string $x): string {return preg_replace('/\s+/u',' ',trim($x));}
function validateFields(array $r): void {
 foreach ($r as $k=>$v) {if(!in_array($k,FIELDS,true)) fail('Campo desconhecido: '.$k);if(!is_null($v)&&!is_string($v)&&!is_int($v)) fail('Valor inválido: '.$k);if(strlen((string)$v)>4000) fail('Campo muito longo: '.$k);}
 if(isset($r['nome'])&&!trim((string)$r['nome'])) fail('Nome obrigatório.');
 if(isset($r['jornada_de_trabalho'])&&!in_array((string)$r['jornada_de_trabalho'],['20','40','D.E.'],true)) fail('Jornada inválida.');
 foreach(['data_de_admissao','prazo_de_vencimento'] as $f) if(!empty($r[$f])) { $d=DateTimeImmutable::createFromFormat('!Y-m-d',(string)$r[$f]);if(!$d||$d->format('Y-m-d')!==$r[$f]) fail('Data inválida: '.$f); }
 if(!empty($r['data_de_admissao'])&&!empty($r['prazo_de_vencimento'])&&$r['data_de_admissao']>$r['prazo_de_vencimento']) fail('Vencimento anterior à admissão.');
}
function validateImport($rows,string $type): array {
 if(!in_array($type,['efetivo','substituto'],true)||!is_array($rows)||!array_is_list($rows)||!count($rows)||count($rows)>20000) fail('Arquivo ou tipo inválido (1 a 20.000 registros).');
 $out=[];$seen=[];
 foreach($rows as $i=>$r) {
  if(!is_array($r)||!isset($r['matricula'],$r['nome'],$r['disciplina'],$r['jornada_de_trabalho'])) fail('Campos obrigatórios ausentes na linha '.($i+1));
  $id=(string)$r['matricula'];if(!preg_match('/^\d{1,20}$/',$id)||isset($seen[$id])) fail('Matrícula inválida ou duplicada na linha '.($i+1));$seen[$id]=true;
  if($type==='substituto'&&empty($r['prazo_de_vencimento'])) fail('Vencimento obrigatório para substitutos.');
  $fields=array_intersect_key($r,array_flip(FIELDS));validateFields($fields);
  $r['matricula']=$id;$out[]=$r;
 }return $out;
}
function record(array $r): array { $r['source']=json_decode($r['source'],true);$r['overrides']=json_decode($r['overrides'],true);$r['version']=(int)$r['version'];$r['missing']=(int)$r['missing'];return $r; }
function records(): array { return array_map('record',query('SELECT * FROM records ORDER BY registration')->fetchAll(PDO::FETCH_ASSOC)); }
function effective(array $r): array {return array_replace($r['source'],$r['overrides']);}
function audit(string $actor,string $action,string $target,$before,$after,string $reason): void {query('INSERT INTO audit VALUES (?,?,?,?,?,?,?,?)',[bin2hex(random_bytes(16)),gmdate('c'),$actor,$action,$target,jsonval($before),jsonval($after),$reason]);}
function plan(array $rows,string $type,array $existing): array {
 $map=[];foreach($existing as $r)if($r['type']===$type)$map[$r['registration']]=$r;
 $p=['new'=>0,'changed'=>0,'unchanged'=>0,'missing'=>0,'conflicts'=>[],'details'=>[]];
 foreach($rows as $r){$id=$r['matricula'];$old=$map[$id]??null;unset($map[$id]);
  if(!$old){$p['new']++;continue;}if($old['source']==$r){$p['unchanged']++;continue;}$p['changed']++;
  foreach(array_unique(array_merge(array_keys($r),array_keys($old['source']))) as $f)if(($old['source'][$f]??null)!==($r[$f]??null)){
   $d=['matricula'=>$id,'field'=>$f,'before'=>$old['source'][$f]??null,'after'=>$r[$f]??null];$p['details'][]=$d;
   if(array_key_exists($f,$old['overrides']))$p['conflicts'][]=$d+['manual'=>$old['overrides'][$f]];
  }
 }$p['missing']=count($map);return $p;
}
function importRows(array $rows,string $type,string $actor): void {
 query('UPDATE records SET missing=1 WHERE type=?',[$type]);
 foreach($rows as $r){$id=$type.':'.$r['matricula'];$old=query('SELECT * FROM records WHERE id=?',[$id])->fetch(PDO::FETCH_ASSOC);
  if($old){if(json_decode($old['source'],true)!=$r||$old['missing']){query('UPDATE records SET source=?, missing=0, version=version+1 WHERE id=?',[jsonval($r),$id]);audit($actor,'importar',$id,json_decode($old['source'],true),$r,'Atualização de origem; ajustes manuais preservados.');}}
  else{query('INSERT INTO records(id,type,registration,source) VALUES(?,?,?,?)',[$id,$type,$r['matricula'],jsonval($r)]);audit($actor,'incluir',$id,null,$r,'Importação de origem.');}
 }
 audit($actor,'lote',$type,null,['rows'=>count($rows)],'Importação completa por tipo; ausentes sinalizados, sem exclusão.');
}
function initialConfig(): array { return ['models'=>[['id'=>'proen','name'=>'Organização PROEN','areas'=>[],'mapping'=>[],'assignments'=>[]]],'aliases'=>[]]; }

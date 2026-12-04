<?php
declare(strict_types=1);
require __DIR__.'/../src/core.php';
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
ini_set('session.use_strict_mode','1');session_set_cookie_params(['httponly'=>true,'samesite'=>'Strict','secure'=>getenv('COOKIE_SECURE')!=='0']);session_start();
function reply($x): never {echo jsonval($x);exit;}
try {
 if((int)($_SERVER['CONTENT_LENGTH']??0)>16000000)fail('Requisição excede 16 MB.',413);
 $a=$_GET['action']??'state';$post=$_SERVER['REQUEST_METHOD']==='POST';
 $b=$post?json_decode(file_get_contents('php://input'),true,512,JSON_THROW_ON_ERROR):[];
 if(!is_array($b))fail('Requisição inválida.');
 $_SESSION['csrf']??=bin2hex(random_bytes(24));
 if($post&&!hash_equals($_SESSION['csrf'],$_SERVER['HTTP_X_CSRF_TOKEN']??''))fail('Sessão inválida. Recarregue a página.',403);
 if($a==='session') reply(['user'=>isset($_SESSION['uid'])?query('SELECT id,name,email,role,unit FROM users WHERE id=? AND active=1',[$_SESSION['uid']])->fetch(PDO::FETCH_ASSOC):null,'csrf'=>$_SESSION['csrf']]);
 if($a==='login'&&$post){
  $email=strtolower(trim($b['email']??''));$attempt=query('SELECT * FROM login_attempts WHERE email=?',[$email])->fetch(PDO::FETCH_ASSOC);
  if($attempt&&$attempt['blocked_until']>time())fail('Muitas tentativas. Aguarde 15 minutos.',429);
  $u=query('SELECT * FROM users WHERE email=? AND active=1',[$email])->fetch(PDO::FETCH_ASSOC);
  if(!$u||!password_verify($b['password']??'',$u['password'])){
   $n=$attempt?(int)$attempt['failures']+1:1;$until=$n>=5?time()+900:0;
   if($attempt)query('UPDATE login_attempts SET failures=?,blocked_until=? WHERE email=?',[$n,$until,$email]);else query('INSERT INTO login_attempts VALUES(?,?,?)',[$email,$n,$until]);fail('E-mail ou senha inválidos.',401);
  }
  query('DELETE FROM login_attempts WHERE email=?',[$email]);session_regenerate_id(true);$_SESSION['uid']=$u['id'];reply(['ok'=>true]);
 }
 $u=isset($_SESSION['uid'])?query('SELECT id,name,email,role,unit FROM users WHERE id=? AND active=1',[$_SESSION['uid']])->fetch(PDO::FETCH_ASSOC):false;
 if(!$u)fail('Entre para continuar.',401);
 if($a==='logout'&&$post){session_destroy();reply(['ok'=>true]);}
 if($post&&$u['role']==='reader')fail('Perfil somente leitura.',403);
 if($a==='state'){
  $rs=records();if($u['unit'])$rs=array_values(array_filter($rs,fn($r)=>(effective($r)['cidade_lotacao']??'')===$u['unit']));
  $c=query('SELECT * FROM config WHERE id=1')->fetch(PDO::FETCH_ASSOC);
  reply(['records'=>$rs,'config'=>json_decode($c['payload'],true),'configVersion'=>(int)$c['version'],'user'=>$u]);
 }
 if($a==='audit'){
  $target=$_GET['target']??'';
  if($u['unit']){$r=query('SELECT * FROM records WHERE id=?',[$target])->fetch(PDO::FETCH_ASSOC);if(!$r||(effective(record($r))['cidade_lotacao']??'')!==$u['unit'])fail('Sem acesso ao histórico.',403);}
  reply(query('SELECT * FROM audit WHERE target=? ORDER BY at DESC',[$target])->fetchAll(PDO::FETCH_ASSOC));
 }
 if(!$post)fail('Operação inválida.',405);
 if($a==='edit'){
  $changes=$b['changes']??[];$reason=trim($b['reason']??'');if(!$reason||!count($changes)||count($changes)>20000)fail('Informe alterações e justificativa.');
  db()->beginTransaction();
  foreach($changes as $c){
   $raw=query('SELECT * FROM records WHERE id=?',[$c['id']])->fetch(PDO::FETCH_ASSOC);if(!$raw)fail('Registro não encontrado.',404);$r=record($raw);
   if($u['unit']&&(effective($r)['cidade_lotacao']??'')!==$u['unit'])fail('Unidade não autorizada.',403);
   $patch=$c['patch']??[];validateFields($patch);$ov=$r['overrides'];foreach($patch as $k=>$v)$ov[$k]=$v;
   foreach($c['reset']??[] as $k)unset($ov[$k]);$new=array_replace($r['source'],$ov);validateFields(array_intersect_key($new,array_flip(FIELDS)));
   if($u['unit']&&($new['cidade_lotacao']??'')!==$u['unit'])fail('Transferência entre unidades exige administrador.',403);
   $q=query('UPDATE records SET overrides=?,version=version+1 WHERE id=? AND version=?',[jsonval((object)$ov),$c['id'],$c['version']]);if(!$q->rowCount())fail('Registro alterado por outro usuário. Recarregue.',409);
   audit($u['email'],'editar',$r['id'],$r['overrides'],(object)$ov,$reason);
  }db()->commit();reply(['ok'=>true]);
 }
 if($u['role']!=='admin')fail('Operação exclusiva do administrador.',403);
 if($a==='config'){
  $c=$b['config']??null;if(!is_array($c)||empty($c['models'])||!isset($c['aliases'])||!trim($b['reason']??''))fail('Configuração ou justificativa inválida.');
  $mids=[];$rs=array_column(records(),null,'id');
  foreach($c['models'] as $m){if(empty($m['id'])||empty(trim($m['name']??''))||isset($mids[$m['id']]))fail('Modelo inválido.');$mids[$m['id']]=true;$ids=[];
   foreach($m['areas'] as $area){if(empty($area['id'])||empty(trim($area['name']??''))||isset($ids[$area['id']]))fail('Área inválida.');$ids[$area['id']]=true;}
   foreach($m['mapping'] as $v)if(!isset($ids[$v]))fail('Área inexistente na associação.');
   foreach($m['assignments'] as $k=>$v)if(!isset($ids[$v])||!isset($rs[$k]))fail('Atribuição inválida.');
  }
  foreach($c['aliases'] as $v)if(!is_string($v)||!trim($v))fail('Disciplina padronizada inválida.');
  db()->beginTransaction();$old=query('SELECT * FROM config WHERE id=1')->fetch(PDO::FETCH_ASSOC);
  $q=query('UPDATE config SET payload=?,version=version+1 WHERE id=1 AND version=?',[jsonval($c),$b['version']]);if(!$q->rowCount())fail('Classificação alterada por outro usuário. Recarregue.',409);
  audit($u['email'],'classificar','config',json_decode($old['payload'],true),$c,$b['reason']);db()->commit();reply(['ok'=>true]);
 }
 if($a==='preview'){
  $rows=validateImport($b['rows']??null,$b['type']??'');$rs=records();$finger=hash('sha256',jsonval($rs));
  $_SESSION['import']=['rows'=>$rows,'type'=>$b['type'],'finger'=>$finger,'token'=>bin2hex(random_bytes(16))];reply(plan($rows,$b['type'],$rs)+['token'=>$_SESSION['import']['token']]);
 }
 if($a==='commit'){
  $p=$_SESSION['import']??null;if(!$p||!hash_equals($p['token'],$b['token']??''))fail('Faça a prévia novamente.');
  db()->beginTransaction();if(db()->getAttribute(PDO::ATTR_DRIVER_NAME)==='pgsql')db()->exec('LOCK TABLE records IN EXCLUSIVE MODE');
  if(hash('sha256',jsonval(records()))!==$p['finger'])fail('A base mudou. Refaça a prévia.',409);
  importRows($p['rows'],$p['type'],$u['email']);db()->commit();unset($_SESSION['import']);reply(['ok'=>true]);
 }
 if($a==='user'){
  $email=strtolower(trim($b['email']??''));$role=$b['role']??'';
  if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($b['password']??'')<12||!trim($b['name']??'')||!in_array($role,['admin','editor','reader'],true))fail('Dados inválidos; senha mínima de 12 caracteres.');
  query('INSERT INTO users(id,name,email,password,role,unit) VALUES(?,?,?,?,?,?)',[bin2hex(random_bytes(16)),$b['name'],$email,password_hash($b['password'],PASSWORD_DEFAULT),$role,$role==='admin'?null:($b['unit']?:null)]);
  audit($u['email'],'criar usuário',$email,null,['role'=>$role,'unit'=>$b['unit']??null],'Cadastro administrativo.');reply(['ok'=>true]);
 }
 fail('Operação desconhecida.',404);
}catch(Throwable $e){try {if(db()->inTransaction())db()->rollBack();} catch(Throwable $ignored) {}if($e instanceof DomainException){echo jsonval(['error'=>$e->getMessage()]);}else{http_response_code(500);error_log((string)$e);echo jsonval(['error'=>'Não foi possível concluir. Verifique a configuração ou os logs do servidor.']);}}

<?php
require __DIR__.'/../src/core.php';
db()->exec(file_get_contents(__DIR__.'/../schema.sql'));
if(!query('SELECT id FROM config WHERE id=1')->fetch())query('INSERT INTO config VALUES(1,?,1)',[jsonval(initialConfig())]);
if(!query('SELECT id FROM users LIMIT 1')->fetch()){
 $email=getenv('ADMIN_EMAIL');$password=getenv('ADMIN_PASSWORD');
 if(!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($password?:'')<12)throw new RuntimeException('Defina ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 12 caracteres).');
 query('INSERT INTO users(id,name,email,password,role) VALUES(?,?,?,?,?)',[bin2hex(random_bytes(16)),'Administrador',strtolower($email),password_hash($password,PASSWORD_DEFAULT),'admin']);
}
echo "Estrutura pronta. Importe os dois arquivos em Importações.\n";

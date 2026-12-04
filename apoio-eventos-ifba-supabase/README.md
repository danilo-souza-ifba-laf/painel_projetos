# Apoio a eventos do IFBA · edição Supabase
O painel usa HTML e JavaScript na hospedagem de sua escolha. O Supabase Auth autentica os três logins da comissão. O PostgreSQL guarda inscrições, análises, versões dos resultados, empenhos e encaminhamentos. A Edge Function aplica as regras e lê o Google Sheets. As três unidades têm acesso compartilhado às linhas, com identificação da conta responsável nas operações.

## 1. Preparar o projeto Supabase
Escolha um projeto próprio. Na pasta que contém este README, com a CLI do Supabase instalada e autenticada, execute os comandos abaixo. Substitua SEU_PROJECT_REF pelo identificador do projeto.
    
    supabase login
    supabase link --project-ref SEU_PROJECT_REF
    supabase db push

Em um projeto que já tem seu próprio histórico de migrações, incorpore o SQL de supabase/migrations ao fluxo desse projeto ou execute o arquivo uma vez pelo SQL Editor. O script cria o esquema apoio_eventos e duas funções públicas de acesso exclusivo pelo backend. Mantenha a Data API do projeto habilitada e o esquema public disponível para RPC.

## 2. Configurar o site e os três acessos
Em public/config.js informe a URL e a chave publicável no painel do seu projeto. Preencha os três e-mails usados como identificadores pelo Auth, de preferência endereços institucionais que a equipe controle. Use um endereço diferente por unidade. O operador continuará digitando apenas proen, prpgi ou proex.

Execute localmente, com Python 3:

    python scripts/criar_usuarios.py

O instalador solicita a chave administrativa do projeto e as três senhas sem exibi-las. Informe as senhas escolhidas para as respectivas unidades. O script cria os usuários confirmados e grava a unidade em app_metadata. Ao repetir a instalação ele preserva as contas já configuradas. Uma conta criada apenas pelo cadastro público não recebe autorização para o edital.

## 3. Publicar a função
Defina a origem exata do seu site HTTPS. Em GitHub Pages, a origem vai até github.io, mesmo que a página esteja numa pasta. Para desenvolvimento, uma segunda origem pode ser incluída por vírgula.

    supabase secrets set ALLOWED_ORIGINS=https://seu-dominio.br
    supabase functions deploy apoio

Execute o deploy a partir da raiz deste pacote, com supabase/config.toml. A função valida cada token de usuário pelo Supabase Auth e verifica a unidade autorizada antes de acessar o banco. As chaves administrativas são lidas no ambiente da função. O frontend recebe apenas a chave pública.

## 4. Hospedar a página
Envie **somente o conteúdo de public/** para a pasta do site. Em hospedagem com FTP, envie index.html, config.js e cliente.js juntos. Para GitHub Pages, publique esses mesmos arquivos como raiz do site ou de uma subpasta. Abra a URL da página, entre com um dos três logins e confirme a abertura do painel. Para teste local execute python -m http.server 8080 --directory public e inclua http://localhost:8080 em ALLOWED_ORIGINS.

## 5. Integrar a planilha do Forms
Habilite a Google Sheets API no projeto Google Cloud, crie uma conta de serviço e compartilhe a planilha indicada no edital com o e-mail dessa conta como leitor. Nas configurações de segredos das Edge Functions no Supabase, cadastre GOOGLE_SERVICE_ACCOUNT_JSON com o conteúdo completo da chave JSON. Alternativamente, informe na própria tela de sincronização um token temporário de leitura autorizado para a planilha.

Clique em Sincronizar dados, confira a aba e a correspondência dos cabeçalhos, depois importe. Os dados bancários que constarem apenas em documentos anexos precisam ser conferidos e preenchidos pela comissão.

## Uso e conferência
1. Cadastre saldo inicial e empenhos por linha. Registre aportes e remanejamentos conforme a execução.
2. Crie o período, analise cada inscrição, indique valor ou motivo e confira as parcelas individuais quando se tratar de equipe.
3. Gere a lista para o SEI, registre a publicação e justifique cada retificação. A homologação preserva as versões anteriores.
4. Após homologar, confira os dados bancários e distribua o valor entre os empenhos disponíveis. A lista para pagamento é gerada com os beneficiários. Inserção, assinatura no SEI e execução financeira são externas.

As alterações relacionadas a uma ação são confirmadas em uma transação no PostgreSQL. Se outro operador tiver alterado os dados, atualize a página e confira o saldo antes de repetir.

## Se já houver dados na versão SQLite
Faça backup e interrompa as gravações da versão anterior. Em um projeto de destino recém-configurado e vazio, depois de executar a migração estrutural, use em seu computador:

    python scripts/migrar_sqlite.py caminho/apoio.sqlite importacao.sql

Execute o SQL gerado no SQL Editor do destino. O arquivo contém informações pessoais e bancárias e deve ficar fora do site e do Git. Confira quantitativos, documentos e saldos das três linhas antes da troca. As contas do Supabase Auth são criadas no passo 2. Se estiver começando sem dados, pule esta etapa.

## Verificar o pacote
Com Node.js 22 ou superior, rode npm test na pasta extraída. O teste usa respostas simuladas de Auth, banco e Google Sheets. A página estática pode ser hospedada sem instalar Node.js. Para validar seu ambiente real, confira a entrada dos usuários, o carregamento do painel e a leitura dos cabeçalhos da planilha.

Documentação oficial: https://supabase.com/docs/guides/functions/auth e https://supabase.com/docs/guides/functions/secrets

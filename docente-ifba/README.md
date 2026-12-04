# Quadro Docente IFBA — versão 0.1

Primeira implementação das etapas 1 e 2. Base: 1.743 registros de efetivos e 327 de substitutos enviados em 04/11/2026.

## Experimentar agora

Abra `abrir-demonstracao.html` no Chrome ou Edge. Não precisa instalar PHP, banco ou servidor. A demonstração inclui os 2.070 registros reais e não faz chamadas à internet. As alterações são locais ao navegador e não afetam o painel do IFBA. Use **Exportar backup** e **Importações > Restaurar backup** para transportar os ajustes. A persistência de arquivos locais depende do navegador; não use este modo como banco institucional.

1. Em **Áreas e disciplinas**, crie uma área, por exemplo Informática.
2. Marque as disciplinas desejadas, escolha a área e registre a justificativa.
3. Consulte **Matriz por unidade** para comparar efetivos e substitutos.
4. Em **Quadro docente**, filtre, abra uma ficha, edite e consulte o histórico.
5. Selecione registros para edição em lote ou atribuição individual de área.
6. Crie outro modelo para uma organização alternativa. Os modelos são independentes.

As áreas começam vazias, pois os arquivos não trazem uma classificação institucional validada. Limpeza de espaços não une conceitos diferentes. A titulação/RSC permanece em seu texto de origem nesta entrega.

## Instalar o sistema compartilhado com Docker

Requisitos: Docker Engine com Compose, acesso aos registros oficiais de imagens e uma máquina para hospedar PHP/PostgreSQL. A hospedagem ainda não foi realizada.

1. Copie `.env.example` para `.env`.
2. Edite `DB_PASSWORD`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. Use senhas distintas e fortes; mínimo de 12 caracteres para a conta administrativa.
3. Na pasta do projeto execute:

```sh
docker compose up -d --build
docker compose exec app php /var/www/app/bin/setup.php
```

4. Abra `http://localhost:8080`, entre com a conta definida e acesse **Importações**.
5. Importe `data/efetivos.json` como Efetivos, revise a prévia e confirme.
6. Importe `data/substitutos.json` como Substitutos, revise a prévia e confirme.
7. Cadastre usuários em **Usuários**. Leitor consulta; editor altera registros; administrador importa, classifica e cadastra usuários. Editor/leitor podem ser limitados a uma unidade.

O Compose expõe a aplicação apenas no localhost. Para acesso institucional, a equipe de infraestrutura deve configurar domínio, proxy HTTPS e `COOKIE_SECURE=1`. Reinicie o serviço app depois de modificar variáveis. Não publique o diretório raiz: o DocumentRoot é exclusivamente `public/`. Dados de exemplo, demonstração e credenciais ficam fora desse diretório. Não envie o ZIP com dados reais para um repositório público.

O script de setup não redefine contas existentes. Não deixe senhas de exemplo. A rotina de redefinição de senha e de desativação de usuários por interface fica para uma próxima entrega; a administração do banco pode fazer a desativação pelo campo `users.active`.

## Sem Docker

PHP 8.2+ com PDO e `pdo_pgsql`, PostgreSQL e Apache/Nginx. Crie banco e usuário dedicados. Configure as variáveis de ambiente do processo PHP:

- `DB_DSN=pgsql:host=SEU_HOST;port=5432;dbname=quadro_docente`
- `DB_USER`, `DB_PASSWORD`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` para a criação inicial
- `COOKIE_SECURE=1` em HTTPS

Execute `php bin/setup.php`. Aponte o servidor para `public/`. Em PHP configure `post_max_size=20M`, `display_errors=Off` e limite adequado de tamanho no proxy. A API limita requisições a 16 MB. O banco precisa existir antes do setup.

## Regras implementadas

- Identificador do vínculo: tipo + matrícula textual. Não vincula pessoas por nome e não presume CPF.
- Fonte original e ajustes manuais separados. Datas e jornada validadas no servidor.
- Importação integral por tipo, com prévia de novos, alterados, inalterados, ausentes e conflitos.
- Ajustes manuais sobrevivem às importações. Para aceitar a nova origem, abra a ficha e marque **Voltar à origem** no campo correspondente.
- Ausência em arquivo não exclui o registro, não o desativa e não determina encerramento de contrato. Envie apenas exportações completas.
- Edição com justificativa, ator, antes/depois e versão. Atualizações concorrentes são rejeitadas para nova revisão.
- Uma área principal por vínculo em cada modelo. Atribuição individual prevalece sobre associação da disciplina.
- Renomeação de áreas mantém o identificador; padronização de disciplina não altera a fonte original.
- Totais da matriz refletem o recorte filtrado e contam cada vínculo uma vez.
- Sessão com cookie HttpOnly/SameSite, proteção CSRF, hash de senha, consultas preparadas e limitação de tentativas de login.
- CSV protege campos iniciados com caracteres de fórmula e usa separador `;`.

## Arquivos e arquitetura

- `public/index.html`, `style.css`, `app.js`: interface compartilhada.
- `public/api.php`: autenticação, autorização e operações.
- `src/core.php`: validação, importação, comparação e persistência.
- `schema.sql`: tabelas de usuários, vínculos, configuração versionada, auditoria e tentativas de login.
- `bin/setup.php`: inicialização.
- `bin/build_demo.py`: recompõe a demonstração a partir da interface e dos JSONs.
- `data/`: exportações originais, preservadas.
- `tests/`: verificações reproduzíveis.

Nesta versão, campos da fonte e ajustes são documentos JSON armazenados em colunas de texto do PostgreSQL; modelos, áreas e associações ficam em uma configuração versionada. Essa escolha facilita manter o formato de importação. A separação em tabelas relacionais de disciplinas, unidades, pessoas e modelos é uma evolução possível, não está implementada nesta versão.

## Backup do banco

```sh
docker compose exec -T db pg_dump -U docente -d quadro_docente > backup-quadro-docente.sql
```

Guarde backups em local controlado e teste a restauração em uma base separada. O backup da demonstração e o CSV não substituem o backup PostgreSQL. `docker compose down` preserva o volume; não use `down -v` para operação rotineira.

## Validação e limites

Consulte `VALIDACAO.md`. O projeto é uma versão inicial para homologação, não foi integrado ao Metabase/SUAP nem implantado no servidor do IFBA. Não inclui cálculo oficial de BPEq, prorrogações contratuais, envio de alertas, SSO, hierarquia de subáreas ou gestão de vagas. O agrupamento da tabela é um resumo por dimensão; a matriz cruza área e unidade. Os demais campos continuam disponíveis como filtros, ficha e exportação.

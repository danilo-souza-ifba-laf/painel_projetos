# IFBA — catálogo e gestão de cursos

Implementação em HTML, CSS, JavaScript, PostgreSQL/Supabase e Python 3.10+. Sem frameworks ou dependências CDN no navegador. Código sob licença MIT. Supabase pode ser contratado como serviço ou instalado pela equipe; infraestrutura e manutenção ficam a cargo da instituição.

## O que está pronto

Catálogo público conectado à base, login de gestores, cadastro/edição, rascunhos/publicação/arquivamento, histórico, exportação JSON e importação e-MEC com prévia. O campo **vagas anuais autorizadas** é separado conceitualmente de vagas oferecidas no Sisu. A edição exige código, fonte e data para registrar quantitativos. Informações preenchidas no cadastro publicado, incluindo contatos institucionais, são públicas.

A entrega funciona em demonstração quando `supabaseUrl` e `supabaseKey` estão vazios. Nesse modo os dados ficam no navegador e não são enviados a um banco. A amostra não é o catálogo completo. Quando você configura o Supabase, a base real começa vazia: os exemplos não são inseridos automaticamente. Falhas no banco configurado não acionam o modo demonstração.

## 1. Preparar Supabase

1. Crie ou selecione um projeto sob administração do IFBA.
2. Execute **uma vez** `database/001_catalogo.sql` no SQL Editor. A migração inteira é transacional. Não execute sobre tabelas homônimas já existentes sem revisão técnica.
3. Em Authentication, crie/convide as contas dos gestores e conclua o fluxo de senha pelo Supabase. O painel não oferece cadastro público, recuperação de senha ou administração de usuários; use os fluxos do projeto para isso.
4. Copie o UUID de cada conta e autorize no SQL Editor (substitua o UUID de exemplo):

```sql
insert into public.catalog_managers(user_id)
values ('00000000-0000-0000-0000-000000000000')
on conflict do nothing;
```

Para revogar, o administrador remove a associação pelo SQL Editor. Só ter conta no Auth não autoriza gestão. A aplicação verifica essa associação em cada operação de escrita.

## 2. Configurar o site

Edite `dist/config.js`:

```javascript
window.IFBA_CONFIG = Object.freeze({
  supabaseUrl: 'https://SEU-PROJETO.supabase.co',
  supabaseKey: 'SUA_CHAVE_PUBLICA_PUBLISHABLE_OU_ANON',
  pythonApiUrl: 'https://SEU-SERVIDOR-PYTHON'
});
```

Use URL do projeto e chave pública publishable ou anon legada. **Não use service_role, sb_secret_ ou senha do banco.** O acesso é protegido por RLS, JWT do usuário e funções SQL que verificam gestores. A sessão fica em sessionStorage e é renovada enquanto a página a utiliza. Nunca publique arquivos `.env` ou logs com tokens.

Sirva `dist/` por HTTP(S). Para experimentar sem Python: `python -m http.server 8000 --directory dist`, depois abra `http://localhost:8000/gestao.html`. Nesse caso deixe `pythonApiUrl` vazio e importe JSON já normalizado.

## 3. Executar Python pelo painel

O navegador não executa Python diretamente. O botão **Processar com Python** envia o JSON ao endpoint autenticado `POST /api/emec/validate`, que executa somente o normalizador fornecido. O servidor verifica o usuário e sua permissão no Supabase, normaliza e devolve os dados. A prévia e a gravação continuam nas funções do banco, usando o JWT do gestor; nenhuma chave administrativa é necessária.

No terminal, na raiz do projeto:

```bash
export SUPABASE_URL='https://SEU-PROJETO.supabase.co'
export SUPABASE_PUBLISHABLE_KEY='SUA_CHAVE_PUBLICA'
export ALLOWED_ORIGINS='http://localhost:8000,http://127.0.0.1:8000'
python python/server.py
```

Configure `pythonApiUrl: 'http://localhost:8000'` para desenvolvimento e abra `http://localhost:8000/gestao.html`. O servidor também entrega os arquivos de `dist/`. As variáveis são lidas do ambiente; o arquivo `.env.example` é um modelo, não é carregado automaticamente.

Em produção, use um servidor WSGI como Gunicorn atrás de proxy HTTPS; o servidor de desenvolvimento não é adequado para exposição pública:

```bash
python -m pip install gunicorn
PYTHONPATH=python gunicorn server:application --bind 127.0.0.1:8000 --workers 2
```

Defina `ALLOWED_ORIGINS` com a origem exata do catálogo (protocolo e porta, sem barra final), limite o corpo das requisições a 2 MB no proxy e configure limites de requisições. A prévia hospedada em Sites entrega arquivos estáticos; para o botão Python funcionar nela, hospede este backend separadamente e informe sua URL HTTPS. Também é possível hospedar tudo no servidor institucional.

## 4. Importação e-MEC

O formato JSON deste projeto é um contrato próprio, **não uma alegação de exportação ou API oficial do e-MEC**. O script não coleta dados da internet nem contorna CAPTCHA. A equipe deve obter legitimamente os dados, conferir a origem e organizar o arquivo conforme `dist/examples/emec-exemplo.json`. A validação da URL não comprova que o valor consta na fonte: essa conferência é responsabilidade do gestor.

Campos obrigatórios por curso:

| Campo | Conteúdo |
|---|---|
| ies_code | `599`, identificação do IFBA no e-MEC |
| emec_code | Código numérico do curso, chave de correspondência |
| emec_name | Nome no cadastro e-MEC |
| campus | Nome padronizado do campus |
| degree | Bacharelado, Licenciatura, Tecnológico ou Área Básica de Ingresso (ABI) |
| modality | Presencial, A distância ou Semipresencial |
| annual_authorized_seats | Inteiro, inclusive zero; nunca usar vagas de um edital Sisu |
| emec_source_url | URL HTTPS em emec.mec.gov.br |
| emec_checked_at | Data da consulta, AAAA-MM-DD |

Opcionais: `municipality` e `emec_status`. O normalizador aceita aliases como `codigo_curso`, `nome_curso`, `grau`, `modalidade`, `vagas_anuais_autorizadas`, `url_emec`, `data_consulta`; aceita datas DD/MM/AAAA. Código da IES, fonte e data podem ser valores comuns no objeto que contém `courses`/`cursos`. O exemplo inclui dois cursos consultados em 28/10/2026 e precisa de nova conferência antes do uso institucional.

Via terminal:

```bash
python python/emec_import.py entrada.json --output normalizado.json
```

Depois, no painel: **Importar e-MEC → escolher normalizado.json → Validar JSON → conferir prévia → aplicar**. Alternativamente envie o JSON de origem e escolha **Processar com Python**, com o servidor configurado. Arquivos de até 2 MB e 500 registros por lote. A exportação editorial do painel é para análise/cópia dos dados; não é entrada do importador e-MEC nem substitui backup completo do banco.

Regras da gravação:

- Cursos novos entram como rascunho. Revise e publique no cadastro.
- Cursos existentes atualizam somente nome regulatório, vagas anuais, situação, fonte e data. Nome de divulgação, campus, textos, contatos, links e publicação são preservados.
- Código duplicado, identidade divergente (campus/grau/modalidade), consulta mais antiga, data inválida ou vagas inválidas rejeitam o lote inteiro.
- A aplicação é atômica. Revisões impedem aplicar uma prévia após alterações concorrentes. Revalidar resolve a divergência sem sobrescrever silenciosamente.
- Reimportar dados idênticos não altera os cursos; registra a execução no histórico.
- Arquivamento retira o curso do catálogo público sem apagar seu histórico.

## 5. Verificação

```bash
python -m unittest discover -s tests -v
node --check dist/api.js
node --check dist/app.js
node --check dist/gestao.js
```

Os testes locais cobrem normalização, rejeição de lotes, fontes, datas, autorização do serviço com respostas simuladas, CORS e travessia de diretórios. Cadastro, salvamento, prévia, aplicação de importação e histórico foram verificados no navegador em demonstração. A migração SQL foi executada em PostgreSQL embarcado (PGlite), com testes de RLS, autorização, preservação editorial, idempotência, revisões e rollback atômico. Para repetir: `npm install --no-save @electric-sql/pglite` e `node tests/test_database.mjs`. O Auth foi simulado nesses testes; não houve conexão a um projeto Supabase real. A conexão com um projeto Supabase real depende da configuração da instituição e deve passar por homologação:

1. Anônimo vê apenas cursos publicados e não consegue executar gravações.
2. Conta sem associação em catalog_managers não pode gerir, importar ou ler auditoria.
3. Gestor cadastra, publica e arquiva; o catálogo acompanha essas alterações.
4. Duas abas editando a mesma revisão: a segunda gravação é rejeitada.
5. Lote válido é aplicado; reimportar não altera cursos; lote com um erro não aplica nenhum registro.
6. Importar depois de editar uma descrição preserva a descrição.
7. Token inválido e origem não autorizada são rejeitados pelo servidor Python.

Documentação: https://supabase.com/docs/guides/database/postgres/row-level-security e https://supabase.com/docs/guides/api/api-keys.

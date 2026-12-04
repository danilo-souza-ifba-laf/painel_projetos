# Validação da versão 0.1 — 04/11/2026

Executado:

- Verificação sintática de `app.js` com Node: aprovada.
- Oito verificações automatizadas do frontend: total 2.070, reimportação idempotente, matrícula duplicada, conflito de origem com ajuste manual, ausente na importação, associação de disciplina, conservação de totais e filtro de substitutos: aprovadas.
- PHP 8.3: verificação sintática de todos os arquivos PHP: aprovada.
- Testes do núcleo PHP com PDO/SQLite em memória, usando os dois JSONs reais: importação de 2.070 registros, reimportação, detecção de conflito, preservação do ajuste manual, sinalização de ausentes sem exclusão e rejeição de duplicidade: aprovados.
- Navegador: carregamento de 1.743 efetivos e 327 substitutos, cadastro de área, associação de Ciência da Computação, matriz com total 2.070 e conferência visual do painel: aprovados. A associação usada no teste não foi incorporada aos dados iniciais entregues.

Não executado neste ambiente:

- PostgreSQL real, construção do Docker e autenticação ponta a ponta via HTTP.
- Testes concorrentes com vários usuários, testes de carga, restauração de backup PostgreSQL e avaliação em dispositivos móveis reais.

A homologação no ambiente de destino deve cobrir esses pontos antes do uso institucional. O teste com SQLite valida o núcleo de negócio e as consultas compartilhadas, mas não substitui o teste de implantação PostgreSQL.

Para reproduzir:

```sh
node --check public/app.js
node tests/frontend.cjs
php tests/backend.php
```

O teste PHP usa `pdo_sqlite` apenas para banco temporário; produção utiliza `pdo_pgsql`. Para verificar sintaxe, use `php -l` em cada arquivo PHP.

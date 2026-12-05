# Resultado do teste da migração para Next.js

**Veredito: dá para seguir.** As cinco dúvidas terminaram em "funciona". O teste usou Next 16.4.6, em 2026-11-28, só nesta máquina. Nada foi para a VPS.

## As cinco dúvidas

| Dúvida | Veredito | Evidência |
| ------ | -------- | --------- |
| O Next usa o banco e os serviços atuais | funciona | `connectionHealth`, `resolveSession` e o esquema são importados de `src/`, sem mudar nenhum import (C1). O Next não migra o banco (C2). 100 pedidos que gravam, com outro processo gravando junto, sem erro de banco ocupado (C3) |
| O login atual vale no Next | funciona | Cookie do `/login` do Fastify, logout, troca obrigatória de senha, admin, loja inativa e renovação do cookie (C5 a C10). Ação com origem de outro host é recusada (C11) |
| Uma tela consulta estado e QR no worker | funciona | Oito estados, QR, conectar e desconectar com a API interna real e WhatsApp falso, nos testes e no navegador. Com o Baileys real, o QR apareceu atrás do Caddy |
| O Caddy divide as rotas | funciona | Compose local: rotas do Next e do Fastify, API interna fechada por fora e Next recriado sem reiniciar o worker (C24 a C27) |
| A CSP funciona com nonce | funciona | Nonce novo por resposta, em todos os scripts, sem `unsafe-inline` nem `unsafe-eval`. `style-src` continua `'self'`. Zero violações no navegador (C28 a C31) |

## O que a verificação independente achou

A primeira versão foi reprovada, com cinco achados, todos corrigidos depois:

| Achado | Correção |
| ------ | -------- |
| `/_next/staticx` entregava HTML sem CSP, `nosniff` e `Referrer-Policy` | O proxy exclui só a pasta `_next/static/` |
| Uma única falha do worker parava a atualização da tela | A tela continua consultando (NEXT-07, critério novo) |
| O aviso de silêncio da conexão não tinha teste | Incluído no C1 |
| O comportamento no navegador só tinha conferência manual | Testes com Playwright (C14 a C16, C30, C34) e uma ação atrás do Caddy |
| O Caddy mandava `/PAINEL/WHATSAPP` ao Next | Expressão que diferencia maiúsculas |

## Não provado

- **Parear um número de verdade.** Só o QR foi exibido. "Conectado" e "Desconectar" foram testados com o WhatsApp falso.
- **Carga e memória reais.** Com poucos pedidos e nenhuma loja conectada: Next 100 MiB, worker 275 MiB, Caddy 45 MiB. Falta medir com lojas conectadas e comparar com a memória da VPS.
- **Bibliotecas de componentes.** A que injetar estilo na página esbarra no `style-src 'self'`. Testar antes de escolher.
- **Página de erro geral do Next.** Só a 404 foi testada. A padrão de erro precisa da mesma conferência.
- **Deploy na VPS**, inclusive a ordem entre migração, worker e Next.

## Ajustes no código atual

| Ajuste | Onde |
| ------ | ---- |
| API interna do WhatsApp, em porta própria, desligada sem token | `src/internalApi.ts`, `src/server.ts`, `src/config.ts` |
| Abrir o banco sem migrar | `src/db/client.ts` |
| Nome e atributos do cookie movidos para o serviço de login | `src/services/auth.ts`, `src/routes/auth.ts` |
| CSP em um módulo usado pelos dois apps | `src/lib/csp.ts`, `src/app.ts` |
| Teste de filtro por data corrigido para o fuso da loja | `test/convListScreen.test.ts` |
| Dependências do Next, do React e do Playwright (só desenvolvimento), scripts `web:*` e `test:web` | `package.json` |

## Problemas encontrados

| Problema | Solução no teste |
| -------- | ---------------- |
| O `tsconfig.json` criado pelo Next quebra os imports `.js` de `src/` | `nodenext` em `web/`, com extensão nos imports |
| A configuração lida na carga do módulo quebra o `next build` | Leitura no primeiro uso |
| O proxy recusa redirecionamento relativo | Endereço absoluto no código; o cabeçalho sai relativo, também atrás do Caddy |
| Server Components não gravam cookie | A renovação da sessão fica no `proxy.ts` |
| A 404 padrão do Next usa estilo embutido, que a CSP bloqueia | Página 404 própria |
| O relógio do WSL2 salta cerca de 3,6 s | Testes medem duração com `performance.now()` |
| Um teste antigo falhava à noite (data em UTC) | Corrigido |
| Na 404, o Next troca `Cache-Control: no-store` por `private, no-cache, no-store, max-age=0, must-revalidate` | Aceito: mantém `no-store`. A tela envia o valor exato |

## Antes de levar a produção

- **A imagem de produção cresce.** O `Dockerfile` atual ainda builda nesta branch, mas foi de 574 MB para 993 MB só por instalar as dependências do Next. A imagem do teste tem 1,44 GB, porque não remove as de desenvolvimento. A migração precisa de imagens separadas ou enxutas (a saída `standalone` do Next é uma opção a testar).
- **Esta branch não deve entrar na `master` como está.** Ela leva as dependências para a produção sem usar o Next lá.
- **Publicação.** Atualizar só o Next exige recriar só o serviço dele. Mudança de banco exige publicar o worker antes.
- **API interna fora do Docker.** Ela escuta no mesmo `HOST` do servidor, `0.0.0.0` por padrão. O token protege, mas vale prender em `127.0.0.1` no desenvolvimento.
- **AD-001.** Continua valendo. Tirar as telas do Fastify, para ele virar só worker, pede uma decisão nova.

## Estimativa da migração

**Mantida: 3 a 5 semanas para uma pessoa em tempo integral, ou 1 a 2 semanas com o Claude programando e você revisando.** Não inclui interatividade nova, que ainda não foi definida.

**O que sustenta:**
- Os riscos que podiam aumentar o prazo não se confirmaram: imports, banco em dois processos, login, CSP e comunicação com o worker.
- A base já existe: sessão, CSP, cliente da API interna, Compose local e testes contra o build de produção.
- Em sentido contrário, entram imagens de produção, deploy em dois serviços e testes de tela no navegador.

**Limite:** é julgamento, não medição. O teste migrou uma tela pequena, sem visual, menu ou alertas. Isso não permite calcular o ritmo das telas grandes (admin e conversas). Vale rever o número depois da lista de contatos.

**Próximo passo sugerido:** definir a interatividade e especificar a primeira etapa, com a lista de contatos, o menu, o visual e os alertas.

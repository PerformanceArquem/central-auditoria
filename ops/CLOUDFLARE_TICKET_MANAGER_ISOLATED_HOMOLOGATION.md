# Homologação isolada do Ticket Manager no Cloudflare

**Estado:** análise somente leitura concluída; nenhuma rota operacional publicada e nenhum banco conectado.

## Conclusão de segurança

A rota Vercel `api/ticket-manager.js` não pode ser copiada diretamente para um Worker operacional. Ela usa `SUPABASE_SERVICE_ROLE_KEY` no servidor e executa operações compartilhadas nas tabelas `tm_tickets` e `tm_state`. O mesmo endpoint também delega as operações de monitoria para quatro handlers distintos.

A migração deve ocorrer somente depois de provisionar um projeto Supabase de homologação separado do projeto de produção. Não reutilizar URL, chaves, tabelas, snapshots ou dados do projeto de produção.

## Contrato identificado na rota principal

| Método | Ação | Operação | Tabela |
|---|---|---|---|
| GET | `loadTickets` | Lista páginas de chamados, até 150 por página | `tm_tickets` |
| GET | `changes` | Lista alterações desde uma data, até 1.000 linhas | `tm_tickets` |
| GET | `loadState` | Lê configurações compartilhadas | `tm_state` |
| POST | `upsertTickets` | Grava/atualiza de 1 a 5 chamados por lote | `tm_tickets` |
| POST | `saveState` | Atualiza configurações compartilhadas filtradas | `tm_state` |

A rota ainda delega `monitoria=reviews`, `candidates`, `movidesk` e `zenvia` para handlers separados. Essas quatro superfícies não devem ser consideradas migradas pelo simples transporte da rota principal.

## Controles existentes que precisam ser preservados

- Validar o JWT no Supabase antes de qualquer operação.
- Aplicar allowlist de e-mails autorizados.
- Não expor a service-role key ao navegador; mantê-la exclusivamente como secret do Worker de homologação.
- Limitar o lote de gravação a cinco chamados e validar cada identificador.
- Preservar os limites de payload: 250 KB por lote de chamados e 1 MB para estado compartilhado.
- Remover campos sensíveis de estado (`token`, `key`, `secret`, `password`, `senha`).
- Manter respostas sem cache e não registrar bearer token, credenciais ou conteúdo dos chamados nos logs.
- Preservar a normalização Unicode apenas na cópia serializada, sem alterar os objetos em memória.
- Adicionar rate limiting fail-closed antes de operações de gravação e leitura em lote.
- Restringir métodos e ações explicitamente; ação desconhecida deve falhar sem acesso ao banco.

## Plano de homologação isolada

1. Criar um projeto Supabase exclusivo de homologação, sem importar dados pessoais ou chamados reais.
2. Criar nele apenas o esquema mínimo necessário para `tm_tickets` e `tm_state`, com dados sintéticos.
3. Definir credenciais exclusivas desse projeto; nunca copiar secrets de produção.
4. Criar handler Worker separado, com validação JWT, allowlist, limites de payload, rate limit e operações estritamente enumeradas.
5. Executar testes unitários com mocks para autenticação, ACL, limites, Unicode, paginação, gravação e erros.
6. Executar integração somente contra o Supabase isolado, usando registros sintéticos.
7. Testar separadamente os quatro handlers de monitoria antes de migrar qualquer um deles.
8. Manter a rota Vercel e o projeto Supabase de produção sem alterações até aprovação explícita de paridade e rollback.

## Bloqueios para esta etapa

- Não existe ainda um projeto Supabase isolado identificado e autorizado para esta homologação.
- Não foi encontrada, na lista de migrations versionadas, uma migration explícita que crie o esquema base `tm_tickets` e `tm_state`; confirmar a origem e o DDL dessas tabelas antes de criar o banco de testes.
- A rota atual usa service-role para acesso compartilhado; é necessário revisar o modelo de autorização e a política de dados antes de reproduzir esse padrão no Worker.
- Não publicar Worker, configurar secrets, executar SQL ou alterar cron nesta etapa.

## Critério de aceite

A migração só pode ser considerada homologada quando os testes sintéticos e os testes de integração no projeto isolado passarem, nenhuma chamada alcançar produção, as operações de gravação forem verificadas e o limite de consumo estiver configurado. A publicação operacional e qualquer corte da Vercel exigem autorização explícita separada.


## Resultado da investigação do histórico Git

Consulta realizada no histórico do caminho `api/ticket-manager.js` e na árvore completa de arquivos de `main`:

- A API foi introduzida no histórico em **03/11/2026**, inicialmente nos commits `8b5b09c8` e `2fbf4d7b`; a autenticação foi adicionada em `9a12939a` (04/11/2026).
- A versão atual evoluiu com correções de validação/diagnóstico JSON, Unicode e sincronização do histórico de Inteligência.
- A pasta versionada `supabase/migrations` contém migrations de recursos posteriores (histórico de cobranças, monitoria, inspeção de chamados e auditoria), mas **não contém migration de criação das tabelas base `tm_tickets` ou `tm_state`**.
- A busca pela árvore atual do repositório não encontrou arquivo SQL de instalação ou schema com essas duas tabelas.
- Portanto, o histórico versionado confirma a evolução da API, mas não revela o DDL original nem prova quando/como as tabelas foram criadas no projeto Supabase. A hipótese mais provável é criação manual ou por SQL não versionado, mas isso ainda precisa ser confirmado; não tratar como fato.

### Próxima evidência necessária

Obter o DDL somente por leitura da estrutura do projeto Supabase de produção, sem executar SQL de alteração. Isso exige acesso autorizado à definição das tabelas ou exportação do schema. Se essa leitura não estiver disponível, solicitar o SQL original ao responsável pelo projeto. Depois, revisar o DDL e criar uma migration nova e mínima para o projeto Supabase de homologação isolado, com nomes e credenciais separados e dados inteiramente sintéticos.

**Não consultar nem copiar registros de produção. Não executar DDL no projeto de produção.**


## Contrato estrutural inferido do código (não é DDL confirmado)

A leitura integral da rota api/ticket-manager.js permite delimitar o mínimo que o PostgREST espera. Esta seção separa o que é exigido pelo código do que ainda precisa ser confirmado no banco:

### tm_tickets

| Campo | Evidência no código | Requisito inferido |
|---|---|---|
| id | Filtro on_conflict=id, ordenação por id, filtro/identificador de upsert | Coluna obrigatória e única (ou chave primária); tipo compatível com IDs convertidos para texto |
| data | Seleção select=data; gravação do objeto integral do chamado | Coluna JSON/JSONB adequada para armazenar o objeto |
| updated_at | Gravado em cada upsert; filtro gt e ordenação em changes | Coluna temporal comparável a timestamp, atualizada em cada gravação |

### tm_state

| Campo | Evidência no código | Requisito inferido |
|---|---|---|
| id | Filtro id=eq.shared e on_conflict=id | Coluna única (ou chave primária), compatível com o identificador textual fixo shared |
| state | Selecionado e gravado como objeto JSON | Coluna JSON/JSONB |
| updated_at | Selecionado e gravado em cada atualização | Coluna temporal |

### Limites desta inferência

- O código não prova os tipos SQL exatos, nulabilidade, defaults, índices adicionais, constraints, triggers, políticas RLS, grants ou schema onde as tabelas residem.
- A rota pressupõe que id aceite conflito via on_conflict=id; portanto, precisa haver constraint única/PK compatível em cada tabela.
- O identificador de estado é exatamente shared; o conteúdo salvo é filtrado para chaves md_* com valores string, excluindo nomes que indiquem segredo.
- O tamanho máximo aceito pelo handler é de 250.000 bytes por lote de chamados e 1.000.000 bytes para o objeto de estado, mas isso é limite de aplicação, não limite de coluna comprovado.

**Uso permitido:** este contrato serve para orientar revisão e preparar testes/migration no banco isolado. Não deve ser usado para afirmar que o DDL de produção foi descoberto nem para executar qualquer alteração em produção.


## Inventário dos quatro handlers de monitoria

Levantamento estático dos handlers chamados por `api/ticket-manager.js`. Não houve chamadas aos serviços externos nem acesso ao banco.

### Dependências por handler

| Handler | Tabelas e recursos identificados | Operações |
|---|---|---|
| `reviews` | `audit_users`, `audit_monitoria_reviews`, `audit_monitoria_alerts`, `audit_monitoria_manager_routes`, `audit_monitoria_review_revisions`; Storage bucket privado `monitoria-chat-evidence`; RPCs `audit_monitoria_exclude_review` e `audit_monitoria_revise_approved` | Criar, listar, aprovar, revisar, excluir/arquivar, ciência de alertas, roteamento por setor e upload/download de PDF de chat |
| `candidates` | `audit_users`, `audit_direct_appointments`, `audit_direct_tickets`, `audit_support_chat_times`, `audit_monitoria_reviews`; RPC `audit_monitoria_chat_candidates_full` | Consulta somente leitura de elegibilidade de chats e seleção de candidatos; período limitado e sem gravar monitoria |
| `movidesk` | `audit_users`, `audit_direct_tickets`; API externa Movidesk `/public/v1/tickets` | Consulta somente leitura de detalhes/ações do chamado; não garante histórico integral de chat |
| `zenvia` | `audit_users`, `audit_monitoria_reviews`, `audit_monitoria_manager_routes`, `audit_monitoria_extension_links`, `audit_direct_appointments`, `audit_email_recipients`; API externa Zenvia Voice | Consulta de ramais, chamadas e gravações; cadastro/desativação manual de vínculo ramal-colaborador |

### Migrations versionadas relevantes

Foi encontrada uma migration base de monitoria em `20261117170000_monitoria_reviews_and_internal_alerts.sql`, que cria `audit_monitoria_manager_routes`, `audit_monitoria_reviews` e `audit_monitoria_alerts`, com trigger de alerta crítico e RLS sem acesso direto de `anon`/`authenticated`.

Migrations posteriores adicionam:

- `20261202201921_monitoria_exclusion_audit_archive.sql`: schema privado `monitoria_private`, tabela de arquivo `excluded_reviews` e RPC de exclusão/arquivamento.
- `20261203133530_monitoria_chat_candidates_full_period.sql`: RPC `audit_monitoria_chat_candidates_full`, dependente das tabelas de agendamentos, chamados e tempos de chat já existentes.
- `20261203183243_monitoria_approved_review_revisions.sql`: tabela `audit_monitoria_review_revisions` e RPC de revisão aprovada com trilha de auditoria.

As migrations não criam todas as tabelas lidas pelos handlers. `audit_users`, `audit_direct_appointments`, `audit_direct_tickets`, `audit_support_chat_times` e `audit_email_recipients` são dependências pré-existentes neste recorte; seus DDLs, constraints e dados de referência precisam ser identificados separadamente antes de reproduzir o módulo.

### Implicações para homologação

1. O módulo de monitoria não é apenas uma extensão de `tm_tickets`/`tm_state`: requer um conjunto de tabelas de auditoria, duas RPCs de revisão/arquivamento, uma RPC de seleção de candidatos e um bucket privado de PDF.
2. A autenticação usa JWT do usuário, mas os handlers consultam o banco com service-role. O Worker deverá manter esse segredo somente no servidor, aplicar ACL equivalente a `audit_users` e limitar cada ação; não expor acesso direto ao navegador.
3. O handler Zenvia depende de `ZENVIA_VOICE_ACCESS_TOKEN`; o handler Movidesk depende das credenciais Movidesk. Nenhuma dessas credenciais deve ser copiada para o preview estático ou para ambiente compartilhado.
4. O bucket `monitoria-chat-evidence` é provisionado sob demanda pelo handler, privado, limitado a 3 MiB e somente PDF. Em homologação, usar bucket distinto e arquivos fictícios.
5. O fluxo de candidatos depende de dados sincronizados de tickets, apontamentos/agendamentos e tempos de chat. Sem fixtures sintéticas coerentes nessas tabelas, os testes de elegibilidade não serão representativos.
6. As migrations acima devem ser revisadas como referência de estrutura, não executadas em produção. Antes de aplicá-las em homologação, confirmar as dependências-base e validar a compatibilidade com a versão de schema isolada.

**Conclusão desta etapa:** já existe base versionada para parte do módulo de monitoria, mas ainda não há evidência suficiente para criar o banco completo. O próximo bloqueio é localizar o DDL das tabelas pré-existentes e mapear os campos efetivamente consumidos em cada uma. Nenhum SQL foi executado e nenhum secret foi configurado.


## Mapa de campos consumidos nas tabelas-base

Levantamento estático dos quatro handlers. Os campos abaixo são os efetivamente solicitados ao PostgREST ou usados nos filtros. Isso descreve o contrato de leitura observado, não substitui o DDL completo.

| Tabela | Campos observados | Filtros/uso identificados | Situação do DDL |
|---|---|---|---|
| `audit_users` | `user_id`, `role`, `is_active` | Autorização: usuário ativo; papéis e vínculo de gestor/admin | Não localizado nas migrations revisadas |
| `audit_direct_tickets` | `ticket_id`, `payload` | Consulta por ID; payload JSON com `actions` para validar interações do chat | Não localizado nas migrations revisadas |
| `audit_direct_appointments` | `collaborator_name`, `ticket_id`, `appointment_date`, `sector` | Setor Suporte; período; colaborador; relacionamento de chamados e pessoas/ramais | Não localizado nas migrations revisadas |
| `audit_support_chat_times` | `ticket_id`, `owner_name` | Confirma proprietário único do chat por chamado | Não localizado nas migrations revisadas |
| `audit_email_recipients` | `email`, `name`, `collaborator_name` | Associação de pessoas para resolver colaborador e ramal | Não localizado nas migrations revisadas |
| `audit_monitoria_extension_links` | `extension_id`, `collaborator_name`, `active`, `confirmed_at`, `updated_at` | Vínculo manual de ramal; filtro por ramal e ativo | Não localizado nas migrations revisadas |

### Observações de integridade e dados necessários

- `audit_direct_tickets.payload` precisa ser JSON compatível com o formato de ações esperado pelo handler: array em `payload.actions`, com campos de descrição/descrição HTML e indicador de exclusão.
- `audit_direct_appointments` precisa fornecer ao menos setor, colaborador, número do chamado e data do apontamento/agendamento. O fluxo de candidatos exige setor `Suporte` e período de até 366 dias.
- `audit_support_chat_times` é usado para confirmar que todos os registros de proprietário encontrados para um chamado correspondem ao colaborador selecionado; dados ambíguos excluem o candidato.
- `audit_users.user_id` é comparado ao `sub` do JWT e precisa ter relacionamento confiável com `auth.users`; `role` e `is_active` controlam a autorização dos endpoints.
- `audit_monitoria_extension_links` guarda associação manual de ramal e colaborador. Não criar vínculos presumidos; homologação deve usar ramais e nomes inteiramente fictícios.
- `audit_email_recipients` é usado como fonte auxiliar de nomes/e-mails. Em homologação, substituir por registros fictícios e não enviar mensagens.

### Lacunas que permanecem

1. Tipos SQL, PKs/UKs, FKs, índices, defaults, triggers, RLS, grants e policies dessas seis tabelas.
2. DDL e configuração de `audit_users` e `auth.users`/roles necessários à ACL.
3. Estrutura completa do JSON `payload` e amostras sintéticas representativas de actions.
4. Configuração de bucket privado e políticas de Storage. O handler espera `monitoria-chat-evidence`, privado, PDF apenas e limite de 3 MiB; a homologação deve usar outro nome de bucket.
5. DDL de `tm_tickets`/`tm_state` continua sem confirmação, conforme seção anterior.

**Resultado:** o contrato de campos consultados está mapeado; não há base segura ainda para gerar uma migration completa. Próximo passo seguro é obter o DDL/schema-only dessas tabelas ou localizar os arquivos originais de instalação do banco. Nenhum registro, segredo ou dado real foi consultado/copied; nenhum SQL foi executado.


## Evidência adicional: migration proposta para vínculos de ramais

Foi localizado `lib/monitoria-extension-links.sql`. O próprio arquivo se identifica como **migration proposta**, a ser aplicada somente após revisão em banco de teste. Portanto, é evidência versionada da estrutura pretendida, mas não prova que esse DDL foi aplicado em qualquer ambiente.

Estrutura descrita no arquivo:

- `extension_id text`: chave primária, validada por expressão regular para 1 a 14 dígitos.
- `collaborator_name text`: obrigatório, aparado e limitado a 1–160 caracteres.
- `active boolean`: obrigatório, default `true`.
- `confirmed_by uuid`: obrigatório, FK para `auth.users(id)`.
- `confirmed_at timestamptz`: obrigatório, default `now()`.
- `updated_at timestamptz`: obrigatório, default `now()`.
- RLS habilitado; acesso público/anon/authenticated revogado; `service_role` recebe select/insert/update.

O handler de Zenvia lê `extension_id`, `collaborator_name`, `active`, `confirmed_at` e `updated_at`; a coluna `confirmed_by` não aparece nas projeções observadas, mas integra o DDL proposto. **Não executar essa migration** como parte desta etapa e não criar a tabela em produção.

### Resultado da busca por DDL histórico

A árvore completa da branch foi examinada para nomes e caminhos relacionados a SQL, migrations, schema, database, seeds, backups e instalação. Não foram encontrados DDL de criação para `audit_direct_tickets`, `audit_direct_appointments`, `audit_support_chat_times`, `audit_users` ou `audit_email_recipients`. O README também não descreve um processo de instalação dessas tabelas. A migration proposta de ramais é a única evidência adicional localizada nesta busca.

Isso mantém a conclusão: ainda não há material suficiente para gerar um schema isolado fiel de toda a monitoria. Precisamos do dump schema-only ou do pacote de instalação original para as tabelas-base; nenhum acesso ao banco real foi feito.

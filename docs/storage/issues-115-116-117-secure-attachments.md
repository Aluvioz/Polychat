# Issues #115, #116 e #117 — anexos seguros

## Escopo desta implementação

Esta branch parte da \`main\` e mantém as Issues originais sem alterações.

### Upload — #115

- \`POST /api/attachments/upload\` valida sessão e autoria da mensagem.
- Aceita somente extensões/MIME PDF e JPEG, com assinatura e estrutura básica verificadas.
- Limite por arquivo: 10 MiB (10.485.760 bytes).
- PDFs com marcador \`/Encrypt\` são recusados.
- JPEG é reprocessado no nível de segmentos; APP1 (EXIF/XMP, incluindo metadados GPS armazenados nesse segmento) é removido antes do upload.
- Bucket \`attachments\` permanece privado; a chave privilegiada fica no servidor.
- Limite de 5 anexos por mensagem é validado na aplicação e também protegido pelo trigger \`attachments_enforce_message_limit\` já existente no banco.
- Quotas individual e total são verificadas antes do upload. A ausência de configuração TI resulta em bloqueio (\`503\`), sem inventar valores padrão.

### Scanner interno demonstrativo — #117

- \`src/storage/antimalware-scanner.mjs\` implementa o adaptador acadêmico interno \`polychat-demo-antimalware-v1\`.
- Reconhece a assinatura de teste EICAR e produz \`blocked\`; demais arquivos recebem o resultado \`clean\` do mecanismo demonstrativo.
- O estado inicial é \`pending\`; somente a persistência bem-sucedida do resultado atualiza para \`clean\`, \`blocked\` ou \`inconclusive\`.
- Falha ao persistir o resultado deixa o registro em \`pending\`; o download comum recusa qualquer estado diferente de \`clean\`, salvo liberação excepcional auditada.
- **Limitação essencial:** o mecanismo EICAR é um simulador de fluxo e não detecta malware genérico. Não deve ser apresentado como antivírus real nem como homologação de segurança FORD. A classificação \`clean\` significa apenas que a assinatura EICAR não foi encontrada pelo demonstrador.

### Download — #116

- \`GET /api/attachments/:attachmentId/download\` faz proxy server-side do objeto privado.
- Não entrega URL pública nem URL assinada bearer ao navegador.
- Cada requisição revalida a sessão e, para usuário comum, depende da policy RLS \`attachments_select_authorized\` / \`private.can_read_attachment\`, consultando membership vigente.
- A remoção de membership bloqueia novas requisições feitas com o mesmo identificador. Bytes já entregues ou transferências iniciadas antes da remoção não podem ser recolhidos retroativamente.
- A estratégia segue o parecer técnico registrado na ADR-008: proxy autenticado em vez de URL assinada bearer. Assim, não há link temporário autônomo de 5 minutos; cada acesso depende da sessão vigente e de nova consulta RLS.
- Cache privado desabilitado (\`private, no-store\`), \`nosniff\` e auditoria \`attachment_downloaded\`.
- TI ativo pode inspecionar anexos durante investigação; o acesso é identificado no metadata da auditoria.

### Administração TI

- \`POST /api/admin/attachments/quotas\` configura \`quotaBytes\` para um \`profileId\` e/ou \`capacityBytes\` global.
- \`POST /api/admin/attachments/:attachmentId/release\` exige TI ativo, justificativa de 10 a 500 caracteres, grava o autor/data/motivo sem sobrescrever o resultado original do scanner e registra \`attachment_released\`.
- Os dois endpoints verificam o perfil no servidor; não confiam em papel enviado pelo cliente.
- A configuração é registrada como \`configuration_changed\` na tabela append-only \`audit_events\`.

## Migration

\`20261130195000_issue_117_attachment_scan_and_release.sql\`:
- Define \`pending\` como estado inicial e restringe os estados conhecidos.
- Adiciona metadados separados para liberação excepcional.
- Não altera policies de leitura do bucket nem abre acesso direto ao Storage.
- Deve ser aplicada pelo fluxo de migrations aprovado antes de validar a branch em ambiente Supabase. Não foi aplicada nesta execução.

## Quotas — estado inicial do ambiente consultado

Na consulta ao Polyford de desenvolvimento:
- \`public.attachment_user_quotas\` não tinha linhas configuradas.
- \`public.attachments\` não tinha anexos armazenados.
- A tabela \`attachment_storage_capacity\` existe, mas não foi encontrada configuração ativa de capacidade.
- Por segurança, upload permanece indisponível até que TI configure quota do usuário e capacidade global pelo endpoint administrativo.

## Testes e evidências

Foram adicionados casos unitários para:
- PDF válido e PDF com \`/Encrypt\`;
- JPEG estruturado e JPEG com segmento truncado;
- incompatibilidade de extensão/MIME;
- formato vedado, arquivo vazio e acima de 10 MiB;
- saneamento de nome;
- limite de cinco anexos;
- assinatura EICAR bloqueada e entrada inválida inconclusiva.

**Não declarar testes executados nesta branch:** o ambiente desta execução não disponibilizou checkout local para rodar \`npm test\`, \`npm run lint\`, \`npm run typecheck\` ou \`npm run build\`. Os checks do GitHub Actions e o Preview Vercel precisam validar o HEAD da PR.

## Pendências que permanecem explícitas

1. O demonstrador EICAR não substitui antivírus genérico. Para uma simulação acadêmica é suficiente para exercitar estados e bloqueios, mas não representa proteção real.
2. Não foi criado job de backup/restauração dos objetos. A regra de backup diário por 12 meses continua pendente de implementação e teste operacional, sem presumir que backup do banco inclua Storage.
3. Não foi executada homologação ponta a ponta com arquivos reais e contas distintas no Polyford.
4. A configuração de quotas deve ser realizada por TI em ambiente de teste antes do primeiro upload.
5. A tela de histórico/composição recebeu seleção múltipla de PDF/JPEG e download dos anexos limpos. Ainda precisa de homologação visual/acessível e teste ponta a ponta no navegador.
6. A migration deve ser aplicada e validada em ambiente de desenvolvimento/homologação; não alterar histórico remoto nem aplicar diretamente em produção nesta etapa.

## Segurança e publicação

- Não há integração com scanner SaaS nem envio de arquivos para serviço externo.
- Nenhuma chave privilegiada é enviada ao navegador.
- Nenhuma Issue foi editada.
- Nenhuma PR não merged foi usada como base.
- Nenhuma migration foi aplicada ao projeto remoto nesta etapa.
- A PR deve permanecer Draft para SQA e Tech Lead. O deploy de produção deve ser único, após aprovação e merge; o Preview de PR serve apenas à validação isolada.

# Issues #115, #116 e #117 — anexos seguros

## Implementação

A branch parte de \`main\` (sem commits de PRs não merged) e mantém as Issues originais sem alterações.

### Upload — #115

- \`POST /api/attachments/upload\` exige sessão válida e autoria da mensagem.
- Aceita somente PDF/JPEG, valida extensão, MIME, assinatura e estrutura básica.
- Limite de 10 MiB por arquivo; limite de 5 anexos por mensagem validado na aplicação e pelo trigger já existente \`attachments_enforce_message_limit\`.
- PDF com marcador \`/Encrypt\` é recusado.
- JPEG tem segmentos APP1 removidos antes do armazenamento (EXIF/XMP, incluindo GPS quando presente nesse segmento).
- Bucket \`attachments\` permanece privado; credenciais privilegiadas não chegam ao navegador.
- Quota individual e capacidade global são exigidas; ausência de configuração TI bloqueia o upload. O trigger novo no banco usa locks consultivos para impedir estouro por uploads concorrentes.
- Restrições SQL também limitam tamanho e MIME; caminhos de objeto são gerados pelo servidor com UUID e permanecem no bucket privado.

### Scanner demonstrativo — #117

- \`src/storage/antimalware-scanner.mjs\` fornece o adaptador acadêmico interno \`polychat-demo-antimalware-v1\`.
- Reconhece a assinatura EICAR e retorna \`blocked\`; arquivos sem essa assinatura recebem \`clean\` pelo demonstrador.
- O registro nasce \`pending\`; falha ao persistir resultado mantém \`pending\`, que não pode ser baixado por usuário comum.
- Trigger SQL impede cliente autenticado de forjar \`clean\`, alterar resultado/data de scan ou gravar liberação excepcional. Esses campos são server-managed.
- **Limitação essencial:** EICAR é uma assinatura de teste, não um antivírus genérico. O mecanismo não detecta malware arbitrário. \`clean\` significa somente “assinatura EICAR não encontrada pelo demonstrador”; não representa certificação ou proteção real da Ford.

### Download — #116

- \`GET /api/attachments/:attachmentId/download\` entrega o arquivo por proxy server-side.
- Não emite URL pública nem signed URL bearer; cada requisição autentica novamente e, para Usuário, depende de RLS \`attachments_select_authorized\` / \`private.can_read_attachment\` e membership vigente.
- Remover o participante bloqueia novas requisições. Bytes já entregues ou transferências iniciadas não podem ser recolhidos retroativamente.
- A estratégia segue a ADR-008: proxy autenticado em vez de URL assinada. Portanto não há link autônomo com expiração de 5 minutos; a autorização é revalidada a cada chamada.
- Resposta usa \`private, no-store\`, \`nosniff\` e auditoria \`attachment_downloaded\`.
- TI ativo pode inspecionar anexos durante investigação; o acesso fica identificado na auditoria.

### Administração TI e interface

- \`POST /api/admin/attachments/quotas\`: TI ativo configura quota individual (\`profileId\`, \`quotaBytes\`) e/ou capacidade global (\`capacityBytes\`).
- \`POST /api/admin/attachments/:attachmentId/release\`: TI ativo exige justificativa de 10–500 caracteres, grava autor/data/motivo sem sobrescrever o resultado original e registra \`attachment_released\`.
- Mudanças de quota/capacidade geram \`configuration_changed\`; downloads geram \`attachment_downloaded\`.
- Tela de conversa recebeu seleção múltipla PDF/JPEG, status de análise, retry de upload e links de download protegidos.
- No fluxo atual, o anexo é enviado após a persistência de uma mensagem de texto; envio de arquivo sem texto não foi habilitado porque exigiria alterar o contrato transacional do serviço de mensagens.

### Viabilidade de áudio

- Tecnicamente, o mesmo modelo privado de Storage e metadados por mensagem poderia suportar áudio no futuro.
- A baseline aprovada nesta entrega permite somente PDF/JPEG; portanto áudio não foi habilitado, não foram adicionados MIME/codecs, limites de duração/tamanho ou player.
- Para uma implementação posterior seriam necessárias decisões explícitas de PO/FORD sobre formatos, duração, tamanho, retenção, análise antimalware e experiência de reprodução.
- Conclusão desta análise: viável em princípio, mas fora do escopo autorizado e não implementado.

## Migration

\`20261130195000_issue_117_attachment_scan_and_release.sql\`:
- Estados \`pending\`, \`clean\`, \`blocked\`, \`inconclusive\`.
- Metadados de liberação excepcional separados do resultado original.
- Proteção contra estado de scan forjado por cliente.
- Validação de MIME, tamanho e escopo de \`storage_reference\`.
- Trigger transacional de quota individual e capacidade global.
- Não abre acesso direto ao bucket nem altera as policies de leitura existentes.

## Estado observado no Supabase de desenvolvimento

- Bucket \`attachments\` já era privado, limite 10.485.760 bytes e MIME PDF/JPEG.
- \`public.attachment_user_quotas\` estava sem linhas.
- \`public.attachment_storage_capacity\` existia, mas sem configuração ativa identificada.
- \`public.attachments\` estava sem registros.
- Trigger de cinco anexos por mensagem já existia e foi preservado.
- A migration desta branch não foi aplicada ao projeto remoto; aguarda a validação isolada do workflow de instalação limpa.

## Testes e validação

Testes unitários cobrem PDF válido/criptografado, JPEG estrutural, JPEG truncado, remoção APP1, MIME/extensão, arquivo vazio/excedente, nome de arquivo, limite de cinco e EICAR.

No commit de código \`f1ab0775\`, o workflow GitHub CI concluiu com sucesso:
- testes automatizados;
- ESLint;
- TypeScript;
- build Next.js;
- smoke test da aplicação.

O Preview Vercel da branch está \`READY\`: \`https://polyford-7hah2db35-polychat1.vercel.app\`.
O workflow de instalação limpa do Supabase e a validação UX/browser ainda precisam concluir para o HEAD mais recente.

## Pendências reais

1. O scanner EICAR não substitui antivírus genérico; permanece como simulador acadêmico declarado.
2. Backup diário/restauração de objetos com retenção de 12 meses não foi implementado nem testado.
3. Quotas individuais e capacidade global precisam ser configuradas por TI em ambiente de homologação antes do primeiro upload.
4. Homologação ponta a ponta com duas contas, membership removida, download, auditoria e liberação TI ainda não foi executada.
5. A interface precisa de revisão visual/acessível e teste browser; envio sem texto não está habilitado.
6. A migration precisa passar pelo workflow de instalação limpa e ser aplicada em desenvolvimento/homologação antes de produção.

## Segurança e publicação

- Nenhuma Issue foi alterada.
- Nenhuma PR não merged foi usada como base.
- Nenhuma migration foi aplicada ao Supabase remoto.
- Nenhuma alteração de produção foi feita.
- PR #213 permanece Draft para SQA e Tech Lead. Produção deve receber um único deploy após aprovação e merge; o Preview é somente para validação.

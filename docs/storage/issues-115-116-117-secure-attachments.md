# Issues #115, #116 e #117 — anexos seguros

## Implementação

A branch parte de `main` (sem commits de PRs não merged) e mantém as Issues originais sem alterações.

### Upload — #115

- `POST /api/attachments/upload` exige sessão válida e autoria da mensagem.
- Aceita somente PDF/JPEG, valida extensão, MIME, assinatura e estrutura básica.
- Limite de 10 MiB por arquivo; limite de 5 anexos por mensagem validado na aplicação e pelo trigger já existente `attachments_enforce_message_limit`.
- PDF com marcador `/Encrypt` é recusado.
- JPEG tem segmentos APP1 removidos antes do armazenamento (EXIF/XMP, incluindo GPS quando presente nesse segmento).
- Bucket `attachments` permanece privado; credenciais privilegiadas não chegam ao navegador.
- Quota individual e capacidade global são exigidas; ausência de configuração TI bloqueia o upload. O trigger novo no banco usa locks consultivos para impedir estouro por uploads concorrentes.
- Restrições SQL também limitam tamanho e MIME; caminhos de objeto são gerados pelo servidor com UUID e permanecem no bucket privado.

### Scanner demonstrativo — #117

- `src/storage/antimalware-scanner.mjs` fornece o adaptador acadêmico interno `polychat-demo-antimalware-v1`.
- Reconhece a assinatura EICAR e retorna `blocked`; arquivos sem essa assinatura recebem `clean` pelo demonstrador.
- O registro nasce `pending`; falha ao persistir resultado mantém `pending`, que não pode ser baixado por usuário comum.
- Trigger SQL impede cliente autenticado de forjar `clean`, alterar resultado/data de scan ou gravar liberação excepcional. Esses campos são server-managed.
- **Limitação essencial:** EICAR é uma assinatura de teste, não um antivírus genérico. O mecanismo não detecta malware arbitrário. `clean` significa somente “assinatura EICAR não encontrada pelo demonstrador”; não representa certificação ou proteção real da Ford.

### Download — #116

- `GET /api/attachments/:attachmentId/download` entrega o arquivo por proxy server-side.
- Não emite URL pública nem signed URL bearer; cada requisição autentica novamente e, para Usuário, depende de RLS `attachments_select_authorized` / `private.can_read_attachment` e membership vigente.
- Remover o participante bloqueia novas requisições. Bytes já entregues ou transferências iniciadas não podem ser recolhidos retroativamente.
- A estratégia segue a ADR-008: proxy autenticado em vez de URL assinada. Portanto não há link autônomo com expiração de 5 minutos; a autorização é revalidada a cada chamada.
- Resposta usa `private, no-store`, `nosniff` e auditoria `attachment_downloaded`.
- TI ativo pode inspecionar anexos durante investigação; o acesso fica identificado na auditoria.

### Administração TI e interface

- `POST /api/admin/attachments/quotas`: TI ativo configura quota individual (`profileId`, `quotaBytes`) e/ou capacidade global (`capacityBytes`).
- `POST /api/admin/attachments/:attachmentId/release`: TI ativo exige justificativa de 10–500 caracteres, grava autor/data/motivo sem sobrescrever o resultado original e registra `attachment_released`.
- Mudanças de quota/capacidade geram `configuration_changed`; downloads geram `attachment_downloaded`.
- Tela de conversa recebeu seleção múltipla PDF/JPEG, status de análise, retry de upload e links de download protegidos.
- O envio pode conter texto + anexos ou somente anexos. Para envio somente com anexos, o serviço persiste uma mensagem com `body = null` e chave de idempotência antes de enviar os arquivos; a UI apresenta essa mensagem como `Anexo`.
- O endpoint cria os metadados usando o JWT do usuário. A policy `attachments_insert_member` continua autorizando somente anexos de mensagens próprias em conversas com membership ativo.

### Viabilidade de áudio

- Tecnicamente, o mesmo modelo privado de Storage e metadados por mensagem poderia suportar áudio no futuro.
- A baseline aprovada nesta entrega permite somente PDF/JPEG; portanto áudio não foi habilitado, não foram adicionados MIME/codecs, limites de duração/tamanho ou player.
- Para uma implementação posterior seriam necessárias decisões explícitas de PO/FORD sobre formatos, duração, tamanho, análise antimalware e experiência de reprodução.
- Conclusão desta análise: viável em princípio, mas fora do escopo autorizado e não implementado.

## Migrations

`20261130195000_issue_117_attachment_scan_and_release.sql`:
- Estados `pending`, `clean`, `blocked`, `inconclusive`.
- Metadados de liberação excepcional separados do resultado original.
- Proteção contra estado de scan forjado por cliente.
- Validação de MIME e tamanho.
- Trigger transacional de quota individual e capacidade global.
- Funções de trigger sem execução direta para `anon`/`authenticated`; função SECURITY DEFINER não fica exposta como RPC.
- Não abre acesso direto ao bucket nem altera as policies de leitura existentes.

`20261130231639_issue_213_grant_authenticated_attachment_insert.sql`:
- Concede somente `INSERT` em `public.attachments` para `authenticated`, necessário para o endpoint registrar metadados com o JWT do usuário.
- A policy RLS existente `attachments_insert_member` permanece como limite de autorização.
- O trigger `attachments_server_managed_state` continua zerando/protegendo os campos de scan e liberação enviados pelo cliente.
- Verificação no projeto de desenvolvimento: `authenticated` tem `INSERT`; `anon` não tem.

## Estado observado no Supabase de desenvolvimento

- Projeto existente `Polyford` (desenvolvimento), região `sa-east-1`.
- Bucket `attachments` privado, limite 10.485.760 bytes e MIME PDF/JPEG.
- Perfis de teste: TI `Aluvioz`, Usuário `Alvaro` e Usuário `teste.usuario`.
- Os dois usuários comuns compartilham uma conversa direta ativa, permitindo testar autorização por membership.
- Migration `20261130225810_issue_117_attachment_scan_and_release` aplicada e registrada no projeto de desenvolvimento.
- Quotas configuradas e verificadas: 100 MiB para cada usuário comum de teste e 1 GiB de capacidade global.
- A configuração foi registrada em `audit_events` como `configuration_changed`.
- Não há anexos anteriores no banco; o primeiro teste parte de armazenamento vazio.

## Testes e validação

Testes unitários cobrem PDF válido/criptografado, JPEG estrutural, JPEG truncado, remoção APP1, MIME/extensão, arquivo vazio/excedente, nome de arquivo, limite de cinco e EICAR.

No commit de código `f1ab0775`, o workflow GitHub CI concluiu com sucesso:
- testes automatizados;
- ESLint;
- TypeScript;
- build Next.js;
- smoke test da aplicação.

Os workflows de CI, instalação limpa do Supabase e UX/browser passaram no HEAD anterior. As alterações finais de hardening/documentação geraram nova execução automática; o Preview atualizado deve ser conferido antes de declarar homologação completa.

## Roteiro de homologação pelo usuário/SQA

1. Entrar com cada uma das duas contas de Usuário e enviar PDF/JPEG em conversa da qual participa.
2. Confirmar bloqueio de arquivo EICAR e de arquivo inválido/criptografado.
3. Confirmar download pelo participante ativo.
4. Remover membership e confirmar que novas requisições de download são negadas.
5. Confirmar eventos `attachment_downloaded` e `attachment_released` na auditoria.
6. Validar liberação excepcional por TI com justificativa.
7. Scanner EICAR permanece demonstrativo; não é antivírus genérico.
8. Enviar somente PDF/JPEG sem preencher o campo de texto; confirmar que a mensagem aparece como `Anexo` e o arquivo fica disponível após análise.

## Segurança e publicação

- Nenhuma Issue foi alterada.
- Nenhuma PR não merged foi usada como base.
- Migrations e quotas aplicadas somente ao Supabase de desenvolvimento/homologação.
- Nenhuma alteração de produção foi feita.
- PR #213 permanece Draft para validação SQA e Tech Lead. Produção deve receber um único deploy após aprovação e merge; o Preview é somente para validação.

# Issue #116 — download privado e autorização por requisição

## Implementação proposta nesta branch

- Endpoint server-side: `GET /api/attachments/{attachmentId}/download`.
- Sessão validada pelo adaptador de autorização Next.js e cookies HTTP-only existentes.
- Consulta dos metadados de `public.attachments` com o JWT da sessão; a consulta fica sujeita às políticas RLS existentes e reavalia a autorização para cada requisição.
- O objeto é buscado no bucket privado `attachments` somente depois de a consulta autorizada retornar o metadado.
- O servidor transmite o conteúdo; não emite URL pública, URL assinada do Storage, redirecionamento ou caminho interno como credencial.
- Respostas de download usam `Cache-Control: private, no-store`, `Pragma: no-cache` e `X-Content-Type-Options: nosniff`.
- O identificador do anexo não concede acesso por si só. Reutilizar o endpoint exige sessão válida e autorização vigente em RLS.
- Falhas/timeout na consulta de autorização ou no Storage não entregam bytes (fail-closed).
- Referência do objeto validada contra o formato criado pelo endpoint de upload existente: `{messageId}/{randomUUID}.{pdf|jpg|jpeg}`.

## Regras de acesso

- Usuário comum: o RLS deve expor o anexo somente enquanto a conta e a membership vigente autorizarem a conversa; além disso, o download exige `scan_status = clean`.
- TI ativo: a política RLS permite consulta administrativa e o download de investigação é registrado em `public.privileged_action_audit` como `sensitive.consultation`, recurso `attachment`. Se a gravação da auditoria falhar, nenhum byte é entregue.
- O acesso investigativo do TI não altera o estado do scanner nem representa liberação excepcional do anexo para usuários. O fluxo de liberação excepcional permanece no escopo da Issue #117.
- Nenhuma URL assinada é emitida. Portanto, não há credencial bearer temporária a expirar; a autorização é revalidada em toda chamada ao endpoint. Isso segue o parecer técnico do Tech Lead registrado na ADR-008 e preserva o status Proposed da ADR.

## Testes adicionados

- Autorização dos metadados com JWT do usuário antes do acesso ao Storage.
- Ausência de acesso ao Storage quando RLS não retorna o anexo.
- Bloqueio de download por usuário comum quando o scanner não confirmou estado limpo.
- Download investigativo por TI e auditoria obrigatória antes da entrega.
- Rejeição de referência de Storage fora do padrão do upload.
- Falha fechada em indisponibilidade de banco/Storage e identificador inválido.
- Sessão obrigatória, cookies renovados, resposta sem cache e ausência de redirecionamento/URL do Storage.

## Limites e pendências preservados

- Esta implementação não escolhe nem integra o scanner antimalware interno da FORD; isso permanece na Issue #117.
- Não implementa liberação excepcional, quotas, validação estrutural profunda, remoção EXIF/GPS, PDF protegido por senha ou backups.
- Não declara integração completa do fluxo de anexos à interface de mensagens, nem homologação no ambiente Polyford.
- A ADR-008 permanece Proposed até as aprovações institucionais TI/FORD exigidas pela governança.
- A Issue #113 permanece aberta até o teste de integração comprovar que, após a remoção efetivada de membership, a reutilização do mesmo endpoint é negada; também são necessários teste de reinclusão, conta inativa, conversa individual, falha/timeout e revisão SQA.

## Comandos de validação

```bash
node --test tests/attachment-download.test.mjs tests/attachment-download-routes.test.mjs
npm test
npm run lint
npm run typecheck
npm run build
```

Os comandos acima são a lista de validação a executar; não representam resultados já obtidos nesta branch.

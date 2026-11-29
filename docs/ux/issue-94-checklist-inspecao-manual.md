# Issue #94 — Checklist de inspeção manual do protótipo

**Uso:** revisão UI/UX e SQA da interface demonstrativa, **sem pessoas recrutadas**.  
**Estado inicial:** itens `PENDENTE` até o responsável registrar evidência real. Este checklist não é execução nem homologação.

**Versões a registrar antes do teste:** commit exato da PR #164; HTML/CSS/JS da mesma versão; URL e ambiente (file://, Next local ou preview), navegador+versão, sistema+versão, dimensões do viewport, zoom, teclado/leitor de tela (se usado), testador, data. Nunca preencher com suposições.

## 1. Navegação e tarefas prioritárias

| ID | Ação e verificação observável | Resultado | Evidência |
|---|---|---|---|
| M94-01 | Abrir index.html, sem erro no console; escolher Usuário mobile | PASS | Abertura local, perfil mobile, console sem erros/avisos exibidos após percurso amostral (192939). |
| M94-02 | U-01: erro de login genérico, sem revelar conta; entrar ficticiamente | PASS | Erro genérico e entrada fictícia; aviso de monitoramento; registro parcial anterior + 190524/190535. |
| M94-03 | U-02: localizar conversa recente e não lidas; aviso de monitoramento é etapa auxiliar, sem código de tarefa | PASS | Recentes, não lidas, vazio; registro anterior + 191622. |
| M94-04 | U-03: iniciar conversa individual pela busca contextual; Rafael correto e busca sem resultado | PARCIAL | Busca contextual, Rafael e vazio observados; filtro positivo digitado não comprovado; 154604. |
| M94-05 | U-04: localizar grupo, consultar participantes e distinguir histórico do grupo do individual | PASS | Grupo, participantes, histórico distinto; registro anterior. |
| M94-06 | U-05: enviar mensagem fictícia; status avisa que não houve envio real | PASS com ressalva | Envio simulado e status sem entrega (192826); retry duplica bolha e toast sobrepõe controles (190305/190316). |
| M94-07 | U-06: selecionar PDF/JPEG; U-07: entender erros de arquivo, tamanho, quantidade, PDF com senha, scanner indisponível e recuperação | PASS | PDF/JPEG e exemplos de erro/recuperação, sem transferência real; registro anterior. |
| M94-08 | U-08: sessão expirada ou offline; reconhecer estado e próximo passo, sem confirmação de entrega real | PASS | Offline e sessão expirada; registro anterior. |
| M94-09 | T-01: login demonstrativo; dashboard TI é tela auxiliar, não outra tarefa | PASS | Login fictício TI, dashboard auxiliar; 190653/192844. |
| M94-10 | T-02: busca de conta e vazio; desativação Cancelar/Confirmar e foco restaurado | PASS | Busca positiva/vazio, confirmação/cancelamento, Escape e foco restaurado; 155755, 185209/185218. |
| M94-11 | T-03: grupo, confirmação de remoção e texto sobre revogação imediata | PASS | Grupo, remoção, revogação imediata informada e criação simulada; 160058 e registro anterior. |
| M94-12 | T-04: consulta/exportação/edição fictícias e informação da auditoria | PASS | Consulta, exportação, edição fictícias, aviso auditoria; 160245 e registro anterior. |
| M94-13 | T-05: alertas baixa/média/alta, prazos e ausência de bloqueio automático | PASS | Níveis, prazos e ausência de bloqueio automático; 160438 e registro anterior; cancelamento específico não integralmente demonstrado. |
| M94-14 | T-06: somente lista de termos e quotas; nenhuma configuração genérica extra | PASS | Termos e quotas apenas; 184637–184832. |
| M94-15 | Abrir Auditoria TI (tela auxiliar sem código T-07), perceber que eventos são fictícios e não persistidos | PASS | Auditoria auxiliar, eventos fictícios e não persistidos; 184911. |

## 2. Acessibilidade/compatibilidade

| ID | Procedimento | Resultado | Evidência |
|---|---|---|---|
| A94-01 | Usar somente Tab/Shift+Tab, Enter e espaço em botões, buscando ausência de armadilha | PASS no percurso amostral | Tab/Shift+Tab/Enter/espaço/foco em navegação e diálogo; 184951–185138; não certifica todas as telas. |
| A94-02 | Ativar Pular para o conteúdo; foco vai ao main | PASS | Link de salto e foco main; 185312/185331. |
| A94-03 | Trocar de tela e confirmar foco no título da nova tela | PASS no percurso amostral | Foco visual no título Entrar após trocar de tela e em Conversas recentes; 185408/185421/191622. Anúncio do Narrador separado em A94-08. |
| A94-04 | Abrir diálogo; Escape e Cancelar fecham; foco volta ao disparador | PASS | Escape e Cancelar, foco restaurado; 155755/185209/185218. |
| A94-05 | Testar zoom 200% e 400%, inspecionar reflow real, sem perda de informação | PARCIAL | Zoom nativo 200% e 400% no login: scroll vertical relatado, controles legíveis; 185502/185515/185637/185647 e recortes 185919/185622. Demais telas não integralmente testadas. |
| A94-06 | Mobile 320 e 390 CSS px, Android Chrome e iOS Safari conforme disponibilidade | FAIL / cobertura parcial | Emulação Chrome 320×780 e 390×780; cortes/deslocamento horizontal nas capturas posteriores e toast sobreposto; 190007/190123/190213/190305/190316/193037/193047. TI desktop estreito fora do uso previsto; Android/iOS físicos não executados. |
| A94-07 | TI desktop Chrome, Edge e Firefox atuais; sem suposição de cobertura por 1 Chromium | PARCIAL | Chrome e Edge reais em Windows; Edge home/login/monitoramento/conversa/dashboard/modal 190451–190712. Firefox manual não executado; versões exatas não coletadas. |
| A94-08 | Leitor de tela, nome/estado de campos, feedback, títulos e diálogo | FAIL / cobertura parcial | Narrador Windows leu frases e anunciou botões, mas não anunciou consistentemente os títulos após transição; foco visual H1 e cursor azul do Narrador divergem (191622 e relato). Campos/feedback/diálogo não integralmente verificados. Pronúncia de # e TI não classificada como defeito. |
| A94-09 | Inspecionar contraste textual e não textual do CSS efetivamente renderizado | PARCIAL | Contraste textual medido no DevTools: botão primário 17,64:1 (191927), texto secundário 7,57:1 (192154), Desativar 6,57:1 (192534). Contraste não textual ainda não medido manualmente. |
| A94-10 | Confirmar que página estática não transmite dados externos ou corporativos reais | PASS no percurso amostral | Network com apenas index.html, app.css, app.js (42,3 kB), sem novas requisições no envio fictício e dashboard TI; 192704/192826/192844/192853. Console sem erros exibidos (192939). |

## 3. Critério de registro

Por cada linha, substituir PENDENTE por PASS/FAIL/NÃO EXECUTADO/NÃO APLICÁVEL **após a ação de fato**, informando por que e com que evidência. Anotar defeitos com passos, esperado, observado, ambiente, severidade proposta e link para evidência. **CI em Chromium** fornece evidência separada de teste automatizado e não marca automaticamente itens de Safari, Edge, Firefox, leitor de tela, 200%/400% ou usabilidade como PASS.

Usar [matriz FORD v2](./issue-94-matriz-aderencia-ford-v2.md) para verificar aderência de textos e fluxos às perguntas Q1–Q34. Não iniciar pesquisa com funcionários FORD ou com dados corporativos até o [gate institucional](./issue-94-kit-registros-sessoes.md) estar autorizado. A simulação interna por papéis aceita pelo PO é atividade distinta e deve seguir os gates específicos do kit, incluindo a reavaliação independente do SQA.


## 4. Revisão visual documental das capturas automatizadas — 26/11/2026

**Escopo:** análise visual das três capturas produzidas pelo workflow Playwright/Chromium no commit `fb398c2d31e328844b5a60fd0f97a4f672824ffa`. [Execução UX #45916050608 e artefato #15162546926](https://github.com/Aluvioz/Polychat/actions/runs/45916050608/artifacts/15162546926).

Esta revisão das imagens não equivale a percorrer manualmente os fluxos no navegador e não é a inspeção independente do SQA/UI/UX. Os itens M94-01 a M94-15 e A94-01 a A94-10 permanecem pendentes até que seus procedimentos sejam executados por responsável identificado, com ambiente e evidências próprios.

| Captura | Observação visual | Limite da evidência |
|---|---|---|
| `mobile-conversas-390.png` | A tela exibe o marcador U-02, a lista de conversas e os elementos principais no viewport de 390 px; não há corte horizontal aparente na imagem. | Não demonstra que uma pessoa concluiu a tarefa nem valida outros navegadores/dispositivos. |
| `mobile-anexos-320.png` | Os marcadores U-06/U-07 e os controles de exemplo aparecem no viewport de 320 px; o limite está atualizado para 10 MiB (10.485.760 bytes), e os rótulos quebram linha sem corte horizontal aparente. Uma notificação fixa ocupa a parte inferior e sobrepõe conteúdo/rodapé na captura. | A duração da notificação e o impacto após a interação não podem ser avaliados por uma imagem isolada; confirmar em inspeção interativa antes de classificar como defeito. |
| `ti-dashboard-1280.png` | O dashboard TI está identificado visualmente como etapa auxiliar; navegação e cartões aparecem no viewport de 1280 px, sem corte aparente na imagem. | Não demonstra execução das tarefas T-01 a T-06 nem compatibilidade fora do Chromium. |

**Execução automatizada associada:** o workflow UX #45916050608 concluiu **8 testes PASS, 0 FAIL e 0 SKIPPED** no commit `fb398c2d31e328844b5a60fd0f97a4f672824ffa`, cobrindo as jornadas e telas selecionadas em Chromium, inclusive axe-core nas telas representativas. [Log da execução](https://github.com/Aluvioz/Polychat/actions/runs/45916050608).

**Conclusão desta revisão visual limitada:** a nova captura confirma a apresentação de 10 MiB (10.485.760 bytes) na tela de anexos. Não foi confirmado defeito de código apenas pelas imagens. O comportamento da notificação fixa permanece como observação a confirmar interativamente. As imagens e os testes automatizados oferecem evidência pontual de renderização e navegação, mas não substituem a inspeção humana completa nem autorizam marcar itens do checklist como PASS.

**Versão da evidência:** as capturas correspondem à versão do protótipo após a harmonização para 10 MiB. Os itens M94-01 a M94-15 e A94-01 a A94-10 continuam pendentes de execução humana por responsável identificado.

## 5. Trilha de execução (modelo original — ver seção 7)

- Data/hora:
- Testador:
- Versão do protótipo/commit:
- Origem/URL:
- Sistema e versão:
- Navegador e versão:
- Dispositivo e viewport:
- Leitor de tela e versão (se aplicável):
- Execução automática de Chromium (link do Actions):
- Achados:
- Encaminhamento ao PO/SQA:


## 6. Verificação interativa assistida por IA — 27/11/2026

Execução de navegador real (Playwright, Chromium 141.0.7390.37, Ubuntu 24.04, Linux 7.0.0-1018-aws, file://, 320/390 × 720/844 e 1280 × 900), commit `a19ef02593523ae727f47c8233697e9749a8cf0b`. HTML/CSS/JS inalterados desde `3bc2c2e`. [Workflow e log](https://github.com/Aluvioz/Polychat/actions/runs/46036069268) · [ZIP com PNGs e results.json](https://github.com/Aluvioz/Polychat/actions/runs/46036069268/artifacts/15217375376) (retenção até 11/12). Testador: agente IA a pedido de UX, sem sessão com pessoa. Nenhum resultado abaixo substitui a inspeção humana, que continua PENDENTE na tabela principal. 22 verificações automatizadas PASS, das quais algumas parciais em relação ao procedimento integral; 3 não executadas. Não houve erros JavaScript. A primeira execução válida teve falha de seletor do próprio teste A94-01; seletor corrigido e reteste PASS.

| ID | Resultado técnico | Observação | PNG no ZIP |
|---|---|---|---|
| M94-01 | PASS (assistido) | Perfil mobile; sem pageerror | evidence/M94-01.png |
| M94-02 | PASS (assistido) | Erro genérico; acesso fictício | evidence/M94-02.png |
| M94-03 | PASS (assistido) | Recentes e não lidas | evidence/M94-03.png |
| M94-04 | PASS (assistido) | Busca vazia, Rafael e histórico próprio | evidence/M94-04.png |
| M94-05 | PASS (assistido) | Grupo, histórico e participantes | evidence/M94-05.png |
| M94-06 | PASS (assistido) | Envio e status não entregue | evidence/M94-06.png |
| M94-07 | PASS (assistido) | PDF/JPEG e nove ações de erro/recuperação | evidence/M94-07.png |
| M94-08 | PASS (assistido) | Offline e sessão expirada | evidence/M94-08.png |
| M94-09 | PASS (assistido) | TI e dashboard auxiliar | evidence/M94-09.png |
| M94-10 | PASS (assistido) | Busca vazia, Cancelar/Confirmar e foco | evidence/M94-10.png |
| M94-11 | PASS (assistido) | Remoção e revogação informada | evidence/M94-11.png |
| M94-12 | PASS (assistido) | Consulta, exportação e edição fictícias | evidence/M94-12.png |
| M94-13 | PASS (assistido) | Severidades/prazos e sem bloqueio automático | evidence/M94-13.png |
| M94-14 | PASS (assistido) | Somente termos e quotas | evidence/M94-14.png |
| M94-15 | PASS (assistido) | Auditoria auxiliar, não log | evidence/M94-15.png |
| A94-01 | PARCIAL | Teclado em trajetos selecionados; não integral | evidence/A94-01.png |
| A94-02 | PASS (assistido) | Link de salto; main recebe foco | evidence/A94-02.png |
| A94-03 | PARCIAL | Foco no H1 na navegação start/login | evidence/A94-03.png |
| A94-04 | PASS (assistido) | Escape/Cancelar devolvem foco | evidence/A94-04.png |
| A94-05 | NÃO EXECUTADO | Zoom nativo não executado | — |
| A94-06 | PARCIAL | 320/390 CSS px no login; sem dispositivos físicos | evidence/A94-06.png |
| A94-07 | NÃO EXECUTADO | Sem Edge/Firefox desktop nesta execução | — |
| A94-08 | NÃO EXECUTADO | Sem leitor de tela | — |
| A94-09 | PARCIAL | Cores computadas do input; contraste completo não aferido | evidence/A94-09.png |
| A94-10 | PASS (assistido) | Nenhuma requisição externa observada nos trajetos | evidence/A94-10.png |

### Notificação mobile
No viewport 320 × 720, clique no exemplo de scanner indisponível, scroll ao fim da página, captura com notificação (`toast-320-before.png`) e após 12,1 s (`toast-320-after.png`). O teste geométrico retornou lista vazia de interseções entre toast e botões nessa posição; não confirmou obstrução dos controles nesse cenário. Não elimina sobreposição de outros conteúdos ou em posições/ambientes diferentes; confirmar visualmente por pessoa. Nenhum defeito de produto declarado com base nesse teste isolado.

### Limites e próximos passos
A inspeção humana completa, wireframes estáticos como instrumento principal, sessões com voluntários autorizadas e registros individualizados continuam pendentes. Não houve usuário FORD, dados reais, login real ou homologação. Vercel apresentava limite diário na última consulta; execução local estática via CI não comprova acesso publicado. Solicitar avaliação SQA da evidência complementar, sem merge ou encerramento da issue.


## 7. Inspeção humana interna — 28/11/2026

- **Testador:** Matheus Pondé (@ponde-web), operação manual e capturas próprias, com orientação e registro assistidos por IA. Não é sessão UX com participante recrutado, parecer SQA independente ou homologação.
- **Baseline:** protótipo v0.1, PR #164, HEAD `e169ef3de96a644df663ea025ce63e1cf0e50cac`, aberto localmente via file:// (index.html, app.css e app.js). SHA de referência do ZIP; hashes locais não aferidos pelo testador. PR integrada por decisão do Tech Lead às 15:48 BRT (merge `a04f12d10c9ad7b5ebc9adf5e328565b2b706fed`); esta inspeção não constitui aprovação SQA do merge.
- **Ambiente:** Windows desktop (versão exata não coletada), Google Chrome e Microsoft Edge (versões exatas não coletadas), DevTools Chrome emulação 320×780 e 390×780 CSS px; zoom nativo Chrome 200%/400% no login; teclado e Narrador Windows (versão não coletada). Sem Firefox manual, Android/iOS reais ou Safari real.
- **Evidências:** primeira rodada [73 PNGs](https://github.com/Aluvioz/Polychat/tree/17a967e189df16a94b2f1ae569f9cea0232ae60c/docs/ux/evidencias/2026-11-28) e [registro M94-01–13](https://github.com/Aluvioz/Polychat/pull/164#issuecomment-7242011396). Segunda rodada: [49 PNGs adicionais (47 originais e 2 recortes)](https://github.com/Aluvioz/Polychat/tree/4a79017f38d94c8083ac2acdb38752232c5ce8b7/docs/ux/evidencias/2026-11-28). Identificadores HHMMSS são sufixos dos nomes originais `image(20261128-HHMMSS).png`; dois recortes de zoom removem a área com perfil pessoal, preservando a indicação de zoom e conteúdo visível. Capturas redundantes ou com dados externos desnecessários omitidas. 
- **Resultado:** 25 itens abordados; estados PASS limitados ao escopo observado, PARCIAL e FAIL explícitos. Na seção 4 e 6, referências a PENDENTE são históricas e anteriores a esta execução. Versões e cobertura não coletadas não foram inventadas. Ações sempre fictícias.

### Achados priorizados (severidade proposta, a validar pelo SQA)

| ID | Severidade | Reprodução / esperado | Observado e evidência | Encaminhamento |
|---|---|---|---|---|
| IH94-01 | Média | Mobile Chrome 320×780, abrir conversa e simular falha/retry; feedback não deve obstruir controles | Toast sobreposto a ações/compositor em 190213/190305/190316/190331 | Ajustar posicionamento/fluxo do feedback e verificar teclado e tela estreita. |
| IH94-02 | Média | Simular falha e Tentar novamente; estado do mesmo item deve ficar inequívoco | Bolha falha e nova bolha com mesma mensagem em 190305/190316; também observado em testes assistidos | Definir estado único ou distinguir explicitamente tentativa; retestar. |
| IH94-03 | Média | Narrador ligado, Enter na transição login → aviso → recentes; novo contexto deve ser anunciado | Testador relata que título novo não foi anunciado consistentemente; caixa azul em rodapé e foco visual no título em 191622 | Investigar foco DOM/percurso do leitor de tela, testar novamente com Narrador. Não atribuir causa sem diagnóstico. |
| IH94-04 | Média | Chrome 320×780 nos fluxos mobile; conteúdo deve caber sem corte horizontal | Capturas posteriores 192704/192826 mostram borda direita cortada; 193037/193047 mostram deslocamento horizontal na TI; configuração de zoom/viewport efetivo não aferida | Medir scrollWidth/clientWidth, revisar reflow e retestar 320/390; não generalizar a todos os ambientes. |
| IH94-05 | Baixa | TI em viewport de 320px (fora do uso desktop previsto); rótulos legíveis | Botões Desativar/Simular reset quebram em fragmentos, 192534; tela desktop normal 192517 | Tratamento defensivo para janela estreita/zoom e confirmação de escopo. |
| IH94-06 | Baixa | Alertas TI: affordances separadas | Botões Revisar contexto e Simular encerramento próximos, registro parcial anterior | Revisar espaçamento e retestar. |

### Encaminhamento
Solicitar reavaliação independente do SQA dos registros e severidades; preparar correções no protótipo em PR própria (não nesta atualização documental), seguidas de regressão e reteste dirigido. Evidência automatizada prévia: [workflow 46036069268](https://github.com/Aluvioz/Polychat/actions/runs/46036069268) e [complemento técnico](https://github.com/Aluvioz/Polychat/pull/164#issuecomment-7242158392); não comprova regressão após correções ainda inexistentes. A [revisão SQA da issue #94](https://github.com/Aluvioz/Polychat/issues/94#issuecomment-7244209478) aponta achados/severidade, atualização e aprovação do protótipo, revisão por PR e regressão. Não fechar #94: autorização institucional, sessões representativas e resultados próprios, correções e aprovação independente continuam pendentes. Sem dados FORD, operações reais ou alteração de runtime.

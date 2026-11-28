# Issue #94 — Tratamento de achados da inspeção humana

Baseline da inspeção: PR #164, e169ef3de96a644df663ea025ce63e1cf0e50cac; [evidências](https://github.com/Aluvioz/Polychat/tree/4a79017f38d94c8083ac2acdb38752232c5ce8b7/docs/ux/evidencias/2026-11-28), [checklist PR #202](https://github.com/Aluvioz/Polychat/pull/202), [parecer SQA](https://github.com/Aluvioz/Polychat/pull/164#issuecomment-7244722320). O checklist histórico permanece separado, sem substituir seus resultados pela nova implementação.

| Achado | Severidade proposta | Tratamento | Reteste esperado |
|---|---|---|---|
| IH94-01 | Média | Feedback em fluxo normal, próximo à ação, sem posição fixa nem expiração automática; região viva persistente | Medir interseções e inspecionar envio, retry e anexos nas larguras afetadas |
| IH94-02 | Média | Retry atualiza elemento pendente e seu texto de estado, sem acrescentar bolha; offline mantém falha, nova tentativa sem pendência não duplica | Contagem, estado, ciclo offline/restauração |
| IH94-03 | Média | Atualiza document.title, foco no H1 após exibir tela, região viva persistente com título e feedback, sem rolagem posterior que invalide foco | Foco e conteúdo da região em browser; reteste humano dirigido Narrador Windows ainda necessário |
| IH94-04 | Média | Remove largura mínima global, permite flex quebrar linha e elementos encolherem; trata textos longos | scrollWidth <= clientWidth em telas de 280–1280 CSS px; emulação não equivale a zoom nativo ou dispositivo físico |
| IH94-05 | Baixa | Tabela TI mantém semântica e reserva largura proporcional mínima à coluna de ações; botões legíveis em janela estreita | Dimensões e ausência de overflow da tabela |
| IH94-06 | Baixa | Ações agrupadas com gap e quebra de linha | Medir distância entre botões |

A suíte estática existente passou localmente (10/10). A regressão interativa `scripts/issue-94-regression.cjs` é executada no workflow próprio; a tentativa inicial local não iniciou porque o executável Chromium estava ausente, não é resultado de produto. Consulte o workflow para resultados reais. Esta PR não declara aprovação independente nem homologação, tampouco realiza autenticação, persistência, rede ou operações reais. Nenhuma alteração ao runtime funcional. Issue #94 deve permanecer aberta até gates aplicáveis.

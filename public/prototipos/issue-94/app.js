/* Issue #94 — Simulação local de usabilidade. Nunca executa ações reais.
   Todos os registros existem apenas na memória desta aba e desaparecem no reload. */
(() => {
  'use strict';

  const validScreens = new Map(
    Array.from(document.querySelectorAll('[data-screen]')).map(node => [node.dataset.screen, node])
  );
  const main = document.getElementById('conteudo');
  const tiMenu = document.getElementById('ti-menu');
  const feedback = document.getElementById('feedback');
  const announcement = document.getElementById('screen-announcement');
  const dialog = document.getElementById('confirm-dialog');
  const dialogText = document.getElementById('dialog-description');
  const cancelDialog = document.getElementById('cancel-dialog');
  const acceptDialog = document.getElementById('accept-dialog');

  let current = 'start';
  let chatKind = 'individual';
  let activeContact = 'Marina (exemplo)';
  let renderedConversation = null;
  let offline = false;
  let confirmOrigin = null;
  let pendingMessage = null;
  let transitionVersion = 0;
  let actionOrigin = null;

  function flash(message) {
    // Feedback em fluxo normal, junto à ação: não cobre controles e não expira.
    const anchor = actionOrigin && validScreens.get(current).contains(actionOrigin)
      ? actionOrigin.closest('.table-wrap, form, .inline-actions') || actionOrigin
      : validScreens.get(current).querySelector('h1');
    if (anchor) anchor.after(feedback);
    feedback.hidden = false;
    feedback.textContent = message;
    // Região persistente fora das telas ocultas, para tecnologias assistivas.
    announcement.textContent = '';
    const version = transitionVersion;
    requestAnimationFrame(() => {
      if (version === transitionVersion && !feedback.hidden && feedback.textContent === message) {
        announcement.textContent = message;
      }
    });
  }

  function screenMode(id) {
    if (id.startsWith('u-')) return 'mobile';
    if (id.startsWith('t-')) return 'ti';
    return 'start';
  }

  function activate(id) {
    if (!validScreens.has(id)) return;
    const version = ++transitionVersion;
    current = id;
    actionOrigin = null;
    announcement.textContent = "";
    for (const [key, screen] of validScreens) screen.hidden = key !== id;

    const mode = screenMode(id);
    document.body.dataset.mode = mode;
    tiMenu.hidden = mode !== 'ti' || id === 't-login';
    for (const button of tiMenu.querySelectorAll('[data-go]')) {
      if (button.dataset.go === id) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    if (id === 'u-chat') {
      updateChatHeader();
      document.getElementById('offline-indicator').hidden = !offline;
    }

    feedback.hidden = true;
    feedback.textContent = "";
    const title = validScreens.get(id).querySelector('h1');
    if (title) {
      document.title = title.textContent + ' — Polychat UX #94';
      title.setAttribute('tabindex', '-1');
      // Deixa a árvore de acessibilidade refletir a tela revelada antes de focar.
      window.scrollTo({top: 0, behavior: 'auto'});
      title.focus();
      requestAnimationFrame(() => {
        if (version !== transitionVersion) return;
        if (document.activeElement === document.body) title.focus();
        announcement.textContent = 'Tela: ' + title.textContent;
      });
    } else main.focus();
  }

  function updateChatHeader() {
    const name = chatKind === 'group' ? 'Equipe técnica (exemplo)' : activeContact;
    document.getElementById('u-chat-title').textContent = name;
    document.getElementById('chat-kind').textContent =
      chatKind === 'group' ? 'Grupo fictício · autorizado aos membros' : 'Conversa individual · dados fictícios';
    document.getElementById('group-info-link').hidden = chatKind !== 'group';
    // Cada jornada deve abrir seu próprio histórico fictício, sem herdar mensagens de outro contato.
    const key = chatKind === 'group' ? 'group' : 'user:' + activeContact;
    if (renderedConversation !== key) {
      renderedConversation = key;
      pendingMessage = null;
      const list = document.getElementById('chat-messages');
      list.replaceChildren();
      const examples = chatKind === 'group'
        ? ['Atualização de plantão (exemplo)', 'Entendido.']
        : activeContact.startsWith('Rafael')
          ? ['Bom dia! Pode verificar os arquivos?', 'Vou conferir.']
          : ['Vamos revisar o documento?', 'Claro, pode mandar.'];
      for (const [index, text] of examples.entries()) {
        const bubble = document.createElement('p');
        bubble.className = 'bubble ' + (index === 0 ? 'incoming' : 'outgoing');
        bubble.textContent = text;
        list.appendChild(bubble);
      }
    }
  }

  function appendMessage(text, failed = false) {
    const paragraph = document.createElement('p');
    paragraph.className = 'bubble outgoing' + (failed ? ' failed' : '');
    paragraph.textContent = text;
    const label = document.createElement('small');
    label.textContent = failed ? 'Não enviado · simulação' : 'Exemplo de mensagem · não entregue';
    paragraph.appendChild(label);
    const list = document.getElementById('chat-messages');
    list.appendChild(paragraph);
    list.scrollTop = list.scrollHeight;
    return paragraph;
  }

  const messages = {
    'bad-login': 'Não foi possível entrar. Verifique os dados e tente novamente. Erro fictício; não houve autenticação.',
    'attach-valid': 'Arquivo permitido neste exemplo. Nenhum arquivo foi acessado, carregado ou enviado.',
    'attach-invalid': 'Arquivo inválido: apenas PDF e JPEG são permitidos. Nenhum upload foi iniciado.',
    'attach-over-limit': 'Arquivo excede 10 MiB (10.485.760 bytes). Anexo bloqueado por limite de tamanho (simulação).',
    'attach-too-many': 'São permitidos até 5 anexos por mensagem. O sexto arquivo não seria aceito (simulação).',
    'attach-protected': 'PDF protegido por senha não é aceito porque não pode ser analisado (simulação).',
    'attach-scanner-offline': 'Scanner indisponível. Anexos permanecem bloqueados até sua recuperação; mensagens de texto continuam disponíveis (simulação).',
    'attach-error': 'Não foi possível enviar o arquivo fictício. A pessoa pode tentar novamente; nada foi enviado.',
    'attach-blocked': 'Anexo fictício bloqueado na verificação. O usuário não pode liberá-lo pela interface.',
    'reset-user': 'Etapa de redefinição simulada. Nenhuma credencial foi alterada.',
    'create-user': 'Provisionamento simulado. Nenhuma conta foi criada.',
    'add-member': 'Inclusão simulada. Nenhuma permissão foi concedida.',
    'create-group': 'Criação simulada. Nenhum grupo foi criado.',
    'view-chat': 'Consulta simulada. No produto real, ela seria autorizada e auditada no servidor.',
    'export-chat': 'Exportação simulada. Nenhum arquivo ou dado real foi produzido.',
    'edit-message': 'Edição administrativa simulada. Nenhuma mensagem real foi alterada.',
    'review-alert': 'Contexto fictício disponível; revisão humana não causa bloqueio automático.',
    'terms': 'Alteração de lista de termos simulada. Nenhuma configuração foi salva.',
    'access-denied': 'Acesso negado (exemplo). Solicite orientação à TI. Não foi avaliada autorização real.'
  };

  function runAction(action) {
    if (action === 'offline') {
      offline = !offline;
      document.getElementById('offline-indicator').hidden = !offline;
      flash(offline
        ? 'Sem conexão (exemplo). O histórico permanece visível; mensagens não podem ser confirmadas.'
        : 'Conexão demonstrativa restaurada. Não houve comunicação com servidor.');
      return;
    }
    if (action === 'fail-message') {
      if (!pendingMessage) pendingMessage = appendMessage('Mensagem não confirmada (exemplo)', true);
      flash('Falha simulada no envio. Tente novamente apenas em uma demonstração; não há entrega real.');
      return;
    }
    if (action === 'retry-message') {
      if (!pendingMessage) return flash('Não há mensagem pendente nesta simulação.');
      if (offline) return flash('Ainda sem conexão. A tentativa não pode ser confirmada.');
      pendingMessage.classList.remove('failed');
      pendingMessage.querySelector('small').textContent = 'Nova tentativa simulada · não entregue';
      pendingMessage = Array.from(document.querySelectorAll('#chat-messages .failed')).at(-1) || null;
      flash('Nova tentativa simulada. Nenhuma mensagem foi transmitida ou persistida.');
      return;
    }
    if (action === 'attach-retry') {
      flash('Nova tentativa de upload simulada. Nenhum arquivo foi selecionado ou enviado.');
      return;
    }
    if (Object.prototype.hasOwnProperty.call(messages, action)) {
      flash(messages[action]);
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    actionOrigin = button;
    if (button.dataset.chat === 'group' || button.dataset.chat === 'individual') {
      chatKind = button.dataset.chat;
    }
    if (button.dataset.user) {
      activeContact = button.dataset.user;
    }
    if (button.dataset.go) {
      activate(button.dataset.go);
      return;
    }
    if (button.dataset.action) {
      runAction(button.dataset.action);
      return;
    }
    if (button.dataset.confirm) {
      confirmOrigin = button;
      dialogText.textContent = button.dataset.confirm;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else flash('Confirmação demonstrativa indisponível neste navegador.');
    }
  });

  cancelDialog.addEventListener('click', () => dialog.close('cancel'));
  acceptDialog.addEventListener('click', () => {
    actionOrigin = confirmOrigin;
    dialog.close('confirm');
    flash('Confirmação demonstrativa concluída. Nenhum registro foi alterado e nenhuma operação foi enviada.');
  });
  dialog.addEventListener('close', () => {
    if (confirmOrigin && document.contains(confirmOrigin)) confirmOrigin.focus();
    confirmOrigin = null;
  });

  document.getElementById('message-form').addEventListener('submit', event => {
    event.preventDefault();
    const field = document.getElementById('message-text');
    actionOrigin = field;
    const text = field.value.trim();
    if (!text) {
      flash('Escreva uma mensagem fictícia para testar o campo.');
      field.focus();
      return;
    }
    const bubble = appendMessage(text, offline);
    if (offline) pendingMessage = bubble;
    field.value = '';
    flash(offline
      ? 'Sem conexão. Mensagem fictícia não confirmada; no produto real exigiria recuperação.'
      : 'Envio apenas simulado. Nenhuma mensagem foi transmitida, gravada ou entregue.');
  });

  document.getElementById('contact-search').addEventListener('input', event => {
    const query = event.target.value.trim().toLocaleLowerCase('pt-BR');
    let found = 0;
    for (const li of document.querySelectorAll('#contacts-list li')) {
      li.hidden = !li.textContent.toLocaleLowerCase('pt-BR').includes(query);
      if (!li.hidden) found++;
    }
    document.getElementById('contacts-empty').hidden = found !== 0;
  });

  document.getElementById('ti-user-search').addEventListener('input', event => {
    const q = event.target.value.trim().toLocaleLowerCase('pt-BR');
    let found = 0;
    for (const tr of document.querySelectorAll('[data-screen="t-users"] tbody tr')) {
      tr.hidden = !tr.textContent.toLocaleLowerCase('pt-BR').includes(q);
      if (!tr.hidden) found++;
    }
    document.getElementById('ti-users-empty').hidden = found !== 0;
  });

  activate('start');
})();


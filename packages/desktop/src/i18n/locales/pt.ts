import type { DesktopTexts } from './en.js';


export const pt: DesktopTexts = {
  menu: {
    view: 'Exibir',
    toggleReactGrab: 'Alternar React Grab',
    app: {
      about: 'Sobre o ARC',
      services: 'Serviços',
      hide: 'Ocultar o ARC',
      hideOthers: 'Ocultar outros',
      showAll: 'Mostrar tudo',
      quit: 'Encerrar o ARC',
    },
    edit: {
      title: 'Editar',
      undo: 'Desfazer',
      redo: 'Refazer',
      cut: 'Recortar',
      copy: 'Copiar',
      paste: 'Colar',
      selectAll: 'Selecionar tudo',
    },
    viewItems: {
      reload: 'Recarregar',
      forceReload: 'Forçar recarga',
      toggleDevTools: 'Alternar ferramentas do desenvolvedor',
      resetZoom: 'Tamanho real',
      zoomIn: 'Ampliar',
      zoomOut: 'Reduzir',
      toggleFullscreen: 'Alternar tela cheia',
    },
    window: {
      title: 'Janela',
      minimize: 'Minimizar',
      zoom: 'Zoom',
      front: 'Trazer tudo para a frente',
      close: 'Fechar',
    },
  },
  tray: {
    open: 'Abrir o ARC',
    openOnAnotherDevice: 'Abrir em outro dispositivo',
    projectsFolder: 'Pasta de projetos',
    openFolder: 'Abrir',
    changeFolder: 'Alterar…',
    startAtLogin: 'Iniciar com o sistema',
    quit: 'Encerrar o ARC',
    restartToUpdate: 'Reiniciar para atualizar ({{version}})',
    moveToApplications: 'Mover para Aplicativos para atualizar',
  },
  dialogs: {
    useFolderAnyway: 'Usar esta pasta mesmo assim',
    chooseAnotherFolder: 'Escolher outra pasta',
    folderChanged: 'O ARC agora guarda os projetos na nova pasta.',
    folderChangedDetail: 'Os projetos em {{folder}} continuam onde estão. As conversas sobre eles mostram o projeto como ausente.',
    ok: 'OK',
    openOldFolder: 'Abrir a pasta antiga',
  },
  folderProblems: {
    notAbsolute: 'Escolha uma pasta pelo caminho completo.',
    systemFolder: 'Esta é uma pasta do sistema. Escolha uma pasta sua, como uma dentro da sua pasta pessoal.',
    insideApp: 'Esta pasta pertence ao próprio ARC e pode ser substituída quando o ARC for atualizado. Escolha outra.',
    notWritable: 'O ARC não consegue gravar nesta pasta. Escolha outra.',
  },
  folderWarnings: {
    cloudSynced: 'Esta pasta parece sincronizada com a nuvem. Sincronizar node_modules e git worktrees é lento e pode corrompê-los.',
    longPath: 'Este caminho é longo, e as pastas das tarefas ficam aninhadas bem fundo nele. O Windows pode recusar algumas.',
  },
  trayNotice: {
    title: 'O ARC continua em execução',
    body: 'Fechar a janela mantém o ARC rodando na bandeja. Encerre-o pelo ícone da bandeja.',
  },
  fatalError: {
    title: 'O ARC parou',
    body: 'O ARC encontrou um problema e precisa fechar.',
  },
  notifications: {
    question: { title: 'Um agente tem uma pergunta', body: 'Abra a conversa para responder.' },
    turn: { title: 'Os agentes terminaram', body: 'Abra a conversa para ver o resultado.' },
    setup: { title: 'Um agente não consegue iniciar', body: 'Abra a conversa para ver o que a CLI dele precisa.' },
    login: { title: 'Um agente precisa que você faça login', body: 'Abra a conversa para entrar com o agente de novo.' },
    quota: { title: 'Um agente atingiu o limite de uso', body: 'Abra a conversa para ver quando ele pode continuar.' },
    failed: { title: 'Um agente parou com um erro', body: 'Abra a conversa para ver o que aconteceu.' },
  },
};

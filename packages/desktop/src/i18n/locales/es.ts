import type { DesktopTexts } from './en.js';


export const es: DesktopTexts = {
  menu: {
    view: 'Ver',
    toggleReactGrab: 'Alternar React Grab',
    app: {
      about: 'Acerca de ARC',
      services: 'Servicios',
      hide: 'Ocultar ARC',
      hideOthers: 'Ocultar otros',
      showAll: 'Mostrar todo',
      quit: 'Salir de ARC',
    },
    edit: {
      title: 'Edición',
      undo: 'Deshacer',
      redo: 'Rehacer',
      cut: 'Cortar',
      copy: 'Copiar',
      paste: 'Pegar',
      selectAll: 'Seleccionar todo',
    },
    viewItems: {
      reload: 'Recargar',
      forceReload: 'Forzar recarga',
      toggleDevTools: 'Alternar herramientas de desarrollo',
      resetZoom: 'Tamaño real',
      zoomIn: 'Acercar',
      zoomOut: 'Alejar',
      toggleFullscreen: 'Alternar pantalla completa',
    },
    window: {
      title: 'Ventana',
      minimize: 'Minimizar',
      zoom: 'Zoom',
      front: 'Traer todo al frente',
      close: 'Cerrar',
    },
  },
  tray: {
    open: 'Abrir ARC',
    openOnAnotherDevice: 'Abrir en otro dispositivo',
    projectsFolder: 'Carpeta de proyectos',
    openFolder: 'Abrir',
    changeFolder: 'Cambiar…',
    startAtLogin: 'Iniciar al iniciar sesión',
    quit: 'Salir de ARC',
    restartToUpdate: 'Reiniciar para actualizar ({{version}})',
    moveToApplications: 'Mover a Aplicaciones para actualizar',
  },
  dialogs: {
    useFolderAnyway: 'Usar esta carpeta de todos modos',
    chooseAnotherFolder: 'Elegir otra carpeta',
    folderChanged: 'ARC ahora guarda los proyectos en la nueva carpeta.',
    folderChangedDetail: 'Los proyectos de {{folder}} se quedan donde están. Las conversaciones sobre ellos muestran el proyecto como ausente.',
    ok: 'Aceptar',
    openOldFolder: 'Abrir la carpeta anterior',
  },
  folderProblems: {
    notAbsolute: 'Elige una carpeta con su ruta completa.',
    systemFolder: 'Esta es una carpeta del sistema. Elige una carpeta propia, por ejemplo una dentro de tu carpeta personal.',
    insideApp: 'Esta carpeta pertenece a ARC y puede reemplazarse cuando ARC se actualice. Elige otra.',
    notWritable: 'ARC no puede escribir en esta carpeta. Elige otra.',
  },
  folderWarnings: {
    cloudSynced: 'Esta carpeta parece sincronizada con la nube. Sincronizar node_modules y git worktrees es lento y puede dañarlos.',
    longPath: 'Esta ruta es larga y las carpetas de las tareas quedan anidadas muy adentro. Windows puede rechazar algunas.',
  },
  trayNotice: {
    title: 'ARC sigue en ejecución',
    body: 'Al cerrar la ventana, ARC sigue funcionando en la bandeja. Sal de él desde el icono de la bandeja.',
  },
  fatalError: {
    title: 'ARC se detuvo',
    body: 'ARC tuvo un problema y debe cerrarse.',
  },
  notifications: {
    question: { title: 'Un agente tiene una pregunta', body: 'Abre la conversación para responder.' },
    turn: { title: 'Los agentes terminaron', body: 'Abre la conversación para ver el resultado.' },
    setup: { title: 'Un agente no puede iniciar', body: 'Abre la conversación para ver qué necesita su CLI.' },
    login: { title: 'Un agente necesita que inicies sesión', body: 'Abre la conversación para volver a iniciar sesión con el agente.' },
    quota: { title: 'Un agente alcanzó su límite de uso', body: 'Abre la conversación para ver cuándo puede continuar.' },
    failed: { title: 'Un agente se detuvo con un error', body: 'Abre la conversación para ver qué pasó.' },
  },
};

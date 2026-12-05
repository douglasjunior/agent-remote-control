const title = document.getElementById('title');
const message = document.getElementById('message');
const detail = document.getElementById('detail');
const lines = document.getElementById('lines');
const actions = document.getElementById('actions');

function describe(state) {
  switch (state.kind) {
    case 'choose-folder':
      return {
        title: 'Where should ARC keep your projects?',
        message: state.message ?? '',
        detail: state.suggested,
        buttons: [['use-suggested', 'Use this folder'], ['choose-folder', 'Choose another folder…']],
      };
    case 'missing-folder':
      return {
        title: 'Your projects folder is missing',
        message: 'ARC cannot find it. If it is on a drive, plug the drive in and try again.',
        detail: state.folder,
        buttons: [['try-again', 'Try again'], ['choose-folder', 'Choose another folder…']],
      };
    case 'error':
      return {
        title: 'ARC could not start',
        message: 'The server stopped several times in a row. Its last output:',
        detail: '',
        lines: state.lines.join('\n'),
        buttons: [['try-again', 'Try again'], ['open-logs', 'Open the log folder']],
      };
    default:
      return { title: 'Starting ARC…', message: state.note ?? '', detail: '', buttons: [] };
  }
}

window.arcSplash.onState((state) => {
  const view = describe(state);
  title.textContent = view.title;
  message.textContent = view.message;
  detail.textContent = view.detail;
  lines.hidden = !view.lines;
  lines.textContent = view.lines ?? '';
  actions.replaceChildren(...view.buttons.map(([action, label]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.addEventListener('click', () => window.arcSplash.act(action));
    return button;
  }));
});

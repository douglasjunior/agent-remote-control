// Fictitious demo content of the Store images: a small "todo app" project, in every language of the listing.

export const LANGUAGES = {
  en: { locale: 'en-US', dir: 'en' },
  pt: { locale: 'pt-BR', dir: 'pt' },
  es: { locale: 'es-ES', dir: 'es' },
};

export const PROJECT = 'todo-app';
export const CONVERSATION_ID = 'demo-conversation';

const ROLES = {
  CEO: 'CEO',
  GIT_OPS: 'Git Ops Agent',
  PRODUCT_OWNER: 'Product Owner Agent',
  UX_DESIGNER: 'UX/UI Designer Agent',
  TECH_LEAD: 'Tech Lead Agent',
  DEVELOPER: 'Developer Agent',
  CODE_REVIEWER: 'Code Reviewer Agent',
  QA: 'QA Agent',
  IT_SUPPORT: 'IT Support Agent',
};

const TEXTS = {
  en: {
    title: 'Todo app: tasks with due dates',
    ask: 'Build a small todo app: add tasks, mark them as done and set a due date. Keep it simple and good looking.',
    ceoPlan: 'I will ask the Product Owner to shape the feature, then the Developer builds it and the QA agent checks it.',
    poSummary: 'Write the user stories and acceptance criteria for the task list.',
    poResponse: 'Feature "Task list" is refined: add, complete and delete tasks, plus an optional due date shown in red when overdue.',
    devSummary: 'Build the task list screen with due dates.',
    devResponse: 'The task list screen is built: add, complete and delete tasks with a due date badge. All 12 tests pass.',
    devThought: 'The task list needs a form, a list and a due date badge. I will start with the state and the add form.',
    devTool: 'Edit src/App.tsx',
    devTool2: 'Run pnpm test',
    devToolResult: '12 tests passed',
    qaSummary: 'Check the task list against the acceptance criteria.',
    draft: 'The Developer finished the screen and the QA agent is checking it now. I will tell you when it passes.',
    featureTitle: 'Task list',
    tasks: ['Add a task from the form', 'Mark a task as done', 'Due date and overdue badge', 'Delete a task with undo', 'Review the task list code', 'Test the task list on mobile'],
    overview: 'People can keep a list of tasks, finish them and see what is late.',
    criteria: '- A task is added with Enter\n- A finished task is struck through\n- An overdue task shows a red date',
    previewLabel: 'Todo',
    todoHeading: 'My tasks',
    todoPlaceholder: 'Add a task',
    todoAdd: 'Add',
    todoItems: ['Buy groceries', 'Reply to the team', 'Plan the week', 'Book the dentist'],
    todoDue: ['Today', 'Tomorrow', 'Friday', 'Overdue'],
    others: ['Landing page for the launch', 'Fix the login redirect', 'Dark mode for the dashboard'],
    squadNames: ['Balanced squad', 'Fast and light'],
    headlines: {
      chat: ['Describe it. Your team builds it.', 'The CEO delegates and every agent reports back.'],
      board: ['A board the agents keep themselves.', 'Features and tasks move by status, from backlog to done.'],
      preview: ['See the app grow beside the chat.', 'A live preview of the project while the agents work.'],
      squad: ['One role, one agent, one model.', 'Choose the agent, model and effort of each role.'],
      remote: ['Take it with you.', 'Pair your phone with a QR code and follow the work anywhere.'],
      agents: ['Bring the agents you already use.', 'Claude Code, Codex, Copilot, Cursor and more, on your machine.'],
    },
    heroTagline: 'Your AI software team',
  },
  pt: {
    title: 'App de tarefas: prazos nas tarefas',
    ask: 'Crie um app de tarefas pequeno: adicionar tarefas, marcar como concluídas e definir um prazo. Simples e bonito.',
    ceoPlan: 'Vou pedir ao Product Owner para detalhar a funcionalidade, depois o Desenvolvedor constrói e o QA verifica.',
    poSummary: 'Escrever as histórias de usuário e os critérios de aceite da lista de tarefas.',
    poResponse: 'A funcionalidade "Lista de tarefas" está refinada: adicionar, concluir e excluir tarefas, com prazo opcional em vermelho quando atrasado.',
    devSummary: 'Construir a tela da lista de tarefas com prazos.',
    devResponse: 'A tela da lista está pronta: adicionar, concluir e excluir tarefas com selo de prazo. Os 12 testes passam.',
    devThought: 'A lista precisa de um formulário, uma lista e um selo de prazo. Vou começar pelo estado e pelo formulário.',
    devTool: 'Editar src/App.tsx',
    devTool2: 'Executar pnpm test',
    devToolResult: '12 testes passaram',
    qaSummary: 'Conferir a lista de tarefas com os critérios de aceite.',
    draft: 'O Desenvolvedor terminou a tela e o QA está conferindo agora. Aviso quando passar.',
    featureTitle: 'Lista de tarefas',
    tasks: ['Adicionar tarefa pelo formulário', 'Marcar tarefa como concluída', 'Prazo e selo de atraso', 'Excluir tarefa com desfazer', 'Revisar o código da lista', 'Testar a lista no celular'],
    overview: 'As pessoas mantêm uma lista de tarefas, concluem e veem o que está atrasado.',
    criteria: '- Uma tarefa é adicionada com Enter\n- Uma tarefa concluída fica riscada\n- Uma tarefa atrasada mostra a data em vermelho',
    previewLabel: 'Tarefas',
    todoHeading: 'Minhas tarefas',
    todoPlaceholder: 'Adicionar tarefa',
    todoAdd: 'Adicionar',
    todoItems: ['Comprar mantimentos', 'Responder ao time', 'Planejar a semana', 'Marcar o dentista'],
    todoDue: ['Hoje', 'Amanhã', 'Sexta', 'Atrasada'],
    others: ['Página de lançamento', 'Corrigir o redirecionamento do login', 'Modo escuro do painel'],
    squadNames: ['Time equilibrado', 'Rápido e leve'],
    headlines: {
      chat: ['Descreva. Seu time constrói.', 'O CEO delega e cada agente responde.'],
      board: ['Um quadro que os agentes mantêm.', 'Funcionalidades e tarefas avançam por status, do backlog até concluído.'],
      preview: ['Veja o app crescer ao lado do chat.', 'Uma prévia ao vivo do projeto enquanto os agentes trabalham.'],
      squad: ['Um papel, um agente, um modelo.', 'Escolha agente, modelo e esforço de cada papel.'],
      remote: ['Leve com você.', 'Pareie o celular com um QR code e acompanhe o trabalho de qualquer lugar.'],
      agents: ['Use os agentes que você já tem.', 'Claude Code, Codex, Copilot, Cursor e mais, na sua máquina.'],
    },
    heroTagline: 'Seu time de software com IA',
  },
  es: {
    title: 'App de tareas: fechas límite',
    ask: 'Crea una app de tareas pequeña: añadir tareas, marcarlas como hechas y fijar una fecha límite. Simple y bonita.',
    ceoPlan: 'Pediré al Product Owner que defina la funcionalidad, luego el Desarrollador la construye y QA la revisa.',
    poSummary: 'Escribir las historias de usuario y los criterios de aceptación de la lista de tareas.',
    poResponse: 'La funcionalidad "Lista de tareas" está definida: añadir, completar y borrar tareas, con fecha límite opcional en rojo si está vencida.',
    devSummary: 'Construir la pantalla de la lista de tareas con fechas límite.',
    devResponse: 'La pantalla de la lista está lista: añadir, completar y borrar tareas con etiqueta de fecha. Las 12 pruebas pasan.',
    devThought: 'La lista necesita un formulario, una lista y una etiqueta de fecha. Empezaré por el estado y el formulario.',
    devTool: 'Editar src/App.tsx',
    devTool2: 'Ejecutar pnpm test',
    devToolResult: '12 pruebas superadas',
    qaSummary: 'Comprobar la lista de tareas con los criterios de aceptación.',
    draft: 'El Desarrollador terminó la pantalla y QA la está revisando ahora. Te aviso cuando pase.',
    featureTitle: 'Lista de tareas',
    tasks: ['Añadir una tarea desde el formulario', 'Marcar una tarea como hecha', 'Fecha límite y etiqueta de retraso', 'Borrar una tarea con deshacer', 'Revisar el código de la lista', 'Probar la lista en el móvil'],
    overview: 'Las personas mantienen una lista de tareas, las terminan y ven lo que va tarde.',
    criteria: '- Una tarea se añade con Enter\n- Una tarea terminada aparece tachada\n- Una tarea vencida muestra la fecha en rojo',
    previewLabel: 'Tareas',
    todoHeading: 'Mis tareas',
    todoPlaceholder: 'Añadir una tarea',
    todoAdd: 'Añadir',
    todoItems: ['Comprar la compra', 'Responder al equipo', 'Planificar la semana', 'Pedir cita al dentista'],
    todoDue: ['Hoy', 'Mañana', 'Viernes', 'Vencida'],
    others: ['Página de lanzamiento', 'Arreglar la redirección del login', 'Modo oscuro del panel'],
    squadNames: ['Equipo equilibrado', 'Rápido y ligero'],
    headlines: {
      chat: ['Descríbelo. Tu equipo lo construye.', 'El CEO delega y cada agente responde.'],
      board: ['Un tablero que los agentes mantienen.', 'Funcionalidades y tareas avanzan por estado, del backlog a hecho.'],
      preview: ['Mira crecer la app junto al chat.', 'Una vista previa en vivo del proyecto mientras los agentes trabajan.'],
      squad: ['Un rol, un agente, un modelo.', 'Elige agente, modelo y esfuerzo de cada rol.'],
      remote: ['Llévalo contigo.', 'Empareja tu móvil con un código QR y sigue el trabajo desde cualquier lugar.'],
      agents: ['Usa los agentes que ya tienes.', 'Claude Code, Codex, Copilot, Cursor y más, en tu equipo.'],
    },
    heroTagline: 'Tu equipo de software con IA',
  },
};

const iso = minutesAgo => new Date(Date.now() - minutesAgo * 60_000).toISOString();

export function textsOf(lang) {
  return TEXTS[lang];
}

export function conversationList(lang) {
  const t = TEXTS[lang];
  return [
    { id: CONVERSATION_ID, title: t.title, createdAt: iso(60), updatedAt: iso(1) },
    ...t.others.map((title, index) => ({ id: `demo-other-${index}`, title, createdAt: iso(600 + index * 300), updatedAt: iso(240 + index * 300) })),
  ];
}

const agentInfo = (roleName, agentName, modelName, effortName) => ({ roleName, agentName, modelName, effortName });

export function entries(lang) {
  const t = TEXTS[lang];
  return [
    { id: 'e1', at: iso(30), type: 'user_message', text: t.ask },
    { id: 'e2', at: iso(29), type: 'interim', text: t.ceoPlan },
    {
      id: 'e3', at: iso(28), type: 'delegation', delegationId: 'd1', phase: 'started', round: 1, role: 'PRODUCT_OWNER', roleName: ROLES.PRODUCT_OWNER,
      projectName: PROJECT, artifactId: 'feature-1', summary: t.poSummary, prompt: t.poSummary,
    },
    {
      id: 'e4', at: iso(24), type: 'delegation', delegationId: 'd1', phase: 'finished', round: 1, role: 'PRODUCT_OWNER', roleName: ROLES.PRODUCT_OWNER,
      projectName: PROJECT, artifactId: 'feature-1', summary: t.poSummary, prompt: t.poSummary, response: t.poResponse,
      agentInfo: agentInfo(ROLES.PRODUCT_OWNER, 'Claude Code', 'Claude Sonnet', 'High'), durationMs: 212_000,
    },
    {
      id: 'e5', at: iso(23), type: 'delegation', delegationId: 'd2', phase: 'started', round: 2, role: 'DEVELOPER', roleName: ROLES.DEVELOPER,
      projectName: PROJECT, artifactId: 'task-1', summary: t.devSummary, prompt: t.devSummary,
    },
    { id: 'e6', at: iso(22), type: 'thought', role: 'DEVELOPER', text: t.devThought },
    { id: 'e7', at: iso(20), type: 'tool', role: 'DEVELOPER', title: t.devTool, status: 'completed' },
    { id: 'e8', at: iso(12), type: 'tool', role: 'DEVELOPER', title: t.devTool2, status: 'completed', result: t.devToolResult },
    {
      id: 'e9', at: iso(8), type: 'delegation', delegationId: 'd2', phase: 'finished', round: 2, role: 'DEVELOPER', roleName: ROLES.DEVELOPER,
      projectName: PROJECT, artifactId: 'task-1', summary: t.devSummary, prompt: t.devSummary, response: t.devResponse,
      agentInfo: agentInfo(ROLES.DEVELOPER, 'OpenAI Codex', 'GPT-5', 'High'), durationMs: 690_000,
    },
    {
      id: 'e10', at: iso(3), type: 'delegation', delegationId: 'd3', phase: 'started', round: 3, role: 'QA', roleName: ROLES.QA,
      projectName: PROJECT, artifactId: 'task-2', summary: t.qaSummary, prompt: t.qaSummary,
    },
  ];
}

function artifact(id, type, title, status, parentId, extra = {}) {
  return {
    id, type, title, status, parentId, projectName: type === 'task' ? PROJECT : null, projectNames: [PROJECT],
    dependsOn: [], refinement: { business: 'skipped', design: 'skipped', technical: 'skipped' }, assignee: null, branch: null, pullRequests: [], createdAt: iso(50), updatedAt: iso(5),
    flow: 'full', ...extra,
  };
}

export function artifacts(lang) {
  const t = TEXTS[lang];
  const assignee = role => ({ role, roleName: ROLES[role], delegationId: 'd2', since: iso(10) });
  return [
    artifact('feature-1', 'feature', t.featureTitle, 'in_progress', null, { refinement: { business: 'done', design: 'done', technical: 'done' } }),
    artifact('task-1', 'task', t.tasks[0], 'done', 'feature-1', { branch: 'task/add-task', pullRequests: [{ url: 'https://example.com/todo-app/pull/1', title: t.tasks[0], repository: '.', state: 'merged', addedAt: iso(9) }] }),
    artifact('task-2', 'task', t.tasks[1], 'in_testing', 'feature-1', { dependsOn: ['task-1'], assignee: assignee('QA'), branch: 'task/complete-task' }),
    artifact('task-3', 'task', t.tasks[2], 'in_review', 'feature-1', { dependsOn: ['task-1'], assignee: assignee('CODE_REVIEWER'), branch: 'task/due-date' }),
    artifact('task-4', 'task', t.tasks[3], 'in_progress', 'feature-1', { dependsOn: ['task-1'], assignee: assignee('DEVELOPER'), branch: 'task/delete-undo' }),
    artifact('task-5', 'task', t.tasks[4], 'ready', 'feature-1', { dependsOn: ['task-3'] }),
    artifact('task-6', 'task', t.tasks[5], 'backlog', 'feature-1', { dependsOn: ['task-2'] }),
  ];
}

export function artifactDetail(lang, id) {
  const t = TEXTS[lang];
  const summary = artifacts(lang).find(candidate => candidate.id === id);
  return {
    ...summary,
    sections: { overview: t.overview, acceptance_criteria: t.criteria },
    history: [{ id: 'h1', at: iso(50), actor: { kind: 'agent', role: 'PRODUCT_OWNER', roleName: ROLES.PRODUCT_OWNER }, kind: 'created', summary: 'Created' }],
  };
}

export const AGENT_OPTIONS = [
  { id: 'claude', name: 'Claude Code' },
  { id: 'codex', name: 'OpenAI Codex' },
  { id: 'copilot', name: 'GitHub Copilot' },
  { id: 'cursor', name: 'Cursor' },
  { id: 'opencode', name: 'OpenCode' },
];

export const MODELS = {
  claude: [{ id: 'sonnet', name: 'Claude Sonnet' }, { id: 'opus', name: 'Claude Opus' }],
  codex: [{ id: 'gpt-5', name: 'GPT-5' }, { id: 'gpt-5-mini', name: 'GPT-5 mini' }],
  copilot: [{ id: 'gpt-5', name: 'GPT-5' }],
  cursor: [{ id: 'auto', name: 'Auto' }],
  opencode: [{ id: 'default', name: 'Default' }],
};

export const EFFORTS = [{ id: 'low', name: 'Low' }, { id: 'medium', name: 'Medium' }, { id: 'high', name: 'High' }];

const ASSIGNMENT = {
  CEO: ['claude', 'opus', 'high'],
  GIT_OPS: ['codex', 'gpt-5-mini', 'low'],
  PRODUCT_OWNER: ['claude', 'sonnet', 'high'],
  UX_DESIGNER: ['claude', 'sonnet', 'medium'],
  TECH_LEAD: ['claude', 'opus', 'high'],
  DEVELOPER: ['codex', 'gpt-5', 'high'],
  CODE_REVIEWER: ['claude', 'opus', 'medium'],
  QA: ['codex', 'gpt-5', 'medium'],
  IT_SUPPORT: ['copilot', 'gpt-5', 'low'],
};

export function profiles() {
  return Object.entries(ROLES).map(([role, roleName]) => {
    const [agentId, modelId, effortId] = ASSIGNMENT[role];
    const agent = AGENT_OPTIONS.find(candidate => candidate.id === agentId);
    return {
      role,
      roleName,
      agent: { id: agent.id, name: agent.name, available: true },
      model: MODELS[agentId].find(model => model.id === modelId),
      effort: EFFORTS.find(effort => effort.id === effortId),
    };
  });
}

export function squads(lang) {
  const names = TEXTS[lang].squadNames;
  return [
    { id: 'squad-1', name: names[0], isDefault: true, profiles: profiles(), createdAt: iso(900), updatedAt: iso(900) },
    { id: 'squad-2', name: names[1], isDefault: false, profiles: profiles().slice(0, 4), createdAt: iso(800), updatedAt: iso(800) },
  ];
}

export function availability() {
  const url = 'https://example.com/install';
  return [
    { agentId: 'claude', displayName: 'Claude Code', installed: true, instructionsUrl: url },
    { agentId: 'codex', displayName: 'OpenAI Codex', installed: true, instructionsUrl: url },
    { agentId: 'copilot', displayName: 'GitHub Copilot', installed: true, instructionsUrl: url },
    { agentId: 'cursor', displayName: 'Cursor', installed: true, instructionsUrl: url },
    { agentId: 'opencode', displayName: 'OpenCode', installed: true, instructionsUrl: url },
    { agentId: 'agy', displayName: 'Antigravity', installed: false, instructionsUrl: url },
  ];
}

export function authStatus() {
  return [
    { agentId: 'claude', displayName: 'Claude Code', status: 'authenticated' },
    { agentId: 'codex', displayName: 'OpenAI Codex', status: 'authenticated' },
    { agentId: 'copilot', displayName: 'GitHub Copilot', status: 'authenticated' },
    { agentId: 'cursor', displayName: 'Cursor', status: 'authenticated' },
    { agentId: 'opencode', displayName: 'OpenCode', status: 'authenticated' },
  ];
}

/** The settings of the desktop app's server: the app manages the projects folder and the port (source `app`) and starts it on loopback. */
export function settings() {
  const base = { apply: 'live', source: 'default', envOnly: false };
  const bool = (key, group, value) => ({ ...base, key, group, kind: 'boolean', value, defaultValue: value });
  const int = (key, group, value) => ({ ...base, key, group, kind: 'integer', value, defaultValue: value });
  const text = (key, group, value) => ({ ...base, key, group, kind: 'text', value, defaultValue: value });
  const appManaged = view => ({ ...view, source: 'app', apply: 'restart' });
  return [
    appManaged(text('WORKSPACE_DIR', 'general', 'C:\\Users\\Ana\\ARC Projects')),
    int('SESSION_IDLE_TIMEOUT_MS', 'general', 1_800_000),
    int('QUESTION_TIMEOUT_MS', 'general', 300_000),
    int('LOG_RETENTION_DAYS', 'general', 14),
    appManaged(int('PORT', 'network', 51_234)),
    { ...base, key: 'HOST', group: 'network', kind: 'choice', source: 'env', value: '127.0.0.1', defaultValue: '0.0.0.0', options: ['0.0.0.0', '127.0.0.1'], apply: 'restart' },
    { ...base, key: 'WEB_ACCESS_TOKEN', group: 'network', kind: 'secret', value: { set: true }, apply: 'restart' },
    bool('REMOTE_ENABLED', 'remote', true),
    text('REMOTE_URL', 'remote', ''),
    bool('AGENT_AUTH_ENABLED', 'agents', true),
    bool('AGENT_MCP_ENABLED', 'agents', true),
    text('CODEX_PATH', 'agents', ''),
  ];
}

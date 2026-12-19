import { describe, expect, it } from '@rstest/core';

import { AgentRequestParserService } from './agent-request-parser.service.js';


const parser = new AgentRequestParserService();
const requestsOf = (response: string) => {
  const parsed = parser.parse(response);
  return parsed.kind === 'requests' ? parsed.requests : [];
};
const reasonOf = (response: string) => {
  const [request] = requestsOf(response);
  return request?.kind === 'invalid' ? request.reason : undefined;
};

describe('AgentRequestParserService', () => {
  it('should find no request in plain text, quoted markup or a task written for another agent', () => {
    expect(parser.parse('All done.')).toEqual({ kind: 'none' });
    expect(parser.parse('Use `<artifact_read id="T-1"/>` to read it.')).toEqual({ kind: 'none' });
    expect(parser.parse('```\n<artifact_list/>\n```')).toEqual({ kind: 'none' });
    expect(parser.parse('<delegate role="DEVELOPER" summary="x">Read <artifact_read id="T-1"/> first.</delegate>')).toEqual({ kind: 'none' });
  });

  describe('list', () => {
    it.each([
      ['<artifact_list/>', { kind: 'list' }],
      ['<artifact_list></artifact_list>', { kind: 'list' }],
      ['<artifact_list status="all"/>', { kind: 'list', statuses: 'all' }],
      [
        '<artifact_list type="feature, task" status="ready,in_progress" parent="f-1" project="shop"/>',
        { kind: 'list', types: ['feature', 'task'], statuses: ['ready', 'in_progress'], parent: 'F-1', project: 'shop' },
      ],
      ['<artifact_list parent="none"/>', { kind: 'list', parent: null }],
    ])('should read %s', (response, expected) => {
      expect(requestsOf(response)).toEqual([expected]);
    });

    it.each([
      ['<artifact_list type="epic"/>', 'Unknown type "epic". Use a comma-separated list of: feature, task.'],
      ['<artifact_list status="wip"/>', 'Unknown status "wip". Use a comma-separated list of: backlog, ready, in_progress, in_review, changes_requested, approved, in_testing, tested, done, blocked, frozen, cancelled.'],
      ['<artifact_list status=","/>', 'Unknown status ",". Use a comma-separated list of: backlog, ready, in_progress, in_review, changes_requested, approved, in_testing, tested, done, blocked, frozen, cancelled.'],
      ['<artifact_list kind="x"/>', 'Unknown attribute "kind" in <artifact_list kind="x"/>. Use only "type", "status", "parent", "project".'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  describe('read', () => {
    it('should read several ids, normalized, and a whole tree', () => {
      expect(requestsOf('<artifact_read id="t-1, T-2"/>\n<artifact_read id="F-1" tree="TRUE"/>')).toEqual([
        { kind: 'read', ids: ['T-1', 'T-2'], tree: false },
        { kind: 'read', ids: ['F-1'], tree: true },
      ]);
    });

    it.each([
      ['<artifact_read/>', 'Name the artifact to read, as in <artifact_read id="T-1"/>.'],
      ['<artifact_read id="T-1" tree="yes"/>', 'The tree attribute is "true" or "false".'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  describe('create', () => {
    it('should read the attributes and sections, keeping refs and normalizing ids', () => {
      const response = [
        'Creating the work.',
        '<artifact_create type="Feature" title="Checkout" project="shop" ref="checkout" business_refinement="DONE">',
        '<section name="overview">Why we sell online.</section>',
        '<section name="glossary">Cart</section>',
        '</artifact_create>',
        '<artifact_create type="task" title="Cart" parent="checkout" depends_on="t-1,api" design_refinement="Pending" technical_refinement="skipped"/>',
      ].join('\n');

      expect(requestsOf(response)).toEqual([
        {
          kind: 'create',
          ref: 'checkout',
          type: 'feature',
          title: 'Checkout',
          project: 'shop',
          refinement: { business: 'done' },
          sections: [
            { section: 'overview', content: 'Why we sell online.', mode: 'replace' },
            { section: 'glossary', content: 'Cart', mode: 'replace' },
          ],
        },
        { kind: 'create', type: 'task', title: 'Cart', parent: 'checkout', dependsOn: ['T-1', 'api'], refinement: { design: 'pending', technical: 'skipped' }, sections: [] },
      ]);
    });

    it('should read the projects of a feature as a list, trimmed and without empty names', () => {
      expect(requestsOf('<artifact_create type="feature" title="Checkout" projects=" shop, web ,,"/>')).toEqual([{ kind: 'create', type: 'feature', title: 'Checkout', projects: ['shop', 'web'], sections: [] }]);
    });

    it('should clear the parent and dependencies written as none', () => {
      expect(requestsOf('<artifact_create type="task" title="T" parent="none" depends_on="none"/>')).toEqual([{ kind: 'create', type: 'task', title: 'T', parent: null, dependsOn: [], sections: [] }]);
    });

    it.each([
      ['<artifact_create title="x"/>', '<artifact_create> needs a type: feature, task.'],
      ['<artifact_create type="task"/>', '<artifact_create> needs a title attribute.'],
      ['<artifact_create type="task" title="x" business_refinement="maybe"/>', 'The business_refinement attribute is one of: pending, done, skipped.'],
      ['<artifact_create type="task" title="x">loose text</artifact_create>', 'Text outside a <section> is not kept. Put each piece of content inside the <section name="..."> it belongs to, and set fields such as branch, status or title as attributes of the tag itself.'],
      ['<artifact_create type="task" title="x"><section name="notes">x</section></artifact_create>', 'Every <section> needs a name among: overview, user_stories, scope, business_rules, flows, acceptance_criteria, test_cases, glossary, pending_decisions, open_questions, ux_design, technical_solution, implementation_notes, review_findings, test_report.'],
      ['<artifact_create type="task" title="x"><section name="scope" mode="append">x</section></artifact_create>', 'Unknown attribute "mode" in <section name="scope" mode="append">. Use only "name".'],
      ['<artifact_create type="task" title="x"><section name="scope">x</artifact_create>', 'Every <section> must be closed with </section> before the next <section> starts.'],
      ['<artifact_create type="task" title="x"></section></artifact_create>', 'Found </section> without its opening <section> tag.'],
      ['<artifact_create type="task" title="x"><pull_request url="https://x"/></artifact_create>', 'Pull requests are linked with <artifact_update>, once the artifact exists.'],
      ['<artifact_create type="task" title="x">', 'Every <artifact_create> must be closed with </artifact_create> before the next <artifact_create> starts.'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  describe('update', () => {
    it('should read the projects of a feature, an empty list included, apart from the project of a task', () => {
      expect(requestsOf('<artifact_update id="F-1" projects="shop,web"/><artifact_update id="F-2" projects=""/><artifact_update id="T-1" project="web"/>')).toEqual([
        { kind: 'update', id: 'F-1', projects: ['shop', 'web'], sections: [], pullRequests: [] },
        { kind: 'update', id: 'F-2', projects: [], sections: [], pullRequests: [] },
        { kind: 'update', id: 'T-1', project: 'web', sections: [], pullRequests: [] },
      ]);
    });

    it('should read the repository of a pull request', () => {
      expect(requestsOf('<artifact_update id="T-1"><pull_request url="https://x/pull/1" repository="repositories/api"/><pull_request url="https://x/pull/2"/></artifact_update>')).toEqual([{ kind: 'update', id: 'T-1', sections: [], pullRequests: [{ url: 'https://x/pull/1', repository: 'repositories/api' }, { url: 'https://x/pull/2' }] }]);
    });

    it('should read fields, sections and pull requests', () => {
      const response = [
        '<artifact_update id="t-3" title="New" status="IN_REVIEW" parent="F-2" project="web" depends_on="T-1" branch="feat/t-3" note="PR opened">',
        '<section name="implementation_notes" mode="append">Added the endpoint.</section>',
        '<pull_request url="https://github.com/o/r/pull/7" title="T-3: API" state="open"/>',
        '<pull_request url="https://github.com/o/r/pull/8"/>',
        '</artifact_update>',
      ].join('\n');

      expect(requestsOf(response)).toEqual([
        {
          kind: 'update',
          id: 'T-3',
          title: 'New',
          status: 'in_review',
          parent: 'F-2',
          project: 'web',
          dependsOn: ['T-1'],
          branch: 'feat/t-3',
          note: 'PR opened',
          sections: [{ section: 'implementation_notes', content: 'Added the endpoint.', mode: 'append' }],
          pullRequests: [
            { url: 'https://github.com/o/r/pull/7', title: 'T-3: API', state: 'open' },
            { url: 'https://github.com/o/r/pull/8' },
          ],
        },
      ]);
    });

    it('should clear the branch written as none or empty', () => {
      expect(requestsOf('<artifact_update id="T-1" branch="none"/><artifact_update id="T-1" branch=""/>')).toEqual([
        { kind: 'update', id: 'T-1', branch: null, sections: [], pullRequests: [] },
        { kind: 'update', id: 'T-1', branch: null, sections: [], pullRequests: [] },
      ]);
    });

    it.each([
      ['<artifact_update status="done"/>', '<artifact_update> needs the id of the artifact, as in <artifact_update id="T-1">.'],
      ['<artifact_update id="T-1" status="wip"/>', 'Unknown status "wip". Use one of: backlog, ready, in_progress, in_review, changes_requested, approved, in_testing, tested, done, blocked, frozen, cancelled.'],
      ['<artifact_update id="T-1" technical_refinement="nope"/>', 'The technical_refinement attribute is one of: pending, done, skipped.'],
      ['<artifact_update id="T-1"><section name="scope" mode="merge">x</section></artifact_update>', 'The mode of a <section> is "replace" or "append".'],
      ['<artifact_update id="T-1"><pull_request url="https://x"></artifact_update>', 'Write a pull request as a self-closing tag: <pull_request url="..." state="open"/>.'],
      ['<artifact_update id="T-1"><pull_request title="x"/></artifact_update>', 'Every <pull_request> needs its url.'],
      ['<artifact_update id="T-1"><pull_request url="https://x" state="draft"/></artifact_update>', 'The state of a <pull_request> is one of: open, merged, closed.'],
      ['<artifact_update id="T-1"><pull_request url="https://x" by="me"/></artifact_update>', 'Unknown attribute "by" in <pull_request url="https://x" by="me"/>. Use only "url", "title", "repository", "state".'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  describe('comment', () => {
    it('should read the comment text', () => {
      expect(requestsOf('<artifact_comment id="t-1">\nApproved.\n</artifact_comment>')).toEqual([{ kind: 'comment', id: 'T-1', text: 'Approved.' }]);
    });

    it.each([
      ['<artifact_comment>Hi</artifact_comment>', '<artifact_comment> needs the id of the artifact, as in <artifact_comment id="T-1">.'],
      ['<artifact_comment id="T-1"> </artifact_comment>', '<artifact_comment id="T-1"> has no text.'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  describe('skill', () => {
    it('should read one or more skill names', () => {
      expect(requestsOf('<skill_read name=" playwright-web , api-testing "/>')).toEqual([{ kind: 'skill_read', names: ['playwright-web', 'api-testing'] }]);
      expect(requestsOf('<skill_read name="mobile-mcp"></skill_read>')).toEqual([{ kind: 'skill_read', names: ['mobile-mcp'] }]);
    });

    it('should reject a request without a name', () => {
      expect(reasonOf('<skill_read name=" , "/>')).toBe('<skill_read> needs the name of a skill, as in <skill_read name="playwright-web"/>.');
    });

    it('should list every skill', () => {
      expect(requestsOf('<skill_list/>')).toEqual([{ kind: 'skill_list' }]);
    });

    it('should read a skill to write, with its roles normalized', () => {
      expect(requestsOf('<skill_write name="electron-testing" roles="qa, Developer" description="Testing Electron apps.">\n# Electron\n\nLaunch it.\n</skill_write>')).toEqual([{ kind: 'skill_write', name: 'electron-testing', description: 'Testing Electron apps.', roles: ['QA', 'DEVELOPER'], content: '# Electron\n\nLaunch it.' }]);
    });

    it.each([
      ['<skill_write name="x" description="d"># X</skill_write>', '<skill_write> needs a name, a description and the roles whose skill list shows it, as in <skill_write name="electron-testing" roles="QA" description="...">.'],
      ['<skill_write name="x" roles="QA" description="d"> </skill_write>', '<skill_write name="x"> has no content.'],
    ])('should reject %s', (response, reason) => {
      expect(reasonOf(response)).toBe(reason);
    });
  });

  it('should keep the rest of the response, without its requests, and the requests as they were written', () => {
    const parsed = parser.parse('Moving it.\n<artifact_update id="T-1" status="in_progress"/>\n\n\n<delegate role="DEVELOPER" summary="x" artifact="T-1">Implement it.</delegate>\n<artifact_comment id="T-1">Go.</artifact_comment> `<artifact_list/>`');

    expect(parsed).toEqual({
      kind: 'requests',
      requests: expect.any(Array),
      rest: 'Moving it.\n\n<delegate role="DEVELOPER" summary="x" artifact="T-1">Implement it.</delegate>\n `<artifact_list/>`',
      raw: ['<artifact_update id="T-1" status="in_progress"/>', '<artifact_comment id="T-1">Go.</artifact_comment>'],
    });
  });

  it('should drop everything from a request that never closes', () => {
    expect(parser.parse('Before <artifact_comment id="T-1">never closed')).toMatchObject({ kind: 'requests', rest: 'Before', raw: ['<artifact_comment id="T-1">never closed'] });
    expect(parser.parse('A </artifact_read> B')).toMatchObject({ kind: 'requests', rest: 'A  B', raw: ['</artifact_read>'] });
  });

  it('should report a closing tag without its opening and go on with the next request', () => {
    expect(requestsOf('</artifact_read>\n<artifact_list/>')).toEqual([
      { kind: 'invalid', tag: '</artifact_read>', reason: 'Found </artifact_read> without its opening <artifact_read> tag.' },
      { kind: 'list' },
    ]);
  });

  it('should report an unknown attribute of a request with a body', () => {
    expect(reasonOf('<artifact_comment id="T-1" by="me">Hi</artifact_comment>')).toBe(
      'Unknown attribute "by" in <artifact_comment id="T-1" by="me">. Use only "id".',
    );
  });

  it('should parse project_create, project_set_preview and preview_show tags', () => {
    expect(parser.parse('<project_create name="My App"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'project_create', name: 'My App', template: 'web-app' }],
      rest: '',
      raw: ['<project_create name="My App"/>'],
    });
    expect(parser.parse('<project_create name="Shop" template="web-app"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'project_create', name: 'Shop', template: 'web-app' }],
      rest: '',
      raw: ['<project_create name="Shop" template="web-app"/>'],
    });
    expect(parser.parse('<project_create/>')).toMatchObject({
      kind: 'requests',
      requests: [{ kind: 'invalid', reason: '<project_create> needs a name attribute.' }],
    });
    expect(parser.parse('<project_create name="Shop" template="blog"/>')).toMatchObject({
      kind: 'requests',
      requests: [{ kind: 'invalid', reason: 'Unknown template "blog". Use one of: web-app.' }],
    });
    const tag = `<project_set_preview project="shop" revision="0123abcd">
  <setup name="install" command="pnpm install"/>
  <service name="db" command="docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db" cleanup_command="docker rm -f shop-db"/>
  <service name="api" command="pnpm dev --port {port}" directory="apps/api" depends_on="db" prepare_command="pnpm migrate"/>
  <service name="store" command="vite --port {port}" directory="apps/store" web="true" depends_on="api, none" build_command="pnpm build" output_dir="."/>
</project_set_preview>`;
    expect(parser.parse(tag)).toEqual({
      kind: 'requests',
      requests: [
        {
          kind: 'project_set_preview',
          project: 'shop',
          revision: '0123abcd',
          preview: {
            setup: [{ name: 'install', command: 'pnpm install', directory: null }],
            services: [
              { name: 'db', command: 'docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db', directory: null, web: false, dependsOn: [], cleanupCommand: 'docker rm -f shop-db', prepareCommand: null, buildCommand: null, outputDir: null },
              { name: 'api', command: 'pnpm dev --port {port}', directory: 'apps/api', web: false, dependsOn: ['db'], cleanupCommand: null, prepareCommand: 'pnpm migrate', buildCommand: null, outputDir: null },
              { name: 'store', command: 'vite --port {port}', directory: 'apps/store', web: true, dependsOn: ['api'], cleanupCommand: null, prepareCommand: null, buildCommand: 'pnpm build', outputDir: '.' },
            ],
          },
        },
      ],
      rest: '',
      raw: [tag],
    });
    expect(parser.parse('<project_set_preview><service name="web" command="x"/></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: '<project_set_preview> needs a project attribute.' }],
    });
    expect(parser.parse('<project_set_preview project="shop"><service name="web" command="x"></service></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: 'Write each <service> as a self-closing tag, as in <service name="..." command="..."/>.' }],
    });
    expect(parser.parse('<project_set_preview project="shop">Run it.<service name="web" command="x"/></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: 'A <project_set_preview> holds only <setup .../> and <service .../> tags.' }],
    });
    expect(parser.parse('<project_set_preview project="shop"><service name="web" commands="x"/></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: expect.stringContaining('commands') }],
    });
    expect(parser.parse('<project_set_preview project="shop"><service command="x"/></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: 'The service 1 needs a name.' }],
    });
    expect(parser.parse('<project_set_preview project="shop"><service name="web" command="x" web="yes"/></project_set_preview>')).toMatchObject({
      requests: [{ kind: 'invalid', reason: 'The web of the service "web" is true or false.' }],
    });
    expect(parser.parse('<project_set_preview project="shop" revision="none"><service name="web" command="x"/></project_set_preview>')).toMatchObject({ requests: [{ kind: 'project_set_preview', revision: null }] });
    expect(parser.parse('<project_get_preview project="shop"/>')).toMatchObject({ requests: [{ kind: 'project_get_preview', project: 'shop' }] });
    expect(parser.parse('<project_get_preview/>')).toMatchObject({ requests: [{ kind: 'invalid', reason: '<project_get_preview> needs a project attribute, as in <project_get_preview project="my-app"/>.' }] });
    expect(parser.parse('<project_get_variables project="shop"/>')).toMatchObject({ requests: [{ kind: 'project_get_variables', project: 'shop' }] });
    expect(parser.parse('<project_get_variables/>')).toMatchObject({ requests: [{ kind: 'invalid', reason: expect.stringContaining('<project_get_variables> needs a project attribute') }] });
    expect(parser.parse('<project_add_variables project="shop" service="api" keys="A, B"/>')).toMatchObject({
      requests: [{ kind: 'project_add_variables', project: 'shop', service: 'api', keys: ['A', 'B'] }],
    });
    for (const tag of ['<project_add_variables service="api" keys="A"/>', '<project_add_variables project="shop" keys="A"/>', '<project_add_variables project="shop" service="api"/>', '<project_add_variables project="shop" service="api" keys=" , "/>']) {
      expect(parser.parse(tag)).toMatchObject({ requests: [{ kind: 'invalid', reason: expect.stringContaining('<project_add_variables> needs a project, a service and the keys to add') }] });
    }
    expect(parser.parse('Write `<project_add_variables project="shop" service="api" keys="A"/>` to add.')).toEqual({ kind: 'none' });
    expect(parser.parse('<preview_show project="shop" service="admin"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'preview_show', project: 'shop', service: 'admin' }],
      rest: '',
      raw: ['<preview_show project="shop" service="admin"/>'],
    });
    expect(parser.parse('<preview_show project="shop"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'preview_show', project: 'shop' }],
      rest: '',
      raw: ['<preview_show project="shop"/>'],
    });
    expect(parser.parse('<preview_show task="t-1"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'preview_show', task: 'T-1' }],
      rest: '',
      raw: ['<preview_show task="t-1"/>'],
    });
    expect(parser.parse('<preview_show/>')).toMatchObject({
      kind: 'requests',
      requests: [{ kind: 'invalid', reason: '<preview_show> needs either a project attribute or a task attribute, not both.' }],
    });
    expect(parser.parse('<preview_show project="shop" task="T-1"/>')).toMatchObject({
      kind: 'requests',
      requests: [{ kind: 'invalid', reason: '<preview_show> needs either a project attribute or a task attribute, not both.' }],
    });
    expect(parser.parse('<artifact_create type="task" title="Fix" project="shop"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'create', type: 'task', title: 'Fix', project: 'shop', sections: [] }],
      rest: '',
      raw: ['<artifact_create type="task" title="Fix" project="shop"/>'],
    });
    expect(parser.parse('<task_undo task="t-1"/>')).toEqual({
      kind: 'requests',
      requests: [{ kind: 'task_undo', task: 'T-1' }],
      rest: '',
      raw: ['<task_undo task="t-1"/>'],
    });
    expect(parser.parse('<task_undo/>')).toMatchObject({
      kind: 'requests',
      requests: [{ kind: 'invalid', reason: '<task_undo> needs a task attribute, as in <task_undo task="T-1"/>.' }],
    });
  });
});

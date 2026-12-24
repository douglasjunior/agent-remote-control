import { describe, expect, it } from '@rstest/core';

import { skillContext } from '../testing/skill-context.fixture.js';

import { ARTIFACT_BOARD_SKILL } from './artifact-board.skill.js';


describe('artifact-board skill', () => {
  const skill = ARTIFACT_BOARD_SKILL.buildContent(skillContext({ workspaceDir: '/home/user/workspaces' }));

  it('should be read by the CEO only', () => {
    expect(ARTIFACT_BOARD_SKILL).toMatchObject({ name: 'artifact-board', roles: ['CEO'] });
  });

  it('should make an initiative across several projects one feature linking them', () => {
    expect(skill).toContain('Features group the tasks of an initiative and link the projects it spans');
    expect(skill).toContain('A project folder may hold several nested git repositories, and a task in it may change any of them.');
    expect(skill).toContain('is one feature linking them, never one feature per project.');
  });

  describe('adding a request', () => {
    it('should add a request to an open artifact whose status still allows it', () => {
      expect(skill).toContain('(`backlog`, `ready`, or `changes_requested` for a correction)');
      expect(skill).toContain('append it to the `overview` when nobody holds the artifact');
    });

    it('should comment instead of appending when an agent holds the artifact', () => {
      expect(skill).toContain('and comment on it when someone does');
    });

    it('should treat a request on work that already moved past review as new work', () => {
      expect(skill).toContain('do not reopen it: the request is new work, a direct change or a feature like any other, or a task of the same feature that depends on it while that feature is open');
    });

    it('should leave the choice between a direct change and a feature to the instructions and say who creates the tasks', () => {
      expect(skill).toContain('Otherwise create a direct change or a feature, as your instructions tell them apart.');
      expect(skill).toContain('The server refuses to delegate a standalone task to the agents that settle refinements.');
      expect(skill).toContain('when that one is `skipped`, create the tasks yourself first, since a later agent sees only what is written on its own task. A task created under a feature owes what the feature still owes and skips what it skips, unless you set it.');
    });

    it('should list the finished work too with the all status', () => {
      expect(skill).toContain('`artifact_list` with the status `all` lists the finished work too');
    });
  });

  describe('statuses', () => {
    it('should let the server move the statuses and keep a feature in step with its tasks', () => {
      expect(skill).toContain('The server moves a task from the delegations and their verdicts');
      expect(skill).toContain('keeps a feature in step with its tasks');
    });

    it('should keep a task ready only while no refinement is pending, and park a refined task with blocked', () => {
      expect(skill).toContain('keeps a task `ready` exactly while no refinement is pending (a `ready` task whose refinement is set back to `pending` returns to the `backlog`)');
      expect(skill).toContain('It is also how a refined task is parked, since `backlog` and `ready` follow its refinements.');
    });

    it('should say that a tested task shows its preview and merges on go-ahead or directly with a standing go-ahead', () => {
      expect(skill).toContain('- A task that passed its test is `tested`: show its preview first, then ask for the user\'s go-ahead before merging — or, with a standing go-ahead to save the remaining tasks, inform the user and merge directly — and set `done` once merged or left for the user.');
    });

    it('should skip a step the user does not want by setting the status that step would have left', () => {
      expect(skill).toContain('set the status that step would have left with `artifact_update`, saying why in its `note`, such as `approved` with "the user waived the review"');
    });

    it('should say what blocked and frozen mean and who takes a task out of them', () => {
      expect(skill).toContain('`blocked` waits on something outside the team: say what in a comment');
      expect(skill).toContain('`frozen` is set by the server on a task that went through too many delegations. Only the user takes a task out of it');
    });

    it('should close an artifact with done or cancelled and leave the status alone after a result without a verdict', () => {
      expect(skill).toContain('`done` and `cancelled` close an artifact');
      expect(skill).toContain('A failed result, or one without a verdict, leaves the status as it was.');
    });
  });

  describe('dependencies and parallel work', () => {
    it('should link siblings and wait for the tasks in depends_on', () => {
      expect(skill).toContain('Dependencies link siblings');
      expect(skill).toContain('A task waits for the tasks in its `depends_on`');
    });

    it('should move free tasks in parallel and keep an artifact with one agent at a time', () => {
      expect(skill).toContain('Tasks free of waits, and that need different agents, move in parallel');
      expect(skill).toContain('An artifact is with one agent at a time');
    });
  });

  it('should hold the tools of the CEO, written for its board access, and no request tag', () => {
    expect(skill).toContain('## Working on the Board\nThe work of this conversation lives on a board');
    expect(skill).toContain('You read and change the board with the tools of the `arc` MCP server');
    expect(skill).toContain('- `artifact_create` returns the id of the new artifact');
    expect(skill).toContain('can be undone with `task_undo`');
    expect(skill).not.toMatch(/<(artifact_|section|task_undo)/);
  });
});

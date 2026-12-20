import { describe, expect, it } from '@rstest/core';

import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import { skillContext } from '../testing/skill-context.fixture.js';

import { PROJECT_PREVIEW_SKILL } from './project-preview.skill.js';


const TAGS = PROJECT_PREVIEW_SKILL.buildContent(skillContext({ agentInterface: 'tags' }));
const TOOLS = PROJECT_PREVIEW_SKILL.buildContent(skillContext({ agentInterface: 'tools' }));

describe('project-preview skill', () => {
  it('should be read by the Tech Lead and name variables in its description', () => {
    expect(PROJECT_PREVIEW_SKILL).toMatchObject({ name: SKILL_NAMES.projectPreview, roles: ['TECH_LEAD'] });
    expect(PROJECT_PREVIEW_SKILL.description).toContain('variables');
  });

  describe.each([['tags', TAGS], ['tools', TOOLS]] as const)('on the %s interface', (_name, content) => {
    it('should keep environment out of commands unless the app needs it, with a dependency port as the exception', () => {
      expect(content).toContain('A preview command sets no environment variable unless the app needs it and cannot get it from its own configuration or from what ARC sets');
      expect(content).toContain('`DB_PORT={port:mysql} pnpm dev`');
      expect(content).toContain('Port markers (`{port}`, `{port:<name>}`) stay in commands');
      expect(content).toContain('App defaults stay in the app\'s own configuration');
    });

    it('should keep {port} in a listening service command and call a HOST assignment redundant', () => {
      expect(content).toContain('`--port {port}`, or `PORT={port}` when the app reads only `PORT`');
      expect(content).toContain('a `HOST=` assignment is redundant');
    });

    it('should say which web service preview_show shows when the service is left out and when it is named', () => {
      expect(content).toContain('`preview_show` takes `project` or `task`, one of them, and an optional `service`: left out, it shows the preview the user chose last (the first web service when they never chose one) and leaves their choice as it is; named, it shows that web service and makes it the user\'s choice, as when showing the one that failed');
    });

    it('should ignore a file generated from variables in a preparation', () => {
      expect(content).toContain('`git check-ignore`');
      expect(content).toContain('never versioned');
    });

    it('should send the person to Preview → Variables, end the turn and never take values in the chat, files or commands', () => {
      expect(content).toContain('Preview → Variables');
      expect(content).toContain('end your turn');
      expect(content).toContain('Never ask for a credential value in the chat');
      expect(content).toContain('never put one in a file you write or a command you record');
      expect(content).toContain('A preparation that writes variables to a file writes only a file the project ignores');
    });

    it('should add the key of every credential a service reads even when the ignored .env holds a value', () => {
      expect(content).toContain('Add the key of every credential a service reads, even when the project\'s ignored `.env` holds a value for it');
      expect(content).toContain('the form\'s value wins over the `.env`');
      expect(content).not.toContain('stays where it is');
    });

    it('should not carry the rule of credentials written to the ignored file', () => {
      expect(content).not.toContain('never in a recorded command, the chat or a versioned file');
      expect(content).not.toContain('Ask the user for the ones missing');
      expect(content).not.toContain('Write what they answer into that ignored file');
    });
  });

  it('should add keys with the tag and read them with the tag on the tags interface', () => {
    expect(TAGS).toContain('<project_add_variables project="shop" service="api" keys="RECAPTCHA_SECRET,FIREBASE_KEY"/>');
    expect(TAGS).toContain('<project_get_variables project="shop"/>');
  });

  it('should add keys with the tool and read them with the tool on the tools interface, naming no request tag', () => {
    expect(TOOLS).toContain('`project_add_variables`');
    expect(TOOLS).toContain('`project_get_variables`');
    expect(TOOLS).not.toMatch(/<project_(add|get)_variables/);
  });
});

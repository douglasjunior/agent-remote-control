import { describe, expect, it } from '@rstest/core';

import { decodeSchemaMessage, describeIssue, schemaMessage } from './schema-message.js';
import { codedErrorFields, CodedError, codedFieldsOf, detailOf, failureOf, hintOf, messageOf, noteFrom, noteOf, reasonFrom, reasonOf, SERVER_MESSAGES } from './server-message.js';


describe('server messages', () => {
  it('should fill the placeholders of the English text and keep the code and parameters', () => {
    expect(messageOf('artifact.unknown', { id: 'T-1' })).toEqual({ text: 'Unknown artifact "T-1".', code: 'artifact.unknown', params: { id: 'T-1' } });
    expect(messageOf('artifact.commentEmpty')).toEqual({ text: 'A comment needs text.', code: 'artifact.commentEmpty' });
  });

  it('should name the text of a failure, a reason and a note as the field the event uses', () => {
    expect(failureOf('squad.unknown')).toEqual({ error: 'Unknown squad', code: 'squad.unknown' });
    expect(reasonOf('upload.unknown')).toEqual({ reason: 'Unknown upload', code: 'upload.unknown' });
    expect(hintOf('requirement.gitWithXcode')).toEqual({ hint: 'Git comes with the Xcode Command Line Tools.', code: 'requirement.gitWithXcode' });
    expect(noteOf('command.invalid')).toEqual({ message: 'Invalid command', code: 'command.invalid' });
    expect(noteFrom(failureOf('squad.unknown'))).toEqual({ message: 'Unknown squad', code: 'squad.unknown' });
    expect(reasonFrom(failureOf('squad.unknown'))).toEqual({ reason: 'Unknown squad', code: 'squad.unknown' });
  });

  it('should carry the code and parameters of an error to whoever shows it', () => {
    const error = new CodedError(messageOf('agent.cliMissing', { name: 'Claude Code' }), { cause: 'x' });

    expect(error.message).toBe('Claude Code is not installed on this computer. Install it, then press Check again in Settings › Agents.');
    expect(codedFieldsOf(error)).toEqual({ code: 'agent.cliMissing', params: { name: 'Claude Code' } });
    expect(codedErrorFields(error)).toEqual({ errorCode: 'agent.cliMissing', errorParams: { name: 'Claude Code' } });
    expect(codedFieldsOf(new CodedError(messageOf('speech.cancelled')))).toEqual({ code: 'speech.cancelled' });
    expect(codedFieldsOf(new Error('plain'))).toEqual({});
    expect(codedErrorFields('plain')).toEqual({});
  });

  it('should state a detail with the code of the error it came from', () => {
    expect(detailOf(new CodedError(messageOf('speech.cancelled')))).toEqual({ detail: 'The setup was cancelled.', detailCode: 'speech.cancelled' });
    expect(detailOf(new Error('boom'))).toEqual({ detail: 'boom' });
    expect(detailOf('text')).toEqual({ detail: 'text' });
  });

  it('should write a schema message as its code and read it back, leaving any other message as it is', () => {
    const message = schemaMessage('settings.schema.atMost', { max: 25 });

    expect(decodeSchemaMessage(message)).toEqual({ text: 'Use at most 25', code: 'settings.schema.atMost', params: { max: 25 } });
    expect(describeIssue(schemaMessage('settings.schema.wholeNumber'))).toEqual({ text: 'Use a whole number', code: 'settings.schema.wholeNumber' });
    expect(describeIssue('Too small')).toEqual({ text: 'Too small' });
    expect(decodeSchemaMessage('{"code":"artifact.unknown"}')).toBeNull();
    expect(decodeSchemaMessage('{"code":"settings.schema.nothing"}')).toBeNull();
  });

  it('should keep every code a dotted name and every placeholder a word', () => {
    for (const [code, text] of Object.entries(SERVER_MESSAGES)) {
      expect(code).toMatch(/^[a-z][a-zA-Z]*(\.[a-zA-Z]+)+$/);
      expect([...text.matchAll(/\{\{(\w+)\}\}/g)].every(match => /^[a-zA-Z]+$/.test(match[1]))).toBe(true);
    }
  });
});

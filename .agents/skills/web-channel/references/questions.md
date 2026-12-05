# Questions

## Answering

- Questions are answered with `question.answer { conversationId, questionId?, answer }`: `answer` is `{ kind: 'option', optionIndex }` or `{ kind: 'text', text, attachments? }`, where text may be empty with attachments.
- When `questionId` is present, `AnswerConversationQuestionUseCase` answers only while `questionId` is an open question (`WebConversationEventsService.openQuestion`), checking again after `uploads.resolve` so concurrent commands for the same `questionId` do not answer a subsequent question; otherwise it returns `false` and the handler replies with `question.rejected { conversationId, questionId, message: 'This question was already answered' }`.
- When `questionId` is omitted (older clients), the use case answers the first open question; without an open question, `closeUnanswerableQuestions` closes the questions still shown as open and the handler answers an `error` event.
- The answer goes to `IUserQuestionPort.answerQuestion`, with the `number` of the open entry `questionId` names (so the questions of a round are answered in any order), and with the attachments resolved by `WebConversationUploadsService`, the same check `message.send` uses; a file that is not an upload of the conversation records an `error` notice and answers nothing.
- When `IUserQuestionPort.answerQuestion` returns `undefined`, `closeUnanswerableQuestions` closes the questions still shown as open and the handler answers `question.rejected` (or `error` when `questionId` was omitted).
- A valid answer closes its own card in place, recording `answer` on it (`text`, `optionNumber?`, `assumed?`, `attachments?`): the card shows what was chosen, no `user_message` is added, and the other questions of the round stay open. A `closed` submission (that question is answered already) is rejected like a stale `questionId`; an `invalid` one adds a `warning` `notice` and leaves the card open. The confirmation and the next agent's round follow as entries once the last question of the round is answered.

## Closing

- A `question` entry stays open (`closed: false`) until the server closes it by upserting the same entry id with `closed: true`, which keeps it in place in the history.
- `WebConversationEventsService.closeOpenQuestions` does it, and it knows the open questions because it sees every entry it publishes.
- Three events close a question: the `question.answer` the orchestrator accepts for it (`WebConversationEventsService.closeQuestion` by number, with its `answer`), before the entries that follow are published; the round timing out, which closes every open question with the answer it assumed (`assumed: true`); and the conversation reaching `idle`, because nothing can answer the question any more (cancellation included). Closing a question does not discard the draft.
- A conversation becoming `idle` keeps its questions open while the orchestrator still has one pending.

## Restart and resumption

Web turns are `resumable`, so a server restart keeps their questions and work.

- `conversation.history` settles the questions first (`GetConversationHistoryUseCase`): the open entry of the question the queue restored is tracked again, a restored question with no open entry is published (every question left open in the round), and any other open entry has nothing waiting on it and is closed by `settleOrphanedQuestions`.
- `closeUnanswerableQuestions` closes every open one when the orchestrator refuses an answer.
- Both closings add one `warning` `notice`, id `question-abandoned:<questionId>`, telling the user to send a message to continue; a refused answer is not delivered.
- Answering the last open question of a restored request (`restoredWork` in the submission) runs `ResumeConversationWorkUseCase.deliverAnswers`.
- `work.resume { conversationId, workId }` runs its `execute`, for an agent a restart stopped mid-round; an agent that asked never offers it, and a request for work that is not listed does nothing.
- `conversation.history` carries the list in `interrupted`, and `conversation.interrupted { conversationId, interrupted }` broadcasts it when it changes.

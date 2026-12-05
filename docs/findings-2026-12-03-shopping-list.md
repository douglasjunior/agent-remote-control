# Findings: lay user builds a shopping list app (2026-12-03)

End-to-end run of the web channel as a person who does not program.

- Squad "Sonnet CEO + Hydrogen" (default for new conversations): CEO on Claude Code, Sonnet 5.5, medium; every other role on Antigravity, Gemini 4 Hydrogen, medium.
- First message: "quero um app pra fazer lista de compras do mercado, pra usar no celular".
- Project: `lista-de-compras` in `WORKSPACE_DIR`.

## Outcome

Delivered in one conversation: F-1 with tasks T-1 to T-4 (list with quick add and categories, custom categories and duplicate warning, frequents and favorites, offline PWA with update banner), 13 commits on `main`, every task through review and QA. About 61 minutes from the first message (23:13 to 00:14 UTC); the Product Owner interview took 19 of them. The user was asked 19 questions (3 assumed on timeout) and approved merges twice: after the first, the CEO offered "merge the rest without asking again".

## What worked

- The CEO called `project_create`: the project came from the `web-app` template with its first commit.
- The CEO did not code an open request: it created the board and routed it to the Product Owner, then UX, Tech Lead, and per task Developer, Code Reviewer, QA and Git Ops.
- Developer, Code Reviewer and QA ran in one worktree per task with the right project. T-1 had 3 commits with tests and passed review and QA (9 browser scenarios, 14 automated tests, build).
- The Product Owner's questions were plain-language multiple choice, each with "Why it matters", a recommended option and a 5-minute timer.
- A correction typed in the composer while the Product Owner waited went to the CEO, which recorded it on T-1 as overriding the earlier answer; the final app has it.
- Preview (PR #42 flow): selecting `lista-de-compras` showed "Last changed by the project template" with the template's setup and dev commands; Start preview ran setup and the dev server, and the app worked.

## Problems

Ordered by how much they hurt a person who does not program. "Fix" is a suggestion.

### Bugs

| # | Area | Problem | Fix |
|---|------|---------|-----|
| 1 | Projects (server), **from PR #42** | A project made by the `project_create` agent tool does not reach open pages: only the web "New project" path broadcasts `projects.list` (`web-projects.service.ts`). The preview select listed only `pomodoro-app` until the page was reloaded. | Broadcast `projects.list` whenever a project is created, whatever the path, through a port the projects module calls. |
| 2 | Preview (server) | A running preview broke after the squad merged a task that added a dependency: T-4 added `vite-plugin-pwa`, the dev server reloaded `vite.config.ts` and failed with `Failed to resolve import "virtual:pwa-register/react"`. Setup runs only when the preview starts; Stop + Start fixed it. The user sees a red Vite overlay right after "your app is ready". | Rerun setup and restart the dev server when the project's manifest or lockfile changes, e.g. when Git Ops merges into the project. |
| 3 | Preview (data) | Each preview start picks a new port, and the app keeps its data in `localStorage`, which is per origin: the item added before a restart was gone after it. | Reuse a stable port per project when it is free, or serve previews from a stable origin. |
| 4 | CEO delegation | The CEO delegated the UX and Tech Lead refinements with `Project=none`, so those agents ran in `WORKSPACE_DIR` instead of `lista-de-compras`, a project the CEO had just created. Build tasks got the project. | Default a delegation to the project of its board item, or to the conversation's only project; reject project work without a project. |
| 5 | Task folders | Releasing every task folder after its merge failed: `git worktree remove` refused because of an untracked `.DS_Store`. All 4 worktrees and their branches stayed under `.worktrees/`. | Treat OS junk as removable when releasing; delete merged task branches. |

### Experience of a person who does not program

| # | Area | Problem | Fix |
|---|------|---------|-----|
| 6 | Tech Lead prompt | The Tech Lead asked the user "localStorage with a versioned JSON schema or IndexedDB", "PWA or Capacitor" and how the Service Worker should apply updates. | Technical roles decide technical questions and record the decision on the board; ask the user only about outcomes they can judge ("install on the home screen or open in the browser?"). |
| 7 | CEO / preview | After review and QA, the CEO asked "Posso juntar a T-1 na branch main?" before the user had seen the app; the preview still showed another project. | When a task passes QA, start the preview of its task folder and ask "Here is your app: keep this version?"; say "save this version", not "merge into main". |
| 8 | Product Owner prompt | 11 questions in 3 rounds for a shopping list, 19 minutes. The second round of 5 arrived 74 s after the first; 3 of its questions expired at 5 minutes each before they were seen. | Cap the interview at 3 to 5 questions, assume the recommended answer for details and let the user change them later. |
| 9 | Preview (web) | A new conversation opened the preview on the last used project (`pomodoro-app`), with that project's old setup error. | Show the conversation's own project; with none yet, an empty state. |
| 10 | Questions (web) | Answering one question renders the next in place and the feed scrolls; a click aimed at one option landed on another, and the wrong answer was sent. | Keep the layout stable while a card is answered, or let the user review the choice before it is sent. |
| 11 | CEO wording | The final summary explains the app well but says "estão na `main`" and "o repositório não tem remote … criar o repositório remoto e hospedar". | "Your app is saved on this computer"; "want me to put it online so you can open it on your phone?". |
| 12 | Preview (web) | **Refuted.** The floating control over the app's bottom bar is not part of `packages/web` or the template: it was a browser extension overlay. | None. |
| 13 | Squads (web) | Creating a squad stayed on "Saving…" for about 5 s. | Measure the round trip; give faster feedback. |

### Agent roles and workflow

| # | Area | Problem | Fix |
|---|------|---------|-----|
| 14 | UX Designer role | The "interactive prototype" is ~1,100 lines of real components in `src/` on branch `design/f-1-lista-de-compras`, made in the project folder (see #4). | Decide whether a prototype is the start of the build, and say so in both prompts, or keep UX output to specs and mockups. |
| 15 | Task folders | Task worktrees start from `main`; the UX prototype on `design/f-1-lista-de-compras` never reached the build, which was written from scratch, and the design branch was left unmerged. | Land design work where the build starts (`main` or the feature branch), or base the task worktrees on it; close design branches with the feature. |
| 16 | Product Owner prompt | The Product Owner said "the project is still empty" about a project made from the template. | Tell agents what a template provides (stack, scripts, recorded commands). |
| 17 | Template | Commits picked up `.DS_Store`: the `web-app` template's `.gitignore` does not ignore it (also the cause of #5). | Add `.DS_Store` and `Thumbs.db` to the template's `.gitignore`. |

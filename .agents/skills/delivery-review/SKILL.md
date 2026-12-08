---
name: delivery-review
description: Review of the git diff of a delivery for workarounds, architecture breaks, layer violations, mixed responsibilities, unclean code and weak tests. Use after implementing a fix, a feature or the changes asked by a code review, before committing, and when reviewing someone else's diff.
---

# Delivery review

> **Maintaining this skill**
>
> Update this document whenever **any rule described here** changes. The criterion is the
> nature of the change: a new class of problem to look for, or a changed review procedure,
> updates it; a cosmetic tweak to one item that keeps the standard leaves it alone.

## Procedure

1. Run the review on the `git diff` of the delivery (staged and unstaged), before the commit.
2. When the tool allows, a separate reviewer agent (a subagent with fresh context) runs it.
   The implementer tends to justify its own workaround, so it hands the reviewer the diff
   and the goal of the delivery, not its reasoning.
3. Verify every finding against the code before acting on it. Discard the ones that do not hold.
4. Fix the confirmed findings in the same delivery, then review the new diff again. A
   finding is never deferred to a later commit or left as a TODO.
5. An empty list of findings is a valid result.

`pnpm lint` enforces the import boundaries it can; this review covers what it cannot.

## Workaround signals

Each one is a finding until the root cause is shown to be handled.

- A special case for one value or state (`if (x === 'foo')`): it patches a symptom, so the
  next value fails the same way.
- A CSS trick, timer, retry or delay that hides a state or ordering problem: the problem
  stays and returns under load or on another device.
- A `try/catch` that swallows or downgrades an error without a stated reason: failures
  become invisible.
- A boolean flag parameter that switches the behaviour of a function: two functions are
  folded into one with a hidden branch.
- Logic copied instead of extracted: the copies drift apart.
- Dead code, unused exports, leftover props, options or parameters: they mislead the next reader.
- A test edited to pass instead of the code fixed: the guard protects nothing.
- `eslint-disable`, `@ts-ignore`, `as` casts or non-null assertions covering a real type
  problem: the compiler's warning is the defect report.
- A fix in the consumer of a value when the producer is wrong: every other consumer stays broken.

## Layers and architecture

- Server: business rules live only in use cases. Ports are Symbols with an interface.
  Adapters do technology only and decide nothing. Modules talk through ports, never through
  the adapters or service internals of another module. No `index.ts` barrel files.
- Web app: components render; hooks and providers own state and effects; the connection to
  the server goes through the connection interface, and every message is typed by
  `packages/protocol`.
- `packages/protocol` is the only contract between the server and the web app; neither
  imports from the other.
- Desktop: the main process owns the supervisor, windows and native features; the renderer
  reaches them only through the preload bridge.
- Dependencies point inward: use cases depend on ports, never on adapters, frameworks or channels.

The module structure and the file organization rules are in the architecture and code
organization skills; load them when a finding is unclear.

## Separation of responsibility

- One owner per concept: no two places compute or store the same thing.
- A class, file or component has one reason to change. A service that gathers unrelated
  methods, or a component that fetches, transforms and renders, is split.
- New behaviour is placed in the module that owns the data it works on.
- A use case orchestrates one business flow; helpers used by one class are its private methods.

## Clean code

- Names say what a thing is or does, in English, without abbreviations.
- Functions are small and do one thing; deep nesting gives way to early returns or extraction.
- Comments follow the code comments rules: none that repeat the code, all in current-state wording.
- User-visible text in the web app and the desktop main process comes from the locale files.

## Tests

- Specs assert observable behaviour, not the call sequence of internals.
- `rs.mock` appears only at I/O boundaries; internal dependencies are stubs or fakes that implement the port.
- A fix has a spec that fails without it; a feature has specs for its rules and error paths.
- No `setTimeout` or `setImmediate` in specs.

## Sync

- Skills and docs that describe the touched code change in the same commit.
- The checks required by `AGENTS.md` pass on the final diff.

## Output format

List each finding as:

- `path:line`
- the rule broken
- the concrete failure or cost
- the proposed fix

State which findings were verified and which were discarded.

## Checklist

- [ ] The review ran on the final diff, before the commit.
- [ ] Every finding was verified, and the confirmed ones are fixed in this delivery.
- [ ] No workaround signal remains unexplained.
- [ ] Layers, ownership and tests were checked against the rules above.

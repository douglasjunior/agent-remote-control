---
name: i18n
description: >
  How the app is translated into English (the default), Brazilian Portuguese and Spanish: the i18next layer of
  packages/web-app (locale JSON per namespace, typed keys, plurals, Intl formatting), where the language comes from
  (saved choice, then the browser or system languages), the language choice in Settings, the desktop main process
  (menus, tray, dialogs, native notifications) following the renderer's language, the push service worker texts, and
  the server sending codes and English rather than translated prose. Use when adding or changing any text the user reads, adding a key
  or a language, or touching how the language is detected, saved or shared.
---

# Internationalization

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: the languages, where a language is read or kept, the
> namespaces, the key conventions or how the main process, the service worker or the server translate. Adding a
> string or a key leaves it alone.

ARC shows its interface in three languages, identified by their short code: `en` (the default and the fallback for a
missing key), `pt` (Brazilian Portuguese, formatted with `pt-BR`) and `es` (Spanish, formatted with `es`, the neutral Spanish the texts are written in). The list,
the language each code is written in and the `Intl` locale of each live in `packages/protocol/src/ui-language.ts`
(shared by the web app and the desktop main process) and `packages/web-app/src/i18n/language.ts`.

## What is translated, and what is not

- Translated: everything the person reads in the web app (text, `aria-label`, `title`, placeholders, toasts, empty
  states, the labels of statuses and roles, the setting labels and descriptions), the desktop app's menus, tray, native
  dialogs and notifications, and the push notification texts.
- Not translated: product names (ARC, the agent CLI names), what agents write (messages, task titles, prompts), the
  text addressed to agents, logs, thrown invariants, and the Discord bot, which stays in English.
- Names that come from the agent CLIs are translated when the app knows them: an effort id (`minimal`, `low`, `medium`,
  `high`, `xhigh`, `max`) is written through the `effort.*` keys of `common`, by the one helper `effortLabel(id, name)`
  (`lib/effort-label.ts`), which keeps the agent's own name for an unknown id. Every place that renders an effort uses
  it. A language named in the agent language setting is shown in the interface language through
  `localizedLanguageName` (`Intl.DisplayNames`).
- A vendored `components/ui` component with text of its own (the close buttons, the combobox clear button) reads it
  from `common` with `useTranslation`; the shadcn CLI restores a literal there.
- Text for a machine or a maintainer is written in English as a literal. Translating it would add keys that nobody
  reads.

## Where the language comes from

`resolveActiveLanguage(stored)` picks, in this order: the choice saved on this device, the first language of
`navigator.languages` that ARC is translated into, then `en`. A tag is reduced to its code (`pt-BR`, `es_MX` and
`en_US.UTF-8` become `pt`, `es`, `en`), so any Portuguese or Spanish variant is accepted.

- The choice is made in Settings › General (the language select, `UiLanguageField`), which calls
  `setUiLanguage(language, host.language)`: it saves the choice in the host's `ILanguageStore`, switches i18next and
  sets `<html lang>`. The page is not reloaded.
- A browser keeps the choice in `localStorage` (`arc.language`), per origin (`browserLanguageStore`). The desktop
  host's store asks the main process (the bridge's `language()` and `setLanguage()`), which keeps it in
  `preferences.json`, so the two processes read one value.
- `initializeI18n(resolveActiveLanguage(store.read()))` runs once in each entry (`packages/web/src/main.tsx`,
  `packages/desktop/src/renderer/main.tsx`) before the first render. It is synchronous because every locale file is bundled; a page therefore never paints
  untranslated text.

### The interface language and `USER_LANGUAGE`

`USER_LANGUAGE` (the "Agent language" setting) is the free text that tells agents which language to write in, saved on
the server and shared by every device. The interface language is a per-device choice among three codes. They stay
separate because agents may write in a language the interface does not offer, and two devices of one server can read
different languages. The select offers to align them: when the setting differs from the chosen language, a button
puts that language's name into the setting's draft, which is saved with the other changes through the save bar. The
interface language never writes the setting on its own.

## Locale files and keys

`packages/web-app/src/locales/<language>/<namespace>.json`, one namespace per area of the app:

| Namespace | Holds |
|---|---|
| `common` | the shell, the connection badge, theme, conversation list and view, agent names, the shared `actions.*` |
| `access` | token and sign-in, first run, home, hosts, share dialog, desktop startup screens, pages |
| `board` | the mission board (tasks, features, statuses, history) |
| `feed` | conversation entries, questions, working indicators |
| `composer` | the prompt input, attachments, voice, usage and skills |
| `squads` | the squad panel and the squad editor |
| `preview` | the preview panel, projects, push control |
| `settings` | the settings hub, setting labels and descriptions, speech |

Rules:

- Every key exists in all three languages, in the same order, with the same `{{placeholders}}`. `locales.spec.ts`
  fails otherwise.
- A component reads one namespace: `useTranslation('<ns>')` from `react-i18next`. A generic text shared across areas
  ("Cancel", "Save") lives in `common.actions.*` and is reached with `t('actions.save', { ns: 'common' })`. Never use the
  `ns:key` prefix form: it is not typed.
- Keys are camelCase, nested by component or feature (`taskCard.assign`), and literal. Never build a key by
  concatenation and never pass `t` to another function; for a label chosen by an enum, build a map of literal `t()`
  calls inside the component.
- Interpolation uses `{{name}}`. Plurals pass `count` and keep flat `key_one` and `key_other` entries: the typed `t`
  does not accept the nested `one`/`other` form.
- Typed keys come from `src/i18n/i18next.d.ts`, which declares the namespaces from the English files. A new namespace
  needs its file in each language and an entry there.
- Outside React, a helper that returns text uses `i18n.t('key', { ns })` from `i18n/i18n.ts`. Prefer returning data
  (an enum, a count) and translating in the component, because a component that calls a helper without its own
  `useTranslation` does not re-render when the language changes.
- Dates, numbers and relative times use `Intl` with `localeOf(i18n.language)`, never a hardcoded locale.
- English text is the source of truth: write it first, then `pt` (natural Brazilian Portuguese) and `es` (neutral
  Spanish).

### Adding a string

1. Pick the namespace of the component and add the key to `en`, `pt` and `es`.
2. Call `t('feature.key')` where the text renders; add `count` or parameters when it varies.
3. Write the spec in English (specs render in `en`: `src/test/setup.ts` initializes it and resets it after each
   test). A spec of a translated detail calls `initializeI18n('pt')`.

### Adding a language

Add its code to `SUPPORTED_LANGUAGES`, its locale and native name in `ui-language.ts` and `language.ts`, one file per
namespace, the desktop main process texts (`packages/desktop/src/i18n/locales/`), the push worker table and the
packaging languages (`electronLanguages`, `mac.extendInfo`, `appx.languages` in `electron-builder.yml`).

## Desktop app

The renderer is the same web app and follows the rules above. The main process has its own i18next instance
(`packages/desktop/src/i18n/translator.ts`, one `desktop` namespace) with texts in `locales/en.ts`, `pt.ts` and `es.ts`:
the `pt` and `es` files are typed as the English shape, so a missing key fails the type check.

- Initial language: the `language` preference, else the first system language ARC is translated into
  (`app.getPreferredSystemLanguages()`), else `en`. The system language is not saved, so a later change of the
  system's language still applies until the person chooses one.
- The renderer reads the saved choice through `DesktopInit.language` and writes it with `setLanguage` (channel
  `desktop:language`). The bridge accepts only a supported code. The main process saves it, switches its translator and
  rebuilds the application menu and the tray menu, so the next dialog or notification uses the new language.
- Everything the main process shows is built from the translator: the application menu (every item carries a label
  with its role, so the menu does not follow the system's language), the tray, the native dialogs, the tray notice, the
  fatal error box and the native notifications. Electron's role-only items would follow the system language.
- Text that the main process would send to the renderer is a code, translated by whoever shows it: the startup
  screens receive `DesktopStartingNote` and `DesktopFolderProblem`, and the native dialogs translate the same codes with
  `folder-texts.ts`.
- The `electronLanguages`, `mac.extendInfo` (`CFBundleLocalizations`) and `appx.languages` settings of
  `electron-builder.yml` list the three languages.

## Server and push

- The server sends codes or English, never a translated sentence. The web app owns the words: the setting texts
  already live in the web app, and a supervisor `notify` message carries the `kind` of the notification (`question`,
  `turn`, `setup`, `login`, `quota`, `failed`), which the desktop main process turns into its own text. The `title` and
  `body` it also carries are the English text for a kind the app does not know.
- Prose the server writes for the person to read carries a `code` and `params` next to its English text: the `error`
  of `artifact.result`, `skill.result`, `settings.result`, `settings.discord.test.result` and
  `push.result`, the `reason` of `upload.failed`, `preview.refused`, the `issues` and `reason` of `project.variables.result`, the failed `agent-auth` login and a failed speech
  setup, the `error` of a failed setup step or service of `preview.state` and of `requirements.install`, the `hint` of `requirements`, the `message` of `error` and
  `question.rejected` events, the `errorMessage` of entries (`errorCode`, `errorParams`), the `text` of notices and the
  `summary` of history events (stored in `summary_code` and `summary_params`). The English text is what agents, Discord
  and logs read, and what the web app shows for a missing or unknown code. Agent-written text and the output of commands
  stay as written.
- The codes live in catalogs per area in `packages/protocol/src/messages/<area>-messages.ts` (English templates with
  `{{placeholders}}`), merged in `server-message.ts`. A server site writes `failureOf`, `reasonOf`, `noteOf` or
  `messageOf` (and throws `CodedError` for an error that reaches a person); a placeholder missing from the call fails the
  type check. A `detail` parameter that names what went wrong may carry a `detailCode` with the parameters of that
  message beside it. A schema message is written with `schemaMessage` and read with `describeIssue`.
- The `projectVariables.*` codes (`invalidKey`, `reservedKey`, `duplicateKey`, `valueTooLong`, `controlCharacter`,
  `tooManyKeys`, `saveTooLarge`, `unknownService`, `noRecordedPreview`) are in `project-messages.ts` (`invalidKey` fills `{{key}}`, cut to 128 characters, and `{{max}}`); the issue and
  refusal texts of the variables form are in the `messages` namespace (`PROJECT_TEXTS` of
  `i18n/server-messages/project.ts`) and its own words (title, button, columns, marker, rows, conflict notice) in the
  `preview` namespace, in the three locales.
- The web app maps each code in one file per area, `packages/web-app/src/i18n/server-messages/<area>.ts`, from the
  `messages` namespace (nested by code: `artifact.unknown` is `artifact: { unknown }`). `serverText(english, event)`
  translates, falling back to the English text; `words.ts` puts board ids (types, statuses, fields) in the language.
  `server-message.spec.ts` checks every code has a key in `en`, `pt` and `es` and that `en` equals the catalog.
  To add a message: the catalog entry, the mapping line, the three locale keys, then the server site.
- The push service worker (`packages/web/public/push-sw.js`) holds the three languages of the six push texts. The
  pages write the language of the interface into the `arc-language` cache (`rememberLanguageForPush`, on every
  `initializeI18n`), and the worker reads it at each push, falling back to the browser's language and then to English.
  The payload carries only the type and the conversation.

## Tests

- `locales.spec.ts` checks that every namespace exists in every language with the same keys and placeholders.
- `language.spec.ts` covers detection (the browser languages, regional variants, an unsupported language falling back
  to English), the saved choice in a browser and in the desktop bridge. `i18n.spec.ts` covers switching, the fallback to
  English for a missing key and the resources builder.
- The desktop `translator.spec.ts` checks the three languages of the main process and the switching.

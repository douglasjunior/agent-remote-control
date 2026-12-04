# AGENTS

This is a web app built with Vite, React, TypeScript, React Router, Tailwind CSS and shadcn/ui. Follow these rules in every change.

## Stack

- Vite, React 19 and strict TypeScript.
- React Router in hash mode (`HashRouter` in `src/main.tsx`), so pages work on any static host and under any sub path.
- Tailwind CSS v4 through `@tailwindcss/vite`. Theme tokens live in `src/index.css`.
- shadcn/ui components in `src/components/ui`.
- React Grab, loaded by `src/main.tsx` only in development (`import.meta.env.DEV`), so the user can point at an element in the preview and copy its component and source file into the chat. Keep that import and keep it out of production code.
- pnpm. Dependencies are pinned to exact versions (`.npmrc` sets `save-exact=true`).

## Commands

- `pnpm install`: install dependencies.
- `pnpm dev -- --port 5173 --strictPort`: development server. Add `--host` to expose it on the network.
- `pnpm build`: type check and production build. Run it after every change and keep it passing.
- `pnpm test`: run the Vitest test suite once.
- `pnpm preview`: serve the production build.

## Live preview

The user watches this project in the preview panel beside the chat. The server starts the development server for that panel (`pnpm dev -- --host 127.0.0.1 --port <free port> --strictPort`), so the panel shows each saved change by hot reload within a second.

- Do not start `pnpm dev` or `pnpm preview` yourself: they never exit and would block your turn. Check your work with `pnpm build`.
- If the user says the preview is blank or shows an error, run `pnpm build` and fix what it reports.

## Where code goes

- `src/App.tsx`: route table. Add new routes here, inside the layout route.
- `src/pages/`: one file per route, exporting a named `XxxPage` component.
- `src/components/`: shared components, such as the layout in `app-layout.tsx`.
- `src/components/ui/`: shadcn/ui components. Do not hand-write a component that shadcn/ui provides.
- `src/lib/`: helpers. Import from `@/` (an alias for `src/`), never with long relative paths.

## Adding UI components

Before writing a UI primitive (button, dialog, input, select, tabs and so on), add it from shadcn/ui with the pinned CLI version:

```sh
pnpm dlx shadcn@4.23.0 add dialog
```

After each `add`:

- Make sure the vendored file imports `cn` from `@/lib/utils`. If the CLI rewrites that import, change it back and remove the extra `cn` dependency it adds.
- Make sure every dependency the CLI adds is exact in `package.json` (no `^` or `~`).
- Run `pnpm build`.

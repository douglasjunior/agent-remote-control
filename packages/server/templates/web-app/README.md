# Web App

A starter web app built with Vite, React, TypeScript, React Router, Tailwind CSS, shadcn/ui and Vitest.

## Getting started

1. Install Node.js 24 or newer and pnpm 10 or newer (https://pnpm.io/installation). pnpm switches to the version set by `packageManager` in `package.json`.
2. Install the dependencies with `pnpm install`.
3. Start the development server with `pnpm dev` and open http://localhost:5173.

In development the page loads [React Grab](https://github.com/aidenybai/react-grab): hover an element and press Cmd+C (Ctrl+C on Windows and Linux) to copy its component, source file and HTML for a coding agent. Production builds leave it out.

## Scripts

- `pnpm dev`: development server. Extra options are passed to Vite, for example `pnpm dev -- --port 5173 --strictPort`.
- `pnpm build`: type check and production build in `dist/`.
- `pnpm test`: run the Vitest tests.
- `pnpm preview`: serve the production build locally.

## Project structure

- `src/App.tsx`: routes. The home page is at `/` and the about page at `/about`.
- `src/pages/`: page components.
- `src/components/`: shared components and the shadcn/ui components in `src/components/ui/`.
- `src/index.css`: Tailwind CSS and the theme colors.

## Adding components

Add shadcn/ui components with:

```sh
pnpm dlx shadcn@4.23.0 add button
```

See `AGENTS.md` for the rules that AI agents follow in this project.

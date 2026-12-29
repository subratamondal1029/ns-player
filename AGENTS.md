# Agent Guidelines

## Package Management

- Always use `npm` (never `pnpm`).

## GitHub & Git Workflow

- Always use `gh` for GitHub operations. Keep them **read-only** unless explicitly asked to write.
- Follow [CONTRIBUTING.md](./CONTRIBUTING.md) for branching, versioning, PR targets, and release workflows.
- Never push directly to `main`, `dev/*`, or `release/*`.

## Planning & Execution

- Always present a brief plan and confirm before making code changes.
- Skip planning for direct, explicit actions (e.g., creating specific files as instructed).
- File edits are permitted after the plan is confirmed.
- **Always ask for permission before running any command.**

## Documentation

- Before writing Expo-related code, consult the exact versioned docs at [Expo v58.0.0](https://docs.expo.dev/versions/v58.0.0/) when needed.

## Commands & Scripts Restrictions

- **Permitted:** `npm run lint`
- **Not permitted:** Do not run any other `package.json` scripts (`start`, `android`, `ios`, `web`, `build:web`, `build:android`, `bump-version`, `reset-project`) or any script inside [`scripts/`](./scripts/).

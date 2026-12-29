# Contributing Guidelines

Thank you for contributing to **ns-player**. To keep the repository consistent and maintainable, please follow the conventions and workflows outlined below.

## General Rules

- All changes must be made on a new branch—never directly on protected branches.
- All changes must be submitted via a **Pull Request (PR)**.
- Direct pushes are blocked on `main`, `dev/*`, and `release/*`.

## Branch Naming Conventions

1. **Restricted prefixes:** Never create branches starting with `dev/` or `release/`.
2. **Standard prefixes:** Use conventional prefixes such as `feat/`, `fix/`, `chore/`, `refactor/`, etc.
3. **Issue-based branches:** When resolving an issue, include the issue number in the branch name (e.g., `fix/123`).
4. **Documentation updates:** Use the `docs` branch and only modify `.md` files.

## Pull Request Workflow (Contributors)

1. **Make your changes** on a properly named branch.
2. **Bump the version** using `./scripts/version-bump.sh` (or `npm run bump-version --`):
   - **New beta version:** pass `-b` with `patch`, `minor`, or `major` (e.g., `./scripts/version-bump.sh minor -b`).
   - **Existing beta version:** use `pre` to increment the beta number (e.g., `./scripts/version-bump.sh pre`).
   - The script updates `package.json`, `package-lock.json` (if present), and `app.json`, and creates a `chore(version): <VERSION>` commit automatically.
3. **Open a Pull Request** targeting `dev/<VERSION>`. If the target `dev/<VERSION>` branch does not exist yet, ask a maintainer to create it.
4. **Review:** Maintainers and the AI agent will review your PR and take the appropriate action.

### Batching Multiple Changes into One Beta

If you need to group multiple changes into a single beta release (for example, resolving 3 issues for `v2.1.0-beta.1`):

1. Create a temporary integration branch named after the target version (e.g., `v/2.1.0-beta.1`).
2. Merge all related feature/fix branches into that temporary branch.
3. Open a single Pull Request from the temporary branch into `dev/<VERSION>`.

## Release Workflow (Maintainers)

1. Test the beta build thoroughly to verify all changes.
2. Create a `release/<VERSION>` branch locally from `dev/<VERSION>` (note: only initial branch creation is permitted on `release/*`; the branch is locked after creation).
3. Promote the beta version to stable on the `release/<VERSION>` branch:
   ```bash
   ./scripts/version-bump.sh promote
   ```
   This removes the `-beta.<N>` suffix while keeping the Android `versionCode` unchanged.
4. Push the `release/<VERSION>` branch to the remote repository.
5. Open a Pull Request from `release/<VERSION>` targeting `main`.
6. **Review:** The repository admin and the AI agent will review the PR and finalize the release. Once completed, the `release/<VERSION>` branch is locked.

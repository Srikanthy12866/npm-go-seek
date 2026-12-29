# Go-Seek Repository Rules

## Git Safety
- Never force-push (`git push --force`, `-f`, or `--force-with-lease`) any change to any branch, and do not suggest force-pushing as a default/recommended option.
- Always use history-preserving operations (such as `git revert` + normal `git push`) when undoing pushed commits.
- Do not suggest using commands like `git reset --hard`, `git rebase`, or any operation that rewrites published history in place.

## Release & Version Management
- Always bump `version` in `package.json` for every release and keep `package-lock.json` in sync (required for `npm ci` in CI).
- Update `CHANGELOG.md` and create/align the matching `v<version>` git tag when releasing.
- Because `.github/workflows/publish.yml` auto-publishes new versions to npm on push to `main`, never push a version bump to `main` until all release checks below are done.

## Regression Testing (Required Before Every Release)
- Add or update unit tests in `tests/` for every new or modified feature.
- Before releasing or pushing a version bump, run and verify:
  - `npm test` (full Node.js test suite)
  - `npm run build`
  - `npx tsc -p jsconfig.json` (type-check)
- On Windows PowerShell 5.1, use `npm.cmd` / `npx.cmd` if script execution policy blocks `.ps1` shims.
- Never claim tests passed if `node_modules` is missing or a command was skipped; report any unrun checks explicitly.

## README & Documentation Hygiene
- Update `README.md` on every feature, API, option, or version change so version references, parameters, return shapes, and examples match the current codebase.
- Remove stale, duplicated, or unnecessary details from `README.md` during each update (keep docs concise and accurate; no leftover references to superseded versions).

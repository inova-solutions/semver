# inova semver projects

Projects for managing semantic versioning in git repos.

## Local Development

Requires Node.js 24 (see `.nvmrc`). Install dependencies in both the workspace root and the published package before running local CLI commands:

```bash
npm ci
cd packages/semver
npm ci
```

The root scripts run the CLI from source with [tsx](https://tsx.is) (`npm run start` watches for changes).

This repository keeps separate `package-lock.json` files for the root workspace and `packages/semver`. Commands such as `npm run next-version`, `npm run last-version`, and `npm run bump` depend on the package-local install and can fail with missing modules if only the root install was done.

## Tests

```bash
npx nx run semver:test
npx nx run semver:lint
npx nx run semver:build
```

The tests run with Vitest. Most of them create real temporary git repositories, so a full run takes several minutes.

### Nx integration tests

`lib/next-version/next-version.nx.spec.ts` (Nx 24) and `lib/next-version/next-version.nx16.spec.ts` (Nx 16) create real Nx workspaces with `create-nx-workspace` and generate libraries in them. These tests download packages from the npm registry.

To keep them stable, the workspaces are installed from a snapshot of the npm registry: `NPM_REGISTRY_SNAPSHOT` in `packages/semver/lib/test/nx-utils.ts` is passed to npm as the `before` setting, so npm only installs versions published before that date. Without it, a broken or incomplete release anywhere in the dependency tree of Nx makes the tests fail, although semver itself is fine (this happened on 2026-12-15 with `@babel/core@7.29.20`).

**Move `NPM_REGISTRY_SNAPSHOT` forward with each dependency update, at least with each Nx update**, and run the Nx integration tests afterwards. Otherwise the test workspaces keep testing against outdated Nx versions.

The Nx 16 workspace keeps the tests compatible with older workspace layouts. It is meant to be removed after a few more Nx releases (see the note in `next-version.nx16.spec.ts`).

## Safety Note

Do not run `npm run bump` unless you intentionally want to trigger side effects on the real repository.

The `bump` command performs real release side effects by default. It can update `package.json`, create commits, create git tags, and push changes to the remote repository.

Use `npm run bump -- --dry-run` when you want to execute the full read path without changing files or git state. In dry-run mode, write operations are replaced by informational logs. Use `npm run next-version` or `npm run last-version` when you only want to inspect version information.

## @inova/semver

CLI for managing semantic versioning in git repos.

Check [README](./packages/semver/README.md).

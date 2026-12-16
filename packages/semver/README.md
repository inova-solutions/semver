# semver

CLI for managing semantic versioning in git repos.

## Installation

Requirements: Node.js >= 24 and Git >= 2.22.0.

**Local :**
For [node](https://nodejs.org/en/about/) projects we recommend installing @inova/semver locally and running the semver command with npx: `npm install --save-dev @inova/semver`

Then in the CI environment: `npx semver bump`

**Global :**
For other project types you can install @inova/semver globally: `npm install -g @inova/semver`

## Configuration

You can create a `.semver.json` file in the root dir of your workspace, if you like to override the default configuration.

The config options:

**_betaBranchName_**

Name of the branch that produces the beta builds.

Default is set to `main`

**_releaseBranchName_**

Name of the branch that produces the rc and stable builds.
It can be defined as a glob in which case the definition will be expanded to one per matching branch existing in the repository.

Default is set to `releases/*`.

**_commitMessageFormat_**

By default semver uses Angular Commit Message Conventions.
The commit message format can be changed with this `commitMessageFormat` property.

Check [conventional-changelog-preset-loader](https://github.com/conventional-changelog/conventional-changelog/tree/master/packages/conventional-changelog-preset-loader) for further information.

**_releaseCandidate_**

Indicates whether the current branch produces rc builds.
This is only relevant for release branches. Set this to `false` to produce stable builds from your release branch

Default is set to `true`.

**_commitTypesToIgnore_**

Commit types to ignore.

Default: `ci`, `repo`, `docs`, `test`, `chore`, `refactor`, `build`.

## Library usage

The functions of the CLI can also be used from scripts. The package is ESM-only and requires Node >= 24; CommonJS code can load it with `require` (Node's `require(esm)`).

```ts
import { getChannel, getConfig, getCurrentBranch, lastSemverTag } from '@inova/semver';

const config = await getConfig();
const channel = await getChannel(config);
const lastTag = await lastSemverTag({ channel });
```

`@inova/semver/lib` points to the same entry point and is kept for compatibility with 1.x. It is deprecated: import from `@inova/semver` instead. Other paths into the package (e.g. `@inova/semver/lib/git-helpers`) are not exported.

## Migrating from 1.x

2.0 is a major release (first stable version: 2.0.0). Most CLI users only need Node.js 24. Check the following points:

- **Node.js >= 24** is required. The package is ESM-only; CommonJS code can still load it with `require` (Node's `require(esm)`).
- **`--output json`** (`next-version`, `last-version`, `bump`) prints valid JSON (`JSON.stringify`). 1.x printed JavaScript object notation (e.g. `version: '1.0.0'`). Parse the output with a JSON parser instead of regular expressions. Files written with `-f, --outputFile` were JSON before and did not change.
- With `--output json`, debug, info and warning lines go to **stderr**; stdout only contains the JSON document.
- Error messages of the CLI always go to **stderr**. The exit code is still `1`.
- **Library imports:** import from `@inova/semver` (in 1.x the package root loaded the CLI). `@inova/semver/lib` still works but is deprecated. Paths to single files (e.g. `@inova/semver/lib/git-helpers`) are not exported anymore.
- **`!` notation:** with the default `angular` format, a commit like `feat!: …` or `fix(scope)!: …` is now a breaking change (major release), as defined by Conventional Commits. In 1.x only a `BREAKING CHANGE:` footer was. Ignored commit types (`commitTypesToIgnore`, e.g. `chore!: …`) stay ignored.
- **`-t, --projectType`** filters by the Nx project type (`app`: application, `lib`: library) instead of the project name. In 1.x `app` matched names ending with `app`, and `lib` did not filter at all.
- `getOrigin()` was removed (it returned nothing).

## Commands

To show the commands list you can run `npx semver --help` or just `semver --help` if you installed @inova/semver globally.

To see what options the command support run `semver [command] -h` eg. `semver bump -h`.

### `bump`

`semver bump` creates the pending release and applies the release side effects.

For a safe preview of the release flow, use:

```bash
semver bump --dry-run
```

Dry-run mode still performs the read operations required to calculate the release, but it does not modify files, create commits, push changes, or create git tags. Instead, those write operations are reported as informational logs, and the command starts with a warning that dry-run mode is enabled.

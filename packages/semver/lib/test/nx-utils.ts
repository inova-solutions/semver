import { readFile, writeFile } from 'fs';
import type { NxJsonConfiguration } from '@nx/devkit';
import { join } from 'path';
import { getCurrentBranch } from '../git-helpers.js';
import { tempDir } from './path-utils.js';
import { exec } from 'child_process';

/**
 * Snapshot of the npm registry for the test workspaces: npm installs only versions published before this date
 * (npm config `before`). This keeps the tests independent of broken or incomplete releases somewhere in the
 * dependency tree of Nx (e.g. 2026-12-15: `@babel/core@7.29.20` required an unpublished `@babel/helpers`).
 *
 * Move this date forward deliberately with each update of the dependencies (at least with each Nx update),
 * see "Tests" in the README of the repository.
 */
export const NPM_REGISTRY_SNAPSHOT = '2026-12-15T15:00:00Z';

/**
 * Major versions of Nx for which test workspaces can be created.
 * - 16: projects are named after their folder (`lib-a` in `lib-a`).
 * - 24: npm workspaces, projects are named after their package (`@inova/lib-a` in `packages/lib-a`).
 */
export type NxVersion = 16 | 24;

/**
 * Create a new nx workspace with the `ts` preset.
 * @param name Name of the workspace.
 * @param nxVersion Major version of Nx used for the workspace.
 * @returns Path to the created workspace.
 */
export async function createWorkspace(name: string, nxVersion: NxVersion): Promise<string> {
  let cwd = tempDir();
  const nxCloud = nxVersion === 16 ? '--nx-cloud=false' : '--nxCloud=skip';
  const createCmd = `npx --yes create-nx-workspace@${nxVersion} --preset=ts --name=${name} ${nxCloud} --interactive=false --skipGit=true`;

  await runCmd(createCmd, cwd);
  cwd = join(cwd, name);

  // init git manually
  await runCmd('git init --initial-branch=main', cwd);
  await runCmd('git config user.email "tester@example.com"', cwd);
  await runCmd('git config user.name "Testus Maximus"', cwd);
  await runCmd('git add .', cwd);
  await runCmd('git commit -m "repo: init workspace"', cwd);

  // sync default branch name
  const nxJson = await readNxJson(cwd);
  if (!nxJson.affected) {
    nxJson.affected = {};
  }
  nxJson.affected.defaultBase = await getBranchName(cwd);
  await updateNxJson(nxJson, cwd);
  // commit change
  await runCmd('git add .', cwd);
  await runCmd('git commit -m "repo: update defaultBase for nx"', cwd);

  return cwd;
}

/**
 * Generates a new library in the nx workspace.
 * @param name Name of the library.
 * @param cwd Working dir. Path to the workspace.
 * @param nxVersion Major version of Nx used for the workspace.
 */
export async function generateLibrary(name: string, cwd: string, nxVersion: NxVersion) {
  const createCmd =
    nxVersion === 16
      ? `npx nx g library ${name} --bundler=tsc --unitTestRunner=none`
      : `npx nx g @nx/js:lib packages/${name} --importPath=@inova/${name} --bundler=tsc --unitTestRunner=none --linter=none`;
  await runCmd(createCmd, cwd);

  // commit change
  await runCmd('git add .', cwd);
  await runCmd(`git commit -m "repo: add new library ${name}"`, cwd);
}

async function getBranchName(workspacePath: string) {
  const cwd = process.cwd();
  try {
    process.chdir(workspacePath);
    const branchName = await getCurrentBranch();
    return branchName;
  } finally {
    process.chdir(cwd);
  }
}

async function readNxJson(workspacePath: string) {
  return new Promise<NxJsonConfiguration>((resolve, reject) => {
    readFile(join(workspacePath, 'nx.json'), (error, data) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(JSON.parse(data.toString()));
    });
  });
}

async function updateNxJson(nxJson: NxJsonConfiguration, workspacePath: string) {
  return new Promise<void>((resolve, reject) => {
    writeFile(join(workspacePath, 'nx.json'), JSON.stringify(nxJson), (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function runCmd(cmd: string, workspacePath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const cwd = process.cwd();
    process.chdir(workspacePath);

    exec(cmd, { env: { ...process.env, npm_config_before: NPM_REGISTRY_SNAPSHOT } }, (error, stdout) => {
      process.chdir(cwd);
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout);
    });
  });
}

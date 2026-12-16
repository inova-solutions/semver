import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { gitTagVersion, gitCommitFile } from './git-utils.js';
import { getChannel, nextVersion } from '../next-version/next-version.js';
import { configFileAccess, Config, getConfig } from '../config.js';
import { createWorkspace, generateLibrary, NxVersion } from './nx-utils.js';
import { NextVersionOptions, VersionResult } from '../models.js';
import { existsSync, readFile as _readFile } from 'fs';
import { join } from 'path';
import { getCurrentBranch } from '../git-helpers.js';
import * as gitHelpers from '../git-helpers.js';
import { lastVersion } from '../last-version.js';
import { release } from '../release.js';
import { nxAffectedProjects, nxProjectRoot } from '../next-version/nx-helpers.js';
import { initGit, push } from './git-utils.js';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { execa } from 'execa';

export interface NxWorkspace {
  nxVersion: NxVersion;
  /** Name of the nx project for a library. */
  project: (lib: string) => string;
  /** Root folder of the nx project for a library, relative to the workspace. */
  root: (lib: string) => string;
}

/**
 * Defines the integration tests for an nx workspace of the given Nx version.
 * They create a real workspace with three libraries, so they are slow.
 * @param ws The workspace variant.
 */
export function describeNxWorkspace(ws: NxWorkspace) {
  // These tests use a temporary Nx workspace and should not inherit the outer CI PR state.
  beforeEach(() => {
    vi.spyOn(gitHelpers, 'isPr').mockReturnValue(false);
    vi.spyOn(configFileAccess, 'fileExists').mockReturnValue(false);
  });

  describe(`nextVersion in main, for nx ${ws.nxVersion} workspace`, () => {
    vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

    const libA = ws.project('lib-a');
    const libB = ws.project('lib-b');
    const libC = ws.project('lib-c');
    let workspacePath: string;

    beforeAll(async () => {
      // no Nx daemon: it would keep running in the temporary workspace after the tests
      process.env.NX_DAEMON = 'false';
      workspacePath = await createWorkspace('inova', ws.nxVersion);
      await generateLibrary('lib-a', workspacePath, ws.nxVersion);
      await generateLibrary('lib-b', workspacePath, ws.nxVersion);
      await generateLibrary('lib-c', workspacePath, ws.nxVersion);
    });

    beforeEach(() => {
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      vi.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.resetAllMocks();
      vi.restoreAllMocks();
    });

    it('first version for all packages', async () => {
      // arrange
      const config = await getConfig();
      const cwd = workspacePath;
      // act
      const versions = await testNextVersion(cwd, config, {
        workspace: 'nx',
      });

      // assert
      expect(versions.sort((a, b) => sortByProject(a, b))).toEqual<VersionResult[]>([
        { version: '1.0.0-beta.1', tag: '1.0.0-beta.1' },
        { version: '1.0.0-beta.1', tag: `${libA}/1.0.0-beta.1`, project: libA },
        { version: '1.0.0-beta.1', tag: `${libB}/1.0.0-beta.1`, project: libB },
        { version: '1.0.0-beta.1', tag: `${libC}/1.0.0-beta.1`, project: libC },
      ]);
    });

    it('write output file works', async () => {
      // arrange
      const config = await getConfig();
      const cwd = workspacePath;
      // act
      const versions = await testNextVersion(cwd, config, {
        workspace: 'nx',
        outputFile: 'out.json',
      });

      // assert
      const fileContent = await readFile<VersionResult[]>(join(cwd, 'out.json'));
      expect(versions).toEqual(fileContent);
    });

    it('a new feat for lib-b', async () => {
      // arrange
      const config = await getConfig();
      const cwd = workspacePath;

      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitTagVersion(`${libA}/1.0.0-beta.1`, undefined, { cwd });
      await gitTagVersion(`${libB}/1.0.0-beta.1`, undefined, { cwd });
      await gitTagVersion(`${libC}/1.0.0-beta.1`, undefined, { cwd });

      await gitCommitFile(`${ws.root('lib-b')}/src/feat-1.ts`, 'fix(lib-b): a new feat in the b lib', { cwd });

      // act
      const versions = await testNextVersion(cwd, config, {
        workspace: 'nx',
      });

      // assert
      const sortedResult = versions.sort((a, b) => sortByProject(a, b));
      expect(sortedResult[0]).toEqual<VersionResult>({ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' });
      expect(sortedResult[1]).toEqual<VersionResult>({
        tag: `${libB}/1.0.0-beta.2`,
        version: '1.0.0-beta.2',
        project: libB,
      });
    });

    it('a new feat for lib-c with tagPrefix', async () => {
      // arrange
      const config = await getConfig();
      const cwd = workspacePath;

      await gitTagVersion('v1.0.0-beta.1', undefined, { cwd });
      await gitTagVersion(`${libA}/v1.0.0-beta.1`, undefined, { cwd });
      await gitTagVersion(`${libB}/v1.0.0-beta.1`, undefined, { cwd });
      await gitTagVersion(`${libC}/v1.0.0-beta.1`, undefined, { cwd });

      await gitCommitFile(`${ws.root('lib-c')}/src/feat-1c.ts`, 'fix(lib-c): a new feat in the c lib', { cwd });

      // act
      const versions = await testNextVersion(cwd, config, {
        workspace: 'nx',
        tagPrefix: 'v',
      });

      // assert
      const sortedResult = versions.sort((a, b) => sortByProject(a, b));
      expect(sortedResult[0]).toEqual<VersionResult>({ tag: 'v1.0.0-beta.2', version: '1.0.0-beta.2' });
      expect(sortedResult[1]).toEqual<VersionResult>({
        tag: `${libC}/v1.0.0-beta.2`,
        version: '1.0.0-beta.2',
        project: libC,
      });
    });

    it('nxAffectedProjects lists all projects and filters by type', async () => {
      const cwd = workspacePath;

      // lib-c becomes an application for this test (the type comes from Nx, not from the project name)
      setProjectType(join(cwd, ws.root('lib-c')), 'application');

      try {
        const all = await inDir(cwd, () => nxAffectedProjects());
        const libs = await inDir(cwd, () => nxAffectedProjects(undefined, 'lib'));
        const apps = await inDir(cwd, () => nxAffectedProjects(undefined, 'app'));

        expect(all).toEqual(expect.arrayContaining([libA, libB, libC]));
        expect(libs.sort()).toEqual([libA, libB].sort());
        expect(apps).toEqual([libC]);
      } finally {
        await execa('git', ['checkout', '--', ws.root('lib-c')], { cwd });
      }
    });

    it('nxAffectedProjects with base only lists affected projects', async () => {
      const cwd = workspacePath;

      const affected = await inDir(cwd, () => nxAffectedProjects(`${libA}/1.0.0-beta.1`));

      expect(affected).toEqual(expect.arrayContaining([libB, libC]));
      expect(affected).not.toContain(libA);
    });

    it('nxProjectRoot returns the folder of the project', async () => {
      const root = await inDir(workspacePath, () => nxProjectRoot(libB));

      expect(root).toBe(ws.root('lib-b'));
    });

    it('lastVersion returns the versions of all packages', async () => {
      const config = await getConfig();
      const cwd = workspacePath;

      const ctx = await inDir(cwd, async () =>
        lastVersion({ config, channel: 'beta', currentBranch: await getCurrentBranch() }, { workspace: 'nx' }),
      );

      expect(ctx.versions.sort((a, b) => sortByProject(a, b))).toEqual<VersionResult[]>([
        { tag: '1.0.0-beta.1', version: '1.0.0-beta.1' },
        { tag: `${libA}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libA },
        { tag: `${libB}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libB },
        { tag: `${libC}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libC },
      ]);
    });

    it('lastVersion with an explicit channel works on any branch', async () => {
      const config = await getConfig();
      const cwd = workspacePath;
      await execa('git', ['checkout', '-b', 'feature/x'], { cwd });

      try {
        const ctx = await inDir(cwd, async () =>
          lastVersion(
            { config, channel: 'beta', currentBranch: await getCurrentBranch() },
            { workspace: 'nx', channel: 'beta' },
          ),
        );

        expect(ctx.versions.sort((a, b) => sortByProject(a, b))).toEqual<VersionResult[]>([
          { tag: '1.0.0-beta.1', version: '1.0.0-beta.1' },
          { tag: `${libA}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libA },
          { tag: `${libB}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libB },
          { tag: `${libC}/1.0.0-beta.1`, version: '1.0.0-beta.1', project: libC },
        ]);
      } finally {
        await execa('git', ['checkout', 'main'], { cwd });
      }
    });

    // must be the last test: it adds a remote, commits and pushes in the shared workspace
    it('release bumps the package.json of the nx projects, commits and tags', async () => {
      const config = await getConfig();
      const cwd = workspacePath;
      const { repositoryUrl } = await initGit(true, 'main');
      await execa('git', ['remote', 'add', 'origin', repositoryUrl], { cwd });
      await execa('git', ['push', '-u', 'origin', 'main'], { cwd });

      // the generated package.json of the project and a build output in dist/<project root>
      const projectPackageJson = join(cwd, ws.root('lib-b'), 'package.json');
      const distPackageJson = join(cwd, 'dist', ws.root('lib-b'), 'package.json');
      expect(existsSync(projectPackageJson)).toBe(true);
      writeVersion(projectPackageJson, '1.0.0-beta.1');
      writeVersion(distPackageJson, '1.0.0-beta.1');
      await gitCommitFile(`${ws.root('lib-b')}/src/feat-2.ts`, 'feat(lib-b): another feat in the b lib', { cwd });
      await push({ cwd });

      const ctx = await inDir(cwd, async () => {
        const context = await nextVersion(
          { config, channel: await getChannel(config), currentBranch: await getCurrentBranch() },
          { workspace: 'nx', tagPrefix: 'v' },
        );
        return release(context, { workspace: 'nx', tagPrefix: 'v', output: 'json' });
      });

      expect(ctx.versions.find((v) => v.project === libB)).toEqual({
        project: libB,
        tag: `${libB}/v1.0.0-beta.2`,
        version: '1.0.0-beta.2',
      });
      expect(readVersion(projectPackageJson)).toBe('1.0.0-beta.2');
      expect(readVersion(distPackageJson)).toBe('1.0.0-beta.2');
      const lastCommit = (await execa('git', ['log', '-1', '--pretty=%B'], { cwd })).stdout.trim();
      expect(lastCommit).toBe(`chore(release): ${ctx.versions.find((v) => !v.project).tag}\n[skip ci]`);
      const remoteTags = (await execa('git', ['ls-remote', '--tags', 'origin'], { cwd })).stdout;
      expect(remoteTags).toContain(`refs/tags/${libB}/v1.0.0-beta.2`);
    });
  });
}

async function inDir<T>(cwd: string, fn: () => Promise<T>) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await fn();
  } finally {
    process.chdir(currentCwd);
  }
}

/** Sets the version in a package.json, keeps the other fields (the name defines the project in Nx >= 20). */
function writeVersion(path: string, version: string) {
  const packageJson = existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : { name: 'lib-b' };
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify({ ...packageJson, version }, undefined, 2));
}

function readVersion(path: string) {
  return JSON.parse(readFileSync(path, 'utf-8')).version;
}

async function testNextVersion(cwd: string, config: Config, options: NextVersionOptions) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    const channel = await getChannel(config);
    const currentBranch = await getCurrentBranch();
    return (await nextVersion({ config, channel, currentBranch, versions: null }, options))?.versions ?? null;
  } finally {
    process.chdir(currentCwd);
  }
}

async function readFile<T>(path: string) {
  return new Promise<T>((resolve, reject) => {
    _readFile(path, (error, data) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(JSON.parse(data.toString()));
    });
  });
}

function sortByProject(a: VersionResult, b: VersionResult) {
  const projectA = (a.project ?? '').toUpperCase();
  const projectB = (b.project ?? '').toUpperCase();

  if (projectA < projectB) return -1;
  if (projectA > projectB) return 1;
  return 0;
}

/**
 * Sets the Nx project type in `project.json` (Nx 16 libraries) or in the `nx` field of `package.json`
 * (Nx 24 libraries without `project.json`).
 */
function setProjectType(projectRoot: string, projectType: 'application' | 'library') {
  const projectJson = join(projectRoot, 'project.json');
  if (existsSync(projectJson)) {
    const project = JSON.parse(readFileSync(projectJson, 'utf8'));
    writeFileSync(projectJson, JSON.stringify({ ...project, projectType }, undefined, 2));
    return;
  }
  const packageJsonPath = join(projectRoot, 'package.json');
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  writeFileSync(
    packageJsonPath,
    JSON.stringify({ ...packageJson, nx: { ...packageJson.nx, projectType } }, undefined, 2),
  );
}

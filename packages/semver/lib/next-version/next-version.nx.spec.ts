import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { gitTagVersion, gitCommitFile } from '../test/git-utils';
import { getChannel, nextVersion } from './next-version';
import { configFileAccess, Config, getConfig } from '../config';
import { createWorkspace, generateLibrary } from '../test/nx-utils';
import { NextVersionOptions, VersionResult } from '../models';
import { readFile as _readFile } from 'fs';
import { join } from 'path';
import { getCurrentBranch } from '../git-helpers';
import * as gitHelpers from '../git-helpers';
import { lastVersion } from '../last-version';
import { release } from '../release';
import { nxAffectedProjects } from './nx-helpers';
import { initGit, push } from '../test/git-utils';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import execa from 'execa';

let workspacePath;

// These tests use a temporary Nx workspace and should not inherit the outer CI PR state.
beforeEach(() => {
  vi.spyOn(gitHelpers, 'isPr').mockReturnValue(false);
  vi.spyOn(configFileAccess, 'fileExists').mockReturnValue(false);
});

describe('nextVersion in main, for nx workspace', () => {
  vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

  beforeAll(() => initWorkspace());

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
      { version: '1.0.0-beta.1', tag: 'lib-a/1.0.0-beta.1', project: 'lib-a' },
      { version: '1.0.0-beta.1', tag: 'lib-b/1.0.0-beta.1', project: 'lib-b' },
      { version: '1.0.0-beta.1', tag: 'lib-c/1.0.0-beta.1', project: 'lib-c' },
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
    await gitTagVersion('lib-a/1.0.0-beta.1', undefined, { cwd });
    await gitTagVersion('lib-b/1.0.0-beta.1', undefined, { cwd });
    await gitTagVersion('lib-c/1.0.0-beta.1', undefined, { cwd });

    await gitCommitFile('lib-b/src/feat-1.ts', 'fix(lib-b): a new feat in the b lib', { cwd });

    // act
    const versions = await testNextVersion(cwd, config, {
      workspace: 'nx',
    });

    // assert
    const sortedResult = versions.sort((a, b) => sortByProject(a, b));
    expect(sortedResult[0]).toEqual<VersionResult>({ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' });
    expect(sortedResult[1]).toEqual<VersionResult>({
      tag: 'lib-b/1.0.0-beta.2',
      version: '1.0.0-beta.2',
      project: 'lib-b',
    });
  });

  it('a new feat for lib-c with tagPrefix', async () => {
    // arrange
    const config = await getConfig();
    const cwd = workspacePath;

    await gitTagVersion('v1.0.0-beta.1', undefined, { cwd });
    await gitTagVersion('lib-a/v1.0.0-beta.1', undefined, { cwd });
    await gitTagVersion('lib-b/v1.0.0-beta.1', undefined, { cwd });
    await gitTagVersion('lib-c/v1.0.0-beta.1', undefined, { cwd });

    await gitCommitFile('lib-c/src/feat-1c.ts', 'fix(lib-c): a new feat in the c lib', { cwd });

    // act
    const versions = await testNextVersion(cwd, config, {
      workspace: 'nx',
      tagPrefix: 'v',
    });

    // assert
    const sortedResult = versions.sort((a, b) => sortByProject(a, b));
    expect(sortedResult[0]).toEqual<VersionResult>({ tag: 'v1.0.0-beta.2', version: '1.0.0-beta.2' });
    expect(sortedResult[1]).toEqual<VersionResult>({
      tag: 'lib-c/v1.0.0-beta.2',
      version: '1.0.0-beta.2',
      project: 'lib-c',
    });
  });
  it('nxAffectedProjects lists all projects and filters by type', async () => {
    const cwd = workspacePath;

    const all = await inDir(cwd, () => nxAffectedProjects());
    const libs = await inDir(cwd, () => nxAffectedProjects(undefined, 'lib'));
    const apps = await inDir(cwd, () => nxAffectedProjects(undefined, 'app'));

    expect(all).toEqual(expect.arrayContaining(['lib-a', 'lib-b', 'lib-c']));
    // The type filter relies on the naming convention "<name>-lib" / "<name>-app".
    // `nx show projects --pattern=*-lib` does not filter with the Nx version of the test workspace,
    // and the code only post-filters apps. Re-check this behavior after each Nx update.
    expect(libs.sort()).toEqual(['lib-a', 'lib-b', 'lib-c']);
    expect(apps).toEqual([]);
  });

  it('nxAffectedProjects with base only lists affected projects', async () => {
    const cwd = workspacePath;

    const affected = await inDir(cwd, () => nxAffectedProjects('lib-a/1.0.0-beta.1'));

    expect(affected).toEqual(expect.arrayContaining(['lib-b', 'lib-c']));
    expect(affected).not.toContain('lib-a');
  });

  it('lastVersion returns the versions of all packages', async () => {
    const config = await getConfig();
    const cwd = workspacePath;

    const ctx = await inDir(cwd, async () =>
      lastVersion({ config, channel: 'beta', currentBranch: await getCurrentBranch() }, { workspace: 'nx' }),
    );

    expect(ctx.versions.sort((a, b) => sortByProject(a, b))).toEqual<VersionResult[]>([
      { tag: '1.0.0-beta.1', version: '1.0.0-beta.1' },
      { tag: 'lib-a/1.0.0-beta.1', version: '1.0.0-beta.1', project: 'lib-a' },
      { tag: 'lib-b/1.0.0-beta.1', version: '1.0.0-beta.1', project: 'lib-b' },
      { tag: 'lib-c/1.0.0-beta.1', version: '1.0.0-beta.1', project: 'lib-c' },
    ]);
  });

  // must be the last test: it adds a remote, commits and pushes in the shared workspace
  it('release bumps the package.json of the nx projects, commits and tags', async () => {
    const config = await getConfig();
    const cwd = workspacePath;
    const { repositoryUrl } = await initGit(true, 'main');
    await execa('git', ['remote', 'add', 'origin', repositoryUrl], { cwd });
    await execa('git', ['push', '-u', 'origin', 'main'], { cwd });

    writePackageJson(join(cwd, 'packages', 'lib-b', 'package.json'), '1.0.0-beta.1');
    writePackageJson(join(cwd, 'dist', 'packages', 'lib-b', 'package.json'), '1.0.0-beta.1');
    await gitCommitFile('lib-b/src/feat-2.ts', 'feat(lib-b): another feat in the b lib', { cwd });
    await push({ cwd });

    const ctx = await inDir(cwd, async () => {
      const context = await nextVersion(
        { config, channel: await getChannel(config), currentBranch: await getCurrentBranch() },
        { workspace: 'nx', tagPrefix: 'v' },
      );
      return release(context, { workspace: 'nx', tagPrefix: 'v', output: 'json' });
    });

    const libB = ctx.versions.find((v) => v.project === 'lib-b');
    expect(libB).toEqual({ project: 'lib-b', tag: 'lib-b/v1.0.0-beta.2', version: '1.0.0-beta.2' });
    expect(readVersion(join(cwd, 'packages', 'lib-b', 'package.json'))).toBe('1.0.0-beta.2');
    expect(readVersion(join(cwd, 'dist', 'packages', 'lib-b', 'package.json'))).toBe('1.0.0-beta.2');
    const lastCommit = (await execa('git', ['log', '-1', '--pretty=%B'], { cwd })).stdout.trim();
    expect(lastCommit).toBe(`chore(release): ${ctx.versions.find((v) => !v.project).tag}\n[skip ci]`);
    const remoteTags = (await execa('git', ['ls-remote', '--tags', 'origin'], { cwd })).stdout;
    expect(remoteTags).toContain('refs/tags/lib-b/v1.0.0-beta.2');
  });
});

async function inDir<T>(cwd: string, fn: () => Promise<T>) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await fn();
  } finally {
    process.chdir(currentCwd);
  }
}

function writePackageJson(path: string, version: string) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify({ name: 'lib-b', version }, undefined, 2));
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

async function initWorkspace() {
  workspacePath = await createWorkspace('inova');
  await generateLibrary('lib-a', workspacePath);
  await generateLibrary('lib-b', workspacePath);
  await generateLibrary('lib-c', workspacePath);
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

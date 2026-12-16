import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  gitRepo,
  gitCommits,
  gitTagVersion,
  gitCommitFile,
  push,
  gitCheckout,
  getLastCommit,
} from './test/git-utils.js';
import { release } from './release.js';
import { configFileAccess, Config, getConfig } from './config.js';
import { getChannel, nextVersion } from './next-version/next-version.js';
import { getBranchRelatedTags, getCurrentBranch } from './git-helpers.js';
import * as logger from './logger.js';
import * as gitHelpers from './git-helpers.js';
import { existsSync, readFile, writeFileSync } from 'fs';
import { join } from 'path';
import { BaseContext, BumpOptions } from './models.js';

// These tests use temporary git repos and should not inherit the outer CI PR state.
beforeEach(() => {
  vi.spyOn(gitHelpers, 'isPr').mockReturnValue(false);
  vi.spyOn(configFileAccess, 'fileExists').mockReturnValue(false);
});

describe('release', () => {
  vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('no commits, no new tags', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(false);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });

    const gitTagsBeforeRelease = await getGitTags(cwd);

    // act
    await testRelease(cwd, config, {});

    // assert
    const gitTagsAfterRelease = await getGitTags(cwd);
    expect(gitTagsAfterRelease).toEqual(gitTagsBeforeRelease);
  });

  it('git tagging works', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommits(['feat: a new feature'], { cwd });
    await push({ cwd });

    // act
    await testRelease(cwd, config, {});

    // assert
    const gitTagsAfterRelease = await getGitTags(cwd);
    expect(gitTagsAfterRelease).toContain('1.0.0-beta.2');
  });

  it('package.json version bump works', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommitFile('package.json', 'fix: deps', { cwd }, '{"version": "1.0.0-beta.1"}');
    await push({ cwd });

    // act
    await testRelease(cwd, config, {});

    // assert
    const packageJson = await readPackageJson(join(cwd, 'package.json'));
    expect(packageJson.version).toEqual('1.0.0-beta.2');
  });

  it('no release if branch not up to date', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommits(['feat: a new feature'], { cwd });

    const warnSpy = vi.spyOn(logger, 'warn');

    // act
    await testRelease(cwd, config, {});

    // assert
    const gitTagsAfterRelease = await getGitTags(cwd);
    expect(gitTagsAfterRelease).not.toContain('1.0.0-beta.2');
    expect(warnSpy).toHaveBeenCalledWith(
      `The local branch is behind the remote one, therefore a new version won't be published.`,
    );
  });

  it('push on detached head works', async () => {
    // arrange
    const config = await getConfig();
    vi.spyOn(gitHelpers, 'getCurrentBranch').mockImplementation(() => new Promise((resolve) => resolve('main')));

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommits(['feat: a new feature'], { cwd });
    await gitCommitFile('package.json', 'fix: deps', { cwd }, '{"version": "1.0.0-beta.1"}');
    await gitCommits(['feat: more features', 'feat: and more features'], { cwd });
    await push({ cwd });
    await gitCheckout(await getLastCommit({ cwd }), 'checkout', { cwd });

    // act
    await testRelease(cwd, config, { bump: 'minor' });

    // assert
    const gitTagsAfterRelease = await getGitTags(cwd);
    expect(gitTagsAfterRelease).toContain('1.0.0-beta.2');
  });

  it('skipChoreCommit works', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommitFile('package.json', 'fix: deps', { cwd }, '{"version": "1.0.0-beta.1"}');
    await push({ cwd });
    const head = await getLastCommit({ cwd });

    // act
    await testRelease(cwd, config, { skipChoreCommit: true });

    // assert
    const headAfterRelease = await getLastCommit({ cwd });
    const packageJson = await readPackageJson(join(cwd, 'package.json'));
    expect(packageJson.version).toEqual('1.0.0-beta.1');
    expect(head).toEqual(headAfterRelease);
  });

  it('dryRun does not write files, commits or tags', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommitFile('package.json', 'fix: deps', { cwd }, '{"version": "1.0.0-beta.1"}');
    await push({ cwd });
    const head = await getLastCommit({ cwd });
    const outputPath = join(cwd, 'out.json');

    // act
    await testRelease(cwd, config, { dryRun: true, outputFile: 'out.json' });

    // assert
    const headAfterRelease = await getLastCommit({ cwd });
    const packageJson = await readPackageJson(join(cwd, 'package.json'));
    const gitTagsAfterRelease = await getGitTags(cwd);
    expect(packageJson.version).toEqual('1.0.0-beta.1');
    expect(head).toEqual(headAfterRelease);
    expect(gitTagsAfterRelease).not.toContain('1.0.0-beta.2');
    expect(existsSync(outputPath)).toBeFalsy();
  });

  it('dryRun keeps outputFile when branch is not up to date', async () => {
    // arrange
    const config = await getConfig();

    const { cwd } = await gitRepo(true);
    await gitCommits(['feat: a feat for version 1'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommits(['feat: a new feature'], { cwd });
    writeFileSync(join(cwd, 'out.json'), '{"existing":true}', { encoding: 'utf-8' });

    // act
    await testRelease(cwd, config, { dryRun: true, outputFile: 'out.json' });

    // assert
    expect(existsSync(join(cwd, 'out.json'))).toBeTruthy();
  });
});

async function testRelease(cwd: string, config: Config, options: BumpOptions) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    const channel = await getChannel(config);
    const currentBranch = await getCurrentBranch();
    let ctx: BaseContext = {
      config,
      channel,
      currentBranch,
    };

    ctx = await nextVersion(ctx, options);

    await release(ctx, options);
  } finally {
    process.chdir(currentCwd);
  }
}

async function getGitTags(cwd: string) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await getBranchRelatedTags({ channel: 'beta' });
  } finally {
    process.chdir(currentCwd);
  }
}

async function readPackageJson(path: string) {
  return new Promise<{ version: string }>((resolve, reject) => {
    readFile(path, (error, data) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(JSON.parse(data.toString()));
    });
  });
}

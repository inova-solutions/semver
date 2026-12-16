import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { execa } from 'execa';
import {
  getCurrentBranch,
  getGitVersion,
  isBranchUpToDate,
  isDetachedHead,
  isPr,
  lastSemverTag,
  parseGitVersion,
  SemverTagOptions,
} from './git-helpers.js';
import { gitCheckout, gitCommits, gitRepo, gitTagVersion, push } from './test/git-utils.js';
import { withEnv } from './test/env-utils.js';

describe('getCurrentBranch', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('works for main', async () => {
    // arrange
    const { cwd } = await gitRepo(false, 'main');

    // act
    const branchName = await getCurrentBranchTest(cwd);

    // assert
    expect(branchName).toEqual('main');
  });

  it('works for release', async () => {
    // arrange
    const { cwd } = await gitRepo(false, 'releases/1.0');

    // act
    const branchName = await getCurrentBranchTest(cwd);

    // assert
    expect(branchName).toEqual('releases/1.0');
  });
});

describe('getCurrentBranch with detached HEAD', () => {
  vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the remote branch of HEAD', async () => {
    const { cwd } = await gitRepo(true, 'releases/1.0');
    await gitCommits(['feat: a feat'], { cwd });
    await push({ cwd });
    await execa('git', ['checkout', '--detach'], { cwd });

    const branchName = await withEnv({}, () => getCurrentBranchTest(cwd));

    expect(await inDir(cwd, isDetachedHead)).toBe(true);
    expect(branchName).toEqual('releases/1.0');
  });

  it('uses the remote branch of the previous commit (e.g. merge commit in CI)', async () => {
    const { cwd } = await gitRepo(true, 'releases/1.0');
    await gitCommits(['feat: a feat'], { cwd });
    await push({ cwd });
    await gitCommits(['fix: a local commit'], { cwd });
    await execa('git', ['checkout', '--detach'], { cwd });

    const branchName = await withEnv({}, () => getCurrentBranchTest(cwd));

    expect(branchName).toEqual('releases/1.0');
  });

  it('uses the branch of the CI environment, if git does not know it', async () => {
    const { cwd } = await gitRepo(false, 'main');
    await gitCommits(['feat: a feat', 'fix: a fix'], { cwd });
    await execa('git', ['checkout', '--detach'], { cwd });

    const branchName = await withEnv(
      { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/releases/2.0' },
      () => getCurrentBranchTest(cwd),
    );

    expect(branchName).toEqual('releases/2.0');
  });

  it('fails if the branch cannot be determined', async () => {
    const { cwd } = await gitRepo(false, 'main');
    await gitCommits(['feat: a feat', 'fix: a fix'], { cwd });
    await execa('git', ['checkout', '--detach'], { cwd });

    await expect(withEnv({}, () => getCurrentBranchTest(cwd))).rejects.toEqual(
      'Current branch could not be determined',
    );
  });
});

describe('isPr', () => {
  it.each([
    [{}, false],
    [{ GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' }, false],
    [{ GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/1/merge' }, true],
    [{ BUILD_BUILDURI: 'vstfs:///Build/Build/1', BUILD_SOURCEBRANCH: 'refs/heads/main' }, false],
    [
      {
        BUILD_BUILDURI: 'vstfs:///Build/Build/1',
        BUILD_SOURCEBRANCH: 'refs/pull/1/merge',
        SYSTEM_PULLREQUEST_PULLREQUESTID: '1',
        SYSTEM_PULLREQUEST_TARGETBRANCH: 'refs/heads/main',
      },
      true,
    ],
    [{ GITLAB_CI: 'true', CI_COMMIT_REF_NAME: 'main' }, false],
    [{ GITLAB_CI: 'true', CI_COMMIT_REF_NAME: 'feature', CI_MERGE_REQUEST_ID: '1' }, true],
  ])('%j → %s', async (env, expected) => {
    expect(!!(await withEnv(env, () => isPr()))).toBe(expected);
  });
});

describe('git version', () => {
  it.each([
    ['git version 2.56.1.windows.2', '2.56.1'],
    ['git version 2.39.5 (Apple Git-154)', '2.39.5'],
    ['git version 2.43.0\n', '2.43.0'],
  ])('parses "%s"', (output, expected) => {
    expect(parseGitVersion(output)).toBe(expected);
  });

  it('fails for an unknown output', () => {
    expect(() => parseGitVersion('not a git')).toThrow('Unable to parse git version from "not a git"');
  });

  it('getGitVersion returns the installed version', async () => {
    expect(await getGitVersion()).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('lastSemverTag', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('works for beta', async () => {
    // arrange
    const { cwd } = await gitRepo(false, 'main');
    await commitAndTag('feat: new feat', '1.1.0-beta.7', cwd);
    await gitTagVersion('1.1.0-rc.1', undefined, { cwd });

    // act
    const tag = await lastSemverTagTest(cwd, { channel: 'beta' });

    // assert
    expect(tag).toEqual('1.1.0-beta.7');
  });

  it('works for rc', async () => {
    // arrange
    const { cwd } = await gitRepo(false, 'main');
    await commitAndTag('feat: new feat', '1.1.0-beta.7', cwd);
    await gitCheckout('releases/1.0', 'create', { cwd });
    await gitTagVersion('1.1.0-rc.1', undefined, { cwd });

    // act
    const tag = await lastSemverTagTest(cwd, { channel: 'rc' });

    // assert
    expect(tag).toEqual('1.1.0-rc.1');
  });

  it('works for stable', async () => {
    // arrange
    const { cwd } = await gitRepo(false, 'main');
    await commitAndTag('feat: new feat', '1.1.0-beta.7', cwd);
    await gitCheckout('releases/1.0', 'create', { cwd });
    await gitTagVersion('1.1.0', undefined, { cwd });

    // act
    const tag = await lastSemverTagTest(cwd, { channel: 'stable' });

    // assert
    expect(tag).toEqual('1.1.0');
  });
});

describe('isBranchUpToDate', () => {
  beforeEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('true', async () => {
    // arrange
    const { cwd } = await gitRepo(true);
    await commitAndTag('feat: new feat', '1.1.0-beta.7', cwd);
    await gitTagVersion('1.1.0-rc.1', undefined, { cwd });
    await push({ cwd });

    // act
    const isUpTodate = await isBranchUpToDateTest(cwd);

    // assert
    expect(isUpTodate).toBeTruthy();
  });

  it('false', async () => {
    // arrange
    const { cwd } = await gitRepo(true);
    await commitAndTag('feat: new feat', '1.1.0-beta.7', cwd);
    await gitTagVersion('1.1.0-rc.1', undefined, { cwd });

    // act
    const isUpTodate = await isBranchUpToDateTest(cwd);

    // assert
    expect(isUpTodate).toBeFalsy();
  });
});

async function getCurrentBranchTest(cwd: string) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await getCurrentBranch();
  } finally {
    process.chdir(currentCwd);
  }
}

async function lastSemverTagTest(cwd: string, options: SemverTagOptions) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await lastSemverTag(options);
  } finally {
    process.chdir(currentCwd);
  }
}

async function isBranchUpToDateTest(cwd: string) {
  const currentCwd = process.cwd();
  try {
    process.chdir(cwd);
    return await isBranchUpToDate();
  } finally {
    process.chdir(currentCwd);
  }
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

async function commitAndTag(message: string, tag: string, cwd: string) {
  await gitCommits([message], { cwd });
  await gitTagVersion(tag, undefined, { cwd });
}

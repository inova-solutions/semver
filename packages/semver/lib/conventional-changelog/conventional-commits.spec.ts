import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { conventionalRecommendedBump } from './conventional-commits.js';
import { gitRepo, gitCommits, gitTagVersion, gitCommitFile } from '../test/git-utils.js';
import { getConfig, configFileAccess } from '../config.js';
import { BaseContext } from '../models.js';

describe('conventionalRecommendedBump', () => {
  vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

  beforeEach(() => {
    vi.spyOn(configFileAccess, 'fileExists').mockReturnValue(false);
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [['fix: a fix'], 'patch', 'There are 0 BREAKING CHANGES and 0 features'],
    [['fix: a fix', 'feat: a feat'], 'minor', 'There are 0 BREAKING CHANGES and 1 features'],
    [['feat: a feat\n\nBREAKING CHANGE: oh-no'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [['fix: a fix\n\nBREAKING CHANGE: oh-no'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [['feat!: update\n\nBREAKING CHANGE: ESM only'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    // lower case footer: recognized by conventional-commits-parser 5 (case insensitive), kept with withLegacyNotesPattern
    [['fix: a fix\n\nbreaking change: old API removed'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    // indented footer: recognized up to conventional-commits-parser 5, kept with withLegacyNotesPattern
    [['feat: a feat\n    BREAKING CHANGE: indented'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [
      ['feat: a feat (#12)\n\n* feat: a\n\n* BREAKING CHANGE: squashed'],
      'major',
      'There is 1 BREAKING CHANGE and 0 features',
    ],
    [['chore: a chore', 'fix: a fix'], 'patch', 'There are 0 BREAKING CHANGES and 0 features'],
    // `!` notation (since 2.0, see withBreakingHeader)
    [['feat!: a breaking feat'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [['fix!: a breaking fix'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [['feat(scope)!: a breaking feat with scope'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    [['fix: a fix', 'feat!: a breaking feat'], 'major', 'There is 1 BREAKING CHANGE and 0 features'],
    // `!` without a colon directly after it is not a breaking header
    [['feat! a typo'], 'patch', 'There are 0 BREAKING CHANGES and 0 features'],
  ])('%j → %s', async (messages, releaseType, reason) => {
    const { result } = await recommendedBump(messages);

    expect(result).toEqual({ releaseType, reason });
  });

  it.each([
    [['refactor: a refactoring\n\nBREAKING CHANGE: ignored, because refactor is ignored']],
    [['docs: docs', 'test: tests', 'ci: ci', 'repo: repo']],
    // ignored commit types stay ignored with the `!` notation
    [['chore!: a breaking chore', 'build!: a breaking build']],
  ])('ignored commit types do not produce a bump: %j', async (messages) => {
    const { result, ctx } = await recommendedBump(messages);

    expect(result).toBeUndefined();
    expect(ctx.warning).toBe('No relevant commits since last release');
  });

  it('no commits since the last release', async () => {
    const { result, ctx } = await recommendedBump([]);

    expect(result).toBeUndefined();
    expect(ctx.warning).toBe('No commits since last release');
  });

  it('commits which are not conventional do not produce a bump', async () => {
    const { result } = await recommendedBump(['just a message']);

    expect(result).toEqual({ releaseType: 'patch', reason: 'There are 0 BREAKING CHANGES and 0 features' });
  });

  it('only considers commits of the given path', async () => {
    const { cwd } = await gitRepo(false);
    await gitCommits(['feat: first'], { cwd });
    await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
    await gitCommitFile('lib-a/a.ts', 'feat: feature in lib-a', { cwd });
    await gitCommitFile('lib-b/b.ts', 'fix: fix in lib-b', { cwd });

    const result = await inRepo(cwd, async (ctx) =>
      conventionalRecommendedBump(
        {
          preset: 'angular',
          output: 'default',
          path: 'lib-b',
          commitTypesToIgnore: (await getConfig()).commitTypesToIgnore,
        },
        ctx,
      ),
    );

    expect(result.result).toEqual({ releaseType: 'patch', reason: 'There are 0 BREAKING CHANGES and 0 features' });
  });

  it('respects the tagPrefix to find the last release', async () => {
    const { cwd } = await gitRepo(false);
    await gitCommits(['feat: first'], { cwd });
    await gitTagVersion('v1.0.0-beta.1', undefined, { cwd });
    await gitCommits(['fix: a fix'], { cwd });

    const result = await inRepo(cwd, async (ctx) =>
      conventionalRecommendedBump(
        {
          preset: 'angular',
          output: 'default',
          tagPrefix: 'v',
          commitTypesToIgnore: (await getConfig()).commitTypesToIgnore,
        },
        ctx,
      ),
    );

    expect(result.result).toEqual({ releaseType: 'patch', reason: 'There are 0 BREAKING CHANGES and 0 features' });
  });
});

/**
 * Creates a repo with a release tag followed by the given commits and returns the recommended bump.
 */
async function recommendedBump(messages: string[]) {
  const { cwd } = await gitRepo(false);
  await gitCommits(['feat: first'], { cwd });
  await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
  await gitCommits(messages, { cwd });

  return inRepo(cwd, async (ctx) =>
    conventionalRecommendedBump(
      { preset: 'angular', output: 'default', commitTypesToIgnore: (await getConfig()).commitTypesToIgnore },
      ctx,
    ),
  );
}

async function inRepo<T>(cwd: string, fn: (ctx: BaseContext) => Promise<T>) {
  const currentCwd = process.cwd();
  const ctx: BaseContext = { config: await getConfig(), channel: 'beta', currentBranch: 'main' };
  try {
    process.chdir(cwd);
    return { result: await fn(ctx), ctx };
  } finally {
    process.chdir(currentCwd);
  }
}

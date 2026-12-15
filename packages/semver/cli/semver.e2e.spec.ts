import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import execa from 'execa';
import { gitRepo, gitCommits, gitTagVersion, gitCommitFile, gitCheckout, push } from '../lib/test/git-utils';
import { runCli } from '../lib/test/cli-utils';
import { ERRORS } from '../lib/constants';

/**
 * End-to-end tests for the CLI.
 * The CLI runs as a separate process in a temporary git repository, exactly like in a CI pipeline.
 * They protect the CLI layer (commander, chalk, figlet, package.json import, exit codes) against regressions.
 */
describe('semver CLI (e2e)', () => {
  jest.setTimeout(120000);

  describe('general', () => {
    it('--help lists all commands and exits with 0', async () => {
      const { cwd } = await gitRepo(false);

      const result = await runCli(['--help'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toMatch(/git:\s+v\d+\.\d+\.\d+/);
      expect(result.stdout).toMatch(/node:\s+v\d+/);
      expect(result.stdout).toMatch(/semver-cli:\s+v\d+\.\d+\.\d+/);
      for (const command of ['list', 'next-version', 'bump', 'last-version']) {
        expect(result.stdout).toContain(command);
      }
    });

    // commander handles a missing subcommand itself: help on stderr and exit code 1
    it('shows the help and exits with 1 if no command is passed', async () => {
      const { cwd } = await gitRepo(false);

      const result = await runCli([], cwd);

      expect(result.code).toBe(1);
      expect(result.output).toContain('Usage: semver');
      expect(result.output).toContain('next-version');
    });

    it('unknown branch exits with 1 and prints the error', async () => {
      const { cwd } = await gitRepo(false, 'feature/x');
      await gitCommits(['feat: a feat'], { cwd });

      const result = await runCli(['next-version'], cwd);

      expect(result.code).toBe(1);
      expect(result.stderr).toContain(ERRORS.UNKNOWN_BRANCH);
      expect(result.stdout).not.toContain(ERRORS.UNKNOWN_BRANCH);
    });

    it('reads .semver.json from the working directory', async () => {
      const { cwd } = await gitRepo(false, 'develop');
      writeFileSync(join(cwd, '.semver.json'), JSON.stringify({ betaBranchName: 'develop' }));
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitCommits(['feat: a new feature'], { cwd });

      const result = await runCli(['next-version'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('next version(s): 1.0.0-beta.2');
    });
  });

  describe('custom commit message preset', () => {
    // whatBump always returns "major", so the next version shows whether the custom preset was used
    const presetBody = `{
      parserOpts: { headerPattern: /^(\\w*): (.*)$/, headerCorrespondence: ['type', 'subject'] },
      recommendedBumpOpts: { whatBump: () => ({ level: 0, reason: 'custom preset' }) },
    }`;

    it.each([
      ['CommonJS', 'preset.cjs', `module.exports = () => (${presetBody});`],
      ['ES module', 'preset.mjs', `export default () => (${presetBody});`],
    ])('loads a %s preset configured in .semver.json', async (_, fileName, content) => {
      const { cwd } = await gitRepo(false);
      writeFileSync(join(cwd, fileName), content);
      writeFileSync(join(cwd, '.semver.json'), JSON.stringify({ commitMessageFormat: join(cwd, fileName) }));
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0', undefined, { cwd });
      await gitCommits(['fix: a fix'], { cwd });

      const result = await runCli(['next-version'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('custom preset');
      expect(result.stdout).toContain('next version(s): 2.0.0-beta.1');
    });
  });

  describe('next-version', () => {
    async function repoWithFeat() {
      const { cwd } = await gitRepo(false);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitCommits(['feat: a new feature'], { cwd });
      return cwd;
    }

    it('prints the next version', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('There are 0 BREAKING CHANGES and 1 features');
      expect(result.stdout).toContain('next version(s): 1.0.0-beta.2');
    });

    it('--output json prints the context as valid JSON', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-o', 'json'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        config: expect.objectContaining({ betaBranchName: 'main', releaseBranchName: 'releases/*' }),
        channel: 'beta',
        currentBranch: 'main',
        versions: [{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }],
      });
      expect(result.output).not.toContain('next version(s)');
    });

    it('--output json with --debug keeps stdout valid JSON and logs to stderr', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-o', 'json', '-d'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout).versions).toEqual([{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }]);
      expect(result.stderr).toContain('current branch is main');
    });

    it('--output json prints the warning as valid JSON in a pull request build', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-o', 'json'], cwd, {
        GITHUB_ACTIONS: 'true',
        GITHUB_EVENT_NAME: 'pull_request',
        GITHUB_REF: 'refs/pull/1/merge',
      });

      expect(result.code).toBe(0);
      const ctx = JSON.parse(result.stdout);
      expect(ctx.warning).toContain('triggered by a pull request');
      expect(ctx.versions).toBeUndefined();
    });

    it('--outputFile writes the versions as JSON', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-f', 'out.json'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(readFileSync(join(cwd, 'out.json'), 'utf-8'))).toEqual([
        { tag: '1.0.0-beta.2', version: '1.0.0-beta.2' },
      ]);
    });

    it('--bump overrides the recommended bump', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-b', 'major'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('next version(s): 1.0.0-beta.2');
    });

    it('--tagPrefix is respected', async () => {
      const { cwd } = await gitRepo(false);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('v1.0.0-beta.1', undefined, { cwd });
      await gitCommits(['fix: a fix'], { cwd });

      const result = await runCli(['next-version', '-p', 'v'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('next version(s): v1.0.0-beta.2');
    });

    it('--debug prints debugging information', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version', '-d'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('current branch is main');
      expect(result.stdout).toContain('release channel is beta');
    });

    it('does not fail in a pull request build', async () => {
      const cwd = await repoWithFeat();

      const result = await runCli(['next-version'], cwd, {
        GITHUB_ACTIONS: 'true',
        GITHUB_EVENT_NAME: 'pull_request',
        GITHUB_REF: 'refs/pull/1/merge',
      });

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('triggered by a pull request');
      expect(result.stdout).not.toContain('next version(s)');
    });
  });

  describe('last-version', () => {
    it('prints the last version of the current branch', async () => {
      const { cwd } = await gitRepo(false);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitCommits(['feat: a new feature'], { cwd });

      const result = await runCli(['last-version'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('last version(s): 1.0.0-beta.1');
    });

    it('--output json prints the context as valid JSON', async () => {
      const { cwd } = await gitRepo(false);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });

      const result = await runCli(['last-version', '-o', 'json', '-d'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual(
        expect.objectContaining({ channel: 'beta', versions: [{ tag: '1.0.0-beta.1', version: '1.0.0-beta.1' }] }),
      );
      expect(result.stderr).toContain('current branch is main');
    });

    it('--channel selects the channel, independent of the branch', async () => {
      const { cwd } = await gitRepo(false, 'feature/x');
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitTagVersion('1.0.0-rc.1', undefined, { cwd });
      await gitCommits(['fix: a fix'], { cwd });
      await gitTagVersion('1.0.0', undefined, { cwd });

      const beta = await runCli(['last-version', '-c', 'beta'], cwd);
      const stable = await runCli(['last-version', '-c', 'stable', '-f', 'out.json'], cwd);

      expect(beta.code).toBe(0);
      expect(beta.stdout).toContain('last version(s): 1.0.0-beta.1');
      expect(stable.code).toBe(0);
      expect(stable.stdout).toContain('last version(s): 1.0.0');
      expect(JSON.parse(readFileSync(join(cwd, 'out.json'), 'utf-8'))).toEqual([{ tag: '1.0.0', version: '1.0.0' }]);
    });
  });

  describe('list', () => {
    async function repoWithTags() {
      const { cwd } = await gitRepo(false);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitTagVersion('no-semver-tag', undefined, { cwd });
      await gitCheckout('releases/1.0', 'create', { cwd });
      await gitCommits(['fix: a fix'], { cwd });
      await gitTagVersion('1.0.0-rc.1', undefined, { cwd });
      await gitCheckout('main', 'checkout', { cwd });
      return cwd;
    }

    it('--all lists all semver tags', async () => {
      const cwd = await repoWithTags();

      const result = await runCli(['list', '-a'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('1.0.0-beta.1');
      expect(result.stdout).toContain('1.0.0-rc.1');
      expect(result.stdout).not.toContain('no-semver-tag');
    });

    it('--branch lists only the tags reachable from the current branch', async () => {
      const cwd = await repoWithTags();

      const result = await runCli(['list', '-b'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('1.0.0-beta.1');
      expect(result.stdout).not.toContain('1.0.0-rc.1');
    });

    it('--all and --branch together fail', async () => {
      const cwd = await repoWithTags();

      const result = await runCli(['list', '-a', '-b'], cwd);

      expect(result.code).toBe(1);
      expect(result.output).toContain('You can either show all tags or those from the branch');
    });

    it('without options shows the help of the command', async () => {
      const cwd = await repoWithTags();

      const result = await runCli(['list'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('Usage: semver list');
    });
  });

  describe('bump', () => {
    async function repoWithRemote() {
      const { cwd, repositoryUrl } = await gitRepo(true);
      await gitCommits(['feat: a feat for version 1'], { cwd });
      await gitTagVersion('1.0.0-beta.1', undefined, { cwd });
      await gitCommitFile('package.json', 'feat: a new feature', { cwd }, '{"version": "1.0.0-beta.1"}');
      await push({ cwd });
      return { cwd, repositoryUrl };
    }

    it('creates the release: bumps package.json, commits, pushes and tags', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();

      const result = await runCli(['bump'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf-8')).version).toBe('1.0.0-beta.2');
      const commitMessage = await lastCommitMessage(cwd);
      expect(commitMessage.split('\n')[0]).toBe('chore(release): 1.0.0-beta.2');
      // On Windows the commit runs through cmd.exe, which cuts the message at the line break (known issue)
      if (process.platform !== 'win32') expect(commitMessage).toBe('chore(release): 1.0.0-beta.2\n[skip ci]');
      expect(await lastCommitAuthor(cwd)).toBe('inova-semver-bot <inova-semver-bot@inova.ch>');
      expect(await remoteTags(repositoryUrl, cwd)).toContain('1.0.0-beta.2');
    });

    it('--output json prints only the context as valid JSON', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();

      const result = await runCli(['bump', '-o', 'json'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout).versions).toEqual([{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }]);
      expect(await remoteTags(repositoryUrl, cwd)).toContain('1.0.0-beta.2');
    });

    it('--dry-run with --output json prints valid JSON and does not change anything', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();

      const result = await runCli(['bump', '--dry-run', '-o', 'json'], cwd);

      expect(result.code).toBe(0);
      expect(JSON.parse(result.stdout).versions).toEqual([{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }]);
      expect(await localTags(cwd)).not.toContain('1.0.0-beta.2');
      expect(await remoteTags(repositoryUrl, cwd)).not.toContain('1.0.0-beta.2');
    });

    it('--skipChoreCommit only creates the tag', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();
      const commitBefore = await lastCommitMessage(cwd);

      const result = await runCli(['bump', '--skipChoreCommit'], cwd);

      expect(result.code).toBe(0);
      expect(await lastCommitMessage(cwd)).toBe(commitBefore);
      expect(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf-8')).version).toBe('1.0.0-beta.1');
      expect(await remoteTags(repositoryUrl, cwd)).toContain('1.0.0-beta.2');
    });

    it('--dry-run does not change anything', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();
      const commitBefore = await lastCommitMessage(cwd);

      const result = await runCli(['bump', '--dry-run'], cwd);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('dry-run mode enabled');
      expect(result.stdout).toContain('dry-run: would add git tag 1.0.0-beta.2 on HEAD');
      expect(await lastCommitMessage(cwd)).toBe(commitBefore);
      expect(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf-8')).version).toBe('1.0.0-beta.1');
      expect(await localTags(cwd)).not.toContain('1.0.0-beta.2');
      expect(await remoteTags(repositoryUrl, cwd)).not.toContain('1.0.0-beta.2');
    });

    it('does not release in a pull request build', async () => {
      const { cwd, repositoryUrl } = await repoWithRemote();

      const result = await runCli(['bump'], cwd, {
        GITHUB_ACTIONS: 'true',
        GITHUB_EVENT_NAME: 'pull_request',
        GITHUB_REF: 'refs/pull/1/merge',
      });

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('triggered by a pull request');
      expect(await localTags(cwd)).not.toContain('1.0.0-beta.2');
      expect(await remoteTags(repositoryUrl, cwd)).not.toContain('1.0.0-beta.2');
    });
  });
});

async function lastCommitMessage(cwd: string) {
  return (await execa('git', ['log', '-1', '--pretty=%B'], { cwd })).stdout.trim();
}

async function lastCommitAuthor(cwd: string) {
  return (await execa('git', ['log', '-1', '--pretty=%an <%ae>'], { cwd })).stdout.trim();
}

async function localTags(cwd: string) {
  return (await execa('git', ['tag', '-l'], { cwd })).stdout.split('\n');
}

async function remoteTags(repositoryUrl: string, cwd: string) {
  return (await execa('git', ['ls-remote', '--tags', repositoryUrl], { cwd })).stdout
    .split('\n')
    .map((line) => line.replace(/^.*refs\/tags\//, ''));
}

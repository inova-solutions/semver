import { valid as validSemver } from 'semver';
import { existsSync, readFile, writeFile, rm } from 'fs';
import { debug, info, json, warn } from './logger.js';
import { nxAffectedProjects, nxProjectRoot } from './next-version/nx-helpers.js';
import { addGitTag, commit, isBranchUpToDate, push } from './git-helpers.js';
import { BaseContext, BumpOptions, ProjectType, VersionResult } from './models.js';

/**
 * Create a new release.
 * Bump the version in the package.json if this file exists and add the git tags.
 * @param ctx Context with all needed information.
 * @param options Options.
 */
export async function release(ctx: BaseContext, options: BumpOptions): Promise<BaseContext> {
  const isOutputJson = options.output === 'json';
  if (!ctx?.versions) return null;

  // check if branch is up to date
  if (!(await isBranchUpToDate())) {
    ctx.warning = `The local branch is behind the remote one, therefore a new version won't be published.`;
    if (isOutputJson) {
      json(ctx);
    } else {
      warn(ctx.warning);
    }
    await cleanOutput(options.outputFile, options.dryRun, isOutputJson);
    return null;
  }

  if (options.dryRun) {
    info(!isOutputJson, 'dry-run: would start with bump...');
  } else {
    debug(options.debug, 'Start with bump...');
  }

  // set the commits author and commiter info and prevent the `git` CLI to prompt for username/password
  if (options.dryRun) {
    info(!isOutputJson, 'dry-run: would configure git author for release commit');
  } else {
    setGitAuthor();
  }

  let hasChanges = false;
  const mainVersion = getMainVersion(ctx.versions);
  // bump version in main package.json if exists
  if (existsSync('package.json') && !options.skipChoreCommit) {
    const packageJson = await readPackageJson('package.json');
    packageJson.version = mainVersion.version;
    if (options.dryRun) {
      info(!isOutputJson, 'dry-run: would update package.json');
    } else {
      await updatePackageJson(packageJson, 'package.json');
      debug(options.debug, 'package.json was updated');
    }
    hasChanges = true;
  }

  // bump version in nx projects if package.json exists
  if (options.workspace === 'nx') {
    await bumpNxProjects(
      ctx.versions.filter((nextVersion) => nextVersion.project),
      options.projectType,
      options.dryRun,
      isOutputJson,
    );
    hasChanges = true;
  }

  if (hasChanges && !options.skipChoreCommit) {
    if (options.dryRun) {
      info(!isOutputJson, `dry-run: would create release commit chore(release): ${mainVersion.tag}`);
      info(!isOutputJson, 'dry-run: would push release commit');
    } else {
      commit(
        `chore(release): ${mainVersion.tag}
[skip ci]
    `,
        isOutputJson ? 'ignore' : undefined,
      );
      await push(isOutputJson ? 'ignore' : undefined);
    }
  }

  // add git tags
  ctx.versions.forEach((nextVersion) => {
    if (options.dryRun) {
      info(!isOutputJson, `dry-run: would add git tag ${nextVersion.tag} on HEAD`);
    } else {
      addGitTag(nextVersion.tag, 'HEAD', isOutputJson ? 'ignore' : undefined);
    }
  });

  return ctx;
}

function getMainVersion(nextVersions: VersionResult[]) {
  return nextVersions.filter((result) => !result.project).filter((tag) => validSemver(tag.version))[0];
}

async function bumpNxProjects(
  nextVersions: VersionResult[],
  projectType: ProjectType,
  dryRun = false,
  isOutputJson = false,
) {
  const allProjects = await nxAffectedProjects(undefined, projectType);

  await Promise.all(
    nextVersions.map(async (tag) => {
      if (allProjects.includes(tag.project)) {
        const packageJsonPaths = await getNxProjectPackageJsons(tag.project);

        await Promise.all(
          packageJsonPaths.map(async (packageJsonPath) => {
            const packageJson = await readPackageJson(packageJsonPath);
            packageJson.version = tag.version;
            if (dryRun) {
              info(!isOutputJson, `dry-run: would update ${packageJsonPath}`);
            } else {
              await updatePackageJson(packageJson, packageJsonPath);
            }
          }),
        );
      }
    }),
  );
}

/**
 * Gets the existing package.json files of an nx project: the one in the project root and the one in the build output
 * `dist/<project root>`.
 * @param project Name of the project.
 * @returns Paths relative to the workspace root.
 */
async function getNxProjectPackageJsons(project: string): Promise<string[]> {
  const root = await nxProjectRoot(project);
  // a project in the workspace root shares the main package.json, which is bumped separately
  if (!root || root === '.') return [];

  return [`${root}/package.json`, `dist/${root}/package.json`].filter((path) => existsSync(path));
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
async function updatePackageJson(packageJson: unknown, path: string) {
  return new Promise<void>((resolve, reject) => {
    writeFile(path, JSON.stringify(packageJson, undefined, 2), (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function setGitAuthor() {
  const author = 'inova-semver-bot';
  const email = 'inova-semver-bot@inova.ch';
  process.env.GIT_AUTHOR_NAME = author;
  process.env.GIT_AUTHOR_EMAIL = email;
  process.env.GIT_COMMITTER_NAME = author;
  process.env.GIT_COMMITTER_EMAIL = email;
}

async function cleanOutput(outputFile: string, dryRun = false, isOutputJson = false) {
  return new Promise<void>((resolve, reject) => {
    if (outputFile && existsSync(outputFile)) {
      if (dryRun) {
        info(!isOutputJson, `dry-run: would remove ${outputFile}`);
        resolve();
        return;
      }

      rm(outputFile, (error) => (error ? reject(error) : resolve()));
      return;
    }
    resolve();
  });
}

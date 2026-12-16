import { Config, isBetaBranch, isReleaseBranch } from '../config.js';
import { conventionalRecommendedBump } from '../conventional-changelog/conventional-commits.js';
import { getAllTags, isPr, lastSemverTag } from '../git-helpers.js';
import { increment } from './semver-helpers.js';
import { debug, info, json, warn, style } from '../logger.js';
import { nxAffectedProjects } from './nx-helpers.js';
import { ERRORS } from '../constants.js';
import { NextVersionOptions, VersionResult, Channel, BaseContext } from '../models.js';
import { writeFile } from '../utils.js';

/**
 * Determine the next version for your repo or your packages in your repo, depending on your workspace type.
 * The workspace type can be defined via the `workspace` option.
 * @param context The context with all needed information including configuration from `.semver.json`.
 * @param options The options.
 * @returns Array of tags. Depends on the `workspace` option. If the option is not defined the array will contain only one tag for your repo.
 */
export async function nextVersion(context: BaseContext, options: NextVersionOptions): Promise<BaseContext> {
  const isOutputJson = options.output === 'json';
  const channel = context.channel;
  const config = context.config;

  // check if is a PR
  if (isPr()) {
    context.warning = `This run was triggered by a pull request and therefore a new version won't be published.`;
    if (isOutputJson) {
      json(context);
    } else {
      warn(context.warning);
    }
    return null;
  }

  const tagPrefix = options.tagPrefix;

  const lastTag = await lastSemverTag({ channel, tagPrefix }); // last git tag
  const lastReleaseTag = await lastSemverReleaseTag({ channel, tagPrefix }); // last release (for beta it can also be a RC release tag)

  const isSwitchingToStable = !config.releaseCandidate && lastTag?.includes('rc');
  if (isSwitchingToStable && !options.bump) {
    options.bump = 'minor';
  }

  let recommendedBump = { releaseType: options.bump, reason: undefined };
  if (!recommendedBump.releaseType) {
    recommendedBump = await conventionalRecommendedBump(
      {
        preset: config.commitMessageFormat,
        path: options.path,
        debug: options.debug,
        commitTypesToIgnore: config.commitTypesToIgnore,
        tagPrefix,
        output: options.output,
      },
      context,
    );
  }
  if (recommendedBump === undefined && lastTag) return context;
  const bump = recommendedBump?.releaseType ?? 'patch';

  debug(options.debug, `current version is ${style(['blueBright', 'bold'], lastTag)}`);
  debug(options.debug, `last release was ${style(['blueBright', 'bold'], lastReleaseTag)}`);

  if (recommendedBump?.reason) info(!isOutputJson, `${style(['greenBright', 'bold'], recommendedBump.reason)}`);

  let packageTags: VersionResult[] = [];
  if (options.workspace === 'nx') {
    packageTags = await nextVersionNx(
      context,
      { bump, tagPrefix, debug: options.debug, path: options.path, projectType: options.projectType },
      lastTag,
    );
  }

  const incrementedVersion = increment(lastTag, lastReleaseTag, bump, channel, isSwitchingToStable);
  packageTags.push({
    tag: tagPrefix ? `${tagPrefix}${incrementedVersion}` : incrementedVersion,
    version: incrementedVersion,
  });
  context.versions = [...packageTags];

  if (options.outputFile) {
    if (options.dryRun) {
      info(!isOutputJson, `dry-run: would write next version output to ${style('bold', options.outputFile)}`);
    } else {
      await writeFile(JSON.stringify(packageTags, undefined, 2), options.outputFile);
    }
  }

  return context;
}

/**
 * Gets the current channel.
 * @param config The semver configuration from `.semver.json`.
 * @returns The channel name.
 */
export async function getChannel(config: Config): Promise<Channel> {
  if (await isBetaBranch()) return 'beta';
  else if (await isReleaseBranch()) return config.releaseCandidate ? 'rc' : 'stable';
  throw new Error(ERRORS.UNKNOWN_BRANCH);
}

async function lastSemverReleaseTag(options: { channel: Channel; tagPrefix?: string }): Promise<string> {
  if (options.channel === 'beta') {
    return (await getAllTags({ tagPrefix: options.tagPrefix })).filter((v) => !v.includes(options.channel))[0];
  }
  return (await getAllTags({ channel: 'stable', tagPrefix: options.tagPrefix }))[0];
}

async function nextVersionNx(
  context: BaseContext,
  options: NextVersionOptions,
  lastTag: string,
): Promise<VersionResult[]> {
  const isOutputJson = options.output === 'json';
  const mainTagPrefix = options.tagPrefix ? options.tagPrefix : '';
  const projects = await nxAffectedProjects(lastTag ? `${mainTagPrefix}${lastTag}` : undefined, options.projectType);
  const nextVersionResult: VersionResult[] = [];

  const getNextVersion = async (project: string) => {
    info(!isOutputJson, `run for ${style('bold', project)}`);
    const versions = (
      await nextVersion(context, {
        debug: options.debug,
        tagPrefix: `${project}/${mainTagPrefix}`,
        bump: options.bump,
      })
    )?.versions;
    if (versions?.length) {
      nextVersionResult.push({ project, tag: versions[0].tag, version: versions[0].version });
    }
    const nextProjectIndex = projects.indexOf(project) + 1;
    if (nextProjectIndex < projects.length) {
      await getNextVersion(projects[nextProjectIndex]);
    }
  };

  await getNextVersion(projects[0]);

  return nextVersionResult.filter((r) => !!r);
}

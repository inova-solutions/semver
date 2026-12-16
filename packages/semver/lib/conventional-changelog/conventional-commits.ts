// Adapted from https://github.com/conventional-changelog/conventional-changelog/tree/master/packages/conventional-recommended-bump
import { execFile } from 'child_process';
import type { Commit, ParserOptions } from 'conventional-commits-parser';
import { loadPreset, presetParserOptions, presetWhatBump, PresetResolverResult, WhatBump } from './preset-resolver.js';
import { lastSemverTag } from '../git-helpers.js';
import { debug, warn, style } from '../logger.js';
import { BaseContext, OutputFormat, ReleaseType } from '../models.js';

const VERSIONS: ReleaseType[] = ['major', 'minor', 'patch'];
type Options = {
  preset: string;
  tagPrefix?: string;
  path?: string;
  whatBump?: WhatBump;
  debug?: boolean;
  output: OutputFormat;
  commitTypesToIgnore?: string[];
};

/**
 * Get a recommended version bump based on conventional commits.
 * @param options Options
 * @returns Bump type, major, minor, patch.
 */
export async function conventionalRecommendedBump(
  options: Options,
  ctx: BaseContext,
): Promise<{ releaseType: ReleaseType; reason: string }> {
  const config = await loadPreset(options.preset);

  return await whatBump(options, config, ctx);
}

async function whatBump(options: Options, config: PresetResolverResult, ctx: BaseContext) {
  const tag = await lastSemverTag({ channel: ctx.channel, tagPrefix: options.tagPrefix });
  debug(options.debug, `get commits since ${style(['blueBright', 'bold'], tag)}`);
  const _whatBump = options.whatBump || presetWhatBump(config);

  if (typeof _whatBump !== 'function') {
    throw Error('whatBump must be a function');
  }

  const parserOpts = withBreakingHeader(presetParserOptions(config) as ParserOptions, options.preset);

  const from = tag ? (options.tagPrefix ? `${options.tagPrefix}${tag}` : tag) : undefined;
  const commits = await getCommits(from, options.path, parserOpts);
  const commitTypesToIgnore = options.commitTypesToIgnore ?? [];
  const relevantCommits: Commit[] = commits.filter((commit) => !commitTypesToIgnore.includes(commit.type));

  if (!relevantCommits.length) {
    warnNoCommits(commits.length > 0, options.path, ctx, options.output === 'json');
    return undefined;
  }

  const result = await Promise.resolve(_whatBump(relevantCommits));
  const level = result?.level != null ? VERSIONS[result.level] : undefined;
  return { releaseType: level, reason: result?.reason };
}

function warnNoCommits(hasIrrelevantCommits: boolean, path: string, ctx: BaseContext, isOutputJson: boolean) {
  if (hasIrrelevantCommits) {
    ctx.warning = path
      ? `No relevant commits in "${path}" since last release`
      : 'No relevant commits since last release';
  } else {
    ctx.warning = path ? `No commits in "${path}" since last release` : 'No commits since last release';
  }

  if (!isOutputJson) warn(ctx.warning);
}

async function getCommits(from: string | undefined, path: string | undefined, parserOpts: unknown): Promise<Commit[]> {
  const DELIMITER = '------------------------ >8 ------------------------';
  const gitArgs = ['log', `--format=%B%n-hash-%n%H%n${DELIMITER}`];

  if (from) {
    gitArgs.push(`${from}..HEAD`);
  }

  if (path) {
    gitArgs.push('--', path);
  }

  const stdout = await runGitLog(gitArgs);
  // Loaded with import(): the package only exports an `import` condition. A static import breaks clients that
  // load this library from CommonJS through tsx (tsx transpiles it to require(), e.g. build scripts in client repos).
  const { CommitParser } = await import('conventional-commits-parser');
  const parser = new CommitParser(withLegacyNotesPattern(parserOpts as ParserOptions));
  return stdout
    .split(`${DELIMITER}\n`)
    .map((commit) => commit.trim())
    .filter(Boolean)
    .map((commit) => parser.parse(commit))
    .filter((commit): commit is Commit => Boolean(commit));
}

const ANGULAR_PRESET_NAMES = ['angular', 'conventional-changelog-angular'];

/**
 * Adds support for the `!` notation of Conventional Commits (e.g. `feat!: …`, `fix(scope)!: …`) to the
 * angular preset, which does not parse such headers. A `!` header produces a `BREAKING CHANGE` note, like
 * a `BREAKING CHANGE:` footer. Other presets are not changed.
 */
export function withBreakingHeader(options: ParserOptions | undefined, preset: string): ParserOptions {
  if (!ANGULAR_PRESET_NAMES.includes(preset?.toLowerCase()) || options?.breakingHeaderPattern) return options;
  return {
    ...options,
    headerPattern: /^(\w*)(?:\((.*)\))?!?: (.*)$/,
    breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/,
  };
}

/**
 * conventional-commits-parser >= 6 only recognizes notes (e.g. `BREAKING CHANGE:`) at the start of a line
 * (optionally after `* `). Up to v5, leading whitespace was allowed as well, e.g. an indented footer.
 * A missed breaking change leads to a too small version bump, so the previous, more tolerant pattern is kept
 * (case insensitive, like before) unless the preset defines its own `notesPattern`.
 */
export function withLegacyNotesPattern(options: ParserOptions | undefined): ParserOptions {
  if (options?.notesPattern) return options;
  return { ...options, notesPattern: (keywords: string) => new RegExp(`^[\\s|*]*(${keywords})[:\\s]+(.*)`, 'i') };
}

function runGitLog(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { maxBuffer: Infinity }, (error, stdout, stderr) => {
      if (error) {
        reject(error);
        return;
      }

      if (stderr) {
        reject(new Error(stderr.toString()));
        return;
      }

      resolve(stdout.toString());
    });
  });
}

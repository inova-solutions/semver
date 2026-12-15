import { Config } from './config.js';

/**
 * Type of version bump, `major`, `minor` or `patch`.
 */
export type ReleaseType = 'major' | 'minor' | 'patch';
/**
 * Release channel `beta`, `rc` or `stable`.
 */
export type Channel = 'stable' | 'rc' | 'beta';
/**
 * Console output format.
 */
export type OutputFormat = 'default' | 'json';
/**
 * Project types for the affected command.
 */
export type ProjectType = 'app' | 'lib' | 'all';

export interface LastVersionOptions {
  debug?: boolean;
  workspace?: 'nx';
  outputFile?: string;
  output?: OutputFormat;
  channel?: Channel;
  projectType?: ProjectType;
}

export interface NextVersionOptions extends Omit<LastVersionOptions, 'channel'> {
  tagPrefix?: string;
  path?: string;
  bump?: ReleaseType;
  dryRun?: boolean;
}

export interface VersionResult {
  project?: string;
  version: string;
  tag: string;
}

export interface BumpOptions extends NextVersionOptions {
  skipChoreCommit?: boolean;
}

export interface BaseContext {
  config: Config;
  channel: Channel;
  currentBranch: string;

  versions?: VersionResult[];
  warning?: string;
  error?: string;
}

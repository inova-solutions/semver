import { execFile } from 'child_process';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { ciFreeEnv } from './env-utils';

const PACKAGE_ROOT = join(__dirname, '..', '..');
const CLI_ENTRY = join(PACKAGE_ROOT, 'cli', 'semver.ts');
const TS_CONFIG = join(PACKAGE_ROOT, 'tsconfig.lib.json');

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
  /** stdout and stderr combined. */
  output: string;
}

/**
 * Runs the semver CLI from source as a separate process.
 * This is the single place that knows how the CLI is started, so that it can be switched
 * (e.g. source → dist) without touching the tests. The source runs through tsx.
 * @param args CLI arguments.
 * @param cwd Working directory (usually a temporary git repo).
 * @param env Additional environment variables. CI variables are always removed first.
 * @returns Exit code and output of the process.
 */
export function runCli(args: string[], cwd: string, env: Record<string, string> = {}): Promise<CliResult> {
  const nodeArgs = ['--import', pathToFileURL(require.resolve('tsx')).href, CLI_ENTRY, ...args];

  return new Promise<CliResult>((resolve) => {
    execFile(
      process.execPath,
      nodeArgs,
      {
        cwd,
        env: ciFreeEnv({ TSX_TSCONFIG_PATH: TS_CONFIG, FORCE_COLOR: '0', ...env }),
        maxBuffer: 1024 * 1024 * 10,
      },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({ code, stdout, stderr, output: `${stdout}${stderr}` });
      },
    );
  });
}

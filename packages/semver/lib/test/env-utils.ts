/**
 * Environment variables used by `env-ci` (and CI systems in general) to detect a CI run.
 * They are removed for tests, so that tests behave the same locally and in CI.
 */
const CI_ENV_REGEX =
  /^(CI|CI_.*|CONTINUOUS_INTEGRATION|GITHUB_.*|GITLAB_.*|BUILD_.*|TF_BUILD|SYSTEM_.*|JENKINS_.*|TRAVIS.*|CIRCLE.*|BUILDKITE.*|DRONE.*|APPVEYOR.*|TEAMCITY_.*|BAMBOO_.*|BITBUCKET_.*|CODEBUILD_.*|NETLIFY.*|VERCEL.*|CF_.*|CIRRUS_.*|SEMAPHORE.*|SHIPPABLE|WERCKER_.*|BITRISE_.*|BUDDY_.*|SAIL_.*|SCRUTINIZER|VELA.*|DISTELLI_.*)$/i;

/**
 * Creates a copy of the current environment without CI-related variables.
 * @param overrides Variables to set on top of the cleaned environment.
 * @returns The new environment.
 */
export function ciFreeEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!CI_ENV_REGEX.test(key)) env[key] = value;
  }
  return { ...env, ...overrides };
}

/**
 * Runs `fn` with a CI-free `process.env` plus the given overrides and restores the original environment afterwards.
 * @param overrides Variables to set.
 * @param fn Function to run.
 * @returns The result of `fn`.
 */
export async function withEnv<T>(overrides: Record<string, string>, fn: () => T | Promise<T>): Promise<T> {
  const originalEnv = process.env;
  process.env = ciFreeEnv(overrides);
  try {
    return await fn();
  } finally {
    process.env = originalEnv;
  }
}

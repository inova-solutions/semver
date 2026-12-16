import { describe, it, expect, vi, afterEach } from 'vitest';

const execOutput = vi.hoisted(() => ({ stdout: '' }));

vi.mock('child_process', () => ({
  exec: (_cmd: string, callback: (error: Error | null, stdout: string) => void) => callback(null, execOutput.stdout),
}));

import { nxAffectedProjects, nxProjectRoot } from './nx-helpers.js';

describe('nx helpers with unexpected output of nx', () => {
  afterEach(() => {
    execOutput.stdout = '';
  });

  it('nxProjectRoot returns the root of the project', async () => {
    execOutput.stdout = '{ "root": "packages/lib-a" }';

    await expect(nxProjectRoot('@inova/lib-a')).resolves.toBe('packages/lib-a');
  });

  it('nxProjectRoot rejects (instead of hanging) if nx does not print JSON', async () => {
    execOutput.stdout = 'ERROR (1) something went wrong';

    await expect(nxProjectRoot('lib-a')).rejects.toThrow('does not return the expected output: ERROR (1)');
  });

  it('nxAffectedProjects rejects if nx does not print a JSON array', async () => {
    execOutput.stdout = 'ERROR (1) something went wrong';

    await expect(nxAffectedProjects()).rejects.toThrow('does not return the expected output: ERROR (1)');
  });
});

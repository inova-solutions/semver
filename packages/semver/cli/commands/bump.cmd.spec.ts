import { describe, it, expect, afterEach, vi } from 'vitest';
import { Command } from 'commander';
import * as lib from '../../lib/index.js';
import * as logger from '../../lib/logger.js';
import { addBumpCmd } from './bump.cmd.js';

vi.mock('../../lib/index.js', () => ({
  release: vi.fn(),
  getConfig: vi.fn(),
  nextVersion: vi.fn(),
  getCurrentBranch: vi.fn(),
  isDetachedHead: vi.fn(),
  getChannel: vi.fn(),
}));

vi.mock('../../lib/logger.js', () => ({
  debug: vi.fn(),
  json: vi.fn(),
  setJsonOutput: vi.fn(),
  warn: vi.fn(),
  style: (_format: unknown, value: unknown) => String(value),
}));

describe('bump command', () => {
  afterEach(() => {
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  it('warns when dry-run mode is enabled', async () => {
    vi.spyOn(lib, 'getConfig').mockResolvedValue({} as never);
    vi.spyOn(lib, 'getChannel').mockResolvedValue('beta');
    vi.spyOn(lib, 'getCurrentBranch').mockResolvedValue('main');
    vi.spyOn(lib, 'isDetachedHead').mockResolvedValue(false);
    vi.spyOn(lib, 'nextVersion').mockImplementation(async (ctx: lib.BaseContext) => ({
      ...ctx,
      versions: [{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }],
    }));
    vi.spyOn(lib, 'release').mockImplementation(async (ctx: lib.BaseContext) => ctx);

    const program = new Command();
    addBumpCmd(program);

    await program.parseAsync(['node', 'test', 'bump', '--dry-run']);

    expect(logger.warn).toHaveBeenCalledWith('dry-run mode enabled');
    expect(lib.release).toHaveBeenCalledWith(
      expect.objectContaining({
        versions: [{ tag: '1.0.0-beta.2', version: '1.0.0-beta.2' }],
      }),
      expect.objectContaining({ dryRun: true }),
    );
  });
});

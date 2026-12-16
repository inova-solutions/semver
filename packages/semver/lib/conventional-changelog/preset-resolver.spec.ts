import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { loadPreset, presetParserOptions, presetResolver, presetWhatBump } from './preset-resolver.js';
import { tempDir } from '../test/path-utils.js';

describe('loadPreset', () => {
  it.each(['angular', 'ANGULAR', 'conventional-changelog-angular'])(
    'loads the angular preset as "%s"',
    async (name) => {
      const preset = await loadPreset(name);

      expect(typeof presetWhatBump(preset)).toBe('function');
      expect(presetParserOptions(preset)).toBeDefined();
    },
  );

  it('loads a local preset by absolute path', async () => {
    const path = writePreset(
      'module.exports = () => ({ parserOpts: { custom: true }, recommendedBumpOpts: { whatBump: () => ({ level: 2, reason: "custom" }) } });',
    );

    const preset = await loadPreset(path);

    expect(preset.parserOpts).toEqual({ custom: true });
    expect(await preset.recommendedBumpOpts.whatBump([])).toEqual({ level: 2, reason: 'custom' });
  });

  it('loads a preset with a default export', async () => {
    const path = writePreset('module.exports = { default: () => ({ parserOpts: { fromDefault: true } }) };');

    const preset = await loadPreset(path);

    expect(preset.parserOpts).toEqual({ fromDefault: true });
  });

  it('loads an async preset', async () => {
    const path = writePreset('module.exports = async () => ({ parserOpts: { async: true } });');

    const preset = await loadPreset(path);

    expect(preset.parserOpts).toEqual({ async: true });
  });

  it('loads a callback preset', async () => {
    const path = writePreset('module.exports = (cb) => cb(null, { parserOpts: { callback: true } });');

    const preset = await loadPreset(path);

    expect(preset.parserOpts).toEqual({ callback: true });
  });

  it('loads a preset factory with a config parameter (conventional-changelog >= v8)', async () => {
    const path = writePreset(
      'module.exports = (config) => ({ parser: { headerPattern: /^(\\w*): (.*)$/ }, whatBump: () => ({ level: 1, reason: "new" }) });',
    );

    const preset = await loadPreset(path);

    expect(presetParserOptions(preset)).toEqual({ headerPattern: /^(\w*): (.*)$/ });
    expect(await presetWhatBump(preset)([])).toEqual({ level: 1, reason: 'new' });
  });

  it('loads an async preset factory with a config parameter', async () => {
    const path = writePreset('module.exports = async (config) => ({ parser: { async: true } });');

    const preset = await loadPreset(path);

    expect(presetParserOptions(preset)).toEqual({ async: true });
  });

  it('prefers the options of older presets (recommendedBumpOpts) over the top-level ones', () => {
    const whatBump = () => ({ level: 2 as const, reason: 'old' });
    const preset = { parserOpts: { top: true }, recommendedBumpOpts: { parserOpts: { bump: true }, whatBump } };

    expect(presetParserOptions(preset)).toEqual({ bump: true });
    expect(presetWhatBump(preset)).toBe(whatBump);
  });

  it('waits for the callback if a callback preset returns something else than a preset (e.g. a timer)', async () => {
    const path = writePreset(
      'module.exports = (cb) => setTimeout(() => cb(null, { parserOpts: { delayed: true }, recommendedBumpOpts: { whatBump: () => null } }), 10);',
    );

    const preset = await loadPreset(path);

    expect(presetParserOptions(preset)).toEqual({ delayed: true });
    expect(typeof presetWhatBump(preset)).toBe('function');
  });

  it('waits for the callback if an async callback preset resolves without a preset', async () => {
    const path = writePreset(
      'module.exports = async (cb) => { setTimeout(() => cb(null, { parserOpts: { asyncCallback: true } }), 10); };',
    );

    const preset = await loadPreset(path);

    expect(presetParserOptions(preset)).toEqual({ asyncCallback: true });
  });

  it('rejects if a callback preset returns an error', async () => {
    const path = writePreset('module.exports = (cb) => cb(new Error("preset failed"));');

    await expect(loadPreset(path)).rejects.toThrow('preset failed');
  });

  it('fails for a preset which is not installed', async () => {
    const error = await loadPreset('does-not-exist').catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe(`Unable to load the "does-not-exist" preset. Please make sure it's installed.`);
    expect(error.cause).toBeDefined();
  });

  it('fails for a scoped preset which is not installed', async () => {
    await expect(loadPreset('@inova/does-not-exist')).rejects.toThrow(
      'Unable to load the "@inova/does-not-exist" preset',
    );
    await expect(loadPreset('@conventional-changelog/does-not-exist')).rejects.toThrow(
      'Unable to load the "@conventional-changelog/does-not-exist" preset',
    );
  });

  it('fails if the preset does not export a function', async () => {
    const path = writePreset('module.exports = { parserOpts: {} };');

    const error = await loadPreset(path).catch((e) => e);

    expect(error.message).toContain('Unable to load the');
    expect(error.cause.message).toContain('does not export a function');
  });
});

describe('presetResolver', () => {
  it('resolves an object', async () => {
    const preset = { parserOpts: { a: 1 } };
    expect(await presetResolver(preset)).toBe(preset);
  });

  it('resolves a function returning a promise', async () => {
    const preset = { parserOpts: { a: 1 } };
    expect(await presetResolver(() => Promise.resolve(preset))).toBe(preset);
  });

  it('fails for an invalid preset', async () => {
    await expect(presetResolver('angular')).rejects.toThrow('preset package must be a promise, function, or object');
  });
});

function writePreset(content: string) {
  const path = join(tempDir(), 'preset.cjs');
  writeFileSync(path, content);
  return path;
}

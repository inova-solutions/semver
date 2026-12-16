import { isAbsolute } from 'path';
import { pathToFileURL } from 'url';
import type { Commit } from 'conventional-commits-parser';

export async function loadPreset(preset: string): Promise<PresetResolverResult> {
  const createPreset = await loadPresetFactory(preset);
  const config = createPreset.length > 0 ? await invokePresetWithArgument(createPreset) : await createPreset();

  return presetResolver(config);
}

export async function presetResolver(presetPackage: unknown): Promise<PresetResolverResult> {
  if (typeof presetPackage === 'function') {
    return presetResolver(await presetPackage());
  }

  if (presetPackage && typeof presetPackage === 'object') {
    return await Promise.resolve(presetPackage as PresetResolverResult);
  }

  throw new Error('preset package must be a promise, function, or object');
}

async function loadPresetFactory(preset: string): Promise<PresetFactory> {
  let error: unknown;

  for (const presetName of resolvePresetNameVariants(preset)) {
    try {
      // import() loads ESM and CommonJS presets; absolute paths must be file URLs (Windows)
      const specifier = isAbsolute(presetName) ? pathToFileURL(presetName).href : presetName;
      const presetFactory = getModuleDefaultExport(await import(specifier));

      if (!isPresetFactory(presetFactory)) {
        throw new Error(
          `The "${preset}" preset does not export a function. Maybe you are using an old version of the preset. Please upgrade.`,
        );
      }

      return presetFactory;
    } catch (currentError) {
      error = currentError;
    }
  }

  const presetLoadError = new Error(`Unable to load the "${preset}" preset. Please make sure it's installed.`);
  (presetLoadError as Error & { cause?: unknown }).cause = error;
  throw presetLoadError;
}

function resolvePresetNameVariants(preset: string): string[] {
  if (isAbsolute(preset)) {
    return [preset];
  }

  let scope = '';
  let name = preset.toLowerCase();

  if (preset.startsWith('@')) {
    const parts = preset.split('/');
    scope = `${parts.shift()}/`;

    if (scope === '@conventional-changelog/') {
      return [preset];
    }

    name = parts.join('/');
  }

  if (!name.startsWith('conventional-changelog-')) {
    name = `conventional-changelog-${name}`;
  }

  const resolvedPreset = `${scope}${name}`;
  return resolvedPreset !== preset ? [resolvedPreset, preset] : [preset];
}

/**
 * Unwraps `default` exports: import() puts `module.exports` of a CommonJS preset into `default`,
 * and a preset can export its factory as `default` itself (ESM or `module.exports = { default }`).
 */
function getModuleDefaultExport(module: unknown): unknown {
  let current = module;
  for (let i = 0; i < 2 && current && typeof current === 'object' && 'default' in current; i++) {
    current = (current as { default: unknown }).default;
  }

  return current;
}

function isPresetFactory(presetFactory: unknown): presetFactory is PresetFactory {
  return typeof presetFactory === 'function';
}

/**
 * Invokes a preset factory that declares a parameter. Legacy presets expect a callback
 * (`(cb) => cb(null, config)`), current presets expect an optional config object
 * (`createPreset(config)`) and return the preset. Both are supported: the factory gets the
 * callback, and a returned (or resolved) value wins over the callback only if it is a preset.
 * Anything else (e.g. the timer of `cb => setTimeout(() => cb(null, config))`) is ignored and
 * the callback is awaited.
 */
function invokePresetWithArgument(createPreset: PresetFactory): Promise<PresetResolverResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error: unknown, config?: PresetResolverResult) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(config);
    };

    let returned: unknown;
    try {
      returned = createPreset((error: Error | null | undefined, config: PresetResolverResult) => settle(error, config));
    } catch (error) {
      settle(error);
      return;
    }

    if (isPreset(returned)) {
      settle(undefined, returned);
    } else if (isThenable(returned)) {
      returned.then(
        (config) => {
          if (isPreset(config)) settle(undefined, config);
        },
        (error: unknown) => settle(error),
      );
    }
  });
}

/** Whether the value looks like a loaded preset (either preset shape). */
function isPreset(value: unknown): value is PresetResolverResult {
  return (
    !!value &&
    typeof value === 'object' &&
    ['parser', 'parserOpts', 'whatBump', 'recommendedBumpOpts'].some((key) => key in value)
  );
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return !!value && typeof (value as PromiseLike<unknown>).then === 'function';
}

type PresetFactory = {
  (): PresetResolverResult | Promise<PresetResolverResult>;
  (callback: (error: Error | null | undefined, config: PresetResolverResult) => void): unknown;
};

/**
 * A loaded preset. conventional-changelog presets >= v8 (e.g. `conventional-changelog-angular` 8/9)
 * provide `parser` and `whatBump`; older presets provide `parserOpts` and `recommendedBumpOpts`.
 */
export interface PresetResolverResult {
  parser?: unknown;
  whatBump?: WhatBump;
  recommendedBumpOpts?: {
    whatBump?: WhatBump;
    parserOpts?: unknown;
  };
  parserOpts?: unknown;
}

/** The function that determines the bump level, for both preset shapes. */
export function presetWhatBump(preset: PresetResolverResult): WhatBump | undefined {
  return preset.whatBump ?? preset.recommendedBumpOpts?.whatBump;
}

/** The options for conventional-commits-parser, for both preset shapes. */
export function presetParserOptions(preset: PresetResolverResult): unknown {
  return preset.recommendedBumpOpts?.parserOpts ?? preset.parser ?? preset.parserOpts;
}

export interface WhatBumpResult {
  level: 0 | 1 | 2;
  reason: string;
}

export type WhatBump = (
  commits: Commit[],
) => WhatBumpResult | null | undefined | Promise<WhatBumpResult | null | undefined>;

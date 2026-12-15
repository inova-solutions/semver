import chalk from 'chalk';
import { CLI_NAME } from './constants.js';

let jsonOutput = false;

/**
 * Switches the logger into JSON output mode.
 * In JSON output mode stdout is reserved for the JSON document, all log lines are written to stderr.
 * @param enabled `true` if the command was called with `--output json`.
 */
export function setJsonOutput(enabled: boolean): void {
  jsonOutput = enabled;
}

export function debug(enabled: boolean, text: string): void {
  const prefix = chalk.magenta.bold(CLI_NAME);
  if (enabled) log(`${prefix} : ${text}`);
}

export function info(enabled: boolean, text: string): void {
  const prefix = chalk.magenta.bold(CLI_NAME);
  if (enabled) log(`${prefix} : ${text}`);
}

export function warn(text: string): void {
  const prefix = chalk.magenta.bold(CLI_NAME);
  log(`${prefix} : ${chalk.yellowBright.bold(text)}`);
}

/**
 * Writes a value as JSON document to stdout.
 * @param value The value to serialize.
 */
export function json(value: unknown): void {
  console.log(JSON.stringify(value, undefined, 2));
}

function log(text: string): void {
  if (jsonOutput) console.error(text);
  else console.log(text);
}

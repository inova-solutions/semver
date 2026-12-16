#!/usr/bin/env node
import { Command } from 'commander';
import figlet from 'figlet';
import { lt as ltSemver } from 'semver';
import { addListCmd } from './commands/list.cmd.js';
import { addNextVersionCmd } from './commands/next-version.cmd.js';
import { CLI_NAME, getGitVersion, MIN_GIT_VERSION } from '../lib/index.js';
import packageJson from '../package.json' with { type: 'json' };
import { addBumpCmd } from './commands/bump.cmd.js';
import { addLastVersionCmd } from './commands/last-version.cmd.js';
import { style } from '../lib/logger.js';

void main();

async function main() {
  try {
    // check conditions
    const gitVersion = await checkGitVersion();

    // init program
    const program = createProgram(gitVersion);

    // add commands
    addListCmd(program);
    addNextVersionCmd(program);
    addBumpCmd(program);
    addLastVersionCmd(program);

    // run
    await program.parseAsync();

    // show help if no command and no options passed
    if (!process.argv.slice(2).length) {
      console.clear();
      program.outputHelp();
    }
  } catch (error) {
    console.error(style('red', error));
    process.exit(1);
  }
}

function createProgram(gitVersion: string) {
  const program = new Command();
  program.enablePositionalOptions();
  program.passThroughOptions();
  program.addHelpText('beforeAll', style('magenta', figlet.textSync(CLI_NAME, { horizontalLayout: 'fitted' })));
  program.addHelpText(
    'before',
    style(['magenta', 'bold'], '                                           inova:solutions'),
  );
  program.addHelpText(
    'before',
    style(['whiteBright', 'bold'], '----------------------------------------------------------'),
  );
  program.addHelpText('before', style(['whiteBright', 'bold'], `git:         v${gitVersion}`));
  program.addHelpText('before', style(['whiteBright', 'bold'], `node:        ${process.version}`));
  program.addHelpText('before', style(['whiteBright', 'bold'], `${CLI_NAME}:  v${packageJson.version}`));
  program.addHelpText(
    'before',
    style(['whiteBright', 'bold'], '----------------------------------------------------------'),
  );

  return program;
}

async function checkGitVersion(): Promise<string> {
  const gitVersion = await getGitVersion();
  if (ltSemver(gitVersion, MIN_GIT_VERSION)) {
    console.error(style('red', `[${CLI_NAME}]: Git version ${MIN_GIT_VERSION} is required. Found ${gitVersion}.`));
    process.exit(1);
  }
  return gitVersion;
}

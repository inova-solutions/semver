import { exec } from 'child_process';
import { ProjectType } from '../models.js';

/**
 * Gets the nx projects, optionally only those affected since `base`.
 * @param base Git ref to compare with (e.g. the last tag). If not set, all projects are returned.
 * @param type Filters the projects by the naming convention `<name>-app` / `<name>-lib`.
 * @returns Names of the projects.
 */
export async function nxAffectedProjects(base?: string, type: ProjectType = 'all'): Promise<string[]> {
  // always request JSON: without `--json` the output format depends on the environment
  // (Nx >= 24 prints JSON when it detects an AI agent, one project per line otherwise)
  let baseCmd = 'npx nx show projects --json';
  if (type !== 'all') baseCmd = `${baseCmd} --pattern=*-${type}`;
  const cmd = base ? `${baseCmd} --affected --base=${base} --head=HEAD` : `${baseCmd}`;

  return new Promise<string[]>((resolve, reject) => {
    exec(cmd, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      let projects: unknown;
      try {
        projects = JSON.parse(stdout);
      } catch {
        projects = undefined;
      }
      if (!Array.isArray(projects)) {
        reject(new Error(`The command "${cmd}" does not return the expected output: ${stdout}`));
        return;
      }
      resolve(
        (projects as string[]).filter((p) => !!p).filter((p) => (p.endsWith('app') && type === 'app') || type != 'app'),
      );
    });
  });
}

/**
 * Gets the root folder of an nx project, relative to the workspace root.
 * The folder cannot be derived from the project name: since Nx 20, projects are named after their package
 * (e.g. `@org/lib-a` in `packages/lib-a`).
 * @param project Name of the project.
 * @returns The root folder of the project, e.g. `packages/lib-a`.
 */
export async function nxProjectRoot(project: string): Promise<string> {
  const cmd = `npx nx show project ${JSON.stringify(project)} --json`;

  return new Promise<string>((resolve, reject) => {
    exec(cmd, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve((JSON.parse(stdout) as { root: string }).root);
    });
  });
}

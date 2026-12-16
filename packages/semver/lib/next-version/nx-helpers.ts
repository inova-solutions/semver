import { exec } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ProjectType } from '../models.js';

/**
 * Gets the nx projects, optionally only those affected since `base`.
 * @param base Git ref to compare with (e.g. the last tag). If not set, all projects are returned.
 * @param type Filters the projects by their Nx project type (`app`: application, `lib`: library).
 * @returns Names of the projects.
 */
export async function nxAffectedProjects(base?: string, type: ProjectType = 'all'): Promise<string[]> {
  // always request JSON: without `--json` the output format depends on the environment
  // (Nx >= 24 prints JSON when it detects an AI agent, one project per line otherwise)
  const baseCmd = 'npx nx show projects --json';
  const cmd = base ? `${baseCmd} --affected --base=${base} --head=HEAD` : `${baseCmd}`;

  const projects = await new Promise<string[]>((resolve, reject) => {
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
      resolve((projects as string[]).filter((p) => !!p));
    });
  });

  if (type === 'all') return projects;
  const types = await nxProjectTypes();
  return projects.filter((p) => types[p] === type);
}

/**
 * Gets the Nx project type of all projects (`app`, `lib` or `e2e`).
 * Uses the project graph, because `nx show projects --type` does not exist before Nx 17.
 * @returns Project type by project name.
 */
export async function nxProjectTypes(): Promise<Record<string, string>> {
  const dir = mkdtempSync(join(tmpdir(), 'semver-nx-graph-'));
  const file = join(dir, 'graph.json');

  try {
    await new Promise<void>((resolve, reject) => {
      exec(`npx nx graph --file=${JSON.stringify(file)}`, (error) => (error ? reject(error) : resolve()));
    });
    const graph = JSON.parse(readFileSync(file, 'utf8')) as { graph: { nodes: Record<string, { type: string }> } };
    return Object.fromEntries(Object.entries(graph.graph.nodes).map(([name, node]) => [name, node.type]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
      // parse inside try: an exception in this callback would never settle the promise (the run would hang)
      try {
        resolve((JSON.parse(stdout) as { root: string }).root);
      } catch {
        reject(new Error(`The command "${cmd}" does not return the expected output: ${stdout}`));
      }
    });
  });
}

import { describeNxWorkspace } from '../test/nx-workspace-suite.js';

describeNxWorkspace({
  nxVersion: 24,
  project: (lib) => `@inova/${lib}`,
  root: (lib) => `packages/${lib}`,
  // `--pattern=*-lib` does not filter in Nx 24
  libFilterResult: ['@inova/lib-a', '@inova/lib-b', '@inova/lib-c'],
});

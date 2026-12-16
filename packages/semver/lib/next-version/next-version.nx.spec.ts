import { describeNxWorkspace } from '../test/nx-workspace-suite.js';

describeNxWorkspace({
  nxVersion: 24,
  project: (lib) => `@inova/${lib}`,
  root: (lib) => `packages/${lib}`,
});

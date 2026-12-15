import { describeNxWorkspace } from '../test/nx-workspace-suite.js';

// NOTE: Nx 16 workspace layout (projects named after their folder, e.g. `lib-a` in `lib-a`).
// Kept to stay compatible with older workspaces. Remove this file after a few more Nx releases (around the end of 2027)
// and state "compatible with Nx >= 24" in the release notes.
describeNxWorkspace({
  nxVersion: 16,
  project: (lib) => lib,
  root: (lib) => lib,
  // `nx show projects --pattern=*-lib` does not filter in Nx 16, the code only post-filters apps
  libFilterResult: ['lib-a', 'lib-b', 'lib-c'],
});

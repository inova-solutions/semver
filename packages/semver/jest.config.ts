/* eslint-disable */
export default {
  displayName: 'semver',
  preset: '../../jest.preset.js',
  globals: {},
  testEnvironment: 'node',
  // most tests create real git repositories, which can be slow (especially on Windows)
  testTimeout: 60000,
  transform: {
    '^.+\\.[tj]sx?$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
      },
    ],
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
  coverageDirectory: '../../coverage/packages/semver',
};

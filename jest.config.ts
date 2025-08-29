import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest/presets/default-esm', // <-- ESM preset
  testEnvironment: 'node',
  roots: ['<rootDir>/src/tests'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  extensionsToTreatAsEsm: ['.ts'],
  testRegex: '.*\\.test\\.ts$'
};

export default config;
import { defineConfig } from 'tsup';

const external = [
  'zod',
  'mongodb',
  'pg',
  '@google-cloud/storage',
  '@aws-sdk/client-s3',
  'sharp',
];

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    outDir: 'dist/esm',
    outExtension: () => ({ js: '.mjs' }),
    dts: true,
    sourcemap: true,
    clean: true,
    splitting: false,
    target: 'node18',
    external,
  },
  {
    entry: ['src/index.ts'],
    format: ['cjs'],
    outDir: 'dist/cjs',
    outExtension: () => ({ js: '.cjs' }),
    dts: true,
    sourcemap: true,
    clean: true,
    splitting: false,
    target: 'node18',
    external,
    cjsInterop: true,
  },
]);

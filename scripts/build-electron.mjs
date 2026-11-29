// Bundles the Electron main + preload scripts into dist-electron/ (CJS, zero runtime deps).
import { build } from 'esbuild';

const prod = process.argv.includes('--prod');

await build({
  entryPoints: {
    main: 'electron/main.ts',
    preload: 'electron/preload.ts',
  },
  outdir: 'dist-electron',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: !prod,
  minify: prod,
  logLevel: 'info',
});

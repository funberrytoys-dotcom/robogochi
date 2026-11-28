import { build } from 'esbuild';
const result = await build({
  entryPoints: ['island.js'], bundle: true, minify: true, format: 'iife',
  legalComments: 'inline', write: false
});
process.stdout.write(result.outputFiles[0].contents);

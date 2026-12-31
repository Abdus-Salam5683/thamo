import { cpSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import * as esbuild from 'esbuild';

rmSync('dist', { recursive: true, force: true });
cpSync('extension', 'dist', { recursive: true });
await esbuild.build({
  entryPoints: ['src/app.jsx'], outfile: 'dist/popup.js', bundle: true, minify: true,
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }
});
execSync('npx @tailwindcss/cli -i src/app.css -o dist/popup.css --minify', { stdio: 'inherit' });
console.log('dist ফোল্ডার তৈরি হয়েছে');

// Builds the apps: `npm run app:android` (an APK) and `npm run app:desktop` (Windows here; Linux and macOS on those systems).
// Both run the same script in YouTube Music's page, built from src/app/entry.ts. The results go to .output/.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const what = process.argv[2];
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const win = process.platform === 'win32';
const run = (cmd, args, cwd, env = {}) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: win, env: { ...process.env, ...env } });
const bundle = (outfile) => build({ entryPoints: [join(root, 'src/app/entry.ts')], bundle: true, minify: true, format: 'iife', charset: 'ascii', outfile, logLevel: 'warning' });

if (what === 'android') {
  await bundle(join(root, 'android/app/src/main/assets/yousurf.js'));
  const env = {};
  // Android Studio brings its own Java and keeps the SDK in a known place.
  const jbr = 'C:/Program Files/Android/Android Studio/jbr';
  if (!process.env.JAVA_HOME && existsSync(jbr)) env.JAVA_HOME = jbr;
  const sdk = join(process.env.LOCALAPPDATA || '', 'Android/Sdk');
  if (!process.env.ANDROID_HOME && existsSync(sdk)) env.ANDROID_HOME = sdk;
  run(win ? '.\\gradlew.bat' : './gradlew', ['assembleRelease', '-q', '--console=plain'], join(root, 'android'), env);
  mkdirSync(join(root, '.output'), { recursive: true });
  const apk = join(root, `.output/yousurf-${version}.apk`);
  copyFileSync(join(root, 'android/app/build/outputs/apk/release/app-release.apk'), apk);
  console.log(apk);
} else if (what === 'desktop') {
  await bundle(join(root, 'desktop/yousurf.js'));
  const dir = join(root, 'desktop');
  if (!existsSync(join(dir, 'node_modules'))) run('npm', ['ci'], dir);
  run('npx', ['electron-builder', '--publish', 'never', `-c.extraMetadata.version=${version}`], dir);
} else {
  console.error('Usage: node dev/apps.mjs android | desktop');
  process.exit(1);
}

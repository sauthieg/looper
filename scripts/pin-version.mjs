// Run by `npm version`, once the new number is set and before it is committed: the deployment
// file names an exact version, which has to be the one being released.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'deploy/compose.yml';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const before = readFileSync(FILE, 'utf8');
const pinned = /(image: ghcr\.io\/sauthieg\/looper:)\S+/;
if (!pinned.test(before)) throw new Error(`No image to pin in ${FILE}`);
writeFileSync(FILE, before.replace(pinned, `$1${version}`));

// Builds the Docker image of the game: `npm run image`.
// - On a clean checkout of a version (the commit tagged `v1.2.3` by `npm version`), the image is
//   tagged `1.2.3`, and `latest` too unless it is a pre-release such as `1.2.3-beta.0`.
// - Anywhere else it is only tagged `dev`: it can be tried, but not published.
// `npm run image -- --push` publishes a version, for amd64 and arm64.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const IMAGE = 'ghcr.io/sauthieg/looper';
const SOURCE = 'https://github.com/sauthieg/looper';
const PLATFORMS = 'linux/amd64,linux/arm64';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const push = process.argv.includes('--push');

const changed = git('status', '--porcelain') !== '';
const tagged = git('tag', '--points-at', 'HEAD').split('\n').includes(`v${version}`);
const released = tagged && !changed;

if (push && !released) {
  const reason = tagged ? 'there are uncommitted changes' : `this commit is not tagged v${version}`;
  console.error(`Not published: ${reason}. Only versions are: see \`npm version\`.`);
  process.exit(1);
}

const tags = !released ? ['dev'] : version.includes('-') ? [version] : [version, 'latest'];
// Every label nginx puts on its own image is replaced, or this one would describe itself as nginx.
const labels = {
  title: 'Looper',
  description: 'Sort the blocks. Play the loop.',
  url: SOURCE,
  source: SOURCE,
  licenses: '',
  created: git('show', '--no-patch', '--format=%cI', 'HEAD'),
  revision: git('rev-parse', 'HEAD') + (changed ? '-dirty' : ''),
  version: released ? version : 'dev',
};

const args = [
  ...['buildx', 'build', '.'],
  ...(push ? ['--platform', PLATFORMS, '--push'] : ['--load']),
  ...tags.flatMap((tag) => ['--tag', `${IMAGE}:${tag}`]),
  ...Object.entries(labels).flatMap(([name, value]) => ['--label', `org.opencontainers.image.${name}=${value}`]),
];

try {
  execFileSync('docker', args, { stdio: 'inherit' });
} catch {
  // Docker has already said what went wrong.
  process.exit(1);
}
console.log(`${push ? 'Published' : 'Built'} ${tags.map((tag) => `${IMAGE}:${tag}`).join(', ')}`);

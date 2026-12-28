import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { releaseLocales } from '../src/shared/i18n/release-copy';
import { manifestLocale, regionalEnglish } from '../src/shared/locale-registry';

// These are Partner Center input files, not an API payload or extension assets.
const source = readFileSync('docs/STORE-LISTINGS.md', 'utf8');
const sections = new Map([...source.matchAll(/^## ([\w-]+)\r?\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)].map(match => [match[1], match[2]]));
const output = 'build/edge-store-listings';
const staging = process.argv.includes('--staging');
// Match the browser-compatible catalogs emitted by build-store-copy. UI-only
// locales remain available in the player/site, not as browser-store resources.
const locales = [...Object.keys(releaseLocales).filter(locale => manifestLocale(locale)), ...regionalEnglish];
for (const locale of locales) {
  const section = sections.get(locale);
  let description = section?.split(/### Description\r?\n/)[1]?.trim();
  if (description && staging) description = description.replaceAll('https://claude-audio-controls.infoxica.com/', 'https://claude-audio-controls-staging.anand224patel.workers.dev/');
  if (!description || description.length < 250 || description.length > 10000) throw new Error(`Missing or invalid Edge description: ${locale}`);
  const directory = `${output}/${locale}`;
  mkdirSync(directory, { recursive: true });
  writeFileSync(`${directory}/description.txt`, description + '\n');
  copyFileSync('assets/store/logo-300.png', `${directory}/logo.png`);
}
writeFileSync(`${output}/README.txt`, `Edge store listing inputs — ${locales.length} locales

In Partner Center, open this extension's draft > Store listings.
For every included language, paste its description.txt and upload its logo.png, then Save draft.
Add missing languages explicitly if Partner Center did not detect them.
Verify every included language is Complete before retrying publication.

The Edge Update REST API cannot update descriptions or listing images.
These files are manual inputs, not an automatic import archive.
A version increase on main can automatically submit to both stores after acceptance.
Coordinate metadata and the package before merging. Use only languages offered by Partner Center.
Publication still requires Microsoft certification.

https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api#using-the-api-endpoints
`);
console.log(`Prepared ${locales.length} localized Edge descriptions and logos in ${output}.`);

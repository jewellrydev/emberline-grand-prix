// Emberline Grand Prix — entrypoint.
// Copies game/ and screenshots/ into the output directory, then writes
// out/dossier.json via the kit's vendored buildDossier. Node 22, stdlib only.
//
// Usage: MAKEFUN_OUTPUT_DIR=/output node main.ts   (defaults to /output)

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const utf8Len = (s: string): number => Buffer.byteLength(s, 'utf8');
const opensWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  bytes.length >= magic.length && magic.every((b, i) => bytes[i] === b);

/**
 * Every refusal buildDossier would make for this directory, checked
 * directly: game/ and screenshots/ walked, file counts, total bytes, path
 * byte lengths, index.html presence/size, screenshot count/size/name/magic.
 */
function dossierRefusals(dir: string, root: string, caps: DossierCaps): string[] {
  const out: string[] = [];
  const gameDir = join(dir, 'game');
  let gameStat;
  try {
    gameStat = lstatSync(gameDir);
  } catch {
    out.push('game/: no such directory: a game is a directory of static files, its index.html at its root');
    return out;
  }
  if (!gameStat.isDirectory()) {
    out.push('game/: not a directory (a game is a directory of static files)');
    return out;
  }
  let count = 0;
  let totalBytes = 0;
  let indexBytes: number | null = null;
  let indexIsDir = false;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
    } catch (err) {
      out.push(`game/${rel === '' ? '' : `${rel}/`}: cannot be read (${(err as Error).message})`);
      continue;
    }
    for (const e of entries) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      const pathBytes = utf8Len(path);
      if (pathBytes > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
        out.push(`game/${path}: a path of ${pathBytes} bytes, over the ${caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES} allowed (game_path_max_bytes)`);
      }
      let st;
      try {
        st = lstatSync(join(gameDir, path));
      } catch {
        out.push(`game/${path}: cannot be read`);
        continue;
      }
      count++;
      if (count > (caps.game_max_files ?? Infinity)) {
        out.push(`game/: holds more than the ${caps.game_max_files} files and directories allowed (game_max_files)`);
      }
      if (st.isDirectory()) {
        if (path === 'index.html') indexIsDir = true;
        stack.push(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        if (totalBytes > (caps.game_max_bytes ?? Infinity)) {
          out.push(`game/: its files come to more than the ${caps.game_max_bytes} bytes allowed (game_max_bytes)`);
        }
        if (path === 'index.html') indexBytes = st.size;
      } else {
        out.push(`game/${path}: a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  }
  if (indexIsDir) {
    out.push('buildDossier: game/index.html: a directory, not the page');
  } else if (indexBytes === null) {
    out.push('buildDossier: game/index.html: no such file: a game is a directory of static files, its index.html at its root');
  } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
    out.push(`buildDossier: game/index.html: ${indexBytes} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`);
  }

  const maxImages = Math.min(DOSSIER_MAX_IMAGES, caps.screenshots?.max ?? DOSSIER_MAX_IMAGES);
  const maxImageBytes = Math.min(DOSSIER_MAX_BYTES, caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES);
  const shotsDir = join(dir, 'screenshots');
  let shotStat;
  try {
    shotStat = lstatSync(shotsDir);
  } catch {
    out.push('buildDossier: no screenshots/ directory: an entry hands in 3 or 4 renders of its game, the first by name the cover');
    return out;
  }
  if (!shotStat.isDirectory()) {
    out.push('buildDossier: screenshots is not a directory: an entry hands in 3 or 4 renders of its game, the first by name the cover');
    return out;
  }
  let names: string[];
  try {
    names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch (err) {
    out.push(`buildDossier: screenshots/ cannot be read (${(err as Error).message})`);
    return out;
  }
  if (names.length === 0) {
    out.push('buildDossier: screenshots/ holds no image: the first is the cover');
    return out;
  }
  if (names.length > maxImages) {
    out.push(`buildDossier: screenshots/ holds ${names.length} files, over the ${maxImages} ${caps.screenshots ? 'caps.screenshots.max allows' : 'a dossier holds'}`);
  }
  for (const name of names) {
    if (!IMAGE_NAME.test(name)) {
      out.push(`buildDossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      continue;
    }
    const bytes = new Uint8Array(readFileSync(join(shotsDir, name)));
    if (bytes.length > maxImageBytes) {
      out.push(`buildDossier: screenshots/${name} is ${bytes.length} bytes, over the ${maxImageBytes} ${caps.screenshots ? 'caps.screenshots.max_bytes allows' : 'a dossier holds'}`);
    }
    if (!opensWith(bytes, PNG_MAGIC) && !opensWith(bytes, JPEG_MAGIC)) {
      out.push(`buildDossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return out;
}

function refusalReport(dir: string, root: string, caps: DossierCaps, err: DossierError): string {
  const lines = [
    `Refused to build a dossier for ${root}:`,
    `  ${err.message}`,
    '',
    'Checks run on the entry directory:',
  ];
  for (const r of dossierRefusals(dir, root, caps)) lines.push(`  - ${r}`);
  return lines.join('\n') + '\n';
}

function main(): void {
  mkdirSync(OUT, { recursive: true });
  cpSync(join(HERE, 'game'), join(OUT, 'game'), { recursive: true });
  mkdirSync(join(OUT, 'screenshots'), { recursive: true });
  if (existsSync(join(HERE, 'screenshots'))) {
    cpSync(join(HERE, 'screenshots'), join(OUT, 'screenshots'), { recursive: true });
  }
  let dossier: Uint8Array;
  try {
    dossier = buildDossier(OUT, CAPS);
  } catch (err) {
    if (err instanceof DossierError) {
      process.stderr.write(refusalReport(OUT, OUT, CAPS, err));
      process.exitCode = 1;
      return;
    }
    throw err;
  }
  writeFileSync(join(OUT, 'dossier.json'), dossier);
}

main();

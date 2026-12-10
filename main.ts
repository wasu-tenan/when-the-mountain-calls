// When the Mountain Calls — the entrypoint.
//
// This program hands the game in. It takes the two folders that live beside
// this file (game/ and screenshots/), copies them into the output directory
// the platform gives it, and asks make.fun's vendored library to write the
// dossier.json the gate compares against. Nothing here is built, fetched or
// installed: the game is plain static files and the dossier is written from
// those files exactly as they are.
//
// Run it locally the same way the grader does:
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// then out/ holds game/, screenshots/ and dossier.json. The output folder is
// emptied first (its own entries are removed, never the folder itself — the
// platform owns that mount), so a second run writes exactly the same bytes
// as the first.
//
// When the dossier library refuses the hand-in it throws a DossierError
// naming the first thing it tripped over. That is not enough to fix a broken
// entry, so this program audits the output itself and prints *every*
// refusal it can find — each oversized file, each bad name, each missing
// page — before exiting 1. Fix them all, run again.

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

// The repository root is wherever this file sits; the platform tells us
// where to write through MAKEFUN_OUTPUT_DIR and defaults to /output.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty, from the competition's gate: the text
// of the dossier is capped at 160 KiB, at most 4 screenshots of 256 KiB
// each, game/ at most 993 entries and 48 MiB, paths at most 1000 bytes.
const dossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// The gate's own ceiling for the dossier file itself (1.5 MiB). The library
// allows up to 4 MiB, so this is checked separately after the write.
const DOSSIER_FILE_MAX_BYTES = 1572864;
const INDEX_HTML_MAX_BYTES = 1024 * 1024;
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_HEAD = [0xff, 0xd8, 0xff];
// A screenshot name the gate accepts: letters, digits and . _ - , 1 to 128
// characters, never starting with . or -.
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function byteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

function startsWith(bytes: Uint8Array, head: readonly number[]): boolean {
  return head.every((b, i) => bytes[i] === b);
}

// Empty a directory without removing the directory itself, so a mount the
// platform owns (like /output) is never deleted out from under us.
function clearInside(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

// Walk game/ the way the dossier library does and collect every problem
// with it: links and special files, too many entries, too many bytes, a
// path too long, and the index page missing or too big.
function auditGame(root: string, problems: string[]): void {
  const gameDir = join(root, 'game');
  let st;
  try {
    st = lstatSync(gameDir);
  } catch {
    problems.push('game/: no such directory — the game is a directory of static files');
    return;
  }
  if (!st.isDirectory()) {
    problems.push('game/: not a directory — the game is a directory of static files');
    return;
  }
  let entries = 0;
  let bytes = 0;
  let indexBytes: number | null = null;
  const walk = (rel: string): void => {
    const dir = rel === '' ? gameDir : join(gameDir, rel);
    let listing;
    try {
      listing = readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      problems.push(`game/${rel}: cannot be read (${(err as Error).message})`);
      return;
    }
    for (const item of listing) {
      const path = rel === '' ? item.name : `${rel}/${item.name}`;
      entries += 1;
      if (entries > dossierCaps.game_max_files) {
        problems.push(
          `game/: more than the ${dossierCaps.game_max_files} files and directories allowed`,
        );
        return;
      }
      if (byteLength(path) > dossierCaps.game_path_max_bytes) {
        problems.push(
          `game/${path}: a path of ${byteLength(path)} bytes, over the ${dossierCaps.game_path_max_bytes} allowed`,
        );
      }
      let info;
      try {
        info = lstatSync(join(gameDir, path));
      } catch {
        problems.push(`game/${path}: cannot be read`);
        continue;
      }
      if (info.isDirectory()) {
        walk(path);
      } else if (info.isFile()) {
        bytes += info.size;
        if (bytes > dossierCaps.game_max_bytes) {
          problems.push(
            `game/: its files come to more than the ${dossierCaps.game_max_bytes} bytes allowed`,
          );
        }
        if (path === 'index.html') indexBytes = info.size;
      } else {
        problems.push(`game/${path}: a symbolic link or special file (game/ holds plain files only)`);
      }
    }
  };
  walk('');
  if (indexBytes === null) {
    problems.push('game/index.html: no such file — a game opens from its index.html');
  } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
    problems.push(
      `game/index.html: ${indexBytes} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`,
    );
  }
}

// Walk screenshots/ and collect every problem with it: the wrong number of
// images, a bad name, a file too big, or bytes that are neither PNG nor JPEG.
function auditShots(root: string, problems: string[]): void {
  const shotsDir = join(root, 'screenshots');
  let st;
  try {
    st = lstatSync(shotsDir);
  } catch {
    problems.push('screenshots/: no such directory — the entry needs 3 or 4 screenshots');
    return;
  }
  if (!st.isDirectory()) {
    problems.push('screenshots/: not a directory');
    return;
  }
  let names: string[];
  try {
    names = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  } catch (err) {
    problems.push(`screenshots/: cannot be read (${(err as Error).message})`);
    return;
  }
  if (names.length === 0) {
    problems.push('screenshots/: holds no image — the entry needs 3 or 4 screenshots');
  }
  if (names.length > dossierCaps.screenshots.max) {
    problems.push(
      `screenshots/: holds ${names.length} images, more than the ${dossierCaps.screenshots.max} allowed`,
    );
  }
  for (const name of names) {
    if (!SHOT_NAME.test(name)) {
      problems.push(`screenshots/${name}: a name the gate does not accept (letters, digits and . _ - only)`);
    }
    let info;
    try {
      info = lstatSync(join(shotsDir, name));
    } catch {
      problems.push(`screenshots/${name}: cannot be read`);
      continue;
    }
    if (!info.isFile()) {
      problems.push(`screenshots/${name}: not a regular file`);
      continue;
    }
    if (info.size > dossierCaps.screenshots.max_bytes) {
      problems.push(
        `screenshots/${name}: ${info.size} bytes, over the ${dossierCaps.screenshots.max_bytes} an image may be`,
      );
    }
    let head: Uint8Array;
    try {
      head = readFileSync(join(shotsDir, name)).subarray(0, 8);
    } catch {
      problems.push(`screenshots/${name}: cannot be read`);
      continue;
    }
    if (!startsWith(head, PNG_HEAD) && !startsWith(head, JPEG_HEAD)) {
      problems.push(`screenshots/${name}: neither a PNG nor a JPEG`);
    }
  }
}

// Every refusal the hand-in would meet, game/ and screenshots/ both, in a
// stable order so the same broken entry always reports the same list.
function everyRefusal(root: string): string[] {
  const problems: string[] = [];
  auditGame(root, problems);
  auditShots(root, problems);
  return problems;
}

function handIn(): void {
  clearInside(outDir);
  // Copy what is there; what is missing is left for the audit to report
  // rather than crashing the copy, so one run names every problem at once.
  for (const folder of ['game', 'screenshots']) {
    const from = join(repoRoot, folder);
    if (existsSync(from)) cpSync(from, join(outDir, folder), { recursive: true });
  }
  // Audit first: a broken hand-in is refused here with its whole list of
  // problems, before the library gets a say. The library still runs after,
  // and its own refusal is caught below as a backstop for anything the
  // audit cannot see (the text cap, for one).
  const found = everyRefusal(outDir);
  if (found.length > 0) {
    console.error('dossier refused:');
    for (const problem of found) console.error(`  ${problem}`);
    console.error('Fix every refusal above and run again.');
    process.exit(1);
  }
  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, dossierCaps);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error('dossier refused:');
      console.error(`  ${err.message}`);
      for (const problem of everyRefusal(outDir)) console.error(`  ${problem}`);
      console.error('Fix every refusal above and run again.');
      process.exit(1);
    }
    throw err;
  }
  if (dossier.length > DOSSIER_FILE_MAX_BYTES) {
    console.error('dossier refused:');
    console.error(
      `  dossier.json: ${dossier.length} bytes, over the ${DOSSIER_FILE_MAX_BYTES} the gate allows`,
    );
    process.exit(1);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  const gameCount = readdirSync(join(outDir, 'game'), { recursive: true }).length;
  const shotCount = readdirSync(join(outDir, 'screenshots')).filter((n) => !n.startsWith('.')).length;
  console.log(
    `handed in: ${gameCount} game entries, ${shotCount} screenshots, dossier.json ${dossier.length} bytes`,
  );
}

try {
  handIn();
} catch (err) {
  console.error(`hand-in failed: ${(err as Error).message}`);
  process.exit(1);
}

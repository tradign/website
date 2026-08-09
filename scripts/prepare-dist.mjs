import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  rm,
} from "node:fs/promises";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = join(root, "dist");

const ALLOWLIST = [
  "index.html",
  "calculator/index.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  ".htaccess",
  "_tools/assets/favicon.svg",
  "_tools/js/calculator.js",
  "_tools/js/site.js",
  "_tools/js/tools.js",
  "_tools/styles/tokens.css",
  "_tools/styles/reset.css",
  "_tools/styles/primitives.css",
  "_tools/styles/components.css",
];

function toPosix(path) {
  return path.split(sep).join(posix.sep);
}

async function assertRegularSource(relativePath) {
  let cursor = root;
  for (const part of relativePath.split("/")) {
    cursor = join(cursor, part);
    const entry = await lstat(cursor);
    if (entry.isSymbolicLink()) {
      throw new Error(`refusing symlink in publish path: ${relativePath}`);
    }
  }
  if (!(await lstat(cursor)).isFile()) {
    throw new Error(`publish source is not a regular file: ${relativePath}`);
  }
}

async function walk(directory, out = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`refusing symlink in dist: ${toPosix(relative(dist, absolute))}`);
    }
    if (entry.isDirectory()) await walk(absolute, out);
    else if (entry.isFile()) out.push(toPosix(relative(dist, absolute)));
    else throw new Error(`unexpected dist entry: ${absolute}`);
  }
  return out;
}

if (dist !== join(root, "dist")) throw new Error("invalid dist target");
await rm(dist, { recursive: true, force: true });

for (const relativePath of ALLOWLIST) {
  await assertRegularSource(relativePath);
  const target = join(dist, relativePath);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, relativePath), target);
}

const actual = (await walk(dist)).sort();
const expected = [...ALLOWLIST].sort();
if (actual.length !== expected.length || actual.some((file, index) => file !== expected[index])) {
  throw new Error(`dist allowlist mismatch: ${actual.join(", ")}`);
}

console.log(`Prepared dist with ${actual.length} allowlisted files.`);

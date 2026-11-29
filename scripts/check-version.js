import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const base = process.argv[2];

if (!base || /^0+$/.test(base)) {
  console.log("No earlier commit to compare the offline version with.");
  process.exit(0);
}

const worker = git("show", "HEAD:sw.js");
const assetList = worker.match(/const CORE_ASSETS\s*=\s*(\[[\s\S]*?\]);/)?.[1];
if (!assetList) throw new Error("Could not read CORE_ASSETS from sw.js.");
const files = [
  "sw.js",
  ...JSON.parse(assetList)
    .filter((path) => path !== "./")
    .map((path) => path.replace(/^\.\//, ""))
];

const changed = git("diff", "--name-only", "-z", "--no-renames", base, "HEAD", "--", ...files);
if (!changed) {
  console.log("No offline app files changed.");
  process.exit(0);
}

function readVersion(ref) {
  const source = git("show", `${ref}:app-info.js`);
  const match = source.match(/version\s*:\s*"(\d{4}\.\d{2}\.\d{2})-([1-9]\d*)"/);
  if (!match) throw new Error(`Use YYYY.MM.DD-N for the version in ${ref}:app-info.js.`);
  return { date: match[1], revision: BigInt(match[2]) };
}

const previous = readVersion(base);
const current = readVersion("HEAD");
if (
  current.date < previous.date ||
  (current.date === previous.date && current.revision <= previous.revision)
) {
  console.error("Offline app files changed. Increase the version in app-info.js.");
  console.error(changed.split("\0").filter(Boolean).join("\n"));
  process.exitCode = 1;
}

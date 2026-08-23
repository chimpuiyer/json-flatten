#!/usr/bin/env node
// Flatten nested JSON into dot-notation keys — and back again.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import process from "node:process";

const isPlainObject = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export function flatten(obj, { delimiter = ".", safe = true } = {}) {
  const out = {};
  const walk = (value, prefix) => {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        out[prefix] = [];
        return;
      }
      value.forEach((item, i) => walk(item, `${prefix}[${i}]`));
      return;
    }
    if (isPlainObject(value)) {
      const entries = Object.entries(value);
      if (entries.length === 0) {
        out[prefix] = {};
        return;
      }
      for (const [key, child] of entries) {
        const path = prefix ? `${prefix}${delimiter}${key}` : key;
        if (safe && key.includes(delimiter)) {
          throw new Error(
            `key "${key}" contains the delimiter "${delimiter}" — use --delimiter to pick another`
          );
        }
        walk(child, path);
      }
      return;
    }
    out[prefix] = value;
  };
  walk(obj, "");
  return out;
}

export function unflatten(obj, { delimiter = "." } = {}) {
  const result = {};
  for (let [path, value] of Object.entries(obj)) {
    // split on .foo and [123] segments
    const segments = [];
    const re = new RegExp(
      `\\.${delimiter === "." ? "\\." : delimiter}|\\[\\d+\\]`,
      "g"
    );
    let lastIndex = 0;
    const pushTail = () => {
      if (lastIndex < path.length) segments.push(path.slice(lastIndex));
    };
    for (const match of path.matchAll(re)) {
      segments.push(path.slice(lastIndex, match.index));
      const bracket = /^\[\d+\]$/.test(match[0]);
      segments.push(bracket ? Number(match[0].slice(1, -1)) : match[0].slice(delimiter.length));
      lastIndex = match.index + match[0].length;
    }
    pushTail();

    let cursor = result;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const next = segments[i + 1];
      const isLeaf = i === segments.length - 1;
      if (isLeaf) {
        cursor[seg] = value;
      } else {
        const container = typeof next === "number" || /^\[\d+\]/.test(String(next)) ? [] : {};
        if (cursor[seg] === undefined) cursor[seg] = container;
        cursor = cursor[seg];
      }
    }
  }
  return result;
}

function parseInput(raw) {
  raw = raw.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(raw);
  } catch (e) {
    console.error(`invalid JSON input: ${e.message}`);
    process.exit(1);
  }
}

function main() {
  const argv = process.argv.slice(2);
  const unflat = argv.includes("-u") || argv.includes("--unflatten");
  const pretty = argv.includes("-p") || argv.includes("--pretty");
  let delimiter = ".";
  const files = [];
  const KNOWN_FLAGS = new Set(["-u", "--unflatten", "-p", "--pretty", "-"]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--delimiter") {
      delimiter = argv[++i];
      if (delimiter === undefined) {
        console.error("--delimiter requires a value");
        process.exit(2);
      }
    } else if (arg === "-") {
      files.push("-");
    } else if (arg.startsWith("-")) {
      if (!KNOWN_FLAGS.has(arg)) {
        console.error(`unknown flag: ${arg}`);
        process.exit(2);
      }
    } else {
      files.push(arg);
    }
  }

  const raw =
    files[0] && files[0] !== "-"
      ? readFileSync(files[0], "utf8")
      : readFileSync(0, "utf8");
  const data = parseInput(raw);

  try {
    const result = unflat
      ? unflatten(data, { delimiter })
      : flatten(data, { delimiter });
    console.log(JSON.stringify(result, null, pretty ? 2 : 1));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

const invoked = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === invoked) {
  main();
}

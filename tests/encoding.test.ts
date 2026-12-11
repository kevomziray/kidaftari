import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const roots = ["app", "components", "lib", "scripts"];
const extensions = new Set([".ts", ".tsx", ".css"]);

function walk(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (extensions.has(path.extname(entry))) files.push(full);
  }
  return files;
}

/**
 * Guards against mojibake: non-ASCII text that was decoded as Windows-1252 and
 * re-encoded as UTF-8 shows up as sequences such as "â€”" or "Ã©". That once
 * reached production in the credit form, so it is worth a cheap assertion.
 */
describe("source encoding", () => {
  it("contains no mojibake sequences", () => {
    const offenders: string[] = [];
    for (const root of roots) {
      for (const file of walk(path.join(process.cwd(), root))) {
        const text = readFileSync(file, "utf8");
        if (/[\u00c2\u00c3]|\u00e2\u20ac|\ufffd/.test(text)) {
          offenders.push(path.relative(process.cwd(), file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

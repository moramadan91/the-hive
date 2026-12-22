import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkDependencyRules,
  extractImports,
  type PackageInput,
} from "../../scripts/dependency-rules.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

function collectFiles(dir: string, base: string): PackageInput["files"] {
  const files: PackageInput["files"] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:ts|tsx|mts|cts|js|jsx)$/.test(entry.name)) {
        const rel = full.slice(root.length).split("\\").join("/");
        files.push({
          path: rel,
          imports: extractImports(readFileSync(full, "utf8")),
        });
      }
    }
  };
  if (existsSync(join(base, dir))) walk(join(base, dir));
  return files;
}

function loadPackages(): PackageInput[] {
  const packages: PackageInput[] = [];
  for (const group of ["apps", "packages", "integrations"]) {
    const groupDir = join(root, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = `${group}/${entry.name}`;
      const manifestPath = join(root, dir, "package.json");
      if (!existsSync(manifestPath)) continue;
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
        string,
        unknown
      >;
      const deps: Record<string, string> = {};
      for (const field of [
        "dependencies",
        "devDependencies",
        "peerDependencies",
        "optionalDependencies",
      ]) {
        const value = manifest[field];
        if (value && typeof value === "object") {
          for (const [k, v] of Object.entries(value as Record<string, unknown>))
            deps[k] = String(v);
        }
      }
      packages.push({
        dir,
        name: String(manifest["name"] ?? `@the-hive/${entry.name}`),
        dependencies: deps,
        files: collectFiles(dir, root),
      });
    }
  }
  return packages;
}

function pkg(partial: Partial<PackageInput> & { dir: string }): PackageInput {
  return {
    name: `@the-hive/${partial.dir.split("/").at(-1)}`,
    dependencies: {},
    files: [],
    ...partial,
  };
}

function rulesFor(packages: PackageInput[]): Set<string> {
  return new Set(checkDependencyRules(packages).map((v) => v.rule));
}

const contracts = pkg({ dir: "packages/api-contracts" });
const database = pkg({ dir: "packages/database" });
const terminal = pkg({ dir: "packages/terminal" });
const runner = pkg({ dir: "apps/runner" });

test("repository satisfies the dependency rules", () => {
  const violations = checkDependencyRules(loadPackages());
  assert.deepEqual(
    violations.map((v) => v.message),
    [],
  );
});

test("extractImports catches static, side-effect, export-from and dynamic imports", () => {
  const source = [
    'import a from "one";',
    'import "two";',
    'export { b } from "three";',
    'export * from "four";',
    'const c = await import("five");',
    "import d from 'six';",
  ].join("\n");
  assert.deepEqual(extractImports(source), [
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
  ]);
});

test("rule 1: api-contracts may depend only on Zod", () => {
  const badImport = pkg({
    dir: "packages/api-contracts",
    files: [
      {
        path: "packages/api-contracts/src/a.ts",
        imports: ["react", "@the-hive/database"],
      },
    ],
  });
  assert.ok(rulesFor([badImport, database]).has("api-contracts-only-zod"));
  const badDep = pkg({
    dir: "packages/api-contracts",
    dependencies: { lodash: "^1.0.0" },
  });
  assert.ok(rulesFor([badDep]).has("api-contracts-only-zod"));
  const good = pkg({
    dir: "packages/api-contracts",
    dependencies: { zod: "^4.0.0" },
    files: [
      {
        path: "packages/api-contracts/src/a.ts",
        imports: ["zod", "node:path", "./b.ts"],
      },
    ],
  });
  assert.deepEqual(checkDependencyRules([good]), []);
});

test("rule 2: packages never import apps or integrations", () => {
  const codex = pkg({ dir: "integrations/codex-cli" });
  const bad = pkg({
    dir: "packages/security",
    files: [
      {
        path: "packages/security/src/a.ts",
        imports: ["@the-hive/runner", "@the-hive/codex-cli"],
      },
    ],
  });
  assert.ok(
    rulesFor([bad, runner, codex]).has(
      "packages-never-import-apps-or-integrations",
    ),
  );
});

test("rule 3: integrations import api-contracts only", () => {
  const bad = pkg({
    dir: "integrations/codex-cli",
    files: [
      {
        path: "integrations/codex-cli/src/a.ts",
        imports: [
          "@the-hive/terminal",
          "@the-hive/claude-code",
          "@the-hive/api-contracts",
        ],
      },
    ],
  });
  const other = pkg({ dir: "integrations/claude-code" });
  assert.ok(
    rulesFor([bad, contracts, terminal, other]).has(
      "integrations-only-api-contracts",
    ),
  );
  const good = pkg({
    dir: "integrations/codex-cli",
    files: [
      {
        path: "integrations/codex-cli/src/a.ts",
        imports: ["@the-hive/api-contracts", "node:fs"],
      },
    ],
  });
  assert.deepEqual(checkDependencyRules([good, contracts]), []);
});

test("rule 4: website and mobile use only api-contracts, auth and ui", () => {
  for (const dir of ["apps/website", "apps/mobile"]) {
    const bad = pkg({
      dir,
      files: [{ path: `${dir}/src/a.ts`, imports: ["@the-hive/database"] }],
    });
    assert.ok(
      rulesFor([bad, database]).has(
        "website-mobile-only-api-contracts-auth-ui",
      ),
      dir,
    );
  }
});

test("rule 5: desktop uses only api-contracts, ui and auth", () => {
  const bad = pkg({
    dir: "apps/desktop",
    files: [
      {
        path: "apps/desktop/src/a.ts",
        imports: ["@the-hive/database", "@the-hive/terminal"],
      },
    ],
  });
  assert.ok(
    rulesFor([bad, database, terminal]).has(
      "desktop-only-api-contracts-ui-auth",
    ),
  );
});

test("rule 6: one React version, except in the phone app", () => {
  const a = pkg({ dir: "packages/ui", dependencies: { react: "^18.3.0" } });
  const b = pkg({ dir: "apps/website", dependencies: { react: "19.1.0" } });
  assert.ok(rulesFor([a, b]).has("single-react-version"));
  const sameB = pkg({
    dir: "apps/website",
    dependencies: { react: "^18.3.0" },
  });
  assert.ok(!rulesFor([a, sameB]).has("single-react-version"));
  const phone = pkg({ dir: "apps/mobile", dependencies: { react: "17.0.0" } });
  assert.ok(!rulesFor([a, phone]).has("single-react-version"));
});

test("relative imports that leave their own package fail", () => {
  const bad = pkg({
    dir: "packages/ui",
    files: [
      {
        path: "packages/ui/src/a.ts",
        imports: ["../../database/src/index.ts", "./local.ts"],
      },
    ],
  });
  const violations = checkDependencyRules([bad, database]);
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.rule, "relative-import-escapes-package");
});

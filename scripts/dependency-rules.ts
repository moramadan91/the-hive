export interface PackageFileInput {
  path: string;
  imports: string[];
}

export interface PackageInput {
  dir: string;
  name: string;
  dependencies: Record<string, string>;
  files: PackageFileInput[];
}

export interface Violation {
  rule: string;
  packageDir: string;
  file: string | null;
  specifier: string | null;
  message: string;
}

const CLIENT_ALLOWED = new Set(["api-contracts", "auth", "ui"]);

function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function basename(dir: string): string {
  return dir.split("/").at(-1) ?? dir;
}

function category(dir: string): string {
  return dir.split("/")[0] ?? "";
}

function bareName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@")
    ? parts.slice(0, 2).join("/")
    : (parts[0] ?? specifier);
}

export function extractImports(source: string): string[] {
  const found: string[] = [];
  const pattern =
    /\b(?:import|export)\s+(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1] ?? match[2];
    if (specifier) found.push(specifier);
  }
  return found;
}

export function checkDependencyRules(packages: PackageInput[]): Violation[] {
  const violations: Violation[] = [];
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const byBasename = new Map(packages.map((pkg) => [basename(pkg.dir), pkg]));

  const targetFor = (specifier: string): PackageInput | null => {
    const bare = bareName(specifier);
    const exact = byName.get(bare);
    if (exact) return exact;
    if (bare.startsWith("@the-hive/"))
      return byBasename.get(bare.slice(6)) ?? null;
    return null;
  };

  const isWorkspace = (specifier: string): boolean =>
    targetFor(specifier) !== null ||
    bareName(specifier).startsWith("@the-hive/");

  const targetBasename = (specifier: string): string => {
    const target = targetFor(specifier);
    if (target) return basename(target.dir);
    const bare = bareName(specifier);
    return bare.startsWith("@the-hive/")
      ? (bare.slice(6).split("/")[0] ?? "")
      : "";
  };

  const targetCategory = (specifier: string): string => {
    const target = targetFor(specifier);
    return target ? category(target.dir) : "";
  };

  const push = (
    rule: string,
    pkg: PackageInput,
    file: string | null,
    specifier: string,
  ): void => {
    violations.push({
      rule,
      packageDir: pkg.dir,
      file,
      specifier,
      message: `${pkg.dir}${file ? ` (${file})` : ""}: ${rule}: ${specifier}`,
    });
  };

  const checkSpecifier = (
    pkg: PackageInput,
    specifier: string,
    file: string | null,
  ): void => {
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      if (file) {
        const fileDir = file.split("/").slice(0, -1).join("/");
        const resolved = normalize(`${fileDir}/${specifier}`);
        if (resolved !== pkg.dir && !resolved.startsWith(`${pkg.dir}/`)) {
          push("relative-import-escapes-package", pkg, file, specifier);
        }
      }
      return;
    }
    if (specifier.startsWith("node:")) return;

    const sourceBase = basename(pkg.dir);
    const sourceCategory = category(pkg.dir);
    const workspace = isWorkspace(specifier);

    if (sourceBase === "api-contracts" && category(pkg.dir) === "packages") {
      if (workspace) {
        if (targetFor(specifier)?.dir !== pkg.dir)
          push("api-contracts-only-zod", pkg, file, specifier);
      } else if (bareName(specifier) !== "zod") {
        push("api-contracts-only-zod", pkg, file, specifier);
      }
    }

    if (!workspace) return;

    if (
      sourceCategory === "packages" &&
      (targetCategory(specifier) === "apps" ||
        targetCategory(specifier) === "integrations")
    ) {
      push("packages-never-import-apps-or-integrations", pkg, file, specifier);
    }

    if (
      sourceCategory === "integrations" &&
      targetBasename(specifier) !== "api-contracts"
    ) {
      push("integrations-only-api-contracts", pkg, file, specifier);
    }

    if (pkg.dir === "apps/website" || pkg.dir === "apps/mobile") {
      if (!CLIENT_ALLOWED.has(targetBasename(specifier))) {
        push("website-mobile-only-api-contracts-auth-ui", pkg, file, specifier);
      }
    }

    if (pkg.dir === "apps/desktop") {
      if (!CLIENT_ALLOWED.has(targetBasename(specifier))) {
        push("desktop-only-api-contracts-ui-auth", pkg, file, specifier);
      }
    }
  };

  for (const pkg of packages) {
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      void version;
      checkSpecifier(pkg, name, null);
    }
    for (const file of pkg.files) {
      for (const specifier of file.imports)
        checkSpecifier(pkg, specifier, file.path);
    }
  }

  const reactVersions = new Map<string, string[]>();
  for (const pkg of packages) {
    // The phone app is outside the workspaces: React Native needs its exact React.
    if (pkg.dir === "apps/mobile") continue;
    const version = pkg.dependencies["react"];
    if (version) {
      const list = reactVersions.get(version) ?? [];
      list.push(pkg.dir);
      reactVersions.set(version, list);
    }
  }
  if (reactVersions.size > 1) {
    const detail = [...reactVersions.entries()]
      .map(([v, dirs]) => `${v} in ${dirs.join(", ")}`)
      .join("; ");
    for (const pkg of packages) {
      if (pkg.dependencies["react"] && pkg.dir !== "apps/mobile") {
        violations.push({
          rule: "single-react-version",
          packageDir: pkg.dir,
          file: null,
          specifier: "react",
          message: `${pkg.dir}: single-react-version: react versions differ (${detail})`,
        });
      }
    }
  }

  return violations;
}

export type ManifestInput = {
  version: string;
  notes: string;
  macUrl: string;
  macSig: string;
  windowsUrl: string;
  windowsSig: string;
  pubDate?: string;
};
export function createManifest(input: ManifestInput): {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { url: string; signature: string }>;
};

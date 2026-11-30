// iCloud price access (container, environment, read-only API token). Empty in the source code: the GitHub build writes this file
// from the MS_CK_SEED repository secret (scripts/write-seed.cjs), so the token is never in the public repository.
export type CloudSeed = { container: string; env: string; token: string };
export const CK_SEED: CloudSeed | null = null;

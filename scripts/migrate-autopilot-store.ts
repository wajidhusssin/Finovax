import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importAutopilotStoreIfEmpty } from '../server/autopilot/firestoreStore.ts';
import type { AutopilotStoreState } from '../server/autopilot/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const legacyPath = path.resolve(__dirname, '..', 'server-data', 'autopilot-store.json');
const apply = process.argv.includes('--apply');

async function main(): Promise<void> {
  if (!process.env.FINOVAX_OWNER_UID?.trim()) {
    throw new Error('Set FINOVAX_OWNER_UID in the server environment before running this migration.');
  }

  let raw: string;
  try {
    raw = await fs.readFile(legacyPath, 'utf8');
  } catch {
    throw new Error(`Legacy Autopilot store not found at ${legacyPath}. Run this command where the legacy file is available.`);
  }

  const state = JSON.parse(raw) as AutopilotStoreState;
  const result = await importAutopilotStoreIfEmpty(state, undefined, !apply);

  console.log(JSON.stringify({
    mode: apply ? 'APPLY' : 'DRY RUN',
    status: result.status,
    counts: result.counts,
    note: apply
      ? 'Migration completed or cloud data already existed. Existing cloud data was never overwritten.'
      : 'No cloud data was changed. Review the counts, then rerun with --apply to import.',
  }, null, 2));
}

main().catch((error: unknown) => {
  console.error('Autopilot migration failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

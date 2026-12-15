/**
 * Migration is intentionally disabled until the collection repository has
 * been integrated with every API route and scheduler workflow and tested.
 * The former single-document importer could exceed Firestore's 1 MiB limit.
 */
async function main(): Promise<never> {
  throw new Error(
    'Autopilot migration is not enabled. The collection-based repository is groundwork only; ' +
    'do not import or deploy until route/scheduler integration and emulator tests are complete.'
  );
}

main().catch((error: unknown) => {
  console.error('Autopilot migration blocked:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

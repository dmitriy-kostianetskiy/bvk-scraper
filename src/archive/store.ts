import { Firestore } from '@google-cloud/firestore';

import { loadServiceAccount } from '../config/env.js';
import type { ServiceAccount } from '../config/schema.js';
import type { Outage, Snapshot } from './outages.js';
import { mergeOutages, outagesFromSnapshot } from './outages.js';

// Firestore limits a request to 10 MiB; these sizes stay far below it.
const OUTAGES_PER_TRANSACTION = 200;
const SNAPSHOTS_PER_BATCH = 100;

export function openArchive(
  account: ServiceAccount | null = loadServiceAccount(),
): Firestore | null {
  return account
    ? new Firestore({
        projectId: account.project_id,
        credentials: {
          client_email: account.client_email,
          private_key: account.private_key,
        },
      })
    : null;
}

/** Saving the same snapshots again changes nothing. */
export async function saveSnapshots(
  db: Firestore,
  snapshots: Snapshot[],
): Promise<void> {
  for (const group of chunks(snapshots, SNAPSHOTS_PER_BATCH)) {
    const batch = db.batch();
    for (const { id, ...data } of group) {
      batch.set(db.collection('snapshots').doc(id), data);
    }
    await batch.commit();
  }

  const outages = mergeOutages(snapshots.flatMap(outagesFromSnapshot));
  for (const group of chunks(outages, OUTAGES_PER_TRANSACTION)) {
    await mergeIntoArchive(db, group);
  }
}

async function mergeIntoArchive(
  db: Firestore,
  outages: Outage[],
): Promise<void> {
  const collection = db.collection('outages');

  await db.runTransaction(async (transaction) => {
    const saved = await transaction.getAll(
      ...outages.map(({ id }) => collection.doc(id)),
    );
    const existing = saved
      .filter((doc) => doc.exists)
      .map((doc) => ({ ...doc.data(), id: doc.id }) as Outage);

    for (const { id, ...data } of mergeOutages([...existing, ...outages])) {
      // merge: keeps fields added later by others, such as coordinates.
      transaction.set(collection.doc(id), data, { merge: true });
    }
  });
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

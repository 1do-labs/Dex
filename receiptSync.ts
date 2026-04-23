import { RUNTIME_CONFIG } from './runtimeConfig';

type SyncPeerDexReceiptParams = {
  txHash: `0x${string}`;
};

type PendingSyncRecord = {
  txHash: `0x${string}`;
  queuedAt: number;
  attempts: number;
};

const PENDING_SYNC_KEY = 'peerdex.pendingReceiptSyncs';
const MAX_SYNC_ATTEMPTS = 6;
const PENDING_SYNC_EVENT = 'peerdex:pending-receipt-syncs';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isClient = () => typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const normalizeTxHash = (txHash: string): `0x${string}` =>
  (txHash.startsWith('0x') ? txHash : `0x${txHash}`).toLowerCase() as `0x${string}`;

const readPendingSyncs = (): PendingSyncRecord[] => {
  if (!isClient()) return [];
  try {
    const raw = window.localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PendingSyncRecord =>
          item &&
          typeof item.txHash === 'string' &&
          typeof item.queuedAt === 'number' &&
          typeof item.attempts === 'number',
      )
      .map((item) => ({
        txHash: normalizeTxHash(item.txHash),
        queuedAt: item.queuedAt,
        attempts: item.attempts,
      }));
  } catch {
    return [];
  }
};

const emitPendingSyncsChanged = (count: number) => {
  if (!isClient()) return;
  window.dispatchEvent(
    new CustomEvent(PENDING_SYNC_EVENT, {
      detail: { count },
    }),
  );
};

const writePendingSyncs = (records: PendingSyncRecord[]) => {
  if (!isClient()) return;
  if (records.length === 0) {
    window.localStorage.removeItem(PENDING_SYNC_KEY);
    emitPendingSyncsChanged(0);
    return;
  }
  window.localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(records));
  emitPendingSyncsChanged(records.length);
};

export const pendingPeerDexReceiptSyncEvent = PENDING_SYNC_EVENT;

export function getPendingPeerDexReceiptSyncCount() {
  return readPendingSyncs().length;
}

export function enqueuePeerDexReceiptSync(txHash: `0x${string}`) {
  if (!isClient()) return;
  const normalized = normalizeTxHash(txHash);
  const existing = readPendingSyncs();
  if (existing.some((item) => item.txHash === normalized)) {
    return;
  }
  existing.push({
    txHash: normalized,
    queuedAt: Date.now(),
    attempts: 0,
  });
  writePendingSyncs(existing);
}

export function clearPeerDexReceiptSync(txHash: `0x${string}`) {
  if (!isClient()) return;
  const normalized = normalizeTxHash(txHash);
  writePendingSyncs(readPendingSyncs().filter((item) => item.txHash !== normalized));
}

async function postReceiptSync(txHash: `0x${string}`) {
  const response = await fetch('/api/peerdex/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      chainId: RUNTIME_CONFIG.CHAIN_ID,
      logic: RUNTIME_CONFIG.CONTRACTS.peerDex,
      txHash,
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new Error(json?.error || `HTTP ${response.status}`);
  }
}

export async function syncPeerDexReceipt({ txHash }: SyncPeerDexReceiptParams) {
  if (!isClient()) {
    return;
  }

  const normalized = normalizeTxHash(txHash);
  enqueuePeerDexReceiptSync(normalized);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await postReceiptSync(normalized);
      clearPeerDexReceiptSync(normalized);
      return;
    } catch (error) {
      lastError = error;
      await sleep(300 * (attempt + 1));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to sync receipt');
}

export async function drainPendingPeerDexReceiptSyncs() {
  if (!isClient()) return false;

  const pending = readPendingSyncs();
  if (pending.length === 0) return false;

  let changed = false;
  const next: PendingSyncRecord[] = [];
  for (const record of pending) {
    try {
      await postReceiptSync(record.txHash);
      changed = true;
    } catch {
      const attempts = record.attempts + 1;
      if (attempts < MAX_SYNC_ATTEMPTS) {
        next.push({
          ...record,
          attempts,
        });
      }
    }
  }

  writePendingSyncs(next);
  return changed;
}

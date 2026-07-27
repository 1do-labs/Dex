import { RUNTIME_CONFIG } from './runtimeConfig';

type SyncDexReceiptParams = {
  txHash: `0x${string}`;
  chainId?: number;
};

type PendingSyncRecord = {
  txHash: `0x${string}`;
  chainId: number;
  queuedAt: number;
  attempts: number;
};

const PENDING_SYNC_KEY = 'dex.pendingReceiptSyncs';
const MAX_SYNC_ATTEMPTS = 6;
const PENDING_SYNC_EVENT = 'dex:pending-receipt-syncs';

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
          (typeof item.chainId === 'number' || item.chainId === undefined) &&
          typeof item.queuedAt === 'number' &&
          typeof item.attempts === 'number',
      )
      .map((item) => ({
        txHash: normalizeTxHash(item.txHash),
        chainId: Number(item.chainId ?? RUNTIME_CONFIG.CHAIN_ID),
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

export const pendingDexReceiptSyncEvent = PENDING_SYNC_EVENT;

export function getPendingDexReceiptSyncCount() {
  return readPendingSyncs().length;
}

export function enqueueDexReceiptSync(txHash: `0x${string}`, chainId = RUNTIME_CONFIG.CHAIN_ID) {
  if (!isClient()) return;
  const normalized = normalizeTxHash(txHash);
  const existing = readPendingSyncs();
  if (existing.some((item) => item.txHash === normalized && item.chainId === chainId)) {
    return;
  }
  existing.push({
    txHash: normalized,
    chainId,
    queuedAt: Date.now(),
    attempts: 0,
  });
  writePendingSyncs(existing);
}

export function clearDexReceiptSync(txHash: `0x${string}`, chainId = RUNTIME_CONFIG.CHAIN_ID) {
  if (!isClient()) return;
  const normalized = normalizeTxHash(txHash);
  writePendingSyncs(readPendingSyncs().filter((item) => item.txHash !== normalized || item.chainId !== chainId));
}

async function postReceiptSync(txHash: `0x${string}`, chainId = RUNTIME_CONFIG.CHAIN_ID) {
  const response = await fetch('/api/dex/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      chainId,
      logic: RUNTIME_CONFIG.CONTRACTS.dex,
      txHash,
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new Error(json?.error || `HTTP ${response.status}`);
  }
}

export async function syncDexReceipt({ txHash, chainId = RUNTIME_CONFIG.CHAIN_ID }: SyncDexReceiptParams) {
  if (!isClient()) {
    return;
  }

  const normalized = normalizeTxHash(txHash);
  enqueueDexReceiptSync(normalized, chainId);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await postReceiptSync(normalized, chainId);
      clearDexReceiptSync(normalized, chainId);
      return;
    } catch (error) {
      lastError = error;
      await sleep(300 * (attempt + 1));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to sync receipt');
}

export async function drainPendingDexReceiptSyncs() {
  if (!isClient()) return false;

  const pending = readPendingSyncs();
  if (pending.length === 0) return false;

  let changed = false;
  const next: PendingSyncRecord[] = [];
  for (const record of pending) {
    try {
      await postReceiptSync(record.txHash, record.chainId);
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

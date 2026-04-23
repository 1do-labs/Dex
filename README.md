# PeerDex

Standalone Next.js frontend and off-chain intent relay for the current 1do PeerDex flow.

## Current Model

- Wallet model: use your own wallet address directly. After activating that wallet with the 1do ERC-7702 runtime, it becomes the trading wallet address itself.
- No in-app wallet creation flow: this app does not create a second smart wallet or factory wallet.
- App access gate:
  - the connected address must already have 7702 runtime bytecode
  - `LogicRegistry.isEntitled(address(0), PeerDex)` must be `true`
  - `wallet.isAppEnabled(PeerDex)` must be `true`
- Trading model: PeerDex is an intent-based exchange. Makers sign intents off-chain, relays distribute them off-chain, and buyers settle them on-chain through their own 7702-activated wallet.
- Fill model: full-fill-only. Partial fills are intentionally not supported in the current app or contract flow.

## Signed Order Shape

Maker signs one of these EIP-712 intent payloads:

```ts
TokenForTokenOrder(
  address tokenIn,
  address tokenOut,
  uint256 amountIn,
  uint256 amountOut,
  uint256 expiry,
  uint256 nonce
)

NativeForTokenOrder(
  address erc20,
  uint256 nativeAmount,
  uint256 tokenAmount,
  uint256 expiry,
  uint256 nonce
)

TokenForNativeOrder(
  address erc20,
  uint256 nativeAmount,
  uint256 tokenAmount,
  uint256 expiry,
  uint256 nonce
)
```

Rules:

- `maker` is not inside the signed struct. It is the wallet address used as `verifyingContract`.
- `orderHash` is the EIP-712 intent digest.
- The app stores and serves the raw maker signature.
- Current status set is only `open | filled | cancelled | expired`.

## Execution Flow

### Maker

1. Connect the wallet address that already runs 1do 7702.
2. Ensure PeerDex is allowed in 1do Store and enabled in wallet Settings.
3. Sign the EIP-712 order locally.
4. POST it to `/api/peerdex/orders`.

This POST is intent publication only. It is off-chain and does not cost gas.

### Buyer

1. Select an existing order.
2. If buyer pays ERC20, buyer wallet calls `executeWithTokenPull(...)`.
3. If buyer pays native ETH, buyer wallet calls maker runtime `executeRuntimeApp(PeerDex, ...)` with `value`.
4. PeerDex validates the maker signature and settles atomically.

Settlement and cancellation are on-chain and do cost gas. In other words, PeerDex uses off-chain intent discovery plus on-chain execution, not pool-based AMM execution.

## Database Model

Prisma stores four tables:

- `OpenOrder`: current live intents only
- `Trade`: settled intents, one row per fully-filled order
- `Cancellation`: cancelled intents
- `SyncState`: last synced block per chain and logic address

This split is intentional: hot-path reads for open intents should not need anti-joins against terminal state tables.

## API Routes

- `POST /api/peerdex/orders`
  - validates addresses and amounts
  - verifies maker EIP-712 signature
  - upserts the open intent by `orderHash`
- `GET /api/peerdex/orders`
  - filters open/filled/cancelled/expired intent records by `status`, `chainId`, `maker`, pair, direction, `logic`
- `GET /api/peerdex/trades`
  - reads synced trade history
- `GET /api/peerdex/sync`
  - syncs `TokenForTokenOrderFilled/Cancelled`, `NativeForTokenOrderFilled/Cancelled`, `TokenForNativeOrderFilled/Cancelled` from chain
- `POST /api/peerdex/webhook/alchemy`
  - optional webhook ingestion path for the same event model

## Environment

This app now follows the same config naming as the current `1do-core` / `1do-store` frontend:

- single-chain runtime config comes from `NEXT_PUBLIC_SEPOLIA_RPC_URL`, `NEXT_PUBLIC_CHAIN_ID`
- wallet runtime config comes from `NEXT_PUBLIC_1DO_ACCOUNT_IMPLEMENTATION`, `NEXT_PUBLIC_REGISTRY_CONTRACT`
- PeerDex logic config comes from `NEXT_PUBLIC_PEERDEX_LOGIC`
- server sync can also reuse `SEPOLIA_RPC_URL` directly instead of Alchemy-specific env names

Current Sepolia defaults baked into `runtimeConfig.ts` are:

- `AccountImplementation`: `0x6e9e5263537f8728eB1A9846E131Df8f75DAeef0`
- `LogicRegistry`: `0xfBCBEA83d7F6668Be4bbBD61fE821f64CF164484`
- `PeerDex`: `0x8aA72fFD3c693c0f7bEC2035577daBeb87465a08`
- `TestUSDC`: `0x9d4b951592c31dc042efDC4E1F8aE00718b96fe1`
- `TestUSDT`: `0xdd7468f993c52fcF43Cef80c9a4e042de4920F2d`
- `TestWETH`: `0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9`

Frontend/runtime:

- `NEXT_PUBLIC_SEPOLIA_RPC_URL`
- `NEXT_PUBLIC_CHAIN_ID`
- `NEXT_PUBLIC_1DO_ACCOUNT_IMPLEMENTATION`
- `NEXT_PUBLIC_REGISTRY_CONTRACT`
- `NEXT_PUBLIC_PEERDEX_LOGIC`
- `NEXT_PUBLIC_USDC_CONTRACT`
- `NEXT_PUBLIC_USDT_CONTRACT`
- `NEXT_PUBLIC_WETH_CONTRACT`

Server/database:

- `DATABASE_URL`
- `DIRECT_URL`
- `SEPOLIA_RPC_URL`
- `NEXT_PUBLIC_ALCHEMY_KEY` or `ALCHEMY_KEY`
- `ALCHEMY_RPC_URL` / `NEXT_PUBLIC_ALCHEMY_RPC_URL`
- `ALCHEMY_WEBHOOK_SIGNING_KEY` or `ALCHEMY_WEBHOOK_SIGNING_KEYS`
- `ALCHEMY_LOGS_MAX_BLOCKS`
- `PEERDEX_SYNC_FROM_BLOCK`
- `PEERDEX_SYNC_LOOKBACK`

## Commands

```bash
npm install
npm run dev
npm run build
npm run start
npm run test
npm run typecheck
npx prisma migrate deploy
npx prisma generate
```

Deployment note:

- When Prisma schema changes, the target database must run `npx prisma migrate deploy` before serving the new app build.
- This repo now runs `prisma generate` on `postinstall` and before `npm run build` so deployed builds do not keep a stale Prisma Client.

## Maintenance Scripts

- `scripts/backfill-peerdex-logic.js`
  - fills missing `logic` on stored orders
- `scripts/backfill-peerdex-orderhash.js`
  - recomputes stored `orderHash` as the current EIP-712 digest

## User-Facing Notes

- This app supports `ERC20/ERC20`, `ETH/ERC20`, and `ERC20/ETH` intent trading.
- Best first sanity path on Sepolia is `ETH/USDC`.
- If the UI says runtime is not active, the connected address has not activated 1do 7702 yet.
- Runtime/access checks are now provider-first: the app reads `eth_getCode` / `eth_call` from the connected wallet provider first, then falls back to the configured RPC.
- If the UI says install or enable PeerDex, fix that in 1do Store / Settings first.
- Do not describe PeerDex as a pool-based swap. The right mental model is: sign intent off-chain, settle on-chain when matched.

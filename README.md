# Dex

Standalone Next.js frontend and off-chain intent relay for the current Dex on 1Do flow.

## Current Model

- Makers can use the connected ordinary 7702 wallet or a registered post-quantum account. The former signs EIP-712 via eth_signTypedData_v4. The latter uses onedo_signApp. Both are verified through ERC-1271.
- No in-app wallet creation flow: this app does not create a second smart wallet or factory wallet.
- App access gate:
  - the selected maker must have a recognized Runtime
  - `LogicRegistry.isAppAllowed(Dex)` must be `true`
  - `wallet.isAppEnabled(Dex)` must be `true`
- Trading model: Dex is an intent-based exchange. Makers sign intents off-chain, relays distribute them off-chain, and buyers settle them on-chain through their own 7702-activated wallet.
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

1. Connect the wallet and select the intended maker account.
2. Ensure Dex is enabled in wallet Settings.
3. Sign the EIP-712 order locally.
4. POST it to `/api/dex/orders`.

This POST is intent publication only. It is off-chain and does not cost gas.

### Buyer

1. Select an existing order.
2. If buyer pays ERC20, buyer wallet calls `executeWithTokenPull(...)`.
3. If buyer pays native ETH, buyer wallet calls maker runtime `executeRuntimeApp(Dex, ...)` with `value`.
4. Dex validates the maker signature and settles atomically.

Settlement and cancellation are on-chain and do cost gas. In other words, Dex uses off-chain intent discovery plus on-chain execution, not pool-based AMM execution.

## Database Model

Prisma stores four tables:

- `OpenOrder`: current live intents only
- `Trade`: settled intents, one row per fully-filled order
- `Cancellation`: cancelled intents
- `SyncState`: last synced block per chain and logic address

This split is intentional: hot-path reads for open intents should not need anti-joins against terminal state tables.

## API Routes

- `POST /api/dex/orders`
  - validates addresses and amounts
  - verifies maker EIP-712 signature
  - upserts the open intent by `orderHash`
- `GET /api/dex/orders`
  - filters open/filled/cancelled/expired intent records by `status`, `chainId`, `maker`, pair, direction, `logic`
- `GET /api/dex/trades`
  - reads synced trade history
- `GET /api/dex/sync`
  - syncs `TokenForTokenOrderFilled/Cancelled`, `NativeForTokenOrderFilled/Cancelled`, `TokenForNativeOrderFilled/Cancelled` from chain
- `POST /api/dex/webhook/alchemy`
  - optional webhook ingestion path for the same event model

## Environment

Use Hegotá Devnet-0 (705632405). Deployment addresses and code hashes come from `lib/hegota.json`. Update this snapshot with Core when the deployment changes. TestUSDC and TestUSDT use six decimals. No WETH contract is configured.

Copy the settings from `.env.example` to the ignored `.env.local`. Supply the same server-only `DATABASE_URL` and `DIRECT_URL` as Core. Keep database credentials out of public variables. Configure `NEXT_PUBLIC_HEGOTA_RPC_URL` if the default endpoint is unavailable. Leave `NEXT_PUBLIC_OFFCHAIN_API` empty for same-origin requests.

Set `ONEDO_API_ORIGIN` in the wallet agent to the Core site. After confirmation, the agent publishes a signed order to Core. Both servers read the same `OneDoDexOrder` table. The trade page refreshes visible orders every ten seconds and on focus. Check the maker, chain, pair, expiry and order hash when comparing clients. Publication does not imply a fill.

## Commands

```bash
npm ci --legacy-peer-deps
npm run dev
npm run build
npm run start
npm run test
npm run typecheck
npx prisma generate
```

Deployment note:

- Apply shared database migrations through Core only.
- This repo now runs `prisma generate` on `postinstall` and before `npm run build` so deployed builds do not keep a stale Prisma Client.

## Maintenance Scripts

- `scripts/backfill-dex-logic.js`
  - fills missing `logic` on stored orders
- `scripts/backfill-dex-orderhash.js`
  - recomputes stored `orderHash` as the current EIP-712 digest

## User-Facing Notes

- This app supports `ERC20/ERC20`, `ETH/ERC20`, and `ERC20/ETH` intent trading.
- Best first sanity path on Hegotá Devnet-0 is `ETH/USDC`.
- If the UI says runtime is not active, check the selected account and deployment.
- Runtime/access checks are now provider-first: the app reads `eth_getCode` / `eth_call` from the connected wallet provider first, then falls back to the configured RPC.
- If the UI says enable Dex, fix that in 1Do App / Settings first.
- Do not describe Dex as a pool-based swap. The right mental model is: sign intent off-chain, settle on-chain when matched.

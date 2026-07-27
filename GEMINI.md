# Dex - Gemini Context

## Project Overview
**Dex** is a standalone frontend + off-chain order relay for the current Dex on 1Do contract flow. It is built as a **Next.js** application with a playful block-themed aesthetic, but its runtime model is now aligned to the latest 1Do ERC-7702 wallet architecture.

- **Type:** Web3 DApp / DEX
- **Framework:** Next.js 15 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (configured in `tailwind.config.mjs`)
- **Web3 Stack:**
    - `wagmi` / `viem` for Ethereum interactions
    - `@rainbow-me/rainbowkit` for wallet connection
    - injected wallet flow only; no custom SCW connector remains
- **State Management:** `@tanstack/react-query` + React Hooks
- **Storage/API:** Prisma + Next API routes for off-chain order relay and sync

## Architecture & Directory Structure

The project follows a standard Next.js App Router structure with specific folders for feature segregation:

- **`app/`**: Next.js App Router pages.
    - `page.tsx`: Entry point.
    - `layout.tsx`: Root layout.
    - `providers.tsx`: Global providers (Web3, QueryClient).
    - `globals.css`: Global styles.
- **`components/`**: Reusable UI components (e.g., `Button.tsx`, `Card.tsx`, `Header.tsx`, `OrderBook.tsx`, `SwapInterface.tsx`).
- **`views/`**: Complex page views logic (e.g., `TradingView.tsx`, `LandingPage.tsx`). State tends to live here.
- **`providers/`**: Context providers (e.g., `Web3Provider.tsx`).
- **`services/`**: Logic for off-chain interactions (e.g., `offchainOrders.ts` for EIP-712 order signing).
- **`prisma/`**: Off-chain order storage schema and migrations.
- **`app/api/dex/*`**: Order ingest, history, sync, and webhook handlers.
- **`constants.ts`**: application constants.
- **`types.ts`**: Centralized TypeScript definitions.
- **`deployedChains.ts`**: deployed-chain registry for chains where the 1Do runtime contracts exist.
- **`runtimeConfig.ts`**: deterministic contract defaults plus selected deployed-chain runtime config.
- **`web3.ts`**: wagmi config built from the deployed-chain registry.

## Key Configuration (`runtimeConfig.ts`)

Runtime config is selected from the deployed-chain registry. Sepolia and Base Sepolia are registered by default, and additional chains can be supplied through `NEXT_PUBLIC_DEPLOYED_CHAINS_JSON`.

- **RPC_URL**: Uses the selected deployed chain's RPC URL.
- **Contracts**: Contains addresses for:
    - `AccountImplementation`
    - `LogicRegistry`
    - `Dex`
    - Test tokens (`TestUSDC`, `TestUSDT`, `TestWETH`)
- **Environment Variables**: Prefixed with `NEXT_PUBLIC_` or `VITE_`; server-side sync also uses Prisma env vars and the same deployed-chain RPC config.
- **Multi-chain rule**: Only chains where 1Do smart account contracts are deployed should be listed. Order books, signatures, trade history, and receipt sync are isolated by the active chain ID.

## Current Runtime Model

- The connected address is the trading wallet address itself.
- No in-app smart-wallet creation flow exists anymore.
- Dex availability is determined by:
  - wallet bytecode exists
  - `LogicRegistry.isAppAllowed(Dex)` returns true
  - `wallet.isAppEnabled(Dex)` returns true
- Trade settlement is executed through the wallet runtime.

## Current Order Model

- Signed order families:
  - `TokenForTokenOrder(tokenIn, tokenOut, amountIn, amountOut, expiry, nonce)`
  - `NativeForTokenOrder(erc20, nativeAmount, tokenAmount, expiry, nonce)`
  - `TokenForNativeOrder(erc20, nativeAmount, tokenAmount, expiry, nonce)`
- `maker` is outside the signed struct and is used as `verifyingContract`.
- `orderHash` is the EIP-712 digest.
- The current app is **full-fill-only**. No partial fill logic remains in storage or UI.

## Sync / Storage Model

- `OrderStatus` is only `open | filled | cancelled | expired`.
- On-chain sync listens for:
  - `TokenForTokenOrderFilled/Cancelled`
  - `NativeForTokenOrderFilled/Cancelled`
  - `TokenForNativeOrderFilled/Cancelled`
- Prisma models are:
  - `Order`
  - `Trade`
  - `Cancellation`
  - `SyncState`

## Development Workflow

### 1. Installation & Running
```bash
npm install
npm run dev   # Starts server at http://localhost:3000
npm run build # Production build
npm run start # Start production server
npx prisma migrate deploy
npx prisma generate
```

### 2. Coding Conventions
- **Components:** Functional components with Hooks. PascalCase naming.
- **Styling:** Tailwind utility classes directly in JSX. "Gray box" style for inputs (`bg-[#F9FAFB] rounded-2xl p-4`).
- **State:** Keep state local to `views/` or `components/` where possible. Use React Query for server state.
- **Web3:** Use `wagmi` hooks for blockchain interaction. Handle errors gracefully.
- **Formatting:** 2-space indentation.
- **Architecture discipline:** Do not reintroduce old factory / SCW / partial-fill assumptions.

### 3. Contribution Guidelines
- **Commits:** Follow Conventional Commits (e.g., `feat: add order validation`, `fix: update token allowance`).
- **Testing:** Primarily manual verification. Ensure the app builds and the core flows work:
  - connect injected wallet
  - wallet passes 7702 + entitlement + app-enabled checks
  - sign and POST an order
  - read it back through `/api/dex/orders`
  - sync on-chain events through `/api/dex/sync`

## Distinctive Features
- **UI:** Block-themed, "Hyper-Industrial" aesthetic with dark mode and acid green accents.
- **Orderbook:** Off-chain signed order relay with on-chain wallet settlement.

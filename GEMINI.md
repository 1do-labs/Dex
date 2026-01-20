# PeerDex - Gemini Context

## Project Overview
**PeerDex** is a decentralized exchange (DEX) featuring an on-chain orderbook trading mechanism. It is built as a **Next.js** application with a "playful, block-themed" aesthetic.

- **Type:** Web3 DApp / DEX
- **Framework:** Next.js 15 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (configured in `tailwind.config.mjs`)
- **Web3 Stack:** 
    - `wagmi` / `viem` for Ethereum interactions
    - `ethers` (v6)
    - `@rainbow-me/rainbowkit` for wallet connection
    - `@moss-labs/scw-connector` & `@mossdapp/sdk` for Moss ecosystem integration
- **State Management:** `@tanstack/react-query` + React Hooks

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
- **`services/`**: Logic for off-chain interactions (e.g., `offchainOrders.ts` for handling order signatures).
- **`constants.ts`**: application constants.
- **`types.ts`**: Centralized TypeScript definitions.
- **`mossConfig.ts`**: Configuration for Smart Contract addresses (Sepolia) and RPC endpoints.
- **`web3.ts`**: Web3 utility functions.

## Key Configuration (`mossConfig.ts`)

This file handles environment-specific settings, primarily targeting the **Sepolia** testnet.

- **RPC_URL**: Defaults to Alchemy Sepolia or uses `NEXT_PUBLIC_SEPOLIA_RPC_URL`.
- **Contracts**: Contains addresses for:
    - `PeerDex` (Exchange logic)
    - `MossAccountOS` components (Factory, Implementation)
    - Test Tokens (`TestUSDC`, `TestUSDT`)
- **Environment Variables**: Prefixed with `NEXT_PUBLIC_` or `VITE_`.

## Development Workflow

### 1. Installation & Running
```bash
npm install
npm run dev   # Starts server at http://localhost:3000
npm run build # Production build
npm run start # Start production server
```

### 2. Coding Conventions
- **Components:** Functional components with Hooks. PascalCase naming.
- **Styling:** Tailwind utility classes directly in JSX. "Gray box" style for inputs (`bg-[#F9FAFB] rounded-2xl p-4`).
- **State:** Keep state local to `views/` or `components/` where possible. Use React Query for server state.
- **Web3:** Use `wagmi` hooks for blockchain interaction. Handle errors gracefully.
- **Formatting:** 2-space indentation.

### 3. Contribution Guidelines
- **Commits:** Follow Conventional Commits (e.g., `feat: add order validation`, `fix: update token allowance`).
- **Testing:** Primarily manual verification. Ensure the app builds and basic flows (connect wallet, swap, view orderbook) work.

## Distinctive Features
- **UI:** Block-themed, "Hyper-Industrial" aesthetic with dark mode and acid green accents.
- **Orderbook:** On-chain/Off-chain hybrid model (implied by `offchainOrders.ts` and `OrderBook.tsx`).

# Repository Guidelines

## Project Structure & Module Organization
- Next.js + TypeScript App Router. Entry at `app/page.tsx` with shared providers in `app/providers.tsx`.
- 当前是独立 PeerDex 前端 + 链下订单存储服务。Feature code集中在 repo 根目录：通用 UI 组件 `components/`，页面布局 `views/`，数据/常量在 `constants.ts`、类型在 `types.ts`，链下签名工具在 `services/`，Prisma schema/migrations 在 `prisma/`，API 路由在 `app/api/peerdex/*`。
- 样式主要通过 JSX 内的 Tailwind 风格类名；全局样式放在 `app/globals.css`。

## Build, Test, and Development Commands
- 安装依赖：`npm install`
- 开发：`npm run dev`（默认 3000）
- 生产构建/启动：`npm run build` / `npm run start`
- 数据库：`npx prisma migrate deploy`、`npx prisma generate`

## Coding Style & Naming Conventions
- 采用函数式组件 + hooks；状态尽量就近放在页面/视图组件内（如 `views/TradingView.tsx`）。
- 所有数据结构在 `types.ts` 复用/扩展；组件文件 PascalCase，变量/函数 camelCase。
- Keep 2-space indentation, existing semicolon style, and reuse the current utility class patterns for consistent visuals.
- 当前设计默认对齐 Moss 7702 账户模型，不要再引入旧 factory / SCW / predicted wallet 语义。
- 当前订单模型是 full-fill-only：`SignedOrder(tokenIn, tokenOut, amountIn, amountOut, expiry, nonce)`，`maker` 在签名域的 `verifyingContract` 上，不在订单 struct 内。

## Testing Guidelines
- 当前无自动化测试；新增复杂逻辑时可按需添加 Vitest/RTL（`*.test.tsx`）或保证手动验证。
- 最低手测：
  - 页面可启动
  - `/trade/[market]` 与 `/wrap` 可正常打开
  - 7702 钱包接入后，权限检查符合 `bytecode + registry.isEntitled + wallet.isAppEnabled`
  - 挂单可生成并 POST 到 `/api/peerdex/orders`
  - `GET /api/peerdex/orders`、`GET /api/peerdex/sync` 可正常返回
  - 无控制台报错

## Commit & Pull Request Guidelines
- 沿用 Conventional Commits（如 `feat:`、`fix:`、`chore:`），用祈使句说明修改。
- PR 需包含变更摘要、截图/录屏（UI 变动）、复现或验证步骤，标注新增的环境变量或配置。

## Security & Configuration Notes
- 环境变量采用 moss-core 同名 `NEXT_PUBLIC_*`；敏感信息（如私钥）禁止提交。链下签名/链上交互需处理异常并避免日志暴露敏感数据。
- Alchemy 免费档 `eth_getLogs` 有 block range 与吞吐限制；同步逻辑依赖 `ALCHEMY_LOGS_MAX_BLOCKS` 分块拉取。

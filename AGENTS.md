# Repository Guidelines

## Project Structure & Module Organization
- Next.js + TypeScript App Router. Entry at `app/page.tsx` with shared providers in `app/providers.tsx`.
- Feature code集中在 repo 根目录：通用 UI 组件 `components/`，页面布局 `views/`，数据/常量在 `constants.ts`、类型在 `types.ts`，链下签名工具在 `services/`。
- 样式主要通过 JSX 内的 Tailwind 风格类名；全局样式放在 `app/globals.css`。

## Build, Test, and Development Commands
- 安装依赖：`npm install`
- 开发：`npm run dev`（默认 3000）
- 生产构建/启动：`npm run build` / `npm run start`

## Coding Style & Naming Conventions
- 采用函数式组件 + hooks；状态尽量就近放在页面/视图组件内（如 `views/TradingView.tsx`）。
- 所有数据结构在 `types.ts` 复用/扩展；组件文件 PascalCase，变量/函数 camelCase。
- Keep 2-space indentation, existing semicolon style, and reuse the current utility class patterns for consistent visuals.

## Testing Guidelines
- 当前无自动化测试；新增复杂逻辑时可按需添加 Vitest/RTL（`*.test.tsx`）或保证手动验证。
- 最低手测：页面可启动，代币切换/价格输入正常，链下挂单 JSON 可生成并可复制，无控制台报错。

## Commit & Pull Request Guidelines
- 沿用 Conventional Commits（如 `feat:`、`fix:`、`chore:`），用祈使句说明修改。
- PR 需包含变更摘要、截图/录屏（UI 变动）、复现或验证步骤，标注新增的环境变量或配置。

## Security & Configuration Notes
- 环境变量采用 moss-core 同名 `NEXT_PUBLIC_*`；敏感信息（如私钥）禁止提交。链下签名/链上交互需处理异常并避免日志暴露敏感数据。

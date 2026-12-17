# DESIGN_SYSTEM.md — Elnope Flow

> **Rule for AI agents:** Keep the UGREEN Control-inspired dark-purple/magenta desktop identity (`#1C1923`, `#211E29`, `#191620`, `#B9A4E4 → #EA98BD`). **Do NOT** change the default theme, redesign the layout, or alter visual style when tasked with a focused bugfix or feature.

## 1. Token Architecture & Source Locations
- **CSS Variables:** [`src/features/theme/tokens.css`](src/features/theme/tokens.css) (`:root`, `[data-theme]`, `[data-accent]`, `[data-reduce-motion='true']`).
- **Tailwind Mapping:** [`tailwind.config.ts`](tailwind.config.ts) maps RGB channel tokens (`--ef-*-rgb`) to semantic classes (`bg-sidebar`, `bg-main`, `bg-canvas`, `bg-elevated`, `border-border`, `text-content-primary`, `text-content-secondary`, `text-content-muted`, `status-success`, `status-warning`, `status-error`).
- **Node/Status/Icon Config:** [`src/features/theme/themeConfig.ts`](src/features/theme/themeConfig.ts) (`NODE_COLOR_TOKENS`, `NODE_STATUS_META`, `DEFAULT_PRIORITIES`, `CURATED_ICON_NAMES`).
- **No hardcoded hex in components.** Intentional exception: [`exportEngine.ts`](src/features/import-export/exportEngine.ts) embeds hex for standalone SVG/PNG export.

## 2. Color & Gradient Tokens (`ugreen-purple` default)
| Token | Hex | Tailwind Class | Usage |
|---|---|---|---|
| `--ef-sidebar` | `#1C1923` | `bg-sidebar` | Left sidebar, modals |
| `--ef-main` | `#211E29` | `bg-main` | Shell, toolbar, inspector |
| `--ef-canvas` | `#191620` | `bg-canvas` | React Flow canvas, inputs, nested cards |
| `--ef-elevated` | `#312C3E` | `bg-elevated` | Active nav items, elevated buttons |
| `--ef-border` | `#796F88` | `border-border` | Subtle 1px borders (typically `/25`–`/60` alpha) |
| `--ef-accent-purple` | `#B9A4E4` | `accent-purple` | Selected navigation background at low opacity |
| `--ef-accent-pink` | `#EA98BD` | `accent-pink` | Primary action, focus rings, active accents |
| `--ef-text-primary` | `#F4F2F7` | `text-content-primary` | Primary headings & labels (>12:1 contrast) |
| `--ef-text-secondary` | `#D4CFDD` | `text-content-secondary` | Subtitles, descriptions (>7:1 contrast) |
| `--ef-text-muted` | `#AAA2BA` | `text-content-muted` | Metadata, placeholders |
| `--ef-success` | `#76CCAB` | `status-success` | Completed nodes/tasks, satisfied prerequisites |
| `--ef-warning` | `#DFB97E` | `status-warning` | Blocked nodes, unmet prerequisite warning |
| `--ef-error` | `#F3889A` | `status-error` | Validation errors, destructive actions |

- Use `.ef-primary` for the main action. On the default theme `.ef-gradient-primary` is also flat. Keep secondary actions visually quiet with `.ef-tool` and a visible keyboard focus outline.
- **Secondary Themes:** `dark-neutral`, `light-plum`. **Accent Presets:** `magenta-pink`, `violet-cyan`, `rose-amber`, `emerald-teal`.

## 3. Node, Edge & Priority Tokens
- **Node Palette (9 colors):** `--ef-node-{blue|purple|orange|yellow|red|green|pink|teal|indigo}-border` and `-tint` on `--ef-node-surface` (`#2D2938`).
- **Priority Tiers:** `--ef-tier-s` (`#F36D85`), `--ef-tier-a` (`#F2B85A`), `--ef-tier-b` (`#5EA2F8`), `--ef-tier-c` (`#A58BAE`).
- **Node Progress Rule:** Node bar = actual completion (`completed / total`). Tier chips (`S 2/4 · A 0/10`) are composition/breakdown only — never conflate them.
- Show status with an icon and text. Use a single pink border for selection and a quieter border on neighbors. Match progress to the completion state. Under 80% zoom, move the priority breakdown and deadline to the inspector. Under 53%, simplify the heading and progress to keep titles legible.
- **Edge Styles** use 2px orthogonal strokes with 10px bends, 22px hit areas and matched arrowheads. Pending soft edges use `--ef-edge-pending` (#92889F), pending hard edges use warning, met edges use success. Hover or selection temporarily uses pink at 3px. Selecting a node thickens related lines, lightens neighboring borders and dims unrelated lines. Straight and Bézier preferences apply to clear spans.

## 4. Layout, Typography, Radius & Motion
- **Shell:** Collapsible Sidebar (`242px` / `62px` collapsed), Top Toolbar (`64px`), Infinite Canvas, drag-resizable Right Inspector (`340px–660px`, default `430px`, capped near half the available width). Optimized for Surface Laptop 4 (`13.5"`, 3:2) and larger desktop viewports.
- **Typography:** `Segoe UI Variable Text`, `Segoe UI`, `Inter`, `sans-serif`; mono `Cascadia Code`, `Consolas`. Base `14px` scaled by `uiScale` (`90–115%`) and `compactMode` (`0.93x`).
- **Border Radius:** `rounded-control` (`8px`), `rounded-card` (`12px`), `.ef-card` (`10px`), `rounded-panel` (`16px`).
- **Animation & Accessibility:** Fast transitions `120ms–160ms`; `[data-reduce-motion='true']` disables animations; Lucide icons only (`DynamicIcon.tsx`, no emoji UI icons); icon buttons require `aria-label`/`title`; progress bars use `role="progressbar"`.

## 5. Desktop interaction
- Put quick search in the sidebar, node search and layout in the header, zoom and fit at the lower left. Primary toolbar controls have a 36px minimum height. Dock controls have a 32px minimum height.
- Keep task actions above the list. Node metadata and deletion live behind the options button. The node icon opens the appearance picker.
- Closing the inspector clears the active node. Selecting another node resets task filters. Keep multi-selection independent from the inspector.

## 6. Reading and navigation in 1.3
- Group related commands and place occasional commands in the options menu. Use neutral purple surfaces and separators between major sections. Keep the accent for selected states and primary actions. Apply 14px body text at default scale with smaller secondary text.
- The roadmap outline shows node titles and state at normal UI scale, regardless of canvas zoom. At window widths up to 1100px, opening the inspector temporarily collapses navigation. The user can expand it while working.
- The pending task shortcut and search are temporary views. Only the explicit default visibility checkbox changes the project's preference.
- Design references include [Windows command bars](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/command-bar), [Windows typography](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography) and [Fluent color roles](https://fluent2.microsoft.design/color).

## Project navigation (1.4.0)
Show session tabs below the toolbar when multiple plans are open. Stars pin plans first. The Projects view contains folder selection, filtering, trash and restoration. A persistent save alert offers retry.

## Markdown sync
Use the current project name in the dialog, an optional prompt section and grouped checkboxes for additions, edits and removals. Keep validation errors beside the apply action.

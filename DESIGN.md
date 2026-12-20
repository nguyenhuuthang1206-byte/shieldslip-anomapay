# DESIGN.md — ShieldSlip (AnomaPay Shielded Payroll & Claim Desk on BNB Chain)

## 1. Visual Direction & Context
- **Context:** Standalone Web3 privacy workbench for remote teams, DAOs, and freelancers on BNB Smart Chain (chainId 56), built on `@anomaorg/anoma-app-sdk@2.0.1` (Rust-WASM Anoma Resource Machine).
- **Aesthetic:** Warm neutral Swiss fintech desk (`gu-hoacaido` Context B). Calm paper-and-ink clarity instead of dark-neon crypto clichés. Discipline over decoration.
- **Reference structure:** Information hierarchy inspired by `boardui.com` (dense metric strips, clear primary/secondary action rails) and `one.design` (editorial typography, hairline dividers, max 2 surface layers). All colors and typography strictly locked to the tokens below.

## 2. Locked Design Tokens (`:root`)

### Light Mode (Default)
- `--bg-canvas`: `#F3F0EA` (90–95% of viewport)
- `--bg-surface`: `#ECE9E2` (elevated cards, input trays — max 2 layers)
- `--bg-paper`: `#FAF8F4` (table rows, active inputs, crisp contrast)
- `--ink-primary`: `#1F1E1D` (contrast >= 13:1 on `#F3F0EA`)
- `--ink-secondary`: `#6B665E` (contrast >= 5.2:1 on `#F3F0EA`)
- `--line-hair`: `#D8D4CC` (1px borders, table rules)
- `--accent`: `#B5562F` (terracotta, < 3% screen area — primary CTA, active tab indicator)
- `--accent-hover`: `#9B4624`
- `--accent-ink`: `#FAF8F4`
- `--status-ok`: `#2A7349` (verified / valid / shielded)
- `--status-warn`: `#8F5E12` (pending / attention)
- `--status-err`: `#C62828` (invalid / error — always paired with text + icon)

### Dark Mode (`[data-theme="dark"]` toggle)
- `--bg-canvas`: `#1F1E1D`
- `--bg-surface`: `#2A2826`
- `--bg-paper`: `#242220`
- `--ink-primary`: `#ECE9E2`
- `--ink-secondary`: `#A9A59C`
- `--line-hair`: `#3A3733`
- `--accent`: `#D98A6C` (dark-mode terracotta, paired with `--accent-ink: #1F1E1D`)

## 3. Typography & Rhythm
- **Display & UI:** `'Be Vietnam Pro', system-ui, -apple-system, sans-serif` (weights 400, 600 only)
- **Cryptographic data, hex, PayAddresses, numbers:** `'JetBrains Mono', ui-monospace, monospace` (tabular-nums, right-aligned for currency/amounts)
- **Type Scale:** `12px / 14px / 16px / 20px / 25px / 31px / 39px`
- **Spacing Rhythm:** `4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 px`
- **Border Radius:** `6px` (buttons, inputs, badges), `10px` (cards, panels)
- **Touch / Click Targets:** `>= 48px` height on mobile touch controls, `>= 32px` on desktop buttons

## 4. Layout & Information Architecture
1. **Top Navigation Bar (single compact row, 60px):**
   - Left: ShieldSlip logo mark + wordmark + live BSC Mainnet badge (`BSC #56 · Verified`)
   - Center: 4 primary workbench tabs (`1. Pay Address & Keyring`, `2. Shielded Payroll`, `3. Claim Links`, `4. Live BSC & Privacy Diff`)
   - Right: Light/Dark toggle + Quick Demo Preset button
2. **Hero Metric Strip (Conclusion First -> Evidence -> Action):**
   - One sharp 1-sentence value statement + 4 tabular live KPI cells:
     - `SDK Runtime` (`Rust-WASM v2.0.1`)
     - `BSC Chain & Block` (live from BNB Smart Chain RPC)
     - `AnomaPay Forwarder` (verified `eth_getCode` byte length)
     - `Payroll Privacy` (`0 plaintext amounts on-chain`)
3. **Active Workbench Canvas (12-column responsive grid):**
   - Desktop (`1440px`): 7-column primary workspace + 5-column live cryptographic inspector / receipt rail.
   - Mobile (`390px`): Single-column stacked flow, horizontal scroll-safe monospace blocks (`word-break: break-all`), zero horizontal overflow.

## 5. Anti-AI-Slop & Audit Gate (`P0 -> P3`)
- **Zero banned patterns:** No purple/cyan gradients, no glassmorphism blur, no floating drop shadows, no 3 identical grey feature cards, no emoji bullets, no hype copy ("revolutionize", "seamless", "unlock").
- **P0 Gate:** Zero layout breakage at `1440x900` and `390x844`, zero horizontal scroll, zero console/runtime errors, WCAG >= 4.5:1 contrast everywhere, all interactive controls clickable.
- **P1 Gate:** Exact token compliance, all touch targets >= 48px on mobile, every status color paired with explicit text badge.
- **P2 Gate:** Strict 12-col grid alignment, max 2 nested border layers, spacing strictly on `4/8/12/16/24/32/48` scale.
- **P3 Gate:** Crisp engineer micro-copy, consistent decimal precision (`2` decimals USD, `6`/`18` decimals token units), uniform `6px`/`10px` radii.

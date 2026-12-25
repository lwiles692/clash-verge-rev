---
name: clash-verge-skin
description: Clash Verge Rev skins. Use when registering a built-in preset, implementing a shell or page from a design, wiring live Mihomo or Tauri data, fixing skin layout or behavior, or reviewing skin changes.
---

# Clash Verge Skin

A skin is two halves that must match:

- **Rust** owns `SkinPackage` in `src-tauri/src/core/skin.rs`: 15 palette colors per mode (`light`, `dark`), `layout` tokens (`card_radius`, `sidebar_width`, `font_family`, `preset`), `custom_css`, and validation. `src/features/skin/theme-resolver.ts` computes the CSS variables (`--primary-main`, `--cv-*`, …) and the `uiPreset`; `src/pages/_layout/hooks/use-custom-theme.ts` writes them onto `document.documentElement` and builds the MUI theme.
- **Frontend** owns the preset's UI: `src/skins/<id>/` exports a lazy bundle of `Shell` + 8 pages. `src/pages/_layout.tsx` renders `ClassicLayout` for `uiPreset === 'classic'`, otherwise `SkinRoot` → `skinShells[preset]`; each route in `src/pages/*.tsx` renders `<SkinPage page="…" preset={preset} />` when `uiPreset !== 'classic'`.

**Custom package ID is not the preset.** `activeSkin.id` identifies the package — apply, preview, active badge, edit, export, duplicate all key on `skin.id`. `uiPreset` selects the shell and pages. A duplicated or imported package carries its own id and still renders its `layout.preset` shell.

Design prototypes are optional local reference material (`design/` is untracked in git): `design/clash-home-spec/` (Warm Paper), `design/surge-style-redesign/` (Cool Slate). Read a working implementation before writing a third skin: `src/skins/warm-paper/`, `src/skins/cool-slate/`, and the shared tested layer in `src/skins/shared/`.

## Task routing

| Task | Start at |
| --- | --- |
| Add a new built-in preset | Step 1 → Step 2 → Step 3 → Step 4 |
| Change an existing skin page or behavior | Step 3 plus the matching [`PITFALLS.md`](PITFALLS.md) section |
| CSS, MUI embedding, or narrow-window regression | [`PITFALLS.md#css-layout-and-modals`](PITFALLS.md#css-layout-and-modals) |
| Review skin changes | All of [`PITFALLS.md`](PITFALLS.md), then the Step 4 checks |

## Step 1 — Register the Skin Preset

Wire every translation consumer before touching locale files: `pnpm i18n:format` runs `scripts/i18n/cleanup.mjs --align --apply`, which deletes keys it cannot find a consumer for.

1. `src-tauri/src/core/skin.rs` — add a `SkinUiPreset` variant (kebab-case), a `<name>_skin() -> SkinPackage` builder, append it to `builtin_skins()`, and extend `BUILTIN_SKIN_IDS`. The builder fills 15 palette colors per mode, `layout: { card_radius, font_family: None, sidebar_width, preset: Some(...) }`, and `custom_css: None` (a `SkinPackage` field, not a layout field). Write `light.background_color` and `dark.background_color` as 6-digit `#RRGGBB`: `resolve_skin_backgrounds_in` only feeds the native window startup background when `parse_hex_rgb` succeeds and silently falls back to the Classic colors otherwise. Update the builtin order/preset assertions, the `resolve_skin_backgrounds_in` cases, and every skin-ID list/count assertion in the module tests (`builtin_skins_are_ordered_and_valid`, `list_skips_corrupt…`, save/delete, import/export round-trip) — prefer `BUILTIN_SKIN_IDS.len()` over `take(3)`/`skip(3)`.
2. `src/features/skin/theme-resolver.ts` — add the preset to `SKIN_UI_PRESETS` and `PRESET_LABEL_KEYS`, and add the explicit id fallback in `resolveSkinUiPreset` (layout preset → `skin.id` → `'classic'`). Cover the new fallback in `src/features/skin/theme-resolver.test.ts`.
3. `src/components/skin/skin-preview-card.tsx` — add both the visual preview branch (keyed on preset) and the built-in `name`/`description` translation lookup branch (keyed on id); missing either shows the wrong preview or the untranslated English name.
4. `src/components/skin/skin-editor-dialog.tsx` — verify the layout-preset select renders the new label and accepts it (`SKIN_UI_PRESETS`, `PRESET_LABEL_KEYS`, `isSkinUiPreset`).
5. `src/components/setting/settings-catalog.ts` — add the new preset under the `skin` group with a translated name key, search aliases, and a `fallback` to the skin title, so Settings search finds it.
6. `src/locales/*/settings.json` — add `settings.components.verge.skin.builtinSkins.<camelName>.name` and `.description` in every locale under `src/locales/`, then run `pnpm i18n:format && pnpm i18n:types`.
7. `node scripts/contract/generate.mjs` (or `cargo make contract-generate`) — regenerates `src/services/bindings.ts` with the new `SkinUiPreset` member. Inspect the generated diff and keep it; never hand-edit bindings, and commit only with explicit authorization.
8. `src/skins/registry.ts` — add the preset to `loadBundle`, `skinShells`, and all 8 keys of `skinPages`. `SkinPresetKey` derives from `SkinUiPreset`, so it follows from step 7.

Two contract rules:

- **Keep `schema_version: 1`.** `SkinLayoutTokens.preset` is `#[serde(default)] Option<SkinUiPreset>`, so JSON saved before presets existed still parses and resolves to Classic. Add new fields as optional with `#[serde(default)]`; a version bump rejects every existing user file.
- **Duplicated drafts inherit the layout.** `createDuplicateSkinDraft` copies `source.layout` and fills `preset: source.layout.preset ?? resolveSkinUiPreset(source)`. A copy of a non-Classic skin keeps rendering that shell; the editor can change the preset afterwards.

**Done when** the skin module tests and `theme-resolver.test.ts` pass, `cargo make contract-check` is clean, the new preset's labels resolve through `PRESET_LABEL_KEYS`, the preview card and `settings-catalog`, and `registry.ts` points the preset at a bundle. Runtime apply/duplicate/edit/export is checked in Step 4 — built-in skins are read-only in the UI, so duplicate before editing.

## Step 2 — Build the Scoped Shell & Theme Layer

Create `src/skins/<id>/` and register it in the shared styles:

- `index.tsx` imports `./styles.css` and re-exports exactly `Shell, Home, Proxies, Profiles, Connections, Rules, Logs, Unlock, Settings` as named exports. One component per page file, with helpers in their own modules (ESLint's `react-refresh/only-export-components` runs with `allowConstantExport: true`, so a constants export is allowed, a second component or function export is not).
- Scope every selector under `.<p>-root` (`wp-root`, `cs-root`); inner classes may stay unprefixed (Warm Paper writes `.wp-root .content`). Anything outside that root leaks into other skins and Classic.
- Register the new root in the shared CSS: `src/skins/shared/native-modal.css` (every `:is(.wp-root, .cs-root)` selector and the dark rule `:is(.wp-dark, .cs-dark, [data-theme-mode="dark"] .cs-root)`) and `src/skins/shared/embedded-settings.css` (`:is(.cs-root .cs-embedded-settings, .wp-root .details-block)`). Those files style shared dialogs, menus and embedded Classic settings, and they expect the skin to define `--dialog-surface`, `--dialog-field`, `--dialog-hover`, `--dialog-radius`, `--dialog-danger`, `--dialog-shadow`, `--accent`, `--accent-ring`, `--border-hairline`, `--border-strong`, `--text-primary`, `--text-secondary`.

Theme layer:

- Read colors, radii and widths from the resolver's variables with literal fallbacks: `--primary-main`, `--cv-bg`, `--cv-surface`, `--cv-sidebar-bg`, `--cv-divider`, `--cv-border-strong`, `--cv-card-border`, `--cv-card-radius`, `--cv-sidebar-width`, `--cv-text-primary`, `--cv-text-secondary`. A hard-coded palette hex breaks custom skins and the Skin Editor.
- Dark mode follows `isDark` from `SkinShellProps`: define tokens once, then override under `.cs-root.cs-dark` / `.wp-root.wp-dark` and `[data-theme-mode="dark"] .cs-root`. Put `color-scheme: dark` in its own rule on the native control (Cool Slate does this for `.cs-rule-filters select`) separate from `::backdrop` background rules; without it system selects and dialog backdrops render light in dark mode.
- Keep the global `box-sizing` reset at zero specificity with `:where()` and `::before`/`::after` outside the `:where()` list, so MUI's `.MuiInputBase-input { box-sizing: content-box }` still wins after the lazy chunk loads. Copy the snippet from [`PITFALLS.md`](PITFALLS.md#css-layout-and-modals).

Window chrome:

- `SkinShellProps` gives `isDark, navCollapsed, decorated, customTitlebar, children`. Render `customTitlebar` when `decorated === false`; otherwise the OS titlebar exists (`DEFAULT_DECORATIONS = !linux` in `src-tauri/src/utils/resolve/window.rs`) and macOS draws standard traffic lights, so reserve top space for the native bar and draw no fake controls or left inset.
- Put `data-tauri-drag-region="true"` on non-interactive header/strip areas and `data-tauri-drag-region="false"` on button clusters so dragging works without swallowing clicks.
- Build nav entries — and any App shortcuts — from `navigationItems` in `src/pages/_navigation-meta.ts` (`profiles.path` is `/profile`, not `/profiles`), with `end` on `/`. This tree implements `Cmd/Ctrl+1..7` and `Cmd/Ctrl+,` plus a `navCollapsed` rail in Warm Paper only; implement them when the design shows them.
- The Shell mounts on every route: subscribe only to what it renders — `useProxiesData(false)` when it only reads a cached `proxyView`, `useConnectionSummaryData({ enabled: pageVisible })`, and `useVisibility()` gating every background read. Compose from `src/skins/shared/` (`useSkinTelemetry`, `useSkinProxies`, `useSkinGroupDelays`, `useSkinUnlock`, `format`, `current-node`) rather than re-wiring hooks.

**Done when** `pnpm lint`, `pnpm typecheck` and `pnpm knip:check` pass for the new folder; the bundle's named exports load; all 8 nav entries resolve through `navigationItems`; every selector is root-scoped and both shared CSS files include the new root; both modes render the skin's own palette with no unstyled MUI text; at `860×600` the nav never clips and the drag region moves the window.

## Step 3 — Wire All 8 Pages to Authoritative Data

| Page | Authoritative source | Required wiring |
| --- | --- | --- |
| `home` | `useSkinTelemetry({ includeTrafficHistory: true, includeMemory: true, includeConnections: true, includeUptime: true })`, `useProxiesData`, `useRulesData`, `resolveSkinEntryNode (src/skins/shared/current-node.ts)` | live throughput chart, current node, memory, uptime |
| `proxies` | `useSkinProxies()` → `groups`, `proxyView`, `timeout`, `selectNode`, `testNodeDelay(groupName, member)`, `testMembers(groupName, members)`, `testGroupDelay(groupName)`, `isNodeTesting`, `isGroupTesting`, `testing`, `refreshProxy`; `useSkinGroupDelays(groups, includeUngrouped?)`; `selectableGroup` / `isTestableMember` / `skinNodes` (`src/skins/shared/proxy-groups.ts`) | group list, node selection, per-group and batch delay tests, mode switch |
| `profiles` | `useProfiles()`, `useProfileOperations()` (`src/skins/shared/use-profile-operations.ts`), `SkinDocument`, `SkinSequenceEditor`, `SkinProfileForm`, `SkinProfileActions` | import, update, switch, edit merge/script/rules/proxies/groups, delete confirmation, runtime logs |
| `connections` | `useConnectionData({ enabled: pageVisible && !paused })` with `clearClosedConnections`, `SkinConnectionRuleButton` | active/closed tabs, close one/all, sort, filters, inspector |
| `rules` | `useRulesData()` (`rules`, `ruleProviders`), `ProviderButton` / `useProviderUpdates('rule', …)`, `useAppRefreshers` | provider update-all (not `refreshRules`), refresh on `useVisibility()`, filtered virtualized table |
| `logs` | `useLogData({ enabled: pageVisible })`, `useClashLog()` for level/order/enable, `VirtualList` (`@/components/base`) or `useVirtualizer` (`@tanstack/react-virtual`) | search/filter, copy, clear, expand, pause, export |
| `unlock` | `useSkinUnlock()` → `unlockItems`, `isCheckingAll`, `loadingItems`, `checkAllMedia`, `checkSingleMedia` | per-service recheck, check-all progress, persisted results |
| `settings` | `useVerge`, `useClash`, `useClashInfo`, `useSystemState`, `useSystemProxyState`, `useDisplayedMixedPort`, `saveProxyPorts`, `SkinCenterDialog`, `useSettingsSearch` / `SettingsSearchContext` | every toggle save path, port save, log level, Skin Center entry |

- **`useSkinTelemetry()` opt-ins.** `includeTrafficHistory`, `includeMemory`, `includeConnections` and `includeUptime` all default to `false`; Home must pass them explicitly. The hook returns `activeProfile` (and `profiles`) from the same `useProfiles()` query — call `useProfiles()` directly when you only need the list or `mutateProfiles`.
- **One reachable `SkinCenterDialog`.** Mount exactly one in the Settings page (`<SkinCenterDialog ref={skinRef} />`, opened through `useSettingDialog(ref, 'skin-center', open, …)` inside the dialog), reachable from the initial Settings view and from Settings search. `src/components/setting/setting-verge-basic.tsx` mounts its own `SkinCenterDialog` unless given `additionalOnly`, so embed it as `<SettingVergeBasic additionalOnly …>` to avoid a duplicate.
- Reuse `src/skins/shared/` for anything both skins need: `native-modal.tsx`, `skin-menu.tsx`, `format.ts`, `labels.ts`, `connection-summary.ts`, `current-node.ts`, `use-profile-operations.ts`, `use-skin-proxies.ts`, `use-skin-telemetry.ts`, `use-skin-unlock.ts`, `skin-connection-rule.tsx`, `skin-document.tsx`, `skin-sequence-editor.tsx`, `skin-profile-actions.tsx`, `skin-profile-form.tsx`, `embedded-settings.css`, `native-modal.css`.
- Route every mutation through `mutate(…, { id, errorNotice })` from `@/services/mutate` or the listed command instead of raw `invoke`.

**Read [`PITFALLS.md`](PITFALLS.md) before writing or reviewing page logic** — every page above has a matching section (`#telemetry-and-charts`, `#proxies`, `#profiles`, `#connections`, `#rules-and-logs`, `#unlock`, `#settings`). Reach for it when implementing a page, reviewing a skin diff, or debugging an overflow, a wrong number, a stuck control, or state that survives a profile switch.

**Done when** every page you touched renders live Mihomo/Tauri data in both modes, empty and error states render, each action persists through its owner service, and the Settings tree has exactly one reachable `SkinCenterDialog` from the initial view and from search.

## Step 4 — Responsive Layout & Verification Gate

`src-tauri/src/utils/resolve/window.rs` owns the window bounds: `MINIMAL_WIDTH = 860`, `MINIMAL_HEIGHT = 600`, opening at `1080×740`. Design for the minimum and check `860×600`, `940×700`, `1280×900` in light and dark mode. At 860 the widest bars (settings search, toolbars) must shrink or wrap instead of pushing their actions off-screen.

Run the checks matching your change from the repo root:

```bash
cargo make contract-check          # IPC bindings up to date
cargo make rust-validate           # Rust plan for the host: fmt, check, clippy, tests
pnpm typecheck
pnpm lint
pnpm format:check                  # includes biome format over the repo
pnpm test
pnpm knip:check
pnpm arch:check
pnpm i18n:check
pnpm web:build
```

`pnpm i18n:check` exits 0 even when it finds unused or missing keys. Read the `[frontend] Totals → unused: …, missing: …` line in its output: `unused` must be 0 so nothing new gets deleted by the next `i18n:format`, and `missing` must not grow (the live tree already reports a pre-existing `[backend] missingSource: 1`; compare against that baseline rather than expecting a zero line).

A web build proves nothing about window chrome, WebView MUI embedding or drag regions. On macOS:

- Fast local preview: `pnpm run prebuild` once (downloads the Mihomo core and service binaries), then `pnpm build:fast` (`tauri build -- --profile fast-release`) → `target/fast-release/bundle/macos/Clash Verge.app` (workspace target dir is the repo root). With `signingIdentity: null`, macOS linker-signs the bundle; `codesign --verify` is not expected to pass.
- Explicit ad-hoc signing: `pnpm build:macos:debug` (`src-tauri/tauri.macos.debug.conf.json`, `signingIdentity: "-"`), or `NODE_OPTIONS='--max-old-space-size=4096' pnpm tauri build --bundles app --config src-tauri/tauri.macos.debug.conf.json -- --profile fast-release`.

**Done when** the scoped commands above pass with a clean `i18n:check` totals line; the built-in preset and a customized duplicate both render correctly (legacy `theme_setting` overrides layer on top of the package); visual comparison against the design reference at `860×600`, `940×700` and `1280×900` in light and dark mode shows no clipped text, no double scrollbars and no unstyled MUI content; in the `.app`: apply the skin, duplicate it, edit and export it, switch skins, then confirm titlebar, dragging, dialogs and sidebar collapse. Report any native or runtime checks you could not run.

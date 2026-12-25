# Clash Verge Skin Pitfalls

Defects proven on Warm Paper (`src/skins/warm-paper/`) and Cool Slate (`src/skins/cool-slate/`), grouped by domain. Each entry names the symptom so you can recognise it, then the fix that holds.

## CSS, layout and modals

**Embedded MUI TextField collapses to ~23px.**
A global reset whose specificity beat MUI's `.MuiInputBase-input { box-sizing: content-box }` (MUI injects its styles after the lazy skin chunk loads). Keep the reset at zero specificity and keep pseudo-elements outside the `:where()` list so they still match:

```css
:where(.cs-root, .cs-root *),
:where(.cs-root, .cs-root *)::before,
:where(.cs-root, .cs-root *)::after {
  box-sizing: border-box;
}
```

`:where()` contributes zero specificity, so MUI's rule wins regardless of load order. Never set `box-sizing` on a `.Mui*` class from a skin.

**Shared dialogs, menus and embedded settings render unstyled in a new skin.**
`src/skins/shared/native-modal.css` and `src/skins/shared/embedded-settings.css` list the known roots explicitly: `:is(.wp-root, .cs-root)` and its dark rule `:is(.wp-dark, .cs-dark, [data-theme-mode="dark"] .cs-root)`; embedded Classic forms match `:is(.cs-root .cs-embedded-settings, .wp-root .details-block)`. Add the new root class to both files (and to the dark selector) and define the variables they read: `--dialog-surface`, `--dialog-field`, `--dialog-hover`, `--dialog-radius`, `--dialog-danger`, `--dialog-shadow`, `--accent`, `--accent-ring`, `--border-hairline`, `--border-strong`, `--text-primary`, `--text-secondary`.

**Page scrolls instead of the table.**
`.cs-panel { flex-shrink: 0 }` is right for cards but collapses a fill panel to its content height. The fill variant is `display: flex; flex-direction: column; flex: 1 1 auto; min-height: 240px` (`.cs-panel--fill`), and its scroll child needs `min-height: 0`. Otherwise the workspace scrolls and the virtualized list never gets a scrollport.

**Toolbar controls overflow at 860px.**
Grid tracks `minmax(0, …)` and flex children still cannot shrink while `min-width: auto`. Put `min-width: 0; max-width: 100%` on the input/select inside the track — Cool Slate `.cs-rule-filters` uses `grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 1.2fr)` plus `min-width: 0` on `.cs-set-select`. For an unbounded filter set (70+ rule types), lay the controls out on one line in a horizontal strip (`max-inline-size: 100%; overflow-x: auto`, no wrap) instead of wrapping into a block that pushes the table off-screen — Warm Paper's `.settings-tablist` does this under its narrow breakpoint.

**`text-overflow: ellipsis` does nothing inside a flex row.**
`ellipsis` applies to block containers, not flex items that size to content. Add `min-width: 0` on the flex item and wrap the text in an inner non-flex `<span>` carrying `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` — Cool Slate's `.cs-kv-text` inside `.cs-kv-val`, and the inner label of `.cs-node-inline`.

**Closed `<dialog>` renders / two modals stack.**
Drive modals through native `<dialog>` + `showModal()` (`src/skins/shared/native-modal.tsx`) and style only `.cs-modal[open] { display: flex; flex-direction: column }`. An unconditional `display: block/flex` on `.cs-modal` puts every closed dialog in the document flow. Render dialog children inside `open ? … : null` so hidden controls stay untabbable.

**Icons render at inconsistent optical size.**
Use one icon set per skin on `viewBox="0 0 24 24"` with `fill="none" stroke="currentColor"`. If CSS styles an icon by class, the component must forward `className` (Warm Paper `Icon`); if it sizes by prop (`CsIcon` with `size`/`strokeWidth`), target `svg` from the parent selector instead. Mixing 16/20/24 viewBoxes breaks size and stroke weight.

**Focus rings and shadows vanish globally.**
`src/pages/_layout/hooks/use-custom-theme.ts` emits the legacy `* { outline: none !important; box-shadow: none !important; }` only when `uiPreset === 'classic'`. Keep that branch as-is: emitting it for a skin kills focus rings and card shadows, and raising skin specificity to beat `!important` fights the whole app. Style focus inside the skin's scoped CSS (`:focus-visible` ring from a token) instead.

## Telemetry and charts

**Uptime is 1000× too large.**
`get_app_uptime` (`crates/tauri-plugin-clash-verge-sysinfo/src/commands.rs`) returns **milliseconds**, and `useAppUptime()` returns milliseconds including the elapsed-since-sample delta, so `useSkinTelemetry().uptimeMs` is ms. `formatUptime(uptimeMs)` in `src/skins/shared/format.ts` already divides by 1000; a page that formats it by hand must do the same (Warm Paper `formatUptimeText`).

**Traffic totals printed with a `/s` suffix.**
Session byte counters are bytes: use `formatBytes`. Only rates use `formatSpeed` (`formatBytes` + `/s`). Mixing them turns a multi-GB total into a fake speed.

**`formatBytes` indexes outside `BYTE_UNITS` on fractional values below 1.**
`Math.floor(Math.log(bytes) / Math.log(1024))` goes negative below 1, producing `undefined` units (`NaN undefined`) without the clamp. Clamp the exponent: `Math.max(0, Math.min(…, BYTE_UNITS.length - 1))`, as in `src/skins/shared/format.ts`; `src/skins/shared/format.test.ts` guards it (`formatBytes(0.5) === '1 B'`).

**Chart points bunch at the left edge / the area fill slants.**
Warm Paper's `ThroughputChart` plots x from each point's `timestamp` against the selected window (`windowEnd - rangeMs`), not by array index — history arrives irregularly — and closes each area path at the first point's x (`points[0].x`): `… L lastX BOTTOM L firstX BOTTOM Z`. Closing at 0 extends the fill left of the first sample.

## Proxies

**Groups or nodes vanish in `direct` mode, or unresolved entries crash.**
`projectSkinProxyGroups(proxyView, mode)` returns `[]` for `direct` and for a missing mode. Members resolve to `kind: 'node' | 'group' | 'unresolved'`: `isInteractableMember` only excludes `'unresolved'`, so it still admits groups — narrow `member.kind === 'node'` before reading `member.node` (Cool Slate's `nodeRoutes`, Warm Paper's row builder). `resolveSkinEntryNode` handles the `direct`, `global` and rule cases for the Home card.

**Delay sort uses stale numbers.**
`history` on the proxy view is not refreshed with live test results. Read delays through `useSkinGroupDelays(groups, includeUngrouped?)` (`src/skins/shared/use-skin-proxies.ts`, wrapping `useGroupsDelays`): `delaysByGroup.get(groupName)?.of(member)`. Order with `compareByDelay(a, b, timeout)` from `@/utils/delay` so unmeasured and timeout members sort last consistently.

**Selectable is not the same as testable.**
Selection needs `selectableGroup(group.type)` (`Selector`, `URLTest`, `Fallback`) and an interactable member. `isTestableMember` in `src/skins/shared/proxy-groups.ts` admits interactable node and group members but excludes `PRESET_PROXY_NAMES` (`DIRECT`, `REJECT`, `REJECT-DROP`, `PASS`, `COMPATIBLE`), idle chains (`isIdleChain`, which only matches node members — `member.kind === 'node' && member.node.type === 'Chain'`; group members are never idle chains) and unresolved members. `useSkinProxies().testGroupDelay(groupName)` filters the group's members through `isTestableMember` before `delayManager.checkListDelay`; `testNodeDelay(groupName, member)` and `testMembers(groupName, members)` forward whatever they are handed, so anything calling them directly needs its own `isTestableMember` gate — Cool Slate's `testAll` inherits the filter because its node list comes from `skinNodes`. Offering selection on `LoadBalance`/`Relay` silently no-ops.

**Per-profile test state leaks across profiles.**
In-flight `isNodeTesting` / `isGroupTesting` keys live inside `useSkinProxies`. Key the component that *owns* the hook on the active profile: Cool Slate renders `<ProxiesView key={current?.uid ?? 'none'} />` and `ProxiesView` is the component calling `useSkinProxies()`, so the state resets on switch. Keying a child that does not own the hook (Warm Paper's `ProxyChainButton key={currentProfile?.uid ?? 'none'}`) resets only that child's local state and leaves the test spinners behind.

**Chain editor stays open after leaving chain mode or changing profile/mode.**
Cool Slate clears the target when chain mode is turned off (`applyChainMode(false)` → `setChainTarget(undefined)`) and derives `editorMode` only while `chainTarget.uid === current?.uid && chainTarget.mode === currentMode`; `openChainGroup` sets the selected group and the target together. Deriving the editor state without the uid/mode guard shows another profile's or mode's chain target.

## Profiles

**Subscription tokens render on screen.**
Mask the URL in every passive surface — cards, summaries, tooltips, logs and notices: `https://${new URL(url).host}/•••` (Warm Paper `maskUrl`, after `isValidUrl` from `@/utils/network`), falling back to the local-file label when it does not parse. Keep the raw URL only where the user is deliberately handing it over: the subscription edit form (`src/skins/shared/skin-profile-form.tsx`) and the explicit share/QR copy dialog (`src/skins/shared/skin-profile-actions.tsx`).

**Unsaved Merge/Script drafts vanish when the parent rerenders.**
`SkinDocument` hands `onClose` to `useEditorDocument`. An inline `() => setEditorSession(null)` is a new function each render, restarting the document effect and reloading from disk. Wrap close and action handlers in `useCallback`.

**Deleting the profile that is mid-switch succeeds.**
Check both `profiles.current` and the pending switch target (`getProfileSwitch()?.profile`) before deleting; a dialog that guards only `current` deletes the profile Mihomo is about to activate. Keep the confirmation dialog and disable its buttons while `deleting`.

**Update All and single update race.**
`useProfileOperations().updateOne` (in `src/skins/shared/use-profile-operations.ts`) de-duplicates per uid through `pendingRef` and exposes `updatingIds`. Route Update All and the row button through `updateOne`; a separate direct `updateProfile` call runs concurrently with the batch and races on `getProfiles`.

**`enhanceProfiles()` treated as success when it failed.**
`enhanceProfiles` returns a boolean inside `mutate`. Accept `result.ok && result.value === true` only, warn otherwise, and revalidate `getRuntimeLogs` afterwards — also from `onFileSaved` after saving a file.

## Connections

**Inspector acts on a phantom row.**
`selected` is a lookup — `rows.find(row => row.id === selectedId)` (Cool Slate) or `selectedId ? (rows.find(…) ?? null) : null` (Warm Paper) — never `rows[0]`. When the selected connection closes or a filter hides it, render the empty inspector; falling back to the first row makes close and copy act on the wrong connection. Warm Paper's `handleCloseOne` clears `selectedId` when the closed id was selected, and switching tabs clears it too.

**Closed tab offers Close / Close All.**
In the closed tab the only list action is `clearClosedConnections()` from `useConnectionData`, and the inspector shows `--` for duration and rates because a closed connection has no live rate and its start time is not "now". Hide close controls and pass `showElapsed = !selectedClosed` (Warm Paper).

**Duration sort compares timestamps.**
Active rows sort by `now - getConnectionStartTime(c)`; closed rows have no running clock, so sort them by their recorded start (Warm Paper). Sorting active rows by raw `start` orders by timestamp, not by how long the connection has lived.

**Inspector squeezes the list at the minimum width.**
Warm Paper sets `container: canvas / inline-size` on `.content` and collapses `.conn-layout` to one column at `@container canvas (max-width: 879px)`, overlaying `.conn-inspector` over the list. Below ~880px of content width the inspector must stack or overlay instead of holding a fixed 284px column.

## Rules and logs

**Rules "Update All" only re-reads.**
Updating rule providers is `useProviderUpdates('rule', () => Object.keys(ruleProviders))` (`updateAllProviders`, `updateProvider`), not `refreshRules()`, which re-fetches the rule list and leaves providers untouched. `ProviderButton` (`src/components/rule/provider-button.tsx`) wraps the same hook. Refresh the page data on `useVisibility()` (both pages do).

**`rule.size` shown as a hit count.**
`Rule.size` is the size of the backing rule-set, not how many connections matched. Cool Slate labels it as a ruleset size ("Rule-set N rules") or `--` when 0; never as hits.

**Virtual rows clip at a fixed height.**
Rows that can grow (expanded log detail, wrapped cells) need measured heights: `useVirtualizer({ measureElement: (el) => el.getBoundingClientRect().height })` with `ref={virtualizer.measureElement}` and `data-index` on each row (Warm Paper rules and logs), or `VirtualList` from `@/components/base/virtual-list`, which measures the same way. A constant `estimateSize` only holds for truly single-line rows.

**Expansion follows the wrong row while the list streams.**
Store the expanded identity as the item itself or a stable id, never the virtual index: rows shift as new logs arrive, so an index-keyed expansion jumps to another message. Warm Paper keeps `expandedLog === item` and re-renders the detail from that record, so expansion follows the entry as the buffer rolls (Cool Slate's log list has no expansion; keep it that way or bind it to the item, not the index).

**Log list stops following new lines.**
`useLogData` caps the rolling buffer at `MAX_LOG_NUM = 1000` (`src/hooks/use-log-data.ts`). In `asc` order, track whether the viewport is near the bottom (`scrollHeight - scrollTop - clientHeight <= 20` on scroll) and scroll to the last row only while it is — Cool Slate's `logs.tsx` does this — but key the effect on the latest entry's identity/timestamp as well as `filtered.length`: once the buffer reaches 1,000 entries the length stops changing and a length-only effect never follows again. Descending order needs neither.

## Unlock

**`Pending` reads as a result.**
`Pending` is the untouched placeholder before a check. Count it separately from `Yes`/`No`/`Blocked`, render it neutral, and keep the "abnormal" filter to warn + error only. `useSkinUnlock` merges stored results by normalized name, preferring any non-Pending status over Pending (`getStatusPriority`), so a reload does not wipe a real result back to Pending.

**Check All and a single recheck overlap.**
Disable Check All while `isCheckingAll || loadingItems.length > 0 || unlockItems.length === 0`, and disable a row's recheck while `loadingItems.includes(item.name) || isCheckingAll`. `useSkinUnlock` serializes Check All with `useLockFn` and tracks per-item loading in `loadingItems` for exactly this; a row without a spinner during Check All looks broken.

**One boolean drives every row's spinner.**
Read `loadingItems.includes(item.name)` per row rather than a shared `checking` flag, so channel results clear each name as it arrives and the aggregate progress (`unlockItems.length - loadingItems.length`) stays honest.

## Settings

**Saving the mixed port resets the other ports.**
`saveProxyPorts` writes the whole port set. Build the payload from current verge values plus the edited mixed port (`readPortSettings(verge, port)` in Warm Paper `settings.tsx`), never a partial object. Guard double-submit with a ref and state (`savingPortRef`), and reconcile stale conflict errors against the current draft: store `{ draft, message }` and show the message only while `portError.draft === mixedPortDraft`, so an old conflict error does not stick to a corrected value.

**Port bounds mismatch.**
Warm Paper validates digits-only and `1024–65535` (`MIXED_PORT_MIN` / `MIXED_PORT_MAX`, `parseMixedPort`) before saving and attaches the error to the exact draft text that failed. The backend accepts `1–65535` (`src-tauri/src/core/listener.rs`), so a port the UI rejects would be valid in the config file; treat the UI bound as a deliberate guard and keep it consistent if you change it. `Number()` alone accepts `1.5` and `''`.

**Local log level desyncs from the core.**
`useClashLog` writes to `localStorage`. Call `setClashLog` only after `patchClash({ 'log-level': … })` resolves; updating first makes a failed patch look saved and survive restarts.

**System proxy / TUN toggles promise what the system cannot do.**
Turning System Proxy on while `runningMode === 'NotRunning'` silently fails: intercept and show an info notice (Cool Slate `onToggleSystemProxy`), or disable the row (`runState.mode === 'NotRunning'` in Warm Paper). TUN must stay toggleable *off* even when `!isTunModeAvailable` — the user may be clearing a stale setting — so guard only the `checked === true` path (Cool Slate `onToggleTun`). Warm Paper achieves the same recovery path by disabling the TUN row only when TUN is both unavailable and off (`disabled: !isTunModeAvailable && !verge?.enable_tun_mode`, with `checked: verge?.enable_tun_mode ?? false`).

**Embedded Classic panels mount heavy MUI trees up front.**
`<details>` panels embedding the existing MUI settings render children only while open: `open ? <div className="details-body">{children}</div> : null` (Warm Paper `CollapsiblePanel`). Otherwise every collapsed panel mounts its queries, dialogs and subscriptions. Keep `src/skins/shared/embedded-settings.css` scoped to `.details-block` / `.cs-embedded-settings`.

**Two Skin Center dialogs, or one unreachable.**
`src/components/setting/setting-verge-basic.tsx` mounts its own `<SkinCenterDialog>` unless it receives `additionalOnly`. A skin Settings page therefore passes `<SettingVergeBasic additionalOnly …>` and mounts exactly one `<SkinCenterDialog ref={skinRef} />`, opened with `useSettingDialog(ref, 'skin-center', open, …)` (registered inside the dialog). It is the only guaranteed way out of a broken skin, so keep it reachable from the initial Settings view and from Settings search.

**Settings search overflows the 860px topbar, or finds nothing.**
Cool Slate wraps the topbar and shrinks the search field: `@media (max-width: 1020px) { .cs-topbar { height: auto; flex-wrap: wrap; padding: 8px 16px } .cs-settings-search { width: 156px } }`. `useSettingsSearch('.cs-workspace', revealSection)` needs three attachments: `ref={search.rootRef}` on the page root (the scroll target), `onKeyDown={search.onRootKeyDown}` for navigation, and `<SettingsSearchContext value={search.registry}>` around the page so embedded dialogs register. Pass `revealSection` to expand the matching section before scrolling, or the result stays hidden inside a collapsed panel.

## Cross-cutting

**A customized duplicate breaks even when the built-in looks right.**
`resolveSkinTheme` lets legacy `theme_setting` color overrides (`primary_color`, `secondary_color`, `primary_text`, `secondary_text`, `info_color`, `error_color`, `warning_color`, `success_color`) layer over the skin's palette, and `resolveSkinUiPreset` falls back by id. Test a duplicated skin with legacy theme settings in both modes, not only the built-in package.

**Package id and layout preset diverge after duplication.**
Shells and pages switch on `uiPreset`; apply, preview, active badge, edit, export and delete key on `skin.id`. A duplicated skin keeps its own id (`warm-paper-custom`) and still renders the Warm Paper shell. Comparing `skin.id === 'warm-paper'` in skin code breaks every duplicate — compare `resolveSkinUiPreset(skin)` for layout decisions and `skin.id` only for package identity.

**Pending work leaks across a profile switch.**
In-flight delay tests, running subscription updates, open editors and a pending profile selection all belong to the profile that started them. Reset them when the active profile changes or guard them with the `uid` that started the work: key the hook owner on `current?.uid` (Cool Slate `ProxiesView`), guard pending targets with `getProfileSwitch()?.profile` before deleting, and never let a late response from the previous profile overwrite the new profile's state.

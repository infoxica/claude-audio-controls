# Claude Audio Controls 1.1.0 candidate

The base revision is `ffe7334`. On 2026-12-28 the maintainer confirmed all ten remaining checks passed for 1.1.0. This covers native PCM and Opus, a single audible player, Chrome and Edge on Windows and macOS, live Edge Android, Tampermonkey and language review. These are maintainer-reported results. No private session data or additional device logs were collected. Downloads and staging were verified separately. The earlier local test notes below describe the candidate before that confirmation.

All 134 extension files match the verified candidate. Packaging now orders paths consistently on Windows and Linux. The only userscript change since acceptance was its description. The executable bytes match the verified candidate. Final SHA-256 values follow.

- ZIP `2bdb92a525812ca992cb681dc62cf28e1a2a3b10660f1aa4ee124a114e6b7277`
- Userscript `514548a684610804d4db2a8d6562f1bd8a6341e75cc78f1c5fd35e40352eee91`

## Source and scope

The comparison covered the ChatGPT development base `919a464`, reply controls through `6bc74d1`, and the local granular-speed branch including its untracked player CSS and speed helpers. [Source fingerprints](parity-source-1.1.0.json) identify the compared implementation and test files. The other checkout was read only. Claude retains its native WebSocket, media formats, brand, settings keys, store identifiers, and single storage permission. Word highlighting, speech for user messages, private samples and unrelated scripts are outside this build.

The starting checkout passed type checking, 57 unit tests and eight browser audio tests. Its acceptance file referred to 0.1.0 while the package was 1.0.0. The old record is preserved [here](acceptance-0.1.0.json). Existing 1.0.0 acceptance edits and the Partner Center helper remain separate from the candidate patch. No previous live result or platform exception was carried forward.

## Evidence by feature

| Area | Implementation and local checks | Remaining verification |
| --- | --- | --- |
| [#3 Claude Code web](https://github.com/infoxica/claude-audio-controls/issues/3) | The route adapter recognizes Code sessions and standard chats. The same player handles both. Native state must be recognizable before takeover. The browser parity suite exercises both builds, native pause and resume, delayed actions, navigation, speed changes and retained replay. | Confirm actual Code action, labels, socket shape, final-turn boundaries and one audible voice in a signed-in session. Unknown actions leave native playback in control. |
| [#4 premature stop at 2×](https://github.com/infoxica/claude-audio-controls/issues/4) | The prior watchdog ended playback when Claude replaced a toolbar. The new implementation keeps an established stream alive, queues Blob and binary frames in order and preserves speed through media loading. Delayed PCM and Opus tests cover 2× and 4×, forced underrun, one end event, full duration and an independently decoded 880 Hz final segment. | The reporter's live failure has not been reproduced. Compare identical long native and enhanced replies at 1× and 2×. Check final words, uninterrupted listening, seek, volume, and independently play exported files. |
| Reply lifecycle | Latest and in-view starts, Previous and Next, automatic reading after the first prompt, skipping tool activity and busy or hidden completions, Stop, cancelled starts, stale frames, failed replacements, replay and fresh audio. Shift-clicking Stop handles cached or unchanged native actions and remounted controls. A live DOM check found distinct data-turn-key values on Claude assistant rows. Both browser fixtures confirmed one-use recovery of the selected reply after reload. | Check slow networks, consented reload recovery and the browser's autoplay policy with a real account. |
| Player and settings | Shared 0.25×–4× slider with 0.05× steps and ten presets. Versioned layout migration, both pill orders, free movement, compact mode, keyboard save and cancel, touch emulation, fixed side panels, idle hiding and pause visibility. The live Claude toolbar measured 24px with a 16px glyph. Extension and userscript fixtures verify the native glyph swap, keyboard focus and hover. Free placement accepts left and right chat sidebar drops, preserves positions on sidebar resize and uses independent light and dark surfaces. Docked and corner placements still avoid both sidebars and artifact panels. The unpacked Chromium test verifies worker startup, fresh-install tour and saved speed propagation from the popup page. | Check real toolbar sizing, upgrade from saved 1.0.0 settings, Android touch and accessibility with actual devices. |
| Dictation | Live Edge on the new chat screen exposed Dictate separately from Voice mode and Send. Simulated transitions cover duplicate commands, missing controls, target loss, pinned recording tab and a preserved draft. | Test real start and finish in supported locales. No microphone or prompt submission was used for this check. |
| Forms and site | Empty and populated local D1 migrations, retry deduplication, draft transfer across language changes, consent withdrawal, Turnstile fixtures and a simulated mail binding. Public credit defaults off and uses only an approved display name. Tests cover rating expiry and partial data. | Verify real form delivery, actual store sources, sending domain, mail binding, addresses and an authorized delivery. No enabled Infoxica sending domain was found in the checked account. The recipient and sender were not configured. |
| Localization | 67 interface catalogs, 55 browser manifest locales and 335 HTML pages with Markdown equivalents. Tests include RTL, compact screens, translated feedback and contact, fallback and language switching. | Human linguistic review remains open. |

## Release rehearsal

[Manual release checklist](RELEASE-1.1.0.md). On Windows, 26 tests passed in installed Chrome and Edge with generated audio. Use `CLAUDE_LONG_PLAYBACK=1` and `bun run test:desktop` for 36 seconds of playback per delayed PCM and Opus case at 2× and 4×. The last segment arrives after 25 seconds. The package upgrade rehearsal (`node scripts/test-upgrade.mjs` with the original 1.0.0 ZIP present) preserved eight sync settings and displayed 1.75× in the new popup. Command-line reload opened a tour. A simulated update event skipped it. Verify the actual store update separately.

## Local verification

Run from the repository root with Bun and the locked dependencies. Build the site before running browser tests. Browser fixtures use local responses and synthetic audio. They never send chat text to Claude.

- `bun run typecheck`, `bun run build`, `bun run typecheck:feedback` and `bun run build:feedback` cover compilation, generated assets and a Wrangler dry run. Staging was deployed with all 335 HTML pages built without an analytics ID. Public GET checks passed for the main site, localized pages, guide, forms and database health. See [deployment evidence](DEPLOYMENT.md).
- `bun run test` covers 90 unit and integration tests. All 60 browser tests passed with `bunx playwright test --workers=3`. `bun run test:site-http` passed all three HTTP and generated-link cases.
- `bun run version:check`, `bun run package` and `bun scripts/audit-distribution.ts` verify versions, scope, third-party notices, archive integrity and byte equality with the unpacked extension. Rebuilding the userscript produced the same SHA-256.
- At the time of the original rehearsal, the release check was blocked. The independent download decode and staging gates in [the candidate record](../config/acceptance.json) are backed by completed checks. Windows and macOS Chrome and Edge, live Edge Android, Tampermonkey, live native formats, audible overlap and language review remain open.

For an authorized rollout, follow [deployment requirements](DEPLOYMENT.md). Apply the two additive migrations before the Worker. Retain the prior compatible Worker and extension artifacts. Keep the additive columns during rollback and issue any corrected store package at a higher version.

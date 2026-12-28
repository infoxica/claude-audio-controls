# Claude Audio Controls 1.1.0 release checklist

The maintainer confirmed the ten live and language checks in the [acceptance record](../config/acceptance.json) on 2026-12-28. A version increase on main can submit both packages. [Local evidence](ACCEPTANCE-1.1.0.md) covers generated streams, packaged downloads, UI fixtures, staging and the unpacked upgrade.

## Live test procedure for repeat runs

Use a separate browser profile. Load the unpacked dist folder, confirm 1.1.0, turn off duplicate copies and refresh Claude. Record the browser version, OS, format, test result and any failing action. Keep conversations, recordings and private identifiers out of the repository.

- [ ] In a regular signed-in chat and a Claude Code web session with Read Aloud, choose an existing response with several paragraphs and at least 90 seconds of speech. Note the final sentence. Compare native playback with the extension at 1× and 2×. Listen past 20 seconds through the final word. Try 4× too. Check for one voice, a single ending and no restart when the action bar changes. See [#3](https://github.com/infoxica/claude-audio-controls/issues/3) and [#4](https://github.com/infoxica/claude-audio-controls/issues/4).
- [ ] Cover both real PCM and Opus streams. Inspect only the audio format in the speech connection if needed. WAV alone does not identify the source. Check native pause and resume, seeking, volume, Previous and Next, and playback after a short network delay. Play the WAV and original WebM when offered in an independent player. Compare the last words.
- [ ] Check Stop retains replay, then Shift-click Stop on an older reply. Cancel a reload and confirm no navigation. After saving any work, allow the reload if prompted. Confirm only the selected reply starts again and no reload loop occurs.
- [ ] Repeat the desktop checks in Chrome and Edge on Windows and macOS. Check toolbar icon sizing, native button appearance, timeline contrast in both themes, floating drag over the sidebar, docked and corner placement, keyboard focus and dictation start/finish with the draft left unsent. Verify a normal update retains preferences without a second welcome tour.
- [ ] On a physical Android phone running Edge, test touch and seek, rotation, virtual keyboard, app switching, media controls and playback completion.
- [ ] Disable the extension. Test the 1.1.0 userscript alone in Tampermonkey with user scripts enabled. Check chat, Code, Stop, replay, layout persistence and downloads. Restore the intended single installation.
- [ ] Obtain linguistic review of the 67 interface catalogs and 55 store locale drafts, including right-to-left text, regional labels, keyboard terms and local support links. Language counts include regional variants. Check desktop and mobile previews.

## Deployment and submission

- [ ] Verify the intended sender domain and recipient. Configure the contact binding and addresses in staging and production. Check an authorized delivery and reply, private default, public credit opt-in and failed-send recovery. Configure the store stats source or verify the intentionally empty state. Keep credentials outside Git.
- [ ] Follow [deployment](DEPLOYMENT.md). Back up production D1, apply pending migrations 0002 and 0003, and verify the production Worker, contact, feedback, privacy, health, localized guide and stats before shipping links. Confirm the website and rollback version.
- [ ] Confirm publisher credentials and GitHub environment protections with an authorized maintainer. Coordinate manual metadata with automated package submission. Review the [store kit](STORE-EDIT-STATUS.md) and public URLs. Check the actual languages offered, save and reopen each dashboard draft.
- [ ] Record only observed passes, rerun `bun run release:check`, and have CI verify the exact candidate. Confirm the approved packages match local versions and checksums. Submit only once through the chosen path. Track review, certification and public availability separately, then confirm the live update and ask reporters to verify before closing issues.

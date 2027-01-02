# Changelog

## Unreleased

- Restored playback after Claude moved Read aloud from a WebSocket to a streaming HTTP response. The socket transport still works.

## 1.1.0 — 2026-12-28

- Added support for Claude Code web sessions with native Read Aloud ([#3](https://github.com/infoxica/claude-audio-controls/issues/3)).
- Kept audio flowing across toolbar replacements and ordered delayed frames before completion. Added long playback checks for [#4](https://github.com/infoxica/claude-audio-controls/issues/4).
- Added reply navigation, opt-in automatic reading, Stop, retained replay, fresh audio and native dictation shortcuts.
- Added adjustable 0.25×–4× speed, free placement, compact controls, idle visibility and updated settings and tour across both builds.
- Updated localized guides, screenshots, optional feedback fields, optional public credit on configured contact forms and support for store statistics.

## 1.0.0 — release candidate (unreleased)

- Added Split · Bottom placement alongside Split · Top for tall composers; composer dock remains the fresh-install default and appears first in layout settings.

- Claude-native playback controls, layouts, downloads, and 67 interface languages.
- Owner-supplied branding, updated popup/settings, and optional first-install tour.
- Localized companion website, Markdown discovery, and public agent documentation.
- Hardened settings bridge after extension reloads.

Store submission and real-device acceptance remain pending. See docs/RELEASE-1.0.0.md.


## 0.1.0 — development preview

- New Claude native Read aloud WebSocket adapter with owned MediaSource playback.
- Native Opus to WebM downloads and native PCM to WAV downloads.
- Composer dock, alternative layouts, playback controls, settings and 67 languages.
- Shared-source Tampermonkey build and localized static website.
- Separate feedback services, consent-based website analytics integration and gated release tooling.

Live platform acceptance is incomplete; this is not the 1.0.0 production release.

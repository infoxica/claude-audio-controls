# Privacy

The extension and userscript process native Claude speech in the browser. They do not send conversation text, audio or listening history to Infoxica or another speech provider. Claude's own requests remain subject to Claude's privacy policy.

Preferences may sync through browser extension storage. Layout and theme preferences are stored locally. Optional support reminders retain only local aggregate counters and reminder preferences; they are not transmitted and contain no conversation identity, content or audio. Audio buffers are memory-only and cleared on session replacement, navigation or tab closure. A downloaded file is saved only when requested.

The companion website loads Google Analytics only after consent and only when its dedicated measurement ID is configured. Declining leaves analytics unloaded. Consent can be withdrawn in the website's preferences. Feedback, contact and uninstall forms do not load analytics.

Voluntary feedback includes a selected reason, optional comment, interface language, extension version, browser family, operating-system family, screen dimensions when available and an optional issue area. No name or email is requested. Cloudflare Turnstile checks submissions. Do not submit conversations or sensitive personal information. Feedback is stored privately in this project's D1 database.

Dictation uses Claude’s own controls. Claude handles microphone access and transcription. The extension keeps tab and document references in browser session storage to finish dictation in the original tab. It never sends a prompt. If you agree to reload for fresh audio, a one-use fingerprint of the route and reply in this tab expires after 30 seconds. It contains no conversation text or audio.

The separate Contact form sends a reply address, topic and message to the developer by email after Turnstile verification. Suggestions and bug reports include screen dimensions when available. Public credit is optional and limited to the display name you approve. An email address is never used for credit. The Worker does not write contact messages to D1 or application logs. The recipient mailbox receives the email.

Switching form language temporarily transfers a draft through this tab's session storage. The destination reads and removes the draft. No message, email or verification token goes into a language link.

The project is independent of Anthropic.

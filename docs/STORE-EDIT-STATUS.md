# Claude Audio Controls 1.1.0 store materials

The local draft uses the ChatGPT Audio Controls listing as a reference for structure. The descriptions explain Claude's native Read Aloud requirements, common listening tasks, downloads and privacy in original wording. The [unlisted walkthrough](https://www.youtube.com/watch?v=30PQ9Mjr44M) was saved and verified as the global Chrome promo video. Partner Center saved the same URL for English and Filipino. The 52 existing Edge rows validated after adding the Filipino small tile and shortening its pause keyword. Recheck after the package upload. The local drafts alone do not establish dashboard or public availability.

## Prepare and verify the 1.1.0 drafts

1. Run `bun scripts/build-store-copy.ts`, `bun scripts/build-edge-listings.ts`, and `bun run package`. Use the default public URLs. The staging switch is only for review.
2. Run `node scripts/capture-store.mjs` to capture five fictional examples with the production player in a clean browser. Import the images and brand SVG from `build/store-captures` into the local Storelit project **Claude Audio Controls**. Preview, check and export both Chrome Web Store and Edge Add-ons kits with the saved Soundwaves templates.
3. Run `python -B scripts/package-store.py` and `node scripts/test-store-review.mjs`. To use a different project, pass `--storelit <exports-directory>` to Python and the generated HTML path to Node. Packaging verifies the ZIP catalogs, 55 drafts, original logos, RGB artwork and archive contents. The kit and offline review page are written alongside the exports directory. Only the extension ZIP belongs in the package uploader.
4. Open the same Review HTML file throughout the rollout. Select the store and search by language or locale code. The title and summary come from the manifest catalogs. Paste the long description in the corresponding dashboard field. Check the preview, save the draft and reopen before checking it off. Progress is local to the browser, file, store and copy revision. No API calls or publishing occur.
5. On [Chrome](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), confirm the languages offered after the candidate package is loaded. The 55 [supported locale codes](https://developer.chrome.com/docs/extensions/reference/api/i18n#locales) include en, en_AU, en_GB and en_US sharing English copy. Norwegian Bokmål uses no. Add the five English screenshots as global images and check for older per-language overrides. Use localized replacements only after review.
6. In [Partner Center](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension), use the languages it actually offers. Duplicate the shared logo, tiles and screenshots across languages once. Preserve localized descriptions. Review privacy declarations and support links independently in each store.
7. A version bump on main can automatically submit both packages. Coordinate this before any merge. If uploading the candidate by hand to expose new languages, arrange a hold on automatic submission and avoid re-uploading the same version through CI. Follow [store publishing](STORE-PUBLISHING.md) and the [release checklist](RELEASE-1.1.0.md).

## Historical dashboard notes from 2026-11-06

- Chrome Developer Dashboard is not scriptable with the available browser-control tool. No Chrome fields were changed by the agent.
- Edge initially marked Properties complete after the production URL was replaced with the working staging website. A later reopened tab still showed incomplete status; persistent server state must be rechecked.
- The privacy form was filled with Claude-specific text, a staging policy URL, local-data categories (Personal communications, User activity, Website content), No remote code, and the three supported limited-use statements. Saving returned an error twice. Do not assume any of these fields persisted.
- Edge subsequently returned Access Denied. The owner confirmed the service had blocked access and explicitly requested waiting. All Edge edits stopped.
- No localized listing descriptions or images were uploaded. No listing was submitted for review or published.

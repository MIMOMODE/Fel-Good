# Browser store submission notes

This folder contains draft listing copy and review material for Fel Good. The local ZIP files are unsigned. No listing, signing request or publisher account is created by the build.

## Listing

**Fel Good**

Track limited-time free games, choose what to keep, and check confirmed claims in one searchable history.

Open Radar to review offers from your enabled stores, pick a single game or let Fel Good check on a schedule while the browser is running. The extension uses the store accounts already open in your browser. Steam filters cover ratings, content disclosures and selected tags. Eligible DLC requires the base game. History includes search, store filters and CSV export. Desktop notifications are optional.

Some offers need a paid membership, a compatible account region or a verification step. A browser session does not guarantee a claim. Review each store’s rules before enabling automated actions. Steam and Allkeyshop restrict automation and may take action against accounts. The wheels are optional. A wheel result does not prove delivery.

## Files

- Run `node scripts/build.mjs dist/1.3.2 --stores`. Use the ZIP of `chrome-store` for Chrome Web Store review and the ZIP of `firefox-store` for Firefox Add-ons review. Each archive starts with `manifest.json`. Both use browser-managed updates.
- The [128-pixel icon](../../assets/icone.png) and the [promotional tile](promo.png) use the extension’s artwork. [Collect](collect.png), [History](history.png) and [Settings](settings.png) are 1280 × 800 browser captures with demonstration data.
- The [privacy notice](privacy.md) needs a public URL before submission. Include the source snapshot and these build instructions with Firefox review. No dependencies or network downloads are needed to build with Node 22 or newer.

## Review steps

1. Load the extension in a clean browser profile. The first pass lists offers. Pause the scheduled collector from the banner before signing in if you only want to inspect the UI.
2. Open Settings, choose English and change Steam filters. Toggle an optional store and decline access to check that it remains off. The desktop notification prompt is separate.
3. Open Radar and refresh. With a signed-in test account, choose a free game you want and check the result against your library. No test account or reusable credentials are bundled.
4. Open History, filter by store and export the selection. Reset removes the extension’s local records. It cannot remove games from the store account.

## Access rationale

Storage holds preferences, history and recent results. Alarms drive scheduled checks. Scripting reads known store pages and interacts with eligible offers. Required host access covers Steam, Epic and GOG. Optional hosts cover the other stores, regional Prime catalogs, mobile offers, wheels and extra feeds. Notification permission is requested on demand. Firefox declares store page content and actions, market information and an optional identifying information permission for the Legacy Games email. The user chooses whether to submit a diagnostic report.

Review the [Chrome asset specifications](https://developer.chrome.com/docs/webstore/images) and [Firefox consent guide](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) when preparing a submission. Store review and signing remain separate steps.

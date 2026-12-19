# Working on Fel Good

Use a separate browser profile for development. The first automatic claim is scheduled 30 minutes after installation. Pause auto-claim before signing in to a store if you only need to test the interface.

## Where to look

| Path | Responsibility |
| --- | --- |
| `manifest.json` | Chrome entry points, content policy, required and optional access |
| `src/config.js` | Shared defaults, store URLs, permissions and account state |
| `src/claims.js` | Compact per-store history, migration, duplicate detection and CSV |
| `src/background/` | Scheduling, scan cancellation, store tabs, optional permissions and discovery |
| `src/background/itch.js` | itch.io sale validation, free claim controls and ownership checks |
| `src/background/itch-scan.js` | itch.io collection progress, resumable scans, per-game requests and Radar |
| `src/background/indie-keys.js` | IndieGala inventory, paginated giveaway recovery and opt-in Steam activation |
| `src/stores/` | Store-specific page parsing, price checks and redemption steps |
| `src/popup/` | Collection panel, Radar, settings, translations, diagnostics and release checks |
| `assets/` | Extension icon and original interface artwork |
| `tests/` | Offline Node tests with simulated browser events and store responses |
| `scripts/build.mjs` | Chrome package and Firefox manifest and API conversion |
| `docs/` | User guides, release notes and screenshots |

## Epic country detection

The worker and panel share the same market selection. A manual `epicCountry` wins. Automatic mode records a validated two-letter `lastEpicCountry` in local storage when the signed-in store identifies its market. A missing tab, signed-out page or conflicting response keeps the previous value. A fresh profile falls back to device hints. The stored value belongs to the browser profile and changes with a new signed-in store signal. Reset clears it.

Epic’s full mobile storefront has a 2 MiB response budget. Other feeds keep the 512 KiB limit. Enforce both the advertised size and the streamed byte count. A release with no published expiry needs an explicit zero price, an effective Claim state and a release status. Its internal verification deadline applies to the scan only and never appears as an offer expiry.

The local lookup in `src/epic-region.js` uses public-domain data from [IANA’s time zone database](https://www.iana.org/time-zones), release 2026f. The country list comes from `iso3166.tab`. Keep the country for each location in `zone.tab`, then add aliases from `backward` only where a country has not already been assigned. This preserves distinct countries that share a clock. The extension does not contact a geolocation service.

## Run locally

Load the repository root as an unpacked extension in Chrome. Run these commands from the root with Node.js 22 or newer.

```sh
node --test tests/*.test.cjs
node scripts/build.mjs
```

Use a clean output directory for a release. To test a separate build, pass a directory as the first argument to the build script. The Firefox package uses background scripts and the promise-based browser API. Load its manifest from the generated `firefox` directory.

## Daily store checks

Run `node scripts/check-stores.mjs` to check the signed-out Steam search and tag format, Epic catalogs in France and Algeria, GOG, IndieGala, Prime Gaming and Allkeyshop. These are fixed public GET requests. A block, sign-in page or outage is reported separately from a parser failure. The Prime and Allkeyshop checks only look for page markers. The job fails if a format changes or no check succeeds. The daily workflow is scheduled for 07:37 UTC and can also run manually after publication. It uses no account credentials.

## Local candidate

Run `node scripts/build.mjs dist/1.3.2 --stores` from the project root. The Chrome directory is the standard unpacked app. Keep your current profile and directory to test history migration. The two directories ending in `-store` omit the GitHub installer and use browser-managed updates. See the [submission notes](store/README.md). Do not use the submission builds for GitHub downloads.

## Before publishing

1. Run the tests. Check both generated manifests and load the Chrome build in a fresh profile.
2. Open a store switch, check its settings and disable it again. Verify a denied permission leaves the option off.
3. Open Radar and History. Try both a narrow popup and the full tab. Check that the report preview excludes account details, game keys and gift links.
4. Update the numeric version in `manifest.json` and write the release notes in `docs/release.md`.
5. Reload the final unpacked Chrome build. While signed in to an enabled store, claim a new eligible game that you want. Check your actual store library and the new History row. An empty scan, existing license or unconfirmed order does not count.
6. In **Report a problem**, click **Copy · Verified-Claim**. This copies a separate Git trailer with the build version, store slug and a digest of the claim code. There are no titles, timestamps, keys or account identifiers. Include that line in the trailer block of the reviewed commit. Run `node scripts/verify-release.mjs` from that commit. The check is a maintainer acknowledgement tied to the code. It cannot authenticate a store account or replace the library check. Repeat the test after any change to the files covered by the digest.
7. Once publication is approved, tag the reviewed commit with a lowercase `v` followed by the manifest version and push the branch and tag. Local builds and offline tests require no Git tag or receipt.

The [release workflow](../.github/workflows/release.yml) checks the tag against the manifest, runs the tests and publishes both browser ZIPs with `SHA256SUMS.txt`. The names `Fel-Good-chrome.zip` and `Fel-Good-firefox.zip` are used by the download links and the update checker. Keep them stable.

Download the published archives and check the hashes. Each ZIP must contain `manifest.json` at the top level. Verify that the Update button reports the current version. In Firefox, verify that a newer version still links to the manual download.

Normally, publish a new version. For an explicitly requested correction to the same latest release, back up its assets first and include a `Replace-Release` trailer with its numeric GitHub release ID on the tagged commit. The workflow checks the release ID and tag and verifies all three replacement digests before swapping the files. A same-version correction requires a manual download for users who already installed the original ZIP.

## Testing Chrome updates

Use a separate unpacked copy of an official Chrome release and keep Developer mode enabled. Click **Update**, grant access to the two GitHub origins and select the loaded folder. After the reload, check the version on the extension card and confirm an existing preference survived. Try again with a second copy of the same release to check that selecting the wrong folder stops the update.

The installation tab handles browser prompts. The worker verifies the GitHub asset IDs, version, paths, SHA-256 digests and required permissions before writing. It fetches the current ZIP as a baseline for local edits. Keep previous assets available. A short-lived text file read through the extension URL confirms which copy Chrome loaded.

To test a checkout updated outside Chrome, leave the old version loaded and replace the files in the same folder. With the fixed updater running, check for updates. When all extension resources match the newer verified ZIP, the worker reloads without requesting a directory or writing files. A version number alone is insufficient.

Chrome 1.2.4 had two builds. Only `src/background/install-release.js` and `src/popup/install.js` differed. Version 1.2.5 loads the installer from `src/background/release-installer.js` and `src/popup/install-page.js`. Keep the old paths out of future packages so either 1.2.4 installer can preserve the previous files and still protect local edits. Test the upgrade against both the original and revised ZIPs before publishing.

The worker writes changed files only, reads them back and commits the manifest last. It attempts to undo completed writes on an error. A browser crash or power loss can interrupt this process. Re-extract the official package if recovery fails. Development files and obsolete files outside the new package stay untouched. Use Git to keep a development checkout in sync with the repository.

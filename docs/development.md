# Working on Fel Good

Use a separate browser profile for development. The first automatic claim is scheduled 30 minutes after installation. Pause auto-claim before signing in to a store if you only need to test the interface.

## Where to look

| Path | Responsibility |
| --- | --- |
| `manifest.json` | Chrome entry points, content policy, required and optional access |
| `src/config.js` | Shared defaults, store URLs, permissions and account state |
| `src/background/` | Scheduling, scan cancellation, store tabs, optional permissions and discovery |
| `src/stores/` | Store-specific page parsing, price checks and redemption steps |
| `src/popup/` | Collection panel, Radar, settings, translations, diagnostics and release checks |
| `assets/` | Extension icon and original interface artwork |
| `tests/` | Offline Node tests with simulated browser events and store responses |
| `scripts/build.mjs` | Chrome package and Firefox manifest and API conversion |
| `docs/` | User guides, release notes and screenshots |

## Epic country detection

The local lookup in `src/epic-region.js` uses public-domain data from [IANA’s time zone database](https://www.iana.org/time-zones), release 2026f. The country list comes from `iso3166.tab`. Keep the country for each location in `zone.tab`, then add aliases from `backward` only where a country has not already been assigned. This preserves distinct countries that share a clock. The extension does not contact a geolocation service.

## Run locally

Load the repository root as an unpacked extension in Chrome. Run these commands from the root with Node.js 22 or newer.

```sh
node --test tests/*.test.cjs
node scripts/build.mjs
```

Use a clean output directory for a release. To test a separate build, pass a directory as the first argument to the build script. The Firefox package uses background scripts and the promise-based browser API. Load its manifest from the generated `firefox` directory.

## Before publishing

1. Run the tests. Check both generated manifests and load the Chrome build in a fresh profile.
2. Open a store switch, check its settings and disable it again. Verify a denied permission leaves the option off.
3. Open Radar and History. Try both a narrow popup and the full tab. Check that the report preview excludes account details, game keys and gift links.
4. Update the numeric version in `manifest.json` and write the release notes in `docs/release.md`.
5. Tag the reviewed commit with a lowercase `v` followed by the manifest version. Push the branch and that tag. For example, a manifest version of `1.1` uses the tag `v1.1`.

The [release workflow](../.github/workflows/release.yml) checks the tag against the manifest, runs the tests and publishes both browser ZIPs with `SHA256SUMS.txt`. The names `Fel-Good-chrome.zip` and `Fel-Good-firefox.zip` are used by the download links and the update checker. Keep them stable.

Download the published archives and check the hashes. Each ZIP must contain `manifest.json` at the top level. Verify that the Update button reports the current version. In Firefox, verify that a newer version still links to the manual download.

Normally, publish a new version. For an explicitly requested correction to the same latest release, back up its assets first and include a `Replace-Release` trailer with its numeric GitHub release ID on the tagged commit. The workflow checks the release ID and tag and verifies all three replacement digests before swapping the files. A same-version correction requires a manual download for users who already installed the original ZIP.

## Testing Chrome updates

Use a separate unpacked copy of an official Chrome release and keep Developer mode enabled. Click **Update**, grant access to the two GitHub origins and select the loaded folder. After the reload, check the version on the extension card and confirm an existing preference survived. Try again with a second copy of the same release to check that selecting the wrong folder stops the update.

The installation tab handles browser prompts. The worker verifies the GitHub asset IDs, version, paths, SHA-256 digests and required permissions before writing. It fetches the current ZIP as a baseline for local edits. Keep previous assets available. A short-lived text file read through the extension URL confirms which copy Chrome loaded.

To test a checkout updated outside Chrome, leave the old version loaded and replace the files in the same folder. With the fixed updater running, check for updates. When all extension resources match the newer verified ZIP, the worker reloads without requesting a directory or writing files. A version number alone is insufficient.

The revised Chrome 1.2.4 package changes only `src/background/install-release.js` and `src/popup/install.js` from the first build at `3a9dd6b`. The old installer checks its files against the ZIP published under its tag. To keep the next automatic upgrade compatible with both builds, move those two scripts to fresh paths and update their imports in the next release. Check both baselines before tagging. This avoids asking the old installer to replace files it sees as locally edited.

The worker writes changed files only, reads them back and commits the manifest last. It attempts to undo completed writes on an error. A browser crash or power loss can interrupt this process. Re-extract the official package if recovery fails. Development files and obsolete files outside the new package stay untouched. Use Git to keep a development checkout in sync with the repository.

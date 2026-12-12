# Fel Good

Fel Good is a browser extension that checks Steam, Epic Games and GOG for games you can keep. It uses the accounts already signed in to your browser. You can let it check on a schedule, or open Radar to see what’s on offer before you claim anything.

[Download for Chrome](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-chrome.zip) · [Download for Firefox](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-firefox.zip) · [Guide en français](docs/fr.md) · [Release notes](https://github.com/MIMOMODE/Fel-Good/releases/latest)

![Fel Good showing the next check, six store controls and the Claim now button](docs/screenshots/collect.png)

## Install

### Chrome 116 or later

1. Download **Fel-Good-chrome.zip** above. Extract it into a folder you plan to keep.
2. Open `chrome://extensions` and turn on **Developer mode** in the top right.
3. Click **Load unpacked** and select the folder that contains `manifest.json`. If you see just one more folder, open it first.
4. Open Chrome’s Extensions menu and pin Fel Good. Click the gift icon to open it.

The interface starts in French. Click the sliders next to the theme button, then choose **English** from the language menu. The change takes effect immediately.

<details>
<summary>Where to find Load unpacked</summary>

The screenshot shows the French interface. **Charger l’extension non empaquetée** is the first button below the search box.

![The Chromium extensions page with developer mode on and Fel Good loaded](docs/screenshots/install.png)

[Chrome’s instructions for unpacked extensions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

</details>

### Firefox 142 or later

The Firefox archive is **unsigned** and intended for temporary installation. Extract **Fel-Good-firefox.zip**, visit `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, then select the extracted `manifest.json`. [Firefox removes temporary add-ons when it restarts](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).

Use the browser ZIP under **Assets** on the [release page](https://github.com/MIMOMODE/Fel-Good/releases/latest). GitHub’s automatic source archives contain the development tree.

## Your first check

**Auto-claim starts enabled.** Fel Good reads the catalog when you install it and schedules the first automatic claim for 30 minutes later. If you only want to browse, click **Auto-claim** in the banner to pause it. You can still refresh Radar or use **Claim now**.

Sign in to the stores you want in the same browser profile. The switches in **Collect** control which stores take part. Turning a store off keeps your filters for next time. Optional stores ask for permission when you enable them.

A typical setup is to leave Epic Games and GOG on, set Steam’s minimum rating to 70%, and check every six hours. For a single daily check, choose the daily schedule, pick a local time and turn off **On browser start**. The browser needs to be running.

| Settings | History |
| --- | --- |
| ![Steam rating and Epic mobile options](docs/screenshots/settings.png) | ![Claim history filtered by store or game title](docs/screenshots/history.png) |

The screenshots use sample games and sign-in states. **History** records confirmed additions. A game you already owned won’t appear there as a new claim.

## What each store does

| Store | What to expect |
| --- | --- |
| Steam | Free-to-keep promotions. The optional rating filter uses the percentage of positive reviews. |
| Epic Games | Weekly giveaways, limited 100% discounts and optional Android and iOS offers. iOS availability depends on region. |
| GOG | Giveaways from the official store. |
| IndieGala | Freebies and an optional daily wheel spin. Enabling automatic Steam key redemption also authorizes acceptance of the Steam Subscriber Agreement for that step. |
| Prime Gaming | Offers available with an existing Prime membership. Choose destinations in Settings. Some offers need linked accounts. |
| Microsoft | Microsoft codes from Prime Gaming. Enable both switches in Collect. |

Check which account is active before enabling automatic code redemption. Some codes can be used only once. Legacy Games uses the email address you enter in Settings. Leave it empty to handle that step yourself.

## Daily wheels

Open **Wheels** at the bottom of Collect. For IndieGala, switch on the store in Collect and the wheel in Settings. The next collection will check for a spin. **Check & spin** runs just the wheel and handles any resulting gift using your existing Steam key preferences.

Fel Good keeps the last seven confirmed prizes. It looks for a visible result, then revisits IndieGala to check that the spin is no longer available. If the result is uncertain, check your IndieGala account. Fel Good avoids a second attempt that day.

For Allkeyshop, **Open wheel** takes you to the [official reward page](https://www.allkeyshop.com/blog/reward-program/). Spin there, then choose **Mark as spun** in Fel Good. The optional reminder dot resets at local midnight. This is your own checklist. Fel Good never reads your Allkeyshop account or spends points. [Allkeyshop’s program rules](https://www.allkeyshop.com/blog/terms-of-service/) prohibit automated spins.

<details>
<summary>See the Wheels panel with an example prize</summary>

![IndieGala result and a manual Allkeyshop reminder with demonstration data](docs/screenshots/wheels.png)

</details>

## If a claim needs attention

- **A store says Log in.** Open the store link, finish signing in, then reopen Fel Good. A store can also ask you to confirm your age or complete a verification step.
- **A code is waiting.** Open the pending item under the stores. Copy the code before closing the browser if you need it later. The recovery link can survive a restart, but the code itself is kept in session storage.
- **An offer is missing.** Refresh Radar and check the store, region, end date and filters. Some listings are for manual collection. A minimized window or an inactive tab may appear during a check.
- **Something broke.** Use **Report a problem** to preview the diagnostic text. Opening the GitHub form sends the preview to GitHub. Review it before submitting and leave out personal details and redemption codes.

## Updates and privacy

Click **Update** at the bottom of Collect to check the latest stable GitHub release. When a newer version is available, download the ZIP, extract it over the same folder and click **Reload** on the extension card. Keeping the folder and browser profile preserves the extension’s local data. Avoid running two copies at once.

Fel Good keeps settings, recent checks, pending items and claim history in the browser profile. Store requests use your existing sessions. Optional feeds and artwork come from external sites. The update check contacts GitHub only when you click it and sends no store credentials. No separate Windows helper, Git installation or GitHub account is required.

## Development

The repository root loads directly in Chrome. Node.js 22 or later is enough to run the tests and prepare both packages. There are no npm dependencies.

```sh
node --test tests/*.test.cjs
node scripts/build.mjs
```

The build writes to `dist/chrome` and `dist/firefox`. See [the development guide](docs/development.md) for the folder layout, manual checks and release process.

## Credits

Fel Good is an independent adaptation of [Free Game Claimer](https://github.com/spin311/epic-free-games-claim) by spin311 and contributors. The [attribution notes](NOTICE.txt) identify the source revisions and changes. Distributed under the [GNU General Public License v3](LICENSE).

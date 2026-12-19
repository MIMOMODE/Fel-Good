# Fel Good

Fel Good is a browser extension that checks Steam, Epic Games and GOG for games you can keep. It uses the accounts already signed in to your browser. You can let it check on a schedule, or open Radar to see what’s on offer before you claim anything.

[Download for Chrome](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-chrome.zip) · [Download for Firefox](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-firefox.zip) · [Guide en français](docs/fr.md) · [الدليل بالعربية](docs/ar.md) · [Release notes](https://github.com/MIMOMODE/Fel-Good/releases/latest)

![Fel Good showing the next check, six store controls and the Claim now button](docs/screenshots/collect.png)

## Install

### Chrome 116 or later

1. Download **Fel-Good-chrome.zip** above. Extract it into a folder you plan to keep.
2. Open `chrome://extensions` and turn on **Developer mode** in the top right.
3. Click **Load unpacked** and select the folder that contains `manifest.json`. If you see just one more folder, open it first.
4. Open Chrome’s Extensions menu and pin Fel Good. Click the gift icon to open it.

The interface starts in French. Click the sliders next to the theme button, then choose **English** from the language menu. The change takes effect immediately. Choose **العربية** for Arabic, including right-to-left controls, dates and the in-app guide.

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

**Auto-claim starts enabled.** Fel Good reads the catalog when you install it and schedules the first automatic claim for 30 minutes later. If you only want to browse, click **Auto-claim** in the banner to pause it. You can still refresh Radar and claim individual offers while the schedule is paused.

Sign in to the stores you want in the same browser profile. The switches in **Collect** control which stores take part. Turning a store off keeps your filters for next time. Optional stores ask for permission when you enable them.

Use **Claim now** on a store card to collect only that store’s eligible offers. For one game or DLC, open **Radar** and click **Claim now** next to its title. Fel Good checks the offer again before claiming. Microsoft handles Windows codes from Prime Gaming. Individual claims leave the wheels and your schedule alone. **Claim all** runs all enabled stores and wheels.

A typical setup is to leave Epic Games and GOG on, set Steam’s minimum rating to 70%, and check every six hours. For a single daily check, choose the daily schedule, pick a local time and turn off **On browser start**. The browser needs to be running.

| Settings | History |
| --- | --- |
| ![Steam rating, free DLC and Epic mobile options](docs/screenshots/settings.png) | ![Claim history filtered by store or game title](docs/screenshots/history.png) |

The screenshots use sample games and sign-in states. **History** records confirmed additions. A game you already owned won’t appear there as a new claim.

## What each store does

| Store | What to expect |
| --- | --- |
| Steam | Free-to-keep games and optional DLC. The minimum rating applies to games only. |
| Epic Games | Weekly giveaways, limited 100% discounts and optional Android and iOS offers. iOS availability depends on region. |
| GOG | Giveaways from the official store. |
| IndieGala | Freebies, an optional daily wheel spin and a separate check for Steam keys in your library. |
| Prime Gaming | Offers available with an existing Prime membership. Choose destinations in Settings. Some offers need linked accounts. |
| Microsoft | Microsoft codes from Prime Gaming. Enable both switches in Collect. |
| itch.io | Limited-time 100% discounts that add a game to your signed-in library. |

Check which account is active before enabling automatic code redemption. Some codes can be used only once. Legacy Games uses the email address you enter in Settings. Leave it empty to handle that step yourself.

## Choosing which games to keep

Under **Settings → Steam**, choose a minimum rating, skip games with an AI disclosure or mature content, and pick any of 14 tags to exclude. A single matching tag is enough. These preferences apply to games during scheduled runs, **Claim all** and store-wide checks. When a content filter is active and Steam leaves out the details needed to check it, Fel Good leaves the title in Radar.

To make an exception, use **Claim now** next to that title in Radar. Fel Good checks the current offer, ownership and price again. The exception applies only to that game. DLC still requires its base game.

## Compact history and alerts

Open **History** and filter by store or search for a title. **Export CSV** downloads every match, including entries beyond the first 25. Clear the filters to export the whole game and DLC history. Dates in the panel use local time. CSV timestamps use UTC. Wheel results stay in their own section.

Version 1.3.0 compresses confirmed claims by store when this saves space. It reads each group back before clearing the old entries. No game count limit applies. The last six scan summaries are kept separately for troubleshooting. Older versions cannot read the compressed format.

Enable desktop notifications in **Settings** to receive a summary of additions or problems after a game check. The browser asks for permission only when you switch them on. The summary omits game names and codes. Open a store warning for details. Repeated unfamiliar responses can trigger **Store changed**.

## Steam DLC and repeat checks

With Steam and auto-claim enabled, Fel Good uses your existing Steam store session while the browser is running. No API key is required. [Steam’s rules on automation](https://store.steampowered.com/agreement/?l=english#4) allow Valve to restrict or close accounts. Turn off Steam in Collect if you want to avoid automated requests to Steam.

Fel Good tries a background request first. If the offer needs its store page, a temporary tab can submit the matching free license form. Fel Good waits for the game to appear in your library before adding it to History. If Steam stops responding after submission, Fel Good checks ownership again without repeating that request.

Scheduled collections wait up to 24 hours before trying the same unsuccessful offer again. Other games remain eligible. **Claim now** allows an earlier attempt and still checks price and ownership. The delay applies to games and DLC. Wheels keep their own daily limits.

Turn on **Settings → Steam → Claim free DLC** to include add-ons in manual and scheduled collections. This option is off by default. Fel Good claims DLC only when it’s free to keep and you own the base game on Steam. Radar shows which DLC needs a base game. History lists each new DLC after Steam confirms it.

When Steam returns offers, Fel Good checks their app IDs against your current library before looking up ratings or opening product tabs. If the library is unavailable, it skips those offers until the next check. The full library stays in memory during the scan.

Epic Games, IndieGala and itch.io use confirmed claims saved in this browser profile. If you switch accounts without signing out, turn the store off and back on in **Collect** to recheck its offers. This keeps your history.

## Epic Games store country

If the Get button does not appear, Fel Good can reload the same product once before checkout. Checkout can take up to two minutes, with a separate wait for confirmation. With interactive checks enabled, complete the verification yourself on that page. Fel Good resumes when the check clears.

An explicit country restriction is remembered for that market and promotion. If Get stays missing during the last day, a periodic schedule allows another attempt within three hours, sooner near expiry. It stops scheduling extra attempts in the final 30 minutes. This extra check never retries an uncertain order. Pausing automatic collection also stops these checks.

Leave **Settings → Epic Games → Store country** on **Automatic**. Open the Epic store while signed in once. Fel Good remembers the last country code confirmed by Epic in this browser profile. Scheduled checks keep using it after the tab closes and after the browser restarts. When Epic reports another country, the next detection replaces the old code. Before the first confirmed country, Fel Good uses the device time zone, then an explicit region in your browser language settings.

If the detected country is wrong, select the country of your Epic store. The choice stays in this browser profile. It changes which offers Fel Good searches for and leaves your Epic account untouched. Refresh Radar after changing it. Epic still decides whether you can claim an offer.

The same country applies to weekly giveaways, limited-time discounts and mobile offers. If Epic’s sale search fails, Fel Good only checks extra listings tagged for the selected country. Offers can be missing during a store outage. Radar flags the unavailable source.

Some Android and iOS releases appear on Epic’s free games shelf without an end date. Fel Good checks the live offer again before a claim. It requires a released game, an active Claim option and an explicit price of zero for these listings. Radar leaves the expiry blank when Epic supplies none.

## Keeping an itch.io game

Sign in to itch.io, switch it on in **Collect** and allow access to itch.io and its creator pages. Scheduled checks and **Claim now** on the itch.io card follow the pages of [games on sale](https://itch.io/games/on-sale). Each eligible 100% discount with an end date is checked against your library. To pick just one game, pause automatic collection and use **Radar**. Refreshing Radar alone never claims games.

Large sales can take a while. The counter shows pages visited and offers found. If the main listing ends early, Fel Good checks the newest games and the genre filters linked from the store. Games found in several lists are processed once. An incomplete catalogue means the advertised total could not be verified or a page was unavailable. When itch.io limits requests, automatic collection waits before resuming. You can cancel a running check at any time.

Fel Good checks the price and your [itch.io library](https://itch.io/my-purchases) before opening a temporary tab. It skips the optional donation and looks for **Claim game**. It never downloads files or submits the payment form. Download-only offers, paid games and bundles are skipped. An unfamiliar page or different button wording can leave an offer unconfirmed. **History** records a new game only after itch.io confirms ownership.

## Steam keys in your IndieGala library

Enable IndieGala in **Collect**, then open **Settings → IndieGala** and enable library checks. **Check keys** reads the signed-in [IndieGala library](https://www.indiegala.com/library) without revealing or activating anything. The same check runs during full collections. It looks in Bundles, Store, Gameplay gifts and Giveaways won. It never enters a draw, buys tickets or spends GalaSilver. Showcase games are separate from Steam keys.

**Activate** asks for confirmation for a single key. Verify the signed-in Steam account first. Revealing a key can make it ineligible for gifting. Automatic activation during full collections has a separate switch, off by default. It covers hidden keys only and includes accepting the Steam Subscriber Agreement. Previously revealed keys require individual confirmation. Fel Good checks ownership when an app ID is available. Only Steam can confirm an activation.

If **Giveaways won** fails to load, Fel Good checks the paginated view. If IndieGala still returns an error, the other sections remain visible and the missing count is marked unavailable until a later check succeeds.

A locked library shows a link in **Collect**. With desktop notifications enabled, click the alert to open IndieGala, unlock the library yourself, then run **Check keys** again. Fel Good does not request or submit an unlock code.

## Daily wheels

**Collect** lists games first, then **Wheels**. **Claim all** and scheduled collections check both sections. **History** keeps the wheel log separate from the game count. An “IndieGala ok” entry in the game diagnostics describes the store check only.

**IndieGala.** Enable the store and its wheel in Collect. Fel Good reads the result even if the animation pauses in a minimized window. It saves a prize only when IndieGala supplies a new prize label and a second visit shows the spin is gone. **Check & spin** runs the wheel by itself and uses your existing Steam key preferences.

If you see a pending result, click **Refresh**. A missing label can trigger one retry after two minutes if two fresh visits both show an available spin. If the wheel is already unavailable, Fel Good cannot reconstruct the prize. Check your IndieGala library.

**Allkeyshop.** [Allkeyshop’s rules](https://www.allkeyshop.com/blog/terms-of-service/) prohibit reward bots. Automation can cost you points, prizes or your account. This feature is off by default. The old read-only setting does not opt you in.

Once you enable Allkeyshop, Fel Good uses your signed-in session on the [rewards page](https://www.allkeyshop.com/blog/reward-program/). It attempts one spin per local calendar day, even when the wheel shows only “Spin”. It skips explicit charges. An unlabelled spin might still cost points, especially if you played elsewhere.

Fel Good saves the attempt in your browser profile before clicking. Restarting the browser or receiving no result won’t trigger a second attempt that day. A signed-out or locked wheel leaves the attempt available for the next collection. Use **Check & spin** on the Allkeyshop card to run that wheel alone. It shares the same daily limit.

When the wheel stops, Fel Good shows the selected prize in Collect and keeps the last seven spins in **History → Wheels**. An unclear result stays marked as unknown. Only Allkeyshop can confirm delivery to your account.

<details>
<summary>See the Wheels panel with an example prize</summary>

![IndieGala result and an observed Allkeyshop spin with demonstration data](docs/screenshots/wheels.png)

</details>

## If a claim needs attention

- **Steam says a game needs attention.** Click the warning under Steam to see the title and the reason. The report you can copy includes a reason code and leaves out the title and link. After an update, click **Claim now** on the Steam row to refresh the previous result.
- **A store says Log in.** Open the store link, finish signing in, then reopen Fel Good. A store can also ask you to confirm your age or complete a verification step.
- **A code is waiting.** Open the pending item under the stores. Copy the code before closing the browser if you need it later. The recovery link can survive a restart, but the code itself is kept in session storage.
- **An offer is missing.** Refresh Radar and check the store, region, end date and filters. Some listings are for manual collection. A minimized window or an inactive tab may appear during a check.
- **Something broke.** Use **Report a problem** to preview the diagnostic text. Opening the GitHub form sends the preview to GitHub. Review it before submitting and leave out personal details and redemption codes.

## Updates and privacy

**Chrome still shows the previous version after you replaced the files?** Open `chrome://extensions` and click **Reload** on the Fel Good card. Keep the same folder and browser profile.

**Coming from 1.2.1 or earlier?** Extract the Chrome ZIP over your existing Fel Good folder and click **Reload** on its card in `chrome://extensions` once. Leave Developer mode on. Keeping the same folder and profile preserves your settings and history.

From 1.2.2 onward, click **Update** at the bottom of Collect. If Chrome finds a newer stable version, Fel Good downloads the release, checks the ZIP against GitHub’s SHA-256 digest, replaces the changed files and reloads itself. Nothing is installed when you’re up to date.

The first time an update is available, allow the GitHub downloads and select the **same Fel Good folder** you loaded in Chrome. Choose the folder containing `manifest.json`. Chrome may ask again if the permission expires. Fel Good stops if the folder belongs to another copy or if installing would overwrite local edits. Keep a backup of any edits before updating by hand.

Firefox and browsers without folder access still offer the ZIP for manual installation. If a new version requires extra browser permissions, install it manually after reviewing the changes.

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

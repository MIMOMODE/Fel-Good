## Fel Good 1.3.2

### itch.io now checks beyond the first page

Enable itch.io in **Collect** and sign in using the same browser profile. Scheduled collections and the store’s **Claim now** button check the pages of [games on sale](https://itch.io/games/on-sale). Fel Good looks for temporary 100% discounts, skips games you own and checks for a confirmed addition to your library. It skips payments, donations and download-only offers.

The counter shows the pages visited and offers found. When the main listing ends early, Fel Good also checks the newest releases and genre listings. It ignores duplicate game IDs and flags incomplete results. If itch.io limits requests, automatic collection pauses and resumes from saved progress.

Refreshing **Radar** stays read-only. Choose an individual game there to claim just that title.

### Updating

For an unpacked Chrome copy, keep your existing directory and click **Reload** on the Fel Good card in `chrome://extensions` after replacing the files. The notifications permission is optional.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md) · [دليل التثبيت بالعربية](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/ar.md)

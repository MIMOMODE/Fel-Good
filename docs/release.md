## Local Epic Games offers

Fel Good 1.2.1 uses the same country for Epic’s weekly giveaways, limited-time sales and mobile offers. Earlier versions always searched US sales and could open US listings from an external feed.

**Automatic** is on by default. Fel Good checks an open, signed-in Epic store tab for a country code, then falls back to the device time zone and browser region. If the detected country is wrong, select your store country in **Settings → Epic Games** and refresh Radar. This setting stays in your browser. It never changes your Epic account or bypasses store restrictions.

- When Epic’s sale search is unavailable, external offers without a matching country are skipped.
- Radar reports explicit country restrictions shown on Epic’s product and checkout pages.
- No additional browser permissions are required.

## Updating from 1.2

Use **Update** in Fel Good to download the ZIP for your browser. Extract it into the same folder and reload the extension to keep your settings and history.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

The Update button checks GitHub Releases and offers the correct ZIP for your browser. Extract future updates into the same folder and reload the extension. No separate updater is required.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md)

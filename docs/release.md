## Fel Good 1.3.1

### Keep free games from itch.io

Sign in to itch.io and enable it in **Collect**. Allow access to itch.io and its creator pages when the browser asks. Use **Radar** for a single game or include itch.io in your regular checks.

Fel Good looks for limited-time 100% discounts on the first page of [games on sale](https://itch.io/games/on-sale). It skips donations and download-only offers. It records a game in History once itch.io confirms ownership. No game files are downloaded.

### Steam keys in your IndieGala library

Enable IndieGala in **Collect** and turn on library checks in **Settings → IndieGala**. **Check keys** looks at bundles, store orders, Gameplay gifts and giveaways already won. The extension never buys tickets or spends GalaSilver. A section that fails to load is marked unavailable.

Choose **Activate** to confirm one key on the signed-in Steam account. A separate switch enables automatic activation of hidden keys during full collections. It starts off, even if you previously enabled activation for wheel prizes. Previously revealed keys require individual confirmation. Activating a key includes accepting the Steam Subscriber Agreement. Revealing a key can prevent you from gifting it.

If **Giveaways won** fails to open, Fel Good tries IndieGala’s paginated view. If both fail, the results stay partial and the next check tries again. An unavailable section has no confirmed count.

### Locked library

A warning in **Collect** opens your IndieGala library. If desktop notifications are enabled, Fel Good sends one alert per lock. Unlock the library directly on IndieGala and run **Check keys** again.

[Steam’s rules](https://store.steampowered.com/agreement/?l=english#4) restrict automation. Turn off Steam in Collect to avoid automated requests.

### Updating

For an unpacked Chrome copy, keep your existing directory and click **Reload** on the Fel Good card in `chrome://extensions` after replacing the files. The notifications permission is optional.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md) · [دليل التثبيت بالعربية](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/ar.md)

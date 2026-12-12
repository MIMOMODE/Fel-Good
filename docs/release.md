## Steam DLC and fewer tabs

To include free DLC, turn on **Settings → Steam → Claim free DLC**. The switch is off by default. Fel Good checks for the base game first. If both are free to keep, it can claim the game and then the DLC in the same run. The minimum rating applies only to games.

- Steam checks your library before looking up ratings or opening product tabs. If Steam can’t confirm ownership, Fel Good waits for the next check.
- Radar marks owned titles and shows when a DLC needs a base game. History records a new DLC only after Steam confirms the license.
- Epic Games and IndieGala skip claims already confirmed in this browser profile. If you switch accounts without signing out, turn the store off and back on in Collect to check again.

## Daily wheels

Games and wheels now have separate sections in Collect and History. IndieGala can verify a pending result on a later visit, even if the animation stalled.

Allkeyshop has an optional daily spin. It asks for access to `www.allkeyshop.com` when enabled. If you used the 1.1 reminder, you’ll still need to enable automatic spins separately. Fel Good makes at most one attempt per local day. A button without a listed price could still spend points.

**Account risk.** [Allkeyshop’s terms](https://www.allkeyshop.com/blog/terms-of-service/) prohibit automated reward collection. You could lose points, prizes or access to your account.

## Updating from 1.1

Extract the ZIP for your browser into your existing extension folder and reload Fel Good. Keep the same folder and browser profile to retain your settings and history.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

The Update button checks GitHub Releases and offers the correct ZIP for your browser. Extract future updates into the same folder and reload the extension. No separate updater is required.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md)

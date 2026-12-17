## Fel Good 1.2.4

### Chrome updater fix

The Chrome ZIP was refreshed under the same version number. If your folder already has the corrected files and Chrome still shows 1.2.3, open `chrome://extensions` and click **Reload** on the Fel Good card once. Keep the same folder and profile.

If you installed the first 1.2.4 ZIP, **Update** will report that you are current. To get the fix, back up any local edits, extract the revised Chrome ZIP over your existing installation and reload Fel Good once. Firefox is unchanged.

For future updates, Fel Good can now verify a newer release already on disk and reload it without asking you to choose the folder again. The installer still checks the selected folder and protects local edits before writing files.

### Steam

- Steam can list a discounted base game in a search for free games when a DLC is free. Fel Good now checks the price before trying to claim the game. A confirmed paid listing no longer triggers a warning.
- A stale sign-in link or a single rejected license request could make a connected account appear signed out. Fel Good now checks the Steam session again before asking you to sign in.
- Click a Steam warning to see the affected title and the reason. The copyable report includes a reason code and leaves out the title and link. A temporary error while checking a new license triggers another library check without repeating the request.

To refresh an old warning, click **Claim now** on the Steam row after updating. This runs a real collection for Steam only.

### Updating

**Chrome 1.2.2 and later** can use **Update** in Fel Good. If prompted, allow GitHub downloads and select the folder already loaded in Chrome. Back up any local code edits before a manual update.

**Earlier versions** require one manual update. Extract the Chrome ZIP over the current folder and reload Fel Good from `chrome://extensions`. Firefox updates remain manual. This release adds no browser permissions.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md) · [دليل التثبيت بالعربية](https://github.com/MIMOMODE/Fel-Good/blob/v1.2.4/docs/ar.md)

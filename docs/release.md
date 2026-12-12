## Update Fel Good from Chrome

With Fel Good 1.2.2, **Update** checks GitHub Releases when you click it. If a newer stable version is available, Fel Good verifies the archive, replaces the changed files and reloads itself. There is no separate updater to install.

### Coming from 1.2.1 or earlier?

Extract `Fel-Good-chrome.zip` into your existing Fel Good folder and click **Reload** once in `chrome://extensions`. Leave Developer mode on. Keep the same folder and profile to preserve your settings and history.

### The next time an update is available

Allow downloads from GitHub and select the folder containing the `manifest.json` already loaded in Chrome. Fel Good remembers the folder. Chrome may ask you to renew access.

Fel Good checks the ZIP against GitHub’s SHA-256 digest and stops if you choose the wrong folder or if local edits would be overwritten. If your browser blocks writing or the new version requires additional permissions, use the manual ZIP link. Firefox updates remain manual.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md)

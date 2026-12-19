## Fel Good 1.3.0

### Choose games individually

Steam can skip games with an AI disclosure, mature content or any of 14 selected tags. Filters are off by default. Skipped games stay in Radar, where you can make an exception for one title. Each claim still needs a matching free offer. Steam DLC requires the base game.

### Smaller history

History displays one row per game and loads 25 rows at a time. Export CSV includes every match in the current filter. Existing claims migrate automatically. Keep the same browser profile and extension directory. Older releases cannot read compressed records.

### More reliable checks

- Automatic country detection remembers the last market confirmed by a signed-in Epic tab. Closing the tab no longer changes the catalog. A manual store selection still takes priority.
- The Epic mobile catalog now accepts larger responses and recognizes released, zero-price Claim offers without an expiry date.
- Epic gets one reload if the Get button is missing, a separate checkout wait and a bounded retry near expiry. A country restriction stays tied to that market and offer.
- Steam checks the library before and after claiming. A failed lookup bypasses the claim. An ambiguous submission prompts another ownership check.
- Optional desktop notifications report confirmed additions or stores that need attention. Repeated unexpected store responses are highlighted in the panel.
- The last six scan summaries support diagnostics. No account information, game codes or gift links are included in the report.

[Steam’s rules](https://store.steampowered.com/agreement/?l=english#4) restrict automation. Turn off Steam in Collect to avoid automated requests.

### Updating

For an unpacked Chrome copy, keep your existing directory and click **Reload** on the Fel Good card in `chrome://extensions` after replacing the files. The notifications permission is optional.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md) · [دليل التثبيت بالعربية](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/ar.md)

## Fel Good 1.2.3

### العربية

اختر **العربية** من قائمة اللغات في الإعدادات. تدعم الواجهة الآن القراءة من اليمين إلى اليسار، بما في ذلك العروض والسجل وجوائز العجلات وشاشة التحديث. راجع [دليل التثبيت بالعربية](https://github.com/MIMOMODE/Fel-Good/blob/v1.2.3/docs/ar.md).

### What changed

- Choose **العربية** in Settings for an Arabic interface, right-to-left layout, localized counts and dates, and an Arabic help page. Your existing language and store region stay unchanged.
- Use **Claim now** on one store, or pick a single game or DLC in Radar. Individual claims leave the wheels and your schedule alone. Pause auto-claim if you want to pick every game yourself.
- Allkeyshop now handles a paused animation in a minimized window. When the wheel stops, the selected prize appears in Collect and History. Unclear results stay marked as unknown. Only the site can confirm delivery. [Allkeyshop’s rules](https://www.allkeyshop.com/blog/terms-of-service/) prohibit reward bots and allow account suspension. This option is off by default.

### Updating

**Chrome 1.2.2 users** can click **Update** in Fel Good. When prompted, allow GitHub downloads and select the folder already loaded in Chrome. The extension verifies both packages, replaces changed files and reloads itself. If your files have local edits, back them up before updating manually.

**Earlier versions** require one manual update. Extract the Chrome ZIP over the current folder and reload Fel Good from `chrome://extensions`. Firefox updates remain manual. No additional browser permissions are required in 1.2.3.

## Installation

- **Chrome 116 or later** — Download `Fel-Good-chrome.zip`, extract it and open `chrome://extensions`. Turn on Developer mode, choose Load unpacked and select the folder containing `manifest.json`.
- **Firefox 142 or later** — Extract `Fel-Good-firefox.zip` and load its manifest as a temporary add-on in `about:debugging`. This build is unsigned and lasts until Firefox restarts.

The interface opens in French. Use the sliders button to change languages. Auto-claim starts enabled, with a 30-minute delay before the first scheduled claim. You can pause it from the banner.

Use the two browser ZIPs under Assets. The source archives are for developers. SHA256SUMS.txt lists the checksums of the browser packages.

[Installation guide and screenshots](https://github.com/MIMOMODE/Fel-Good#install) · [Guide en français](https://github.com/MIMOMODE/Fel-Good/blob/main/docs/fr.md)

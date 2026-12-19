# Fel Good privacy notice

Fel Good checks game offers using the accounts already signed in to the browser. It has no developer-operated account service, analytics service or advertising tracker.

## In your browser

The extension saves preferences, local claim history, recent catalogs, limited wheel history, up to six scan summaries and pending activation details. Game names and claim times are part of history. Different store accounts in the same browser profile share these records. Pending activation codes are kept in browser session storage. An optional Legacy Games email can be saved in this profile.

Use **History → Export CSV** to save a copy of the selected game records. Reset in Settings clears the extension’s saved data. Files you downloaded and entries in store accounts remain under your control.

Optional IndieGala library checks store game names, source categories, the last check and per-item activation states in this browser profile. The library list uses hashed references and excludes serials, unlock codes and gift links. For a requested activation, the extension sends the selected key to Steam using the signed-in session. A library check alone does not send keys to Steam.

With itch.io enabled, Fel Good checks sale pages, creator pages and your signed-in purchases. Radar keeps public game URLs. While a check is unfinished, Fel Good saves the current listing, page number, public game IDs and counts in the browser so it can resume and skip duplicates. It clears that progress when the check finishes or is cancelled. Private download links and form values stay out of extension storage and reports.

## Requests to other services

Enabled stores receive normal web requests, including the browser session information needed to check sign-in, read ownership and complete an eligible claim. Fel Good uses store pages, offer identifiers, license forms and responses for these actions. Epic receives the market country used to look up offers. The extension remembers the last two-letter country code confirmed by the signed-in Epic store in local browser storage. Before that first confirmation it can estimate a country from the time zone. No separate location service is used.

Optional Prime redemption sends a code to the selected partner. Legacy Games receives the supplied email when that redemption is enabled. Optional wheels interact with the corresponding rewards site. Extra offer sources and image hosts receive network requests to load their content. Sites can see the network address of the requester. Each service applies its own privacy practices.

Desktop notifications are optional and show a count or store name, so others with access to the screen may see it. The extension does not send your history to its developer. Opening the GitHub issue link sends the previewed diagnostic summary to GitHub in the form URL. Review it before sharing anything publicly.

For questions, use the [Fel Good issue tracker](https://github.com/MIMOMODE/Fel-Good/issues). Keep account details, gift links and activation codes private.

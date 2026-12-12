// GPL-3.0, spin311 et contributeurs. Extraits adaptés le 12/12/2026, voir NOTICE.txt.
const Platforms = {
    IndieGala: "IndieGala",
    PrimeGaming: "Prime Gaming",
    Steam: "Steam",
    Epic: "Epic Games",
    GOG: "GOG"
};
const LUNA_REGIONAL_HOSTS = [
    "luna.amazon.fr",
    "luna.amazon.de",
    "luna.amazon.co.uk",
    "luna.amazon.it",
    "luna.amazon.es",
    "luna.amazon.ca",
    "luna.amazon.nl",
    "luna.amazon.com.be",
    "luna.amazon.pl",
    "luna.amazon.se"
];
function readIndieGalaLoginState(doc) {
    const userCont = doc.querySelector('.header-top-user');
    if (userCont) return !userCont.querySelector('.header-top-notlogged');
    return doc.querySelector('#main-menu-user > .logged') ? true : null;
}
const INDIEGALA_FREEBIES_URL = "https://freebies.indiegala.com/";
const PRODUCT_ID_RE = /\/imgs\/devs\/freebies\/products\/([0-9a-f-]{36})\//i;
function extractProductId(source) {
    const match = PRODUCT_ID_RE.exec(source);
    return match ? match[1] : null;
}
function slugFromHref(href) {
    try {
        const url = new URL(href);
        return url.pathname.replace(/^\/+|\/+$/g, '');
    } catch  {
        return '';
    }
}
function parseFreebiesList(html) {
    const root = document;
    const cards = root.querySelectorAll('.products-col-inner');
    const results = [];
    for (const card of cards){
        const href = card.querySelector('a.fit-click')?.getAttribute('href') ?? '';
        const slug = slugFromHref(href);
        const title = card.querySelector('.product-title')?.textContent?.trim() ?? '';
        const img = card.querySelector('img')?.getAttribute('data-img-src') ?? '';
        const productId = img ? extractProductId(img) : null;
        if (!slug || !title || !productId) continue;
        results.push({
            productId,
            slug,
            game: {
                title,
                platform: Platforms.IndieGala,
                link: href,
                img
            }
        });
    }
    return results;
}
function indieGalaFreebieSlug(url) {
    try {
        const parsed = new URL(url ?? "");
        if (parsed.origin !== new URL(INDIEGALA_FREEBIES_URL).origin) return null;
        const slug = parsed.pathname.replace(/^\/+|\/+$/g, "");
        return slug && !slug.includes("/") ? slug : null;
    } catch  {
        return null;
    }
}
async function claimFreebie(productId, slug, csrfToken, fetchImpl = fetch) {
    const url = `https://freebies.indiegala.com/developers/ajax/add-to-library/${productId}/${slug}/freebies`;
    try {
        const response = await fetchImpl(url, {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": csrfToken,
                "X-CSRF-Token": csrfToken,
                "X-Requested-With": "XMLHttpRequest"
            }
        });
        if (response.status === 401 || response.status === 403) return "unauthorized";
        if (!response.ok) return "failed";
        const body = await response.json().catch(()=>null);
        if (body?.status === "ok") return "claimed";
        if (body?.status === "added") return "already-claimed";
        if (body?.status === "login") return "signed-out";
        console.warn(`[indiegala] unexpected claim response: ${JSON.stringify(body)}`);
        return "failed";
    } catch (error) {
        console.error("[indiegala] claim request failed:", error);
        return "failed";
    }
}
const PRIME_GAMING_HOME_URL = "https://gaming.amazon.com/home";
function isInternalOfferCard(card) {
    return card.querySelector('button[data-a-target="FGWPOffer"]') !== null;
}
function readOfferImage(card, baseUrl) {
    const img = card.querySelector('img.tw-image');
    const raw = img?.getAttribute('src')?.trim() || img?.getAttribute('data-src')?.trim() || img?.getAttribute('data-lazy')?.trim() || '';
    return raw ? new URL(raw, baseUrl).toString() : '/icon/128.png';
}
function parseOfferCard(card, baseUrl) {
    const title = card.querySelector('.item-card-details__body__primary')?.textContent?.trim();
    const href = card.querySelector('a')?.getAttribute('href');
    if (!title || !href) return null;
    return {
        title,
        platform: Platforms.PrimeGaming,
        link: PRIME_GAMING_HOME_URL,
        img: readOfferImage(card, baseUrl)
    };
}
const EXTERNAL_PLATFORM_STORE_NAMES = {
    Epic: "Epic Games Store",
    GOG: "GOG",
    Windows: "Microsoft Store",
    AmazonGames: "Amazon Games App",
    Legacy: "Legacy Games"
};
const EXTERNAL_PLATFORM_SLUG_SUFFIXES = [
    [
        "Epic",
        "-epic"
    ],
    [
        "GOG",
        "-gog"
    ],
    [
        "Windows",
        "-microsoft"
    ],
    [
        "AmazonGames",
        "-aga"
    ],
    [
        "Legacy",
        "-legacy"
    ]
];
function detectExternalPlatform(href) {
    const slug = href.split('/claims/')[1]?.split('/dp/')[0]?.split('?')[0] ?? '';
    for (const [platform, suffix] of EXTERNAL_PLATFORM_SLUG_SUFFIXES){
        if (slug.endsWith(suffix)) return platform;
    }
    return null;
}
function hasPrimeMembership(doc) {
    if (doc.querySelector('[data-a-target="try-prime-button"]')) return false;
    return !Array.from(doc.querySelectorAll('button')).some((btn)=>(btn.textContent ?? '').trim().toLowerCase() === 'try prime');
}
const COLLECTED_LABELS = new Set([
    'collected',
    'eingesammelt',
    'obtenido',
    'récupéré',
    'raccolto',
    'geclaimd',
    'zebrane',
    'coletado',
    'recolhido',
    'hämtat',
    'toplandı',
    'تم الحصول عليها',
    '入手済み'
]);
function isCollectedOfferCard(card) {
    return Array.from(card.querySelectorAll('p')).some((p)=>COLLECTED_LABELS.has((p.textContent ?? '').trim().toLowerCase()));
}
async function claimOfferCard(card, clickFn, waitFn, timeoutMs = 5000, pollIntervalMs = 250) {
    const button = card.querySelector('button[data-a-target="FGWPOffer"]');
    if (!button) return "failed";
    const isCollected = ()=>isCollectedOfferCard(card);
    if (isCollected()) return "already-claimed";
    clickFn(button);
    const deadline = Date.now() + timeoutMs;
    while(Date.now() < deadline){
        if (isCollected()) return "claimed";
        await waitFn(pollIntervalMs);
    }
    return "failed";
}
function findGetGameButton(doc) {
    return doc.querySelector('button[data-a-target="buy-box_call-to-action"]') ?? findButtonByText(doc, 'Get game');
}
function claimPagePath(url) {
    return new URL(url).pathname.replace(/\/$/, '').replace(/\/details$/, '');
}
async function claimExternalOfferPage(findGetGameButton, clickFn, waitFn, getUrl, timeoutMs = 8000, pollIntervalMs = 250) {
    const button = await pollFor(findGetGameButton, waitFn, timeoutMs, pollIntervalMs);
    if (!button) return "failed";
    if (button.disabled) return "already-claimed";
    const startUrl = getUrl();
    clickFn(button);
    const deadline = Date.now() + timeoutMs;
    while(Date.now() < deadline){
        const currentUrl = getUrl();
        if (currentUrl !== startUrl) {
            return isClaimSuccessUrl(startUrl, currentUrl) ? "claimed" : "link-required";
        }
        if (!findGetGameButton()) return "claimed";
        await waitFn(pollIntervalMs);
    }
    return "failed";
}
async function pollFor(find, waitFn, timeoutMs, pollIntervalMs) {
    const maxAttempts = Math.max(1, Math.ceil(timeoutMs / pollIntervalMs));
    for(let attempt = 0; attempt < maxAttempts; attempt++){
        const found = find();
        if (found) return found;
        await waitFn(pollIntervalMs);
    }
    return find();
}
function isClaimSuccessUrl(startUrl, currentUrl) {
    const startPath = new URL(startUrl).pathname.replace(/\/$/, '');
    return new URL(currentUrl).pathname.replace(/\/$/, '') === `${startPath}/details`;
}
const LUNA_CLAIMS_URL = "https://luna.amazon.com/claims/home";
const LUNA_ORIGIN = "https://luna.amazon.com";
const LUNA_CLAIM_BASE = "https://luna.amazon.com/claims";
const REQUEST_TIMEOUT_MS = 15_000;
const LUNA_HOSTS = [
    "luna.amazon.com",
    ...LUNA_REGIONAL_HOSTS
];
const FREE_GAMES_QUERY = `query PrimeFreeGames($pageSize: Int) {
  currentUser { isSignedIn isAmazonPrime isTwitchPrime }
  games: items(collectionType: FREE_GAMES, pageSize: $pageSize) {
    items {
      id isFGWP isDirectEntitlement
      assets { title externalClaimLink cardMedia { defaultMedia { src1x } } }
      offers { id endTime offerSelfConnection { eligibility { offerState isClaimed canClaim } } }
    }
  }
}`;
function extractCsrfToken(html) {
    const input = html.match(/<input[^>]*name=["']csrf-key["'][^>]*>/i)?.[0];
    return input?.match(/value=["']([^"']+)["']/i)?.[1] ?? null;
}
function asObject(value) {
    return typeof value === "object" && value !== null ? value : null;
}
function readKnownEligibilities(item) {
    const offers = Array.isArray(item.offers) ? item.offers : [];
    const known = [];
    for (const offer of offers){
        const endTime = asObject(offer)?.endTime;
        const eligibility = asObject(asObject(asObject(offer)?.offerSelfConnection)?.eligibility);
        if (typeof eligibility?.isClaimed !== "boolean") continue;
        known.push({
            isLive: eligibility.offerState === "LIVE",
            isClaimed: eligibility.isClaimed,
            canClaim: typeof eligibility.canClaim === "boolean" ? eligibility.canClaim : null,
            endTime: typeof endTime === "string" ? endTime : null
        });
    }
    return known;
}
function toLunaClaimLink(externalClaimLink) {
    try {
        const path = new URL(externalClaimLink).pathname.replace(/^\/claims/, "").replace(/\/$/, "");
        return /^\/[^/]+\/dp\/[^/]+$/.test(path) ? `${LUNA_CLAIM_BASE}${path}` : null;
    } catch  {
        return null;
    }
}
function readEndDate(eligibilities) {
    for (const { endTime } of eligibilities){
        const end = endTime ? new Date(endTime) : null;
        if (end && !Number.isNaN(end.getTime())) return end.toISOString();
    }
    return null;
}
function readCanClaim(eligibilities) {
    const reported = eligibilities.flatMap((e)=>e.canClaim === null ? [] : [
            e.canClaim
        ]);
    return reported.length === 0 ? null : reported.some(Boolean);
}
function parseItem(raw) {
    const item = asObject(raw);
    const assets = asObject(item?.assets);
    const title = typeof assets?.title === "string" ? assets.title.trim() : "";
    if (!item || !title) return null;
    const claimLink = typeof assets?.externalClaimLink === "string" ? toLunaClaimLink(assets.externalClaimLink) : null;
    const img = asObject(asObject(assets?.cardMedia)?.defaultMedia)?.src1x;
    const known = readKnownEligibilities(item);
    const live = known.filter((e)=>e.isLive);
    const relevant = live.length > 0 ? live : known;
    const isClaimed = relevant.length === 0 ? null : relevant.some((e)=>e.isClaimed);
    const externalPlatform = claimLink ? detectExternalPlatform(claimLink) : null;
    const endDate = readEndDate(live);
    return {
        game: {
            title,
            platform: Platforms.PrimeGaming,
            link: claimLink ?? LUNA_CLAIMS_URL,
            img: typeof img === "string" && img ? img : "/icon/128.png",
            ...isClaimed === null ? {} : {
                claimed: isClaimed
            },
            ...endDate ? {
                endDate
            } : {},
            ...externalPlatform ? {
                store: EXTERNAL_PLATFORM_STORE_NAMES[externalPlatform]
            } : {}
        },
        isClaimed,
        isLive: live.length > 0,
        canClaim: readCanClaim(relevant),
        externalPlatform
    };
}
function parsePrimeOffers(payload) {
    const items = asObject(asObject(asObject(payload)?.data)?.games)?.items;
    if (!Array.isArray(items)) throw new Error("Prime Gaming offers response had an unexpected shape");
    return items.map(parseItem).filter((offer)=>offer !== null);
}
function readAccountStatus(currentUser, offers) {
    const user = asObject(currentUser);
    if (user?.isSignedIn === false) return "signed-out";
    if (user?.isSignedIn !== true) return "unknown";
    const lacksPrime = user.isAmazonPrime === false && user.isTwitchPrime === false;
    return lacksPrime && !offers.some((offer)=>offer.canClaim === true) ? "no-prime" : "unknown";
}
function parsePrimeLookup(payload) {
    const offers = parsePrimeOffers(payload);
    const status = readAccountStatus(asObject(asObject(payload)?.data)?.currentUser, offers);
    if (status !== "unknown") return {
        status
    };
    if (!offers.some((offer)=>offer.isClaimed !== null)) {
        throw new Error("Prime Gaming offers carried no per-user claim state (signed out?)");
    }
    return {
        status: "ok",
        offers
    };
}
async function fetchPrimeLookup(fetchImpl = fetch, lunaOrigin = LUNA_ORIGIN) {
    const page = await fetchImpl(`${lunaOrigin}/claims/home`, {
        credentials: "include",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    assertStoreOk(page, "Luna's claims page");
    const landedOrigin = lunaOriginOf(page);
    const csrfToken = extractCsrfToken(await page.text());
    if (!csrfToken) throw new Error("Luna claims page had no csrf token");
    const response = await fetchImpl(`${landedOrigin}/graphql`, {
        method: "POST",
        credentials: "include",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
            "content-type": "application/json",
            "csrf-token": csrfToken,
            "client-id": "CarboniteApp",
            "prime-gaming-language": "en-US"
        },
        body: JSON.stringify({
            operationName: "PrimeFreeGames",
            variables: {
                pageSize: 999
            },
            query: FREE_GAMES_QUERY
        })
    });
    assertStoreOk(response, "Luna's GraphQL API");
    return parsePrimeLookup(JSON.parse(await response.text()));
}
function lunaOriginOf(page) {
    if (!page.url) return LUNA_ORIGIN;
    const { host } = new URL(page.url);
    if (!LUNA_HOSTS.includes(host)) throw new StoreChangedError(`Luna's claims page ended up on ${host}`);
    return `https://${host}`;
}
function setControlledInputValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', {
        bubbles: true
    }));
}
function findInputByHint(root, hint) {
    const inputs = Array.from(root.querySelectorAll('input'));
    return inputs.find((el)=>{
        const haystack = [
            el.id,
            el.name,
            el.getAttribute('aria-label') ?? '',
            el.placeholder
        ].join(' ');
        return hint.test(haystack);
    }) ?? null;
}
function wait(ms) {
    return new Promise((resolve)=>setTimeout(resolve, ms));
}
function realClick(el) {
    if (globalThis.felGoodStopped) return;
    if (el === null) return;
    el.dispatchEvent(new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true
    }));
    el.dispatchEvent(new MouseEvent('mouseup', {
        bubbles: true,
        cancelable: true
    }));
    el.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        cancelable: true
    }));
}
function findButtonByText(root, text) {
    const target = text.trim().toLowerCase();
    const buttons = Array.from(root.querySelectorAll('button'));
    return buttons.find((btn)=>(btn.textContent ?? '').trim().toLowerCase() === target) ?? null;
}
const EPIC_BUY_BUTTON_SELECTOR = '[data-testid="purchase-cta-button"], button[class*="_sidebarBuyButton_"]';
function findEpicBuyButtonsByLabel(root, label) {
    const buttons = Array.from(root.querySelectorAll(EPIC_BUY_BUTTON_SELECTOR));
    return buttons.filter((btn)=>(btn.textContent ?? '').trim().toLowerCase() === label);
}
function findEpicBuyButtonByLabel(root, label) {
    return findEpicBuyButtonsByLabel(root, label)[0] ?? null;
}
function findEpicGetButton(root) {
    return findEpicBuyButtonByLabel(root, 'get') || findEpicBuyButtonByLabel(root, 'obtenir');
}
function isEpicGameOwned(root) {
    return countEpicOwnedButtons(root) > 0;
}
function countEpicOwnedButtons(root) {
    return ['in library','dans la bibliothèque','dans votre bibliothèque'].reduce((n,label)=>n+findEpicBuyButtonsByLabel(root,label).length,0);
}
function isCaptchaShown(root) {
    return Array.from(root.querySelectorAll('iframe[src*="hcaptcha.com"]')).some((frame)=>{
        const rect = frame.getBoundingClientRect();
        const view = frame.ownerDocument.defaultView;
        const isHidden = view?.getComputedStyle(frame).visibility === 'hidden';
        return rect.width > 0 && rect.height > 0 && !isHidden;
    });
}
function sameOriginFrameDocuments(root) {
    return Array.from(root.querySelectorAll('iframe')).flatMap((frame)=>{
        try {
            return frame.contentDocument ? [
                frame.contentDocument
            ] : [];
        } catch  {
            return [];
        }
    });
}
function findDeviceNotSupportedContinue(root) {
    const dialogs = Array.from(root.querySelectorAll('[role="dialog"]'));
    for (const dialog of dialogs){
        if (/not\s+(supported|compatible)/i.test(dialog.textContent ?? '')) {
            const button = findButtonByText(dialog, 'Continue');
            if (button) return button;
        }
    }
    return null;
}
const RETRY_DELAYS_MS = [
    2_000,
    5_000,
    10_000
];
class NetworkError extends Error {
    constructor(message, options){
        super(message, options);
        this.name = "NetworkError";
    }
}
class StoreChangedError extends Error {
    constructor(message){
        super(message);
        this.name = "StoreChangedError";
    }
}
function isRetryableStatus(status) {
    return status === 429 || status >= 500;
}
async function fetchWithRetry(input, init, delays = RETRY_DELAYS_MS, waitFn = wait) {
    let lastFailure = null;
    for(let attempt = 0;; attempt++){
        try {
            const response = await fetch(input, init);
            if (!isRetryableStatus(response.status) || attempt >= delays.length) return response;
            await response.body?.cancel().catch(()=>undefined);
            lastFailure = `${describeUrl(input)} answered ${response.status}`;
        } catch (error) {
            if (init?.signal?.aborted) throw stoppedByCaller(error, lastFailure);
            if (attempt >= delays.length) throw new NetworkError(messageOf(error), {
                cause: error
            });
            lastFailure = messageOf(error);
        }
        await waitFn(delays[attempt]);
        if (init?.signal?.aborted) throw stoppedByCaller(init.signal.reason, lastFailure);
    }
}
function stoppedByCaller(abortError, lastFailure) {
    const message = lastFailure ? `${lastFailure} (retried until the time limit)` : messageOf(abortError);
    return new NetworkError(message, {
        cause: abortError
    });
}
function messageOf(error) {
    return error instanceof Error ? error.message : String(error);
}
function describeUrl(input) {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    try {
        const url = new URL(href);
        return `${url.host}${url.pathname}`;
    } catch  {
        return href;
    }
}
function assertStoreOk(response, what) {
    if (response.ok) return response;
    const message = `${what} answered ${response.status}`;
    throw isRetryableStatus(response.status) ? new NetworkError(message) : new StoreChangedError(message);
}
function scrubText(text, maxLength) {
    const plain = text.replace(/\S+@\S+/g, "…").replace(/\S*:\/\/\S*|\S+\.[a-z]{2,}\/\S*/gi, "…").replace(/\s+/g, " ").trim();
    return plain.length > maxLength ? `${plain.slice(0, maxLength - 1)}…` : plain;
}
function readEpicLoginState(doc) {
    const attribute = doc.querySelector('egs-navigation')?.getAttribute('isloggedin');
    if (attribute == null) return null;
    return attribute === 'true';
}
const BUY_BUTTON_SELECTOR = 'button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"]';
const CONTENT_GATE_SELECTOR = 'section[data-testid="content-gate"]';
const GATE_LOADING_SELECTOR = '[data-testid="content-gate-loading"]';
const SECURITY_CHECK_SELECTOR = ".cf_challenge_container, #challenge-form, #challenge-running";
const SECURITY_CHECK_TITLE = /^just a moment/i;
const MAX_TEXT_LENGTH = 80;
const MIN_HEADING_LENGTH = 12;
function readEpicPage(doc) {
    if (isSecurityCheck(doc)) return {
        kind: "securityCheck"
    };
    if (readEpicLoginState(doc) === false) return {
        kind: "signedOut"
    };
    return readEpicPageContent(doc);
}
function readEpicPageContent(doc) {
    if (isSecurityCheck(doc)) return {
        kind: "securityCheck"
    };
    const gate = doc.querySelector(CONTENT_GATE_SELECTOR);
    if (gate) return {
        kind: "gate",
        heading: gateHeading(gate)
    };
    if (doc.querySelector(GATE_LOADING_SELECTOR)) return {
        kind: "loading"
    };
    const button = findEpicGetButton(doc);
    if (button) return {
        kind: "get",
        button
    };
    if (isEpicGameOwned(doc)) return {
        kind: "owned"
    };
    const label = buyButtonLabel(doc);
    if (label === null) return {
        kind: "unknown"
    };
    return label.toLowerCase() === "loading" ? {
        kind: "loading"
    } : {
        kind: "otherButton",
        label
    };
}
function isEpicUserCheck(state) {
    return state.kind === "gate" || state.kind === "securityCheck";
}
function isSecurityCheck(doc) {
    return SECURITY_CHECK_TITLE.test(doc.title.trim()) || doc.querySelector(SECURITY_CHECK_SELECTOR) !== null;
}
function gateHeading(gate) {
    const title = (gate.getAttribute("aria-label") ?? "").trim();
    const heading = leafTexts(gate).find((text)=>text !== title && text.length >= MIN_HEADING_LENGTH);
    return clean(heading ?? "");
}
function leafTexts(root) {
    return Array.from(root.querySelectorAll("*")).filter((element)=>element.children.length === 0).map((element)=>(element.textContent ?? "").replace(/\s+/g, " ").trim()).filter((text)=>text.length > 0);
}
function buyButtonLabel(doc) {
    const button = doc.querySelector(BUY_BUTTON_SELECTOR);
    return button ? clean(button.textContent ?? "") : null;
}
function clean(text) {
    return scrubText(text, MAX_TEXT_LENGTH);
}
const CONFIRMATION_TEXT = /merci pour votre commande|a été ajouté à votre bibliothèque|thanks for your order|it['’]s all yours|has been added to your library/i;
const LAUNCHER_PROMPT_SELECTOR = [
    "#launcher-onboard-install-prompt-title",
    "#launcher-onboard-rewards-intro-title",
    "#launcher-onboard-install-retry-title"
].join(", ");
function readEpicPurchaseDone(page, roots, ownedAtGet) {
    if (roots.some((root)=>CONFIRMATION_TEXT.test(renderedText(root)))) return "confirmed";
    if (roots.some((root)=>root.querySelector(LAUNCHER_PROMPT_SELECTOR) !== null)) return "launcher prompt";
    if (countEpicOwnedButtons(page) > ownedAtGet) return "In Library";
    return null;
}
function renderedText(doc) {
    return doc.body?.innerText ?? "";
}
const EPIC_API_URL = "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US";
const EPIC_PRODUCT_BASE = "https://store.epicgames.com";
const EPIC_FREE_GAMES_URL = "https://store.epicgames.com/en-US/free-games";
// Keep checkout labels readable by the parser. Language never sets the offer country.
function withEpicEnglishLocale(url) {
    try {
        const parsed = new URL(url);
        if (parsed.hostname.endsWith("epicgames.com")) {
            parsed.searchParams.set("lang", "en-US");
            return parsed.toString();
        }
    } catch  {}
    return url;
}
function resolveEpicSlug(game) {
    const candidates = [
        ...(game.catalogNs?.mappings ?? []).map((m)=>m?.pageSlug),
        ...(game.offerMappings ?? []).map((m)=>m?.pageSlug),
        game.productSlug
    ];
    for (const candidate of candidates){
        const slug = normalizeEpicSlug(candidate);
        if (slug) return slug;
    }
    return "";
}
function normalizeEpicSlug(raw) {
    const trimmed = (raw ?? "").trim().replace(/^\/+|\/+$/g, "");
    if (!trimmed) return "";
    return trimmed.split("/")[0] ?? "";
}
function partitionEpicPromotions(games) {
    const current = games.filter((game)=>game.price?.totalPrice?.discountPrice === 0 && (game.promotions?.promotionalOffers?.length ?? 0) > 0);
    const currentTitles = new Set(current.map((game)=>game.title));
    const future = games.filter((game)=>!currentTitles.has(game.title) && game.promotions?.upcomingPromotionalOffers?.[0]?.promotionalOffers?.[0]?.discountSetting?.discountPercentage === 0);
    return {
        current,
        future
    };
}
function formatEpicFreeGame(game, future) {
    const slug = resolveEpicSlug(game);
    const isEpicBundle = Array.isArray(game.categories) && game.categories.some((c)=>c?.path === "bundles");
    const path = isEpicBundle ? "bundle" : "p";
    const promo = (future ? game.promotions?.upcomingPromotionalOffers?.[0]?.promotionalOffers?.[0] : game.promotions?.promotionalOffers?.[0]?.promotionalOffers?.[0]) ?? {};
    return {
        title: game.title ?? "",
        platform: Platforms.Epic,
        link: slug ? `${EPIC_PRODUCT_BASE}/${path}/${slug}` : EPIC_FREE_GAMES_URL,
        img: game.keyImages?.find((img)=>img.type === "OfferImageWide")?.url || game.keyImages?.find((img)=>img.type === "Thumbnail")?.url || game.keyImages?.[0]?.url || "/icon/128.png",
        description: game.description ?? "",
        startDate: new Date(promo.startDate ?? 0).toISOString(),
        endDate: new Date(promo.endDate ?? 0).toISOString(),
        future
    };
}
const STEAM_GAMES_URL = "https://store.steampowered.com/search/?sort_by=Price_ASC&maxprice=free&category1=998&specials=1&ndl=1";
function addToCartInMainWorld(appId) {
    const fn = window.addToCart || window.AddToCart || window.g_cartAddToCart || window.g_AddToCart;
    if (typeof fn === "function") {
        try {
            fn(appId);
            return true;
        } catch (e) {
            console.error("addToCart call failed:", e);
            return false;
        }
    }
    const el = document.querySelector(`div.btn_addtocart a[href^="javascript:addToCart(${appId})"]`);
    if (el) {
        el.dispatchEvent(new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true
        }));
        el.dispatchEvent(new MouseEvent("mouseup", {
            bubbles: true,
            cancelable: true
        }));
        el.dispatchEvent(new MouseEvent("click", {
            bubbles: true,
            cancelable: true
        }));
        return true;
    }
    console.warn("No addToCart function or button found for", appId);
    return false;
}
const GOG_HOME_URL = "https://www.gog.com/";
const GOG_STATUS_URL = "https://www.gog.com/giveaway/status";
const GOG_CLAIM_URL = "https://www.gog.com/giveaway/claim";
const FALLBACK_IMAGE = "/icon/128.png";
const GOG_HOMEPAGE_URL = "https://www.gog.com/en/";
const STORE_STATE_PATTERN = /<script id="gogcom-store-state" type="application\/json">([\s\S]*?)<\/script>/;
const GIVEAWAY_SECTION_TYPE = "GIVEAWAY_SECTION";
function asRecord(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value;
}
function readString(source, keys) {
    for (const key of keys){
        const value = source[key];
        if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
}
function titleFromSlug(slug) {
    return slug.split(/[_-]+/).filter(Boolean).map((word)=>word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
function entryBody(entry) {
    return asRecord(asRecord(entry)?.body);
}
function keyPath(key) {
    return key.split("?")[0];
}
function findPageSections(state) {
    for (const [key, entry] of Object.entries(state)){
        if (!/\/v1\/pages\/[^/]+$/.test(keyPath(key))) continue;
        const sections = entryBody(entry)?.sections;
        if (Array.isArray(sections)) {
            return sections.map(asRecord).filter((s)=>s !== null);
        }
    }
    return null;
}
function findSectionProperties(state, sectionId) {
    const key = Object.keys(state).find((k)=>keyPath(k).endsWith(`/sections/${sectionId}`));
    return key ? asRecord(entryBody(state[key])?.properties) : null;
}
function toIsoDate(value) {
    const time = Date.parse(value);
    return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}
function parseGiveawayFromHomepage(html, now = new Date()) {
    const match = STORE_STATE_PATTERN.exec(html);
    if (!match) throw new StoreChangedError("GOG's homepage has no store state");
    const state = asRecord(JSON.parse(match[1]));
    const sections = state ? findPageSections(state) : null;
    if (!state || !sections) throw new StoreChangedError("GOG's homepage lists no page sections");
    const sectionId = sections.find((s)=>s.sectionType === GIVEAWAY_SECTION_TYPE)?.sectionId;
    if (typeof sectionId !== "string") return null;
    const properties = findSectionProperties(state, sectionId);
    if (!properties) throw new StoreChangedError("GOG's homepage lists a giveaway section without its data");
    const product = asRecord(properties.product);
    if (!product) return null;
    const endDate = toIsoDate(readString(properties, [
        "endDate"
    ]));
    if (endDate && Date.parse(endDate) <= now.getTime()) return null;
    const slug = readString(product, [
        "slug"
    ]);
    const title = readString(product, [
        "title"
    ]) || titleFromSlug(slug);
    if (!title) return null;
    return {
        title,
        platform: Platforms.GOG,
        link: slug ? `https://www.gog.com/en/game/${slug}` : GOG_HOME_URL,
        img: readString(product, [
            "coverHorizontal",
            "image"
        ]) || FALLBACK_IMAGE,
        ...endDate ? {
            endDate
        } : {}
    };
}
function parseJsonBody(body) {
    const trimmed = body.trim();
    if (!trimmed) return {};
    return JSON.parse(trimmed);
}
const JSON_REQUEST = {
    credentials: "include",
    headers: {
        Accept: "application/json"
    }
};
async function fetchGiveaway(fetchImpl = fetch) {
    const home = assertStoreOk(await fetchImpl(GOG_HOMEPAGE_URL, {
        credentials: "include"
    }), "GOG's homepage");
    const game = parseGiveawayFromHomepage(await home.text());
    const status = await fetchImpl(GOG_STATUS_URL, JSON_REQUEST);
    if (status.status === 401 || status.status === 403) {
        return {
            unauthorized: true,
            game,
            isClaimed: false
        };
    }
    if (status.status === 404) {
        return {
            unauthorized: false,
            game,
            isClaimed: false
        };
    }
    assertStoreOk(status, "GOG's giveaway status");
    const isClaimed = asRecord(parseJsonBody(await status.text()))?.isClaimed === true;
    return {
        unauthorized: false,
        game: game ? {
            ...game,
            claimed: isClaimed
        } : null,
        isClaimed
    };
}
async function claimGiveaway(fetchImpl = fetch) {
    try {
        const response = await fetchImpl(GOG_CLAIM_URL, {
            method: "GET",
            credentials: "include",
            headers: {
                Accept: "application/json"
            }
        });
        if (response.status === 401 || response.status === 403) return "unauthorized";
        if (!response.ok) {
            console.error(`[gog] claim responded ${response.status}`);
            return "failed";
        }
        const body = parseJsonBody(await response.text());
        const record = asRecord(body);
        if (!record || Object.keys(record).length === 0) return "claimed";
        const message = readString(record, [
            "message"
        ]);
        if (/already\s+claimed/i.test(message)) return "already-claimed";
        console.warn(`[gog] unexpected claim response: ${message || JSON.stringify(record)}`);
        return "failed";
    } catch (error) {
        console.error("[gog] claim request failed:", error);
        return "failed";
    }
}

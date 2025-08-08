## Cookie Consent Plugin

A lightweight, framework-agnostic cookie consent system you can drop into any site. It shows a banner, lets users manage preferences (necessary, analytics, marketing), stores consent in a cookie, provides a settings modal, exposes a small JS API, and automatically activates deferred scripts by category.

### Features
- Necessary/Analytics/Marketing categories (extensible)
- Accept all, Reject non-essential, Customize
- Preferences modal with toggles
- Stores consent in a cookie with optional expiry
- Small public API on `window.CookieConsent`
- Auto-activates scripts tagged with `data-cookie-category` once consent is granted
- Accessible semantics and keyboard-friendly

### Quick start

1) Include the CSS and JS in your page:

```html
<link rel="stylesheet" href="/src/cookie-consent.css" />
<script defer src="/src/cookie-consent.js"></script>
```

2) Initialize after load (optional — auto-inits by default):

```html
<script>
  window.addEventListener('DOMContentLoaded', function () {
    window.CookieConsent.init({
      policyUrl: '/privacy',
      brandName: 'Your Brand',
      cookieName: 'cc_prefs',
      expireDays: 180,
      categories: [
        { key: 'necessary', label: 'Necessary', description: 'Required for basic site functionality', required: true },
        { key: 'analytics', label: 'Analytics', description: 'Helps us improve the site' },
        { key: 'marketing', label: 'Marketing', description: 'Personalized ads and tracking' }
      ]
    });
  });
}</script>
```

3) Defer third-party scripts until consent using `type="text/plain"` and a category:

```html
<script type="text/plain" data-cookie-category="analytics">
  // Example: Google Analytics (use your own snippet)
  console.log('Analytics loaded');
</script>
```

When the user consents to `analytics`, the plugin will convert and execute the script automatically.

### Public API

The plugin exposes `window.CookieConsent` with:

- `init(options?: InitOptions): void`
- `show(): void` / `hide(): void`
- `openSettings(): void`
- `hasConsent(categoryKey: string): boolean`
- `getPreferences(): ConsentPreferences`
- `on(event: 'initialized'|'consentChanged', handler: (prefs: ConsentPreferences) => void): () => void` (returns unsubscribe)

Types (informal):

```ts
type Category = { key: string; label: string; description?: string; required?: boolean };
type InitOptions = {
  policyUrl?: string;
  brandName?: string;
  cookieName?: string; // default: 'cc_prefs'
  expireDays?: number; // default: 180
  categories?: Category[]; // default provided
  autoInit?: boolean; // default: true
};

type ConsentPreferences = {
  timestamp: number;
  consent: Record<string, boolean>; // key -> allowed
};
```

### Marking elements by category

- Scripts: use `type="text/plain"` and `data-cookie-category="analytics"`.
- Iframes or other elements: add `data-cookie-category` and `data-cookie-src` attributes; the plugin will swap `src` from `data-cookie-src` on consent.

```html
<iframe
  title="YouTube"
  data-cookie-category="marketing"
  data-cookie-src="https://www.youtube.com/embed/xyz"
  width="560" height="315" frameborder="0"
></iframe>
```

### Development demo

Open `public/index.html` in a local server (e.g., `npx serve public` or your framework’s dev server) to see the banner and modal.

### Notes

- This is not a legal opinion. Ensure your usage complies with GDPR/CCPA and your jurisdiction. Customize copy and categories accordingly.
- If you use a bundler, you can import `src/cookie-consent.js` as-is or wrap it as needed.



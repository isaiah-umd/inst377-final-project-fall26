# LabelLens

LabelLens helps campus shoppers read skincare labels before buying. Search Open Beauty Facts by product name or barcode, highlight ingredients in your watch categories, compare two saved labels, and see shared flagged ingredients in a morning or evening routine. The dictionary describes ingredients and user preferences. It does not predict reactions.

**Target browsers** include current desktop Chrome, Edge, Firefox and Safari, Safari on iOS, and Chrome on Android. The layouts support narrow screens and keyboard input. These are compatibility targets pending the team’s device checks.

[Developer manual](#developer-manual) · [Team release guide](docs/release.md) · [Team repository](https://github.com/isaiah-umd/inst377-final-project-fall26)

## Developer manual

### Install and run

Use Node.js 24 and npm. From the project root run `npm ci` to install dependencies. Express serves the HTML, CSS, and JavaScript in public directly.

Copy .env.example to .env. For a classroom walkthrough set DEMO_MODE=true and run `npm start`. Open http://localhost:3000, choose Checker, and search for cream. The two teaching labels share Parfum so the routine overlap is reproducible. Demo data is stored in process memory.

For live mode, run [the schema and seed SQL](docs/schema.sql) in your Supabase project's SQL editor. Set SUPABASE_URL to its project URL and SUPABASE_KEY to its **server-only service role or secret key**. Set DEMO_MODE=false and restart. PORT defaults to 3000. Keep .env out of Git.

### Design and ownership

Its root CommonJS Express entry, static public directory, Supabase client and Node Vercel build preserve the course structure. The four HTML pages use ordinary links. In public/checker.js, jQuery updates the ingredient list and routine board, and Chart.js plots category counts. Both libraries are served by Express from installed npm packages. Responsive CSS, text category labels and ordered ingredient lists support in-store use.

All application data flows through Fetch to Express. The server owns provider headers, seven-day barcode caching, validation and dictionary matching. The raw product snapshot remains in Postgres, so dictionary edits take effect when reading a label. Personal rows are scoped by a hash of a random, server-issued HttpOnly cookie. RLS and revoked browser-role grants restrict direct table access. This implements anonymous use through an app cookie in place of the proposal’s Supabase Auth flow. Losing that cookie loses access to the saved routine. The course starter uses JavaScript.

### Project layout

```
index.js             Express app: /api routes, static files and the two library routes
server/catalog.js    Calls Open Beauty Facts, or returns the demo products in demo mode
server/errors.js     fail() and sendError() so every route reports errors the same way
server/labels.js     Watch list categories and the ingredient matcher
server/store.js      read, put and remove for Supabase, or for memory in demo mode
server/demo.js       Fictional teaching products and ingredient flags
public/              HTML pages, style.css and checker.js
test/app.test.js     Tests run by npm test
docs/                Schema SQL, manual and release guide
```

### Server API

All paths below are relative to the same origin. Requests with bodies use application/json. Session, lookup and list responses are JSON.

| Method and path | Input and result |
|---|---|
| GET /api/session | Initializes the anonymous browser cookie. Returns demo status and supported category names. Call before private routes. |
| GET /api/search?q=cream | Accepts 2–80 characters. Calls the Open Beauty Facts search endpoint and returns up to ten name, brand and barcode summaries. |
| GET /api/product?barcode=8410757001090 | Accepts 4–14 digits. Reads the cache, fetches a missing or stale label from the provider, saves it and returns label-order ingredients with dictionary matches. |
| GET /api/avoid-list | Reads the current visitor’s selected category names. |
| PUT /api/avoid-list | Replaces preferences with the categories array in the request object. Returns the saved selection. |
| GET /api/routine | Returns the visitor’s saved slot and product pairs, including ingredient matches. |
| POST /api/routine | Takes barcode and slot (Morning or Evening). Saves an already looked-up product. Duplicate saves are idempotent. Returns 204. |
| DELETE /api/routine | Takes the same barcode and slot. Removes the matching item and returns 204. |

Invalid inputs return 400. Missing session cookies return 401 on private routes. Missing products return 404, provider failures return 502 and database failures return 503. No frontend code receives the Supabase key.

### Tests and deployment

Run `npm test` after installing dependencies. Node’s test runner starts a temporary Express server with the demo adapter and exercises lookup, matching, validation, visitor isolation and routine writes. See the [release guide](docs/release.md) for real-service and browser checks.

In Vercel import the team repository, select its root, use the included vercel.json and configure both Supabase variables before deploying. The Node builder includes the public pages and browser libraries. Demo mode is disabled on Vercel. Redeploy after changes to production environment variables.

### Known limitations and roadmap

Open Beauty Facts labels can be absent, out of date, multilingual or differently punctuated. Exact dictionary matching intentionally covers a small vocabulary. A zero count means no recognized match. Check the physical label. Search results are fetched on demand. Cache expiry requires a fresh provider response. Demo mode has two fictional records and resets on restart.

Next iterations should prioritize reviewing aliases against real labels, measuring cache behavior under provider outages, and testing screen readers and physical mobile devices. Cross-device routines would require an account recovery or linking flow.

Product data courtesy of [Open Beauty Facts](https://world.openbeautyfacts.org/data) under the Open Database License. Product photographs are credited to the catalog contributors and subject to its image terms.

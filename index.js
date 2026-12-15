require("dotenv").config({ quiet: true });
const express = require("express");
const path = require("node:path");
const { randomBytes, createHash } = require("node:crypto");
const { createStore } = require("./server/store");
const { categories, analyze } = require("./server/labels");
const fixtures = require("./server/demo");
const app = express();
const demo = process.env.DEMO_MODE === "true" && !process.env.VERCEL;
let db;
function store() {
  if (!db) db = createStore(demo);
  return db;
}

function validBarcode(value) {
  return typeof value === "string" && /^\d{4,14}$/.test(value);
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
async function provider(route) {
  let response;
  try {
    response = await fetch("https://world.openbeautyfacts.org" + route, {
      headers: {
        "User-Agent":
          "LabelLens/1.0 (INST377; github.com/isaiah-umd/inst377-final-project-fall26)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12000),
    });
    if (response.ok) return await response.json();
  } catch {
    fail(502, "The label catalog is unavailable. Try again later.");
  }
  if (response.status === 404)
    fail(404, "Product unavailable. Check the package label.");
  fail(502, "The label catalog is busy. Try again later.");
}
app.use(express.json({ limit: "8kb" }));
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    !["GET", "HEAD"].includes(req.method) &&
    req.get("sec-fetch-site") === "cross-site"
  )
    return res.sendStatus(403);
  next();
});
function owner(req) {
  const token = /(?:^|;\s*)ll_session=([a-f0-9]{64})(?:;|$)/.exec(
    req.headers.cookie || "",
  )?.[1];
  if (!token) fail(401, "Enable cookies and reload to use your routine.");
  return createHash("sha256").update(token).digest("hex");
}
app.get("/api/session", (req, res) => {
  try {
    owner(req);
  } catch {
    res.cookie("ll_session", randomBytes(32).toString("hex"), {
      httpOnly: true,
      sameSite: "strict",
      secure: Boolean(process.env.VERCEL),
      maxAge: 31536000000,
    });
  }
  res.json({ demo, categories });
});
app.get("/api/search", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q.length < 2 || q.length > 80) fail(400, "Enter a product name between 2 and 80 characters.");
  const params = new URLSearchParams({
    search_terms: q,
    search_simple: "1",
    action: "process",
    json: "1",
    page_size: "10",
    fields: "code,product_name,brands,ingredients_text",
  });
  const rows = demo
    ? fixtures.products.filter((p) =>
        p.product_name.toLowerCase().includes(q.toLowerCase()),
      )
    : (await provider("/cgi/search.pl?" + params)).products;
  if (!Array.isArray(rows)) fail(502, "Catalog returned an unreadable result.");
  const flags = await store().read("ingredient_flags");
  res.json(
    rows
      .filter((p) => validBarcode(p.code))
      .map((p) => ({
        barcode: p.code,
        name: p.product_name || p.code,
        brand: p.brands || "",
        hasIngredients: Boolean(p.ingredients_text?.trim()),
        categories: analyze(p.ingredients_text, flags).map(item => item.category).filter(Boolean),
      })),
  );
});
async function decorate(raw) {
  return {
    ...raw,
    ingredients: analyze(raw.raw, await store().read("ingredient_flags")),
  };
}
app.get("/api/product", async (req, res) => {
  const code = req.query.barcode;
  if (!validBarcode(code)) fail(400, "Enter a barcode with 4 to 14 digits.");
  const [hit] = await store().read("products_cache", { barcode: code });
  if (hit && Date.now() - Date.parse(hit.fetched_at) < 7 * 86400000)
    return res.json(await decorate(hit.product));
  const p = demo
    ? fixtures.products.find((p) => p.code === code)
    : (
        await provider(
          "/api/v2/product/" +
            code +
            ".json?fields=code,product_name,brands,ingredients_text,image_front_url",
        )
      ).product;
  if (!p) fail(404, "Product unavailable. Check the package label.");
  const product = {
    barcode: code,
    name: p.product_name || code,
    brand: p.brands || "",
    raw: p.ingredients_text || "",
    image: p.image_front_url || "",
  };
  await store().put(
    "products_cache",
    { barcode: code, product, fetched_at: new Date().toISOString() },
    "barcode",
  );
  res.json(await decorate(product));
});
app.get("/api/avoid-list", async (req, res) => {
  const rows = await store().read("avoid_lists", { owner: owner(req) });
  res.json(rows.length ? rows[0].categories : []);
});

app.put("/api/avoid-list", async (req, res) => {
  const selected = req.body?.categories;
  if (!Array.isArray(selected) || selected.length > categories.length ||
      !selected.every(category => categories.includes(category))) {
    return res.status(400).json({ error: "Choose categories from the watch list." });
  }
  const unique = [...new Set(selected)];
  await store().put("avoid_lists", { owner: owner(req), categories: unique }, "owner");
  res.json(unique);
});

app.get("/api/routine", async (req, res) => {
  const rows = await store().read("routine_items", { owner: owner(req) });
  const flags = await store().read("ingredient_flags");
  const routine = [];
  for (const row of rows) {
    const [cached] = await store().read("products_cache", { barcode: row.barcode });
    const product = cached.product;
    routine.push({ slot: row.slot, product: { ...product, ingredients: analyze(product.raw, flags) } });
  }
  res.json(routine);
});

function routineItem(req) {
  const { barcode, slot } = req.body || {};
  if (!validBarcode(barcode) || !["Morning", "Evening"].includes(slot)) {
    fail(400, "Choose a product and a morning or evening slot.");
  }
  return { owner: owner(req), barcode, slot };
}

app.post("/api/routine", async (req, res) => {
  const item = routineItem(req);
  const products = await store().read("products_cache", { barcode: item.barcode });
  if (!products.length) return res.status(404).json({ error: "Look up this product first." });
  await store().put("routine_items", item, "owner,slot,barcode");
  res.sendStatus(204);
});

app.delete("/api/routine", async (req, res) => {
  await store().remove("routine_items", routineItem(req));
  res.sendStatus(204);
});
// Serve only the two browser library files installed by npm.
app.get("/libraries/jquery.js", (req, res) => res.sendFile(require.resolve("jquery")));
app.get("/libraries/chart.js", (req, res) => {
  const chartFolder = path.dirname(require.resolve("chart.js"));
  res.sendFile(path.join(chartFolder, "chart.umd.min.js"));
});
app.use((err, req, res, next) => {
  const status = err.status || 503;
  const message = status === 503 ? "Storage is unavailable. Check the server configuration." : err.message;
  res.status(status).json({ error: message });
});
if (require.main === module)
  app.listen(process.env.PORT || 3000, () =>
    console.log("LabelLens listening on port " + (process.env.PORT || 3000)),
  );
module.exports = app;

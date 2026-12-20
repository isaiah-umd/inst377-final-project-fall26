// LabelLens server. Express serves the pages in public and the JSON API under /api.
require("dotenv").config({ quiet: true });
const express = require("express");
const path = require("node:path");
const crypto = require("node:crypto");
const { createStore } = require("./server/store");
const { categories, analyze } = require("./server/labels");
const { searchCatalog, findProduct } = require("./server/catalog");
const { fail, sendError } = require("./server/errors");

const app = express();

// Demo mode uses fake products and memory storage. It is never allowed on Vercel.
const demo = process.env.DEMO_MODE === "true" && !process.env.VERCEL;
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
const ONE_YEAR = 365 * 24 * 60 * 60 * 1000;

// The store is made the first time a route needs it.
let db = null;
function getStore() {
  if (db === null) db = createStore(demo);
  return db;
}

function isValidBarcode(value) {
  return typeof value === "string" && /^\d{4,14}$/.test(value);
}

// Reads the session cookie and returns a hash of it, or null if there is no cookie.
// The hash is the visitor id stored in the database, so the raw cookie never is.
function readOwner(req) {
  const cookies = req.headers.cookie || "";
  const match = cookies.match(/(?:^|;\s*)ll_session=([a-f0-9]{64})(?:;|$)/);
  if (!match) return null;
  return crypto.createHash("sha256").update(match[1]).digest("hex");
}

// Same as readOwner, but stops the request if the visitor has no cookie.
function requireOwner(req) {
  const owner = readOwner(req);
  if (owner === null) {
    fail(401, "Enable cookies and reload to use your routine.");
  }
  return owner;
}

// Adds the dictionary matches to a saved product.
async function addIngredients(product) {
  const flags = await getStore().read("ingredient_flags");
  return { ...product, ingredients: analyze(product.raw, flags) };
}

// Checks the body of a routine request and returns the row to save or delete.
function readRoutineItem(req) {
  const body = req.body || {};
  const owner = requireOwner(req);
  if (!isValidBarcode(body.barcode) || !["Morning", "Evening"].includes(body.slot)) {
    fail(400, "Choose a product and a morning or evening slot.");
  }
  return { owner: owner, barcode: body.barcode, slot: body.slot };
}

app.use(express.json({ limit: "8kb" }));
app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));

// Rules for every API route.
app.use("/api", function (req, res, next) {
  res.set("Cache-Control", "no-store");

  // Block writes that come from other websites.
  const isWrite = req.method !== "GET" && req.method !== "HEAD";
  if (isWrite && req.get("sec-fetch-site") === "cross-site") {
    return res.sendStatus(403);
  }
  next();
});

// Gives the browser a session cookie if it does not have one yet.
app.get("/api/session", function (req, res) {
  if (readOwner(req) === null) {
    res.cookie("ll_session", crypto.randomBytes(32).toString("hex"), {
      httpOnly: true,
      sameSite: "strict",
      secure: Boolean(process.env.VERCEL),
      maxAge: ONE_YEAR,
    });
  }
  res.json({ demo: demo, categories: categories });
});

// Search by product name.
app.get("/api/search", async function (req, res) {
  try {
    const text = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (text.length < 2 || text.length > 80) {
      fail(400, "Enter a product name between 2 and 80 characters.");
    }

    const products = await searchCatalog(text, demo);
    const flags = await getStore().read("ingredient_flags");

    const results = [];
    for (const product of products) {
      if (!isValidBarcode(product.code)) continue;

      const found = [];
      for (const item of analyze(product.ingredients_text, flags)) {
        if (item.category) found.push(item.category);
      }

      results.push({
        barcode: product.code,
        name: product.product_name || product.code,
        brand: product.brands || "",
        hasIngredients: Boolean(product.ingredients_text && product.ingredients_text.trim()),
        categories: found,
      });
    }
    res.json(results);
  } catch (error) {
    sendError(res, error);
  }
});

// Look up one product by barcode. Saved copies are reused for seven days.
app.get("/api/product", async function (req, res) {
  try {
    const code = req.query.barcode;
    if (!isValidBarcode(code)) {
      fail(400, "Enter a barcode with 4 to 14 digits.");
    }

    const saved = await getStore().read("products_cache", { barcode: code });
    if (saved.length > 0) {
      const age = Date.now() - Date.parse(saved[0].fetched_at);
      if (age < SEVEN_DAYS) {
        return res.json(await addIngredients(saved[0].product));
      }
    }

    const found = await findProduct(code, demo);
    if (!found) {
      fail(404, "Product unavailable. Check the package label.");
    }

    const product = {
      barcode: code,
      name: found.product_name || code,
      brand: found.brands || "",
      raw: found.ingredients_text || "",
      image: found.image_front_url || "",
    };
    await getStore().put(
      "products_cache",
      { barcode: code, product: product, fetched_at: new Date().toISOString() },
      "barcode"
    );
    res.json(await addIngredients(product));
  } catch (error) {
    sendError(res, error);
  }
});

// The categories this visitor is watching.
app.get("/api/avoid-list", async function (req, res) {
  try {
    const rows = await getStore().read("avoid_lists", { owner: requireOwner(req) });
    res.json(rows.length > 0 ? rows[0].categories : []);
  } catch (error) {
    sendError(res, error);
  }
});

// Replaces the watched categories.
app.put("/api/avoid-list", async function (req, res) {
  try {
    const owner = requireOwner(req);
    const chosen = req.body ? req.body.categories : null;

    let valid = Array.isArray(chosen) && chosen.length <= categories.length;
    if (valid) {
      for (const category of chosen) {
        if (!categories.includes(category)) valid = false;
      }
    }
    if (!valid) {
      fail(400, "Choose categories from the watch list.");
    }

    const unique = [...new Set(chosen)];
    await getStore().put("avoid_lists", { owner: owner, categories: unique }, "owner");
    res.json(unique);
  } catch (error) {
    sendError(res, error);
  }
});

// The products this visitor saved to their morning and evening routine.
app.get("/api/routine", async function (req, res) {
  try {
    const rows = await getStore().read("routine_items", { owner: requireOwner(req) });
    const flags = await getStore().read("ingredient_flags");

    const routine = [];
    for (const row of rows) {
      const saved = await getStore().read("products_cache", { barcode: row.barcode });
      // Skip the item if its product copy is gone.
      if (saved.length === 0) continue;

      const product = saved[0].product;
      routine.push({
        slot: row.slot,
        product: { ...product, ingredients: analyze(product.raw, flags) },
      });
    }
    res.json(routine);
  } catch (error) {
    sendError(res, error);
  }
});

// Saves a product to the routine. Saving the same one twice is fine.
app.post("/api/routine", async function (req, res) {
  try {
    const item = readRoutineItem(req);
    const saved = await getStore().read("products_cache", { barcode: item.barcode });
    if (saved.length === 0) {
      return res.status(404).json({ error: "Look up this product first." });
    }
    await getStore().put("routine_items", item, "owner,slot,barcode");
    res.sendStatus(204);
  } catch (error) {
    sendError(res, error);
  }
});

app.delete("/api/routine", async function (req, res) {
  try {
    const item = readRoutineItem(req);
    await getStore().remove("routine_items", item);
    res.sendStatus(204);
  } catch (error) {
    sendError(res, error);
  }
});

// Send only the two browser libraries that npm installed.
app.get("/libraries/jquery.js", function (req, res) {
  res.sendFile(require.resolve("jquery"));
});

app.get("/libraries/chart.js", function (req, res) {
  const folder = path.dirname(require.resolve("chart.js"));
  res.sendFile(path.join(folder, "chart.umd.min.js"));
});

// Catches errors that Express finds itself, like a body that is not valid JSON.
app.use(function (err, req, res, next) {
  sendError(res, err);
});

const port = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(port, function () {
    console.log("LabelLens listening on port " + port);
  });
}

module.exports = app;

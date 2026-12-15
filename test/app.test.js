const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
process.env.DEMO_MODE = "true";
const app = require("../index");
const { analyze } = require("../server/labels");
let server, base;
before(async () => {
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise((resolve) => server.close(resolve)));
test("parser preserves order, punctuation variants and missing labels", () => {
  const flags = [
    {
      name: "Alcohol Denat.",
      category: "Drying alcohols",
      note: "Denatured alcohol.",
    },
  ];
  assert.deepEqual(analyze("", flags), []);
  assert.deepEqual(
    analyze("Ingredients: Aqua, alcohol denat; Cetyl Alcohol", flags).map(
      (x) => x.category,
    ),
    [null, "Drying alcohols", null],
  );
});
test("name search, label analysis, private preferences and idempotent routine writes", async () => {
  const session = async () =>
    (await fetch(base + "/api/session")).headers
      .get("set-cookie")
      .split(";")[0];
  const cookie = await session(),
    other = await session();
  async function call(path, method = "GET", body, visitor = cookie) {
    const r = await fetch(base + "/api/" + path, {
      method,
      headers: { cookie: visitor, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    assert.ok(r.ok, method + " " + path + " " + r.status);
    return r.status === 204 ? null : r.json();
  }
  const hits = await call("search?q=cream");
  assert.equal(hits.length, 2);
  const product = await call("product?barcode=" + hits[0].barcode);
  assert.equal(product.ingredients[2].category, "Fragrance");
  await call("avoid-list", "PUT", { categories: ["Fragrance"] });
  assert.deepEqual(await call("avoid-list"), ["Fragrance"]);
  assert.deepEqual(await call("avoid-list", "GET", undefined, other), []);
  const item = { slot: "Morning", barcode: product.barcode };
  await call("routine", "POST", item);
  await call("routine", "POST", item);
  assert.equal((await call("routine")).length, 1);
  assert.deepEqual(await call("routine", "GET", undefined, other), []);
  await call("routine", "DELETE", item);
  assert.deepEqual(await call("routine"), []);
  assert.equal((await fetch(base + "/api/product?barcode=abc")).status, 400);
  assert.equal(
    (await fetch(base + "/api/product?barcode=00009999")).status,
    404,
  );
  for (const path of [
    "/",
    "/checker",
    "/about",
    "/help",
    "/checker.js",
    "/libraries/jquery.js",
    "/libraries/chart.js",
    "/style.css",
  ])
    assert.equal((await fetch(base + path)).status, 200);
});

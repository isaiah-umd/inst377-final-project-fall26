// Talks to Open Beauty Facts. In demo mode it uses the fake products in demo.js instead.
const { fail } = require("./errors");
const demoData = require("./demo");

const CATALOG_URL = "https://world.openbeautyfacts.org";
const USER_AGENT =
  "LabelLens/1.0 (INST377; github.com/isaiah-umd/inst377-final-project-fall26)";

// Calls the catalog and returns the parsed JSON.
async function callCatalog(route) {
  let response;
  try {
    response = await fetch(CATALOG_URL + route, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (response.ok) {
      return await response.json();
    }
  } catch (error) {
    fail(502, "The label catalog is unavailable. Try again later.");
  }

  if (response.status === 404) {
    fail(404, "Product unavailable. Check the package label.");
  }
  fail(502, "The label catalog is busy. Try again later.");
}

// Returns a list of products whose name matches the search text.
async function searchCatalog(text, demo) {
  let products;

  if (demo) {
    products = [];
    for (const product of demoData.products) {
      if (product.product_name.toLowerCase().includes(text.toLowerCase())) {
        products.push(product);
      }
    }
  } else {
    const params = new URLSearchParams({
      search_terms: text,
      search_simple: "1",
      action: "process",
      json: "1",
      page_size: "10",
      fields: "code,product_name,brands,ingredients_text",
    });
    const data = await callCatalog("/cgi/search.pl?" + params);
    products = data.products;
  }

  if (!Array.isArray(products)) {
    fail(502, "Catalog returned an unreadable result.");
  }
  return products;
}

// Returns one product for a barcode, or undefined if the catalog does not have it.
async function findProduct(code, demo) {
  if (demo) {
    return demoData.products.find((product) => product.code === code);
  }
  const fields = "code,product_name,brands,ingredients_text,image_front_url";
  const data = await callCatalog("/api/v2/product/" + code + ".json?fields=" + fields);
  return data.product;
}

module.exports = { searchCatalog, findProduct };

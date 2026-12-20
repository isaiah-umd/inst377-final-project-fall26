// Teaching fixtures. These fictional formulas are never returned by the live catalog.
const products = [
  {
    code: "00000001",
    product_name: "Meadow hand cream",
    brands: "Teaching sample",
    ingredients_text: "Aqua, Glycerin, Parfum, Lavender Oil",
  },
  {
    code: "00000002",
    product_name: "Citrus cream cleanser",
    brands: "Teaching sample",
    ingredients_text: "Aqua, Sodium Lauryl Sulfate, Parfum",
  },
];

// Stand-in for the ingredient_flags table.
const flags = [
  { name: "Parfum", category: "Fragrance", note: "A label name for added scent." },
  { name: "Lavender Oil", category: "Essential oils", note: "An oil obtained from lavender." },
  { name: "Sodium Lauryl Sulfate", category: "Sulfates", note: "A cleansing ingredient." },
];

module.exports = { products, flags };

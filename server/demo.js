// Teaching fixtures. These fictional formulas are never returned by the live adapter.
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
const flags = [
  ["Parfum", "Fragrance", "A label name for added scent."],
  ["Lavender Oil", "Essential oils", "An oil obtained from lavender."],
  ["Sodium Lauryl Sulfate", "Sulfates", "A cleansing ingredient."],
].map(([name, category, note]) => ({ name, category, note }));
module.exports = { products, flags };

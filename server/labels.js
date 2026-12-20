// The categories a visitor can choose to watch.
const categories = ["Fragrance", "Drying alcohols", "Essential oils", "Sulfates"];

// Makes names easy to compare: lowercase, no periods, single spaces.
function makeKey(name) {
  return name.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
}

// Splits an ingredient list and marks each ingredient that is in the flags table.
// Keeps the order printed on the label.
function analyze(raw, flags) {
  const lookup = new Map();
  for (const flag of flags) {
    lookup.set(makeKey(flag.name), flag);
  }

  // Some labels start with the word "Ingredients:", so remove it.
  const text = (raw || "").replace(/^ingredients\s*:\s*/i, "");
  const pieces = text.split(/[,;\n]/);

  const results = [];
  for (const piece of pieces) {
    const name = piece.trim();
    if (name === "") continue;

    const flag = lookup.get(makeKey(name));
    results.push({
      name: name,
      category: flag ? flag.category : null,
      note: flag ? flag.note : "",
    });
  }
  return results;
}

module.exports = { categories, analyze };

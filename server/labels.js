const categories = [
  "Fragrance",
  "Drying alcohols",
  "Essential oils",
  "Sulfates",
];
function key(name) {
  return name.toLowerCase().replace(/[.]/g, "").replace(/\s+/g, " ").trim();
}
function analyze(raw, flags) {
  const dictionary = new Map(flags.map((flag) => [key(flag.name), flag]));
  return (raw || "")
    .replace(/^ingredients\s*:\s*/i, "")
    .split(/[,;\n]/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => {
      const flag = dictionary.get(key(name));
      return { name, category: flag?.category || null, note: flag?.note || "" };
    });
}
module.exports = { categories, analyze };

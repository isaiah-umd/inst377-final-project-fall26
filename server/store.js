const { createClient } = require("@supabase/supabase-js");
function createStore(demo) {
  if (demo) {
    const tables = new Map();
    function table(name) {
      if (!tables.has(name)) tables.set(name, []);
      return tables.get(name);
    }
    const matches = (row, filter) =>
      Object.entries(filter).every(([k, v]) => row[k] === v);
    return {
      async read(name, filter = {}) {
        if (name === "ingredient_flags") return require("./demo").flags;
        return table(name).filter((row) => matches(row, filter));
      },
      async put(name, row, keys) {
        const filter = Object.fromEntries(
          keys.split(",").map((k) => [k, row[k]]),
        );
        const existing = table(name).find((item) => matches(item, filter));
        if (existing) Object.assign(existing, row);
        else table(name).push(row);
      },
      async remove(name, filter) {
        tables.set(
          name,
          table(name).filter((row) => !matches(row, filter)),
        );
      },
    };
  }
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
    auth: { persistSession: false },
  });
  async function result(query) {
    const { data, error } = await query;
    if (error) throw new Error("Database request failed");
    return data;
  }
  return {
    read: (name, filter = {}) =>
      result(
        db
          .from(name)
          .select("*")
          .match(filter)
          .order(
            name === "routine_items"
              ? "barcode"
              : Object.keys(filter)[0] || "name",
          ),
      ),
    put: (name, row, keys) =>
      result(db.from(name).upsert(row, { onConflict: keys })),
    remove: (name, filter) => result(db.from(name).delete().match(filter)),
  };
}
module.exports = { createStore };

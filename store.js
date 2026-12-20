// The store has three methods: read, put and remove.
// Live mode uses Supabase. Demo mode keeps everything in memory.
const { createClient } = require("@supabase/supabase-js");
const demoData = require("./demo");

// True when every key in the filter has the same value in the row.
function rowMatches(row, filter) {
  for (const key of Object.keys(filter)) {
    if (row[key] !== filter[key]) return false;
  }
  return true;
}

function createDemoStore() {
  const tables = {};

  function getTable(name) {
    if (!tables[name]) tables[name] = [];
    return tables[name];
  }

  return {
    async read(name, filter = {}) {
      if (name === "ingredient_flags") return demoData.flags;
      return getTable(name).filter((row) => rowMatches(row, filter));
    },

    // keyList is a comma separated list of columns that identify the row, like "owner,slot".
    // If a row with the same keys exists it is updated, otherwise a new one is added.
    async put(name, row, keyList) {
      const filter = {};
      for (const key of keyList.split(",")) {
        filter[key] = row[key];
      }
      const existing = getTable(name).find((item) => rowMatches(item, filter));
      if (existing) {
        Object.assign(existing, row);
      } else {
        getTable(name).push(row);
      }
    },

    async remove(name, filter) {
      tables[name] = getTable(name).filter((row) => !rowMatches(row, filter));
    },
  };
}

function createSupabaseStore() {
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY, {
    auth: { persistSession: false },
  });

  // Waits for a query and returns its rows. Details stay out of the browser.
  async function run(query) {
    const { data, error } = await query;
    if (error) throw new Error("Database request failed");
    return data;
  }

  // Keeps the rows in a steady order.
  function orderColumn(name, filter) {
    if (name === "routine_items") return "barcode";
    const keys = Object.keys(filter);
    if (keys.length > 0) return keys[0];
    return "name";
  }

  return {
    read(name, filter = {}) {
      return run(client.from(name).select("*").match(filter).order(orderColumn(name, filter)));
    },
    put(name, row, keyList) {
      return run(client.from(name).upsert(row, { onConflict: keyList }));
    },
    remove(name, filter) {
      return run(client.from(name).delete().match(filter));
    },
  };
}

function createStore(demo) {
  if (demo) return createDemoStore();
  return createSupabaseStore();
}

module.exports = { createStore };

// All product and routine requests go through the Express server.
let product;
let categories = [];
let watched = [];
let searchResults = [];
let routine = [];
let chart;

async function api(path, method = "GET", body) {
  const response = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Request failed.");
  }
  if (response.status !== 204) return response.json();
}

async function run(action) {
  $("#controls").prop("disabled", true);
  $("#status").text("Loading…");
  try {
    await action();
    $("#status").text("");
  } catch (error) {
    $("#status").text(error.message);
  } finally {
    $("#controls").prop("disabled", false);
  }
}

function renderWatchList() {
  $("#watch").empty();
  for (const category of categories) {
    const box = $("<input>", { type: "checkbox", value: category });
    box.prop("checked", watched.includes(category));
    $("<label>").addClass("chip").append(box, document.createTextNode(category)).appendTo("#watch");
  }
}

$("#watch").on("change", "input", () => run(async () => {
  const choices = $("#watch input:checked").map(function () { return this.value; }).get();
  try {
    watched = await api("avoid-list", "PUT", { categories: choices });
  } finally {
    renderWatchList();
  }
  if (product) renderLabel();
  if ($("#results").is(":visible")) renderResults();
}));

function renderLabel() {
  $("#label").prop("hidden", false);
  $("#name").text(product.name);
  $("#brand").text([product.brand, product.barcode].filter(Boolean).join(" · "));
  $("#photo").prop("hidden", !product.image);
  if (product.image) $("#photo").attr({ src: product.image, alt: product.name });
  $("#ingredients").empty();
  const counts = categories.map(() => 0);
  for (const item of product.ingredients) {
    const row = $("<li>").text(item.name);
    if (item.category) {
      const watching = watched.includes(item.category);
      const tag = item.category + (watching ? " · Watching" : "") + " — " + item.note;
      $("<span>").toggleClass("watch", watching).text(tag).appendTo(row.append(" "));
      const index = categories.indexOf(item.category);
      if (index >= 0) counts[index]++;
    }
    row.appendTo("#ingredients");
  }
  const hasIngredients = product.ingredients.length > 0;
  $("#missing").prop("hidden", hasIngredients);
  $("#summary").prop("hidden", false);
  if (chart) chart.destroy();
  chart = null;
  $("#plot, #fallback-bars").prop("hidden", true);
  $("#fallback-bars").empty();
  if (!hasIngredients) {
    $("#counts").text("No chart available: this product has no ingredient list.");
    return;
  }
  if (!counts.some(count => count > 0)) {
    $("#counts").text("0 category matches. None of the listed ingredients matched the current dictionary.");
    return;
  }
  $("#counts").text(categories.map((category, i) => category + ": " + counts[i]).join(" � "));
  if (typeof Chart === "function") {
    $("#plot").prop("hidden", false);
    chart = new Chart(document.querySelector("#chart"), {
      type: "bar",
      data: { labels: categories, datasets: [{ label: "Matches", data: counts, backgroundColor: "#28604d" }] },
      options: { indexAxis: "y", maintainAspectRatio: false, animation: false,
        scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
  } else {
    // Browser-native bars keep the counts visible if Chart.js fails to load.
    $("#fallback-bars").prop("hidden", false);
    categories.forEach((category, i) => {
      const row = $("<label>").text(category + " ");
      $("<meter>").attr({ min: 0, max: Math.max(...counts), value: counts[i] }).appendTo(row);
      row.append(document.createTextNode(" " + counts[i])).appendTo("#fallback-bars");
    });
  }
}

async function lookup(barcode) {
  product = await api("product?barcode=" + encodeURIComponent(barcode));
  $("#results").prop("hidden", true);
  renderLabel();
}

$("#search").on("submit", function (event) {
  event.preventDefault();
  run(async () => {
    const query = $("#query").val().trim();
    product = null;
    $("#label, #results").prop("hidden", true);
    if (/^\d+$/.test(query)) return lookup(query);
    searchResults = await api("search?q=" + encodeURIComponent(query));
    renderResults();
    $("#results").prop("hidden", false);
  });
});

function renderResults() {
  const choices = $("#choices").empty();
  let excluded = 0;
  let unknown = 0;
  for (const match of searchResults) {
    if (watched.length && !match.hasIngredients) {
      unknown++;
      continue;
    }
    if (match.categories.some(category => watched.includes(category))) {
      excluded++;
      continue;
    }
    $("<button>").addClass("result").text([match.name, match.brand, match.barcode].filter(Boolean).join(" · "))
      .on("click", () => run(() => lookup(match.barcode))).appendTo(choices);
  }
  if (!searchResults.length) choices.text("No products found. Try another name.");
  if (excluded || unknown) $("<p>").text("Hidden: " + excluded + " matched your watch list; " + unknown + " had no ingredient text to check.").appendTo(choices);
}

function sharedIngredients(first, second) {
  function names(label) {
    return label.ingredients.filter(item => item.category).map(item => item.name.toLowerCase().replace(/\./g, "").trim());
  }
  const other = names(second);
  return [...new Set(names(first).filter(name => other.includes(name)))];
}

async function changeRoutine(method, slot, barcode) {
  await api("routine", method, { slot, barcode });
  routine = await api("routine");
  renderRoutine();
}

$("[data-slot]").on("click", function () {
  run(() => changeRoutine("POST", this.dataset.slot, product.barcode));
});

function renderRoutine() {
  for (const slot of ["Morning", "Evening"]) {
    const board = $("#" + slot).empty();
    const products = routine.filter(item => item.slot === slot).map(item => item.product);
    if (!products.length) board.text("No products saved.");
    for (const [index, label] of products.entries()) {
      const row = $("<p>").text(label.name + " ").appendTo(board);
      $("<button>").addClass("quiet").text("Remove")
        .on("click", () => run(() => changeRoutine("DELETE", slot, label.barcode))).appendTo(row);
      for (const previous of products.slice(0, index)) {
        const shared = sharedIngredients(label, previous);
        if (shared.length) $("<p>").addClass("notice").text(label.name + " shares " + shared.join(", ") + " with " + previous.name + ".").appendTo(board);
      }
    }
  }
  const saved = new Map(routine.map(item => [item.product.barcode, item.product]));
  $("#hint").prop("hidden", saved.size >= 2);
  $("#comparison").prop("hidden", saved.size < 2);
  for (const id of ["first", "second"]) {
    const select = $("#" + id);
    const previous = select.val();
    select.empty().append(new Option("Choose a label", ""));
    for (const label of saved.values()) select.append(new Option(label.name, label.barcode));
    select.val(saved.has(previous) ? previous : "");
  }
  compare();
}

function compare() {
  const first = routine.find(item => item.product.barcode === $("#first").val())?.product;
  const second = routine.find(item => item.product.barcode === $("#second").val())?.product;
  $("#first-label").text(first ? first.raw || "Ingredient text unavailable." : "");
  $("#second-label").text(second ? second.raw || "Ingredient text unavailable." : "");
  $("#overlap").empty();
  if (!first || !second) return;
  if (first.barcode === second.barcode) return $("#overlap").text("Choose two different labels.");
  if (!first.raw || !second.raw) return $("#overlap").text("An ingredient list is missing.");
  $("#overlap").text("Shared dictionary matches: " + (sharedIngredients(first, second).join(", ") || "None found."));
}
$("#first, #second").on("change", compare);

run(async () => {
  const session = await api("session");
  categories = session.categories;
  $("#demo").prop("hidden", !session.demo);
  watched = await api("avoid-list");
  renderWatchList();
  routine = await api("routine");
  renderRoutine();
});

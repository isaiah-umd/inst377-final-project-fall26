// LabelLens checker page.
// Every product and routine request goes through the Express server under /api.

let product = null; // the label that is on the screen right now
let categories = []; // category names the server supports
let watched = []; // categories this visitor is watching
let routine = []; // saved items, each one looks like { slot, product }
let chart = null; // the Chart.js chart, kept so we can replace it

// Sends a request to the server and returns the JSON answer.
async function api(path, method, body) {
  const options = {
    method: method || "GET",
    headers: { "Content-Type": "application/json" },
  };
  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch("/api/" + path, options);

  if (!response.ok) {
    let message = "Request failed.";
    try {
      const data = await response.json();
      message = data.error || message;
    } catch (error) {
      // The answer was not JSON, so keep the default message.
    }
    throw new Error(message);
  }

  // A 204 answer has no body.
  if (response.status === 204) {
    return null;
  }
  return response.json();
}

// Runs one action while the page is locked.
// Shows "Loading..." and shows the error message if something fails.
async function runAction(action) {
  $("#controls").prop("disabled", true);
  $("#status").text("Loading…");
  try {
    await action();
    $("#status").text("");
  } catch (error) {
    $("#status").text(error.message);
  }
  $("#controls").prop("disabled", false);
}

// ---------- Watch list ----------

function renderWatchList() {
  $("#watch").empty();
  for (const category of categories) {
    const label = $("<label>").addClass("chip");
    const box = $("<input>").attr({ type: "checkbox", value: category });
    box.prop("checked", watched.includes(category));
    label.append(box);
    label.append(document.createTextNode(category));
    $("#watch").append(label);
  }
}

async function saveWatchList() {
  const choices = [];
  $("#watch input:checked").each(function () {
    choices.push(this.value);
  });

  try {
    watched = await api("avoid-list", "PUT", { categories: choices });
  } catch (error) {
    // Put the boxes back the way the server has them.
    renderWatchList();
    throw error;
  }

  renderWatchList();
  if (product) {
    renderLabel();
  }
}

$("#watch").on("change", "input", function () {
  runAction(saveWatchList);
});

// ---------- Label ----------

function renderLabel() {
  $("#label").prop("hidden", false);
  $("#name").text(product.name);

  let details = product.barcode;
  if (product.brand) {
    details = product.brand + " · " + product.barcode;
  }
  $("#brand").text(details);

  // Only show the photo if the catalog has one.
  $("#photo").prop("hidden", !product.image);
  if (product.image) {
    $("#photo").attr({ src: product.image, alt: product.name });
  }

  // One counter for each category, in the same order as the categories list.
  const counts = [];
  for (let i = 0; i < categories.length; i++) {
    counts.push(0);
  }

  $("#ingredients").empty();
  for (const item of product.ingredients) {
    const row = $("<li>").text(item.name);

    if (item.category) {
      const isWatched = watched.includes(item.category);
      let tag = item.category;
      if (isWatched) {
        tag = tag + " · Watching";
      }
      if (item.note) {
        tag = tag + ": " + item.note;
      }

      const note = $("<span>").text(tag);
      if (isWatched) {
        note.addClass("watch");
      }
      row.append(" ");
      row.append(note);

      const index = categories.indexOf(item.category);
      if (index >= 0) {
        counts[index]++;
      }
    }

    $("#ingredients").append(row);
  }

  const hasIngredients = product.ingredients.length > 0;
  $("#missing").prop("hidden", hasIngredients);
  $("#summary").prop("hidden", !hasIngredients);

  // Remove the old chart before drawing a new one.
  if (chart) {
    chart.destroy();
    chart = null;
  }
  if (hasIngredients) {
    showCounts(counts);
  }
}

// Writes the counts under the chart and draws the chart.
function showCounts(counts) {
  const parts = [];
  for (let i = 0; i < categories.length; i++) {
    parts.push(categories[i] + ": " + counts[i]);
  }
  $("#counts").text(parts.join(" · "));

  chart = new Chart(document.getElementById("chart"), {
    type: "bar",
    data: {
      labels: categories,
      datasets: [{ label: "Matches", data: counts, backgroundColor: "#28604d" }],
    },
    options: {
      indexAxis: "y",
      scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
    },
  });
}

async function lookup(barcode) {
  product = await api("product?barcode=" + encodeURIComponent(barcode));
  $("#results").prop("hidden", true);
  renderLabel();
}

// ---------- Search ----------

// Makes one button for a search result.
function addResultButton(match) {
  const parts = [match.name];
  if (match.brand) parts.push(match.brand);
  parts.push(match.barcode);

  const button = $("<button>").addClass("result").text(parts.join(" · "));
  button.on("click", function () {
    runAction(function () {
      return lookup(match.barcode);
    });
  });
  $("#choices").append(button);
}

async function search() {
  const query = $("#query").val().trim();

  // Clear the screen first.
  product = null;
  $("#label").prop("hidden", true);
  $("#results").prop("hidden", true);

  // If the visitor typed only digits, treat it as a barcode.
  if (/^\d+$/.test(query)) {
    await lookup(query);
    return;
  }

  const matches = await api("search?q=" + encodeURIComponent(query));
  $("#choices").empty();
  if (matches.length === 0) {
    $("#choices").text("No products found. Try another name or check the packaging.");
  }
  for (const match of matches) {
    addResultButton(match);
  }
  $("#results").prop("hidden", false);
}

$("#search").on("submit", function (event) {
  event.preventDefault();
  runAction(search);
});

// ---------- Routine ----------

// Lowercase names of the flagged ingredients in a label.
function flaggedNames(label) {
  const names = [];
  for (const item of label.ingredients) {
    if (item.category) {
      names.push(item.name.toLowerCase().replace(/\./g, "").trim());
    }
  }
  return names;
}

// Flagged ingredients that two labels have in common.
function sharedIngredients(first, second) {
  const secondNames = flaggedNames(second);
  const shared = [];
  for (const name of flaggedNames(first)) {
    if (secondNames.includes(name) && !shared.includes(name)) {
      shared.push(name);
    }
  }
  return shared;
}

// Adds or removes a routine item, then loads the routine again.
async function changeRoutine(method, slot, barcode) {
  await api("routine", method, { slot: slot, barcode: barcode });
  routine = await api("routine");
  renderRoutine();
}

$("[data-slot]").on("click", function () {
  const slot = this.dataset.slot;
  runAction(function () {
    return changeRoutine("POST", slot, product.barcode);
  });
});

function makeRemoveButton(slot, barcode) {
  const button = $("<button>").addClass("quiet").text("Remove");
  button.on("click", function () {
    runAction(function () {
      return changeRoutine("DELETE", slot, barcode);
    });
  });
  return button;
}

// Draws the Morning or Evening list.
function renderSlot(slot) {
  const board = $("#" + slot);
  board.empty();

  const products = [];
  for (const item of routine) {
    if (item.slot === slot) {
      products.push(item.product);
    }
  }

  if (products.length === 0) {
    board.text("No products saved.");
  }

  for (let i = 0; i < products.length; i++) {
    const label = products[i];

    const row = $("<p>").text(label.name + " ");
    row.append(makeRemoveButton(slot, label.barcode));
    board.append(row);

    // Compare with the products above it in the same slot.
    for (let j = 0; j < i; j++) {
      const earlier = products[j];
      const shared = sharedIngredients(label, earlier);
      if (shared.length > 0) {
        const message = label.name + " shares " + shared.join(", ") + " with " + earlier.name + ".";
        board.append($("<p>").addClass("notice").text(message));
      }
    }
  }
}

// Finds a saved product by barcode.
function findSaved(barcode) {
  for (const item of routine) {
    if (item.product.barcode === barcode) {
      return item.product;
    }
  }
  return null;
}

// Fills one of the two compare dropdowns and keeps the visitor's choice if it still exists.
function fillDropdown(id, saved) {
  const dropdown = $("#" + id);
  const previous = dropdown.val();

  dropdown.empty();
  dropdown.append(new Option("Choose a label", ""));
  for (const label of saved) {
    dropdown.append(new Option(label.name, label.barcode));
  }

  if (findSaved(previous)) {
    dropdown.val(previous);
  } else {
    dropdown.val("");
  }
}

function renderRoutine() {
  renderSlot("Morning");
  renderSlot("Evening");

  // A product saved in both slots should only be listed once in the dropdowns.
  const saved = [];
  for (const item of routine) {
    let alreadyListed = false;
    for (const label of saved) {
      if (label.barcode === item.product.barcode) alreadyListed = true;
    }
    if (!alreadyListed) saved.push(item.product);
  }

  $("#hint").prop("hidden", saved.length >= 2);
  $("#comparison").prop("hidden", saved.length < 2);
  fillDropdown("first", saved);
  fillDropdown("second", saved);
  compare();
}

// ---------- Compare two labels ----------

function compare() {
  const first = findSaved($("#first").val());
  const second = findSaved($("#second").val());

  $("#first-label").text(first ? first.raw || "Ingredient text unavailable." : "");
  $("#second-label").text(second ? second.raw || "Ingredient text unavailable." : "");
  $("#overlap").empty();

  if (!first || !second) {
    return;
  }
  if (first.barcode === second.barcode) {
    $("#overlap").text("Choose two different labels.");
    return;
  }
  if (!first.raw || !second.raw) {
    $("#overlap").text("An ingredient list is missing.");
    return;
  }

  const shared = sharedIngredients(first, second);
  const text = shared.length > 0 ? shared.join(", ") : "None found.";
  $("#overlap").text("Shared dictionary matches: " + text);
}

$("#first, #second").on("change", compare);

// ---------- Start ----------

// Gets the cookie, then loads the watch list and the routine.
async function startPage() {
  const session = await api("session");
  categories = session.categories;
  $("#demo").prop("hidden", !session.demo);

  watched = await api("avoid-list");
  renderWatchList();

  routine = await api("routine");
  renderRoutine();
}

runAction(startPage);

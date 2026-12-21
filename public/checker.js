// LabelLens checker page. All data comes from the Express server under /api.

let product = null; // the label on screen
let categories = []; // category names the server supports
let watched = []; // categories this visitor watches
let routine = []; // saved items: { slot, product }
let chart;

async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    headers: {'Content-Type': 'application/json'},
    body: body && JSON.stringify(body)
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Request failed.');
  }
  return response.status === 204 ? null : response.json();
}

// Locks the page, runs the action, and shows any error.
async function run(action) {
  document.getElementById('controls').disabled = true;
  document.getElementById('status').textContent = 'Loading…';
  try {
    await action();
    document.getElementById('status').textContent = '';
  } catch (error) {
    document.getElementById('status').textContent = error.message;
  }
  document.getElementById('controls').disabled = false;
}

// Watch list

function renderWatchList() {
  const box = document.getElementById('watch');
  box.replaceChildren();
  for (const category of categories) {
    const label = document.createElement('label');
    label.className = 'chip';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = category;
    input.checked = watched.includes(category);
    label.append(input, category);
    box.append(label);
  }
}

async function saveWatchList() {
  const choices = [...document.querySelectorAll('#watch input:checked')].map(box => box.value);
  try {
    watched = await api('avoid-list', 'PUT', {categories: choices});
  } catch (error) {
    renderWatchList(); // put the boxes back as the server has them
    throw error;
  }
  renderWatchList();
  if (product) renderLabel();
}

document.getElementById('watch').addEventListener('change', () => run(saveWatchList));

// Label

function tagText(item) {
  let text = item.category;
  if (watched.includes(item.category)) text += ' · Watching';
  if (item.note) text += ': ' + item.note;
  return text;
}

function renderLabel() {
  document.getElementById('label').hidden = false;
  document.getElementById('name').textContent = product.name;
  document.getElementById('brand').textContent = [product.brand, product.barcode].filter(Boolean).join(' · ');

  const photo = document.getElementById('photo');
  photo.hidden = !product.image;
  if (product.image) {
    photo.src = product.image;
    photo.alt = product.name;
  }

  const list = document.getElementById('ingredients');
  list.replaceChildren();
  for (const item of product.ingredients) {
    const row = document.createElement('li');
    row.append(item.name);
    if (item.category) {
      const tag = document.createElement('span');
      tag.textContent = tagText(item);
      if (watched.includes(item.category)) tag.className = 'watch';
      row.append(' ', tag);
    }
    list.append(row);
  }

  const hasIngredients = product.ingredients.length > 0;
  document.getElementById('missing').hidden = hasIngredients;
  document.getElementById('summary').hidden = !hasIngredients;
  chart?.destroy();
  chart = undefined;
  if (hasIngredients) drawChart();
}

// Counts flagged ingredients per category, then shows them as text and a chart.
function drawChart() {
  const counts = categories.map(category => product.ingredients.filter(item => item.category === category).length);
  document.getElementById('counts').textContent = categories.map((category, i) => category + ': ' + counts[i]).join(' · ');
  chart = new Chart(document.getElementById('chart'), {
    type: 'bar',
    data: {
      labels: categories,
      datasets: [{label: 'Matches', data: counts, backgroundColor: '#28604d'}]
    },
    options: {
      indexAxis: 'y',
      scales: {x: {beginAtZero: true, ticks: {precision: 0}}}
    }
  });
}

async function lookup(barcode) {
  product = await api('product?barcode=' + encodeURIComponent(barcode));
  document.getElementById('results').hidden = true;
  renderLabel();
}

// Search

async function search() {
  const query = document.getElementById('query').value.trim();

  // Clear the screen first.
  product = null;
  document.getElementById('label').hidden = true;
  document.getElementById('results').hidden = true;

  // Only digits means a barcode.
  if (/^\d+$/.test(query)) {
    await lookup(query);
    return;
  }

  const matches = await api('search?q=' + encodeURIComponent(query));
  const choices = document.getElementById('choices');
  choices.replaceChildren();
  if (!matches.length) choices.textContent = 'No products found. Try another name or check the packaging.';
  for (const match of matches) {
    const button = document.createElement('button');
    button.className = 'result';
    button.textContent = [match.name, match.brand, match.barcode].filter(Boolean).join(' · ');
    button.onclick = () => run(() => lookup(match.barcode));
    choices.append(button);
  }
  document.getElementById('results').hidden = false;
}

document.getElementById('search').addEventListener('submit', event => {
  event.preventDefault();
  run(search);
});

// Shared ingredients

const cleanName = name => name.toLowerCase().replace(/\./g, '').trim();
const flaggedNames = label => label.ingredients.filter(item => item.category).map(item => cleanName(item.name));

// Flagged ingredients that two labels have in common.
function sharedNames(first, second) {
  const secondNames = flaggedNames(second);
  return [...new Set(flaggedNames(first).filter(name => secondNames.includes(name)))];
}

// Routine

// Saved products, each listed once even if it is in both slots.
function savedProducts() {
  const list = [];
  for (const item of routine) {
    if (!list.some(label => label.barcode === item.product.barcode)) list.push(item.product);
  }
  return list;
}

const findSaved = barcode => savedProducts().find(label => label.barcode === barcode);

// Adds or removes a routine item, then reloads the routine.
async function changeRoutine(method, slot, barcode) {
  await api('routine', method, {slot, barcode});
  routine = await api('routine');
  renderRoutine();
}

document.querySelectorAll('[data-slot]').forEach(button => {
  button.onclick = () => run(() => changeRoutine('POST', button.dataset.slot, product.barcode));
});

// Draws the Morning or Evening list.
function renderSlot(slot) {
  const board = document.getElementById(slot);
  board.replaceChildren();
  const products = routine.filter(item => item.slot === slot).map(item => item.product);
  if (!products.length) board.textContent = 'No products saved.';

  products.forEach((label, i) => {
    const remove = document.createElement('button');
    remove.className = 'quiet';
    remove.textContent = 'Remove';
    remove.onclick = () => run(() => changeRoutine('DELETE', slot, label.barcode));
    const row = document.createElement('p');
    row.append(label.name + ' ', remove);
    board.append(row);

    // Compare with the products above it in the same slot.
    for (const earlier of products.slice(0, i)) {
      const shared = sharedNames(label, earlier);
      if (!shared.length) continue;
      const notice = document.createElement('p');
      notice.className = 'notice';
      notice.textContent = label.name + ' shares ' + shared.join(', ') + ' with ' + earlier.name + '.';
      board.append(notice);
    }
  });
}

function renderRoutine() {
  renderSlot('Morning');
  renderSlot('Evening');
  const saved = savedProducts();
  document.getElementById('hint').hidden = saved.length >= 2;
  document.getElementById('comparison').hidden = saved.length < 2;
  fillDropdown('first', saved);
  fillDropdown('second', saved);
  compare();
}

// Compare two labels

// Fills a dropdown and keeps the visitor's choice if it still exists.
function fillDropdown(id, saved) {
  const dropdown = document.getElementById(id);
  const previous = dropdown.value;
  dropdown.replaceChildren(new Option('Choose a label', ''));
  for (const label of saved) dropdown.append(new Option(label.name, label.barcode));
  dropdown.value = saved.some(label => label.barcode === previous) ? previous : '';
}

function compare() {
  const first = findSaved(document.getElementById('first').value);
  const second = findSaved(document.getElementById('second').value);
  const overlap = document.getElementById('overlap');

  document.getElementById('first-label').textContent = first ? first.raw || 'Ingredient text unavailable.' : '';
  document.getElementById('second-label').textContent = second ? second.raw || 'Ingredient text unavailable.' : '';
  overlap.textContent = '';

  if (!first || !second) return;
  if (first.barcode === second.barcode) {
    overlap.textContent = 'Choose two different labels.';
  } else if (!first.raw || !second.raw) {
    overlap.textContent = 'An ingredient list is missing.';
  } else {
    const shared = sharedNames(first, second);
    overlap.textContent = 'Shared dictionary matches: ' + (shared.length ? shared.join(', ') : 'None found.');
  }
}

document.getElementById('first').onchange = compare;
document.getElementById('second').onchange = compare;

// Start

// Gets the cookie, then loads the watch list and the routine.
async function startPage() {
  const session = await api('session');
  categories = session.categories;
  document.getElementById('demo').hidden = !session.demo;
  watched = await api('avoid-list');
  renderWatchList();
  routine = await api('routine');
  renderRoutine();
}

run(startPage);

// Food logging on a phone: search a big database, set amounts in grams or household units, build a
// counter meal ("chipotle" → burrito builder), create your own food, save a meal and reuse it,
// choose a swap, and move a meal's time for one day.
// Usage: node tests/food.cjs [baseUrl]
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8771/';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.goto(base);
  await page.click('text=Explore with demo data first');
  await page.waitForSelector('.tg-hero');
  await page.addLocatorHandler(page.locator('.modal-wrap:not(:has(#modal-input))'), async () => page.click('.modal-wrap button >> nth=-1'));
  const st = () => page.evaluate(() => JSON.parse(localStorage.getItem('habitlab.v1')));
  const openLog = async () => {
    await page.click('.bottomnav .tab-log');
    await page.click('.sheet .ql-tile[data-action=openExtra]');
    await page.waitForSelector('.sheet [data-food-search]');
  };

  // 0. How much: a kiwi is one fruit, about 70 g — one and a half, or any weight you type
  const amount = () => page.$eval('.sheet .food-item', (li) => ({ n: li.querySelector('[data-fi-n]').textContent.trim(), g: li.querySelector('[data-food-grams]')?.value, eq: li.querySelector('.fi-eq')?.textContent.trim(), of: li.querySelector('.fi-of')?.textContent.trim() || '', meta: li.querySelector('.fi-meta')?.textContent.trim() || '' }));
  const kcal = () => page.inputValue('.sheet input[name=kcal]');
  await openLog();
  await page.fill('.sheet [data-food-search]', 'kiwi');
  if (!/1 fruit · about 70 g/.test(await page.textContent('.sheet .food-hit:has(strong:text-is("Kiwi"))'))) errors.push('the search should say what a kiwi weighs: ' + (await page.textContent('.sheet .food-hit:has(strong:text-is("Kiwi"))')));
  await page.click('.sheet .food-hit:has(strong:text-is("Kiwi"))');
  let a = await amount();
  if (a.n !== '1' || a.g !== '70' || a.eq !== '≈' || a.of !== '× 1 fruit') errors.push('one kiwi: 1 × 1 fruit ≈ 70 g, got ' + JSON.stringify(a));
  if (await page.locator('.sheet .fi-unit').count()) errors.push('with one way to count a food there is nothing to choose between');
  await page.click('.sheet [data-action=foodStep][data-d="1"]');
  a = await amount();
  if (a.n !== '1.5' || a.g !== '105' || (await kcal()) !== '63') errors.push('one and a half kiwis: 105 g, 63 kcal — got ' + JSON.stringify(a) + ' ' + (await kcal()));
  // Type the weight you had: the count follows, and so do the numbers — without the keyboard closing
  await page.fill('.sheet [data-food-grams]', '90');
  a = await amount();
  if (a.n !== '≈ 1.3' || a.eq !== '=' || (await kcal()) !== '54' || !/54 kcal/.test(a.meta)) errors.push('90 g of kiwi: about 1.3 fruit, 54 kcal — got ' + JSON.stringify(a) + ' ' + (await kcal()));
  if (!(await page.evaluate(() => document.activeElement?.matches('[data-food-grams]')))) errors.push('typing a weight should keep the field in focus');
  // The steps go on from there in halves, down as well as up
  await page.click('.sheet [data-action=foodStep][data-d="1"]');
  if ((await amount()).n !== '1.5') errors.push('+ after 90 g should go to one and a half, got ' + (await amount()).n);
  for (let i = 0; i < 3; i++) await page.click('.sheet [data-action=foodStep][data-d="1"]');
  if ((await amount()).n !== '3' || (await amount()).g !== '210') errors.push('three more halves make 3 kiwis, 210 g: ' + JSON.stringify(await amount()));
  for (let i = 0; i < 5; i++) await page.click('.sheet [data-action=foodStep][data-d="-1"]');
  if ((await amount()).n !== '0.5' || (await amount()).g !== '35') errors.push('down to half a kiwi, 35 g: ' + JSON.stringify(await amount()));
  await page.click('.sheet [data-action=foodStep][data-d="-1"]');
  if (await page.locator('.sheet .food-item').count()) errors.push('less than half removes it');
  // A plate of food has a typical weight too, and a drink is in millilitres
  await page.fill('.sheet [data-food-search]', 'spaghetti bolognese');
  await page.click('.sheet .food-hit:has-text("Spaghetti bolognese")');
  a = await amount();
  if (a.g !== '450' || a.of !== '× plate') errors.push('a plate of bolognese is about 450 g: ' + JSON.stringify(a));
  await page.fill('.sheet [data-food-grams]', '300');
  if ((await kcal()) !== '433') errors.push('300 g of a 650 kcal, 450 g plate is 433 kcal, got ' + (await kcal()));
  await page.click('.sheet [data-action=foodRemove]');
  await page.fill('.sheet [data-food-search]', 'latte');
  await page.click('.sheet .food-hit:has(strong:text-is("Latte"))');
  if ((await page.textContent('.sheet .fi-grams .unit')) !== 'ml' || !/Millilitres/.test(await page.getAttribute('.sheet [data-food-grams]', 'aria-label'))) errors.push('a drink is measured in ml');
  await page.click('.sheet [data-action=foodRemove]');

  // 0b. Psyllium husk: found under the names people use, and its fibre is saved
  for (const q of ['fiberhusk', 'psyllium']) {
    await page.fill('.sheet [data-food-search]', q);
    if (!(await page.locator('.sheet .food-hit:has-text("Psyllium husk")').count())) errors.push(`"${q}" should find psyllium husk`);
  }
  await page.click('.sheet .food-hit:has-text("Psyllium husk")');
  a = await amount();
  if (a.g !== '5' || a.eq !== '=' || !/4\.3 g fibre/.test(a.meta)) errors.push('a teaspoon of husk is 5 g with 4.3 g of fibre: ' + JSON.stringify(a));
  await page.fill('.sheet [data-food-grams]', '10');
  if (!/8\.6 g fibre/.test((await amount()).meta) || !/9 g fibre/.test(await page.textContent('.sheet .food-total'))) errors.push('10 g of husk: 8.6 g of fibre (9 in the total): ' + (await amount()).meta + ' / ' + (await page.textContent('.sheet .food-total')));
  await page.click('.sheet form > button.primary:has-text("Add")');
  await page.waitForSelector('.tg-day .k-extra:has-text("Psyllium husk")');
  const husk = Object.values((await st()).extras).flat().at(-1);
  if (husk.fib !== 9 || !/Psyllium husk \(fibre supplement\) \(10 g\)/.test(husk.label)) errors.push('the husk and its fibre should be saved: ' + JSON.stringify(husk));

  // 0c. Eating out: bowls, plates, sushi and soup are offered as well as burgers and pizza
  await openLog();
  await page.click('.sheet .food-build:has-text("Eating out?")');
  await page.waitForSelector('.sheet .build-tiles');
  const kinds = await page.$$eval('.sheet .build-tiles .ql-tile', (els) => els.map((e) => e.querySelector('span:last-child').textContent.trim()));
  if (kinds.length !== 12 || !/^Salad bowl/.test(kinds[0]) || kinds.indexOf('Poke bowl') > 3 || kinds.indexOf('Burger meal') < 8) errors.push('twelve kinds of meal, the bowls and plates first: ' + kinds.join(' | '));
  for (const want of ['Poke bowl', 'Sushi', 'Plate: fish or meat with sides', 'Soup and bread', 'Wok, stir-fry or noodles', 'Kebab, falafel or meze', 'Breakfast or brunch']) if (!kinds.includes(want)) errors.push('eating out should offer ' + want);
  await page.click('.sheet .build-tiles .ql-tile:has-text("Plate")');
  for (const k of ['main.salmon', 'carbs.boiled_potatoes', 'veg.half_plate', 'sauce.yogurt_sauce', 'drink.water']) await page.click(`.sheet [data-k="${k}"]`);
  await page.click('.sheet [data-action=buildAdd]');
  await page.waitForSelector('.sheet .food-item:has-text("Plate with salmon fillet, boiled potatoes")');
  if ((await kcal()) !== String(290 + 170 + 40 + 50)) errors.push('salmon, potatoes, salad and yogurt sauce should be 550 kcal, got ' + (await kcal()));
  if (await page.locator('.sheet .food-item [data-food-grams]').count()) errors.push('a meal you built has no weight to type (it is counted in halves)');
  await page.click('.sheet [data-action=foodStep][data-d="-1"]');
  if ((await page.textContent('.sheet .food-item [data-fi-n]')).trim() !== '0.5' || (await kcal()) !== '275') errors.push('half of the plate: 275 kcal, got ' + (await kcal()));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.sheet.open'));

  // 1. Grams: 150 g of kiwi from the USDA tables, which also knows a cup of slices
  await openLog();
  await page.fill('.sheet [data-food-search]', 'kiwi green');
  await page.click('.sheet .food-hit:has-text("Kiwi, green, raw")');
  if ((await page.locator('.sheet .fi-unit').count()) < 2 || (await page.locator('.sheet .fi-unit:has-text("grams")').count())) errors.push('a food with several units offers them (and no separate "grams" — the weight is always there)');
  await page.fill('.sheet [data-food-grams]', '150');
  if ((await page.inputValue('.sheet input[name=kcal]')) !== '92') errors.push('150 g kiwi should be 92 kcal, got ' + (await page.inputValue('.sheet input[name=kcal]')));
  // 2. "chipotle" offers the burrito builder; extra guac counts 1.5×
  await page.fill('.sheet [data-food-search]', 'chipotle');
  await page.click('.sheet .food-build:has-text("Burrito")');
  for (const k of ['base.tortilla', 'protein.chicken', 'rice.white_rice', 'beans.black_beans', 'extras.guac', 'extras.guac']) await page.click(`.sheet [data-k="${k}"]`);
  if (!/extra/.test(await page.textContent('.sheet [data-k="extras.guac"]'))) errors.push('tapping twice should mean extra');
  await page.click('.sheet [data-action=buildAdd]');
  await page.waitForSelector('.sheet .food-item:has-text("Burrito with chicken")');
  const expected = 92 + 320 + 180 + 210 + 130 + Math.round(230 * 1.5);
  const got = Number(await page.inputValue('.sheet input[name=kcal]'));
  if (Math.abs(got - expected) > 1) errors.push(`kiwi + burrito should be about ${expected} kcal, got ${got}`);
  // 3. Save it as one of my meals
  await page.click('.sheet [data-action=mealSave]');
  await page.fill('#modal-input', 'Burrito Friday');
  await page.click('.modal-wrap button.primary');
  await page.waitForSelector('.toast.show >> text=Burrito Friday');
  await page.click('.sheet form > button.primary:has-text("Add")');
  await page.waitForSelector('.tg-day .k-extra:has-text("Burrito")');
  const s1 = await st();
  if (s1.foods.meals[0]?.name !== 'Burrito Friday' || s1.foods.meals[0].items.length !== 2) errors.push('saved meal not stored: ' + JSON.stringify(s1.foods.meals));
  const last = Object.values(s1.extras).flat().at(-1);
  if (!(last.fib >= 10)) errors.push('fibre from the kiwi and beans should be saved: ' + JSON.stringify(last));

  // 4. Reuse the saved meal; create your own food from the label
  await openLog();
  if (await page.locator('.sheet .food-quick:has-text("pizza"), .sheet .food-quick:has-text("Burger")').count()) errors.push('no takeaway tiles before you ask');
  await page.click('.sheet .side-chip:has-text("Burrito Friday")');
  if ((await page.locator('.sheet .food-item').count()) !== 2) errors.push('saved meal should add its two items');
  await page.fill('.sheet [data-food-search]', 'zqx office lunch');
  await page.click('.sheet .food-none button:has-text("Create it")');
  await page.fill('.sheet [data-nf=name]', 'Office chicken wrap');
  await page.fill('.sheet [data-nf=kcal]', '480');
  await page.fill('.sheet [data-nf=p]', '32');
  await page.fill('.sheet [data-nf=fib]', '5');
  await page.click('.sheet [data-action=foodCreateSave]');
  await page.waitForSelector('.sheet .food-item:has-text("Office chicken wrap")');
  await page.keyboard.press('Escape');
  await openLog();
  await page.fill('.sheet [data-food-search]', 'office');
  if (!(await page.locator('.sheet .food-hit:has-text("Office chicken wrap") >> text=yours').count())) errors.push('your food should be findable and marked as yours');
  await page.keyboard.press('Escape');

  // 5. Swap: choose from a few options
  await page.goto(base + '#/today');
  await page.click('.tg-day button[data-action=openMeal] >> nth=-1');
  await page.click('.sheet button:has-text("Swap")');
  await page.waitForSelector('.sheet .swap-opt');
  const n = await page.locator('.sheet .swap-opt').count();
  if (n < 3) errors.push(`swap should show at least 3 options, shows ${n}`);
  await page.click('.sheet [data-action=sheetSwapMore]');
  await page.waitForSelector('.sheet .swap-opt');
  const choice = (await page.textContent('.sheet .swap-opt >> nth=0 >> strong')).replace('★ ', '').trim();
  await page.click('.sheet .swap-opt >> nth=0');
  await page.waitForSelector('.toast.show >> text=Swapped for');
  if (!(await page.textContent('.sheet h2')).includes(choice)) errors.push('swap did not plan the meal you chose');

  // 6. Move this meal to another time for this day only
  await page.click('.sheet [data-action=sheetMealTime]');
  await page.fill('.sheet input[name=time]', '21:15');
  await page.click('.sheet .meal-time-edit button.primary');
  await page.waitForSelector('.sheet .meal-time-row:has-text("21:15")');
  const s2 = await st();
  const today = Object.keys(s2.mealTimes)[0];
  if (!today || !Object.values(s2.mealTimes[today]).includes('21:15')) errors.push('moved time not stored: ' + JSON.stringify(s2.mealTimes));
  await page.click('.sheet [data-action=sheetMealTime]');
  await page.click('.sheet [data-action=sheetMealTimeReset]');
  await page.waitForSelector('.sheet .meal-time-row:not(:has-text("21:15"))');

  // 7. Food settings: eating style, no breakfast, 2 snacks, 16:8 fasting, an own lunch time, search foods to avoid
  await page.goto(base + '#/settings/food');
  await page.waitForSelector('.style-opt');
  await page.click('.style-opt:has-text("Low carb, high fat")');
  await page.click('label:has(input[name=breakfast][value="0"])');
  await page.waitForSelector('.mc-row:has-text("Lunch")');
  if (await page.locator('.mc-row:has-text("Breakfast")').count()) errors.push('no breakfast means no breakfast time');
  await page.click('label:has(input[name=snacks][value="2"])');
  await page.waitForSelector('.mc-row:has-text("Snack 2")');
  await page.click('label:has(input[name=fast][value="16"])');
  await page.waitForSelector('input[name=fastStart]');
  await page.fill('input[name=t_lunch]', '12:30');
  await page.fill('[data-avoid-search]', 'mushro');
  const visible = await page.$$eval('.avoid-list label.chip:not([hidden])', (l) => l.map((x) => x.textContent.trim()));
  if (!visible.length || !visible.every((t) => /mushroom/i.test(t))) errors.push('searching foods to avoid should narrow the list: ' + visible.join(', '));
  await page.click('.avoid-list label.chip:not([hidden]) >> nth=0');
  await page.click('form[data-form=food] .action-bar button.primary');
  await page.waitForSelector('.toast.show >> text=Saved');
  const s3 = await st();
  if (s3.prefs.style !== 'lchf' || s3.prefs.meals?.breakfast !== false || s3.prefs.meals?.snacks !== 2) errors.push('style and meals not saved: ' + JSON.stringify([s3.prefs.style, s3.prefs.meals]));
  if (s3.profile.schedule.fast?.hours !== 16 || s3.profile.schedule.mealClock?.lunch !== '12:30') errors.push('fasting or own lunch time not saved: ' + JSON.stringify(s3.profile.schedule));
  if (!s3.prefs.dislikes.includes('mushrooms')) errors.push('picked food to avoid not saved');
  await page.goto(base + '#/today');
  await page.waitForSelector('main .k-meal');
  const times = await page.$$eval('main .k-meal .over', (l) => l.map((x) => (x.textContent.match(/\d{2}:\d{2}/) || [''])[0]));
  if (!times.includes('12:30') || times.length !== 4) errors.push('Today should show lunch at 12:30 and 4 meals: ' + times.join(' '));

  await browser.close();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('food ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

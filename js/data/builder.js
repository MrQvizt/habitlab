// "Build it": meals you have out, put together from their parts — a salad or poke bowl, sushi, a
// plate of fish or meat with sides, soup and bread, a wok dish, kebab or falafel, a café breakfast,
// and the counter meals: a burrito, a sub, a burger meal, pizza slices. Each part is a typical
// restaurant portion (rounded averages from published restaurant nutrition and food tables); real
// portions vary, and close enough is good enough. Nothing is marked good or bad: every kind has
// lighter and heavier parts, and the list simply starts with the bowls and plates.
// [id, name, kcal, protein g, carbs g, fat g, fibre g]
// `steps`: what tapping a part cycles through (1 = normal, 1.5 = extra, 2+ = how many).
// `label`: what the built meal is called ("Poke bowl with …"); `plain`: just list the parts.

const P = (id, name, kcal, p, c, f, fib = 0) => ({ id, name, kcal, p, c, f, fib });
const NORMAL = [0, 1, 1.5];
const COUNT = [0, 1, 2, 3, 4, 6, 8];
const PIECES = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12];
const WATER = P('water', 'Water', 0, 0, 0, 0);
const SODA = P('soda', 'Soda (regular)', 140, 0, 35, 0);
const DIET = P('diet_soda', 'Diet soda', 0, 0, 0, 0);

const LIGHTER = [
  {
    id: 'poke', name: 'Poke bowl', label: 'Poke bowl', emoji: '🍣', tags: 'poke bowl hawaiian salmon tuna sushi rice bowl',
    groups: [
      { id: 'base', name: 'Base', one: true, parts: [P('sushi_rice', 'Sushi rice', 320, 6, 70, 1, 1), P('brown_rice', 'Brown rice', 300, 6, 62, 3, 4), P('half', 'Half rice, half salad', 170, 3, 36, 0.5, 2), P('salad', 'Salad leaves', 25, 2, 4, 0, 2)] },
      { id: 'protein', name: 'Protein', parts: [P('salmon', 'Salmon', 180, 18, 0, 12), P('tuna', 'Tuna', 110, 24, 0, 1), P('shrimp', 'Shrimp', 80, 17, 0, 1), P('chicken', 'Chicken', 150, 28, 0, 4), P('tofu', 'Tofu', 120, 12, 3, 7, 1)] },
      { id: 'toppings', name: 'Toppings', parts: [P('edamame', 'Edamame', 60, 6, 5, 3, 3), P('avocado', 'Half avocado', 120, 1.5, 6, 11, 5), P('mango', 'Mango', 35, 0, 8, 0, 1), P('cucumber', 'Cucumber', 8, 0, 2, 0, 0.5), P('cabbage', 'Carrot & red cabbage', 20, 0.5, 4, 0, 1.5), P('seaweed', 'Seaweed salad', 45, 1, 6, 2, 2), P('corn', 'Sweetcorn', 40, 1, 8, 0.5, 1), P('ginger', 'Pickled ginger', 10, 0, 2, 0), P('crispy_onion', 'Crispy onions', 60, 1, 5, 4), P('sesame', 'Sesame seeds', 30, 1, 1, 2.5, 0.5), P('nuts', 'Cashews or peanuts', 90, 3, 4, 7, 1)] },
      { id: 'sauce', name: 'Sauce', parts: [P('soy', 'Soy sauce', 10, 1, 1, 0), P('ponzu', 'Ponzu', 15, 0.5, 3, 0), P('sesame_dressing', 'Sesame dressing', 90, 1, 4, 8), P('spicy_mayo', 'Spicy mayo', 110, 0, 1, 12), P('teriyaki', 'Teriyaki', 45, 1, 10, 0)] },
      { id: 'side', name: 'On the side', parts: [P('miso', 'Miso soup', 40, 3, 4, 1.5, 1), WATER, P('tea', 'Green tea', 0, 0, 0, 0), SODA, DIET] },
    ],
  },
  {
    id: 'sushi', name: 'Sushi', label: 'Sushi', emoji: '🍱', tags: 'sushi nigiri maki sashimi roll rolls japanese',
    groups: [
      { id: 'pieces', name: 'Pieces — tap again for more', steps: PIECES, parts: [P('nigiri_salmon', 'Salmon nigiri', 50, 2.8, 7, 1), P('nigiri_tuna', 'Tuna nigiri', 40, 3.5, 7, 0.2), P('nigiri_shrimp', 'Shrimp nigiri', 35, 2.5, 7, 0.1), P('nigiri_veg', 'Vegetarian nigiri', 45, 1, 8, 1, 0.3), P('maki_veg', 'Small vegetable maki', 25, 0.5, 5, 0.3, 0.3), P('maki_fish', 'Small fish maki', 30, 1.2, 5, 0.5), P('roll', 'Large roll piece', 45, 1.5, 6.5, 1.5, 0.4), P('fried_roll', 'Fried roll piece', 70, 2, 8, 3.5, 0.3), P('sashimi_salmon', 'Salmon sashimi slice', 35, 3.5, 0, 2.3), P('sashimi_tuna', 'Tuna sashimi slice', 22, 5, 0, 0.2)] },
      { id: 'side', name: 'On the side', parts: [P('miso', 'Miso soup', 40, 3, 4, 1.5, 1), P('edamame', 'Edamame (bowl)', 120, 11, 9, 5, 5), P('seaweed', 'Seaweed salad', 70, 1.5, 9, 3, 3), P('soy', 'Soy sauce', 10, 1, 1, 0), P('spicy_mayo', 'Spicy mayo', 110, 0, 1, 12), P('ginger', 'Pickled ginger', 10, 0, 2, 0)] },
      { id: 'drink', name: 'Drink', parts: [WATER, P('tea', 'Green tea', 0, 0, 0, 0), SODA, DIET, P('beer', 'Beer (330 ml)', 140, 1, 11, 0)] },
    ],
  },
  {
    id: 'plate', name: 'Plate: fish or meat with sides', label: 'Plate', emoji: '🍽️', tags: 'plate restaurant grill grilled fish salmon chicken steak meat potatoes rice vegetables buffet canteen bistro pub',
    groups: [
      { id: 'main', name: 'Main', parts: [P('chicken', 'Grilled chicken breast', 250, 46, 0, 6), P('salmon', 'Salmon fillet', 290, 30, 0, 18), P('white_fish', 'White fish (baked or grilled)', 150, 32, 0, 2), P('fried_fish', 'Breaded fish', 330, 22, 20, 18, 1), P('steak', 'Steak', 320, 39, 0, 17), P('pork', 'Pork fillet or chop', 300, 34, 0, 18), P('meatballs', 'Meatballs (6)', 330, 20, 9, 24, 1), P('stew', 'Meat stew', 350, 28, 12, 20, 2), P('bean_stew', 'Lentil or bean stew', 280, 16, 38, 6, 11), P('veggie', 'Veggie patties or falafel', 300, 12, 28, 16, 7), P('halloumi', 'Grilled halloumi', 320, 22, 2, 25)] },
      { id: 'carbs', name: 'Potatoes, rice or pasta', parts: [P('boiled_potatoes', 'Boiled potatoes', 170, 4, 36, 0, 3), P('rice', 'Rice', 230, 4, 50, 1, 1), P('whole_grains', 'Brown rice or bulgur', 220, 5, 45, 2, 5), P('pasta', 'Pasta', 280, 10, 56, 2, 3), P('mash', 'Mashed potato', 220, 4, 32, 9, 3), P('roast_potatoes', 'Roast potatoes or wedges', 300, 5, 40, 13, 4), P('fries', 'Fries', 340, 4, 43, 17, 4), P('bread', 'Bread', 150, 5, 27, 2, 2)] },
      { id: 'veg', name: 'Vegetables', parts: [P('half_plate', 'Salad or raw veg (half the plate)', 40, 2, 7, 0, 3), P('side_salad', 'Side salad', 20, 1, 3, 0, 2), P('cooked_veg', 'Cooked vegetables', 60, 3, 10, 1, 4), P('roasted_veg', 'Roasted vegetables', 120, 2, 12, 7, 4), P('coleslaw', 'Coleslaw', 150, 1, 8, 13, 2), P('pickled', 'Pickled vegetables or beetroot', 30, 1, 6, 0, 1)] },
      { id: 'sauce', name: 'Sauce', parts: [P('gravy', 'Gravy', 60, 1, 5, 4), P('cream_sauce', 'Cream sauce', 140, 2, 4, 13), P('bearnaise', 'Béarnaise', 200, 1, 1, 22), P('herb_butter', 'Herb butter', 110, 0, 0, 12), P('yogurt_sauce', 'Yogurt sauce or tzatziki', 50, 2, 3, 3), P('tomato_sauce', 'Tomato sauce or salsa', 30, 1, 5, 1, 1), P('dressing', 'Salad dressing', 70, 0, 1, 7), P('lingon', 'Lingonberry jam', 40, 0, 10, 0)] },
      { id: 'drink', name: 'Drink', parts: [WATER, P('milk', 'Milk (glass)', 120, 8, 12, 4), SODA, DIET, P('beer', 'Beer (330 ml)', 140, 1, 11, 0), P('wine', 'Wine (glass)', 125, 0, 4, 0)] },
    ],
  },
  {
    id: 'soup', name: 'Soup and bread', plain: true, emoji: '🥣', tags: 'soup bread cafe café minestrone lentil broth',
    groups: [
      { id: 'soup', name: 'Soup (a bowl)', parts: [P('veg_soup', 'Vegetable soup', 150, 5, 22, 4, 5), P('lentil_soup', 'Lentil soup', 250, 14, 38, 4, 9), P('minestrone', 'Minestrone', 180, 7, 28, 4, 6), P('tomato_soup', 'Tomato soup', 160, 3, 20, 8, 3), P('chicken_soup', 'Chicken soup', 200, 15, 18, 7, 2), P('fish_soup', 'Fish soup', 280, 22, 12, 15, 2), P('goulash', 'Goulash soup', 320, 22, 20, 16, 4), P('creamy_soup', 'Creamy soup', 280, 6, 22, 18, 3)] },
      { id: 'bread', name: 'Bread', parts: [P('wholegrain', 'Wholegrain bread (slice)', 90, 4, 16, 1.5, 3), P('roll', 'Bread roll', 150, 5, 27, 2, 1), P('crispbread', 'Crispbread (2)', 70, 2, 14, 0, 4), P('butter', 'Butter', 70, 0, 0, 8), P('cheese', 'Cheese (2 slices)', 140, 10, 0, 11)] },
      { id: 'side', name: 'On the side', parts: [P('side_salad', 'Side salad', 20, 1, 3, 0, 2), P('egg', 'Boiled egg', 75, 6, 0.5, 5), P('hummus', 'Hummus', 140, 5, 10, 9, 4), P('fruit', 'Fruit', 80, 1, 19, 0, 3), P('coffee', 'Coffee or tea', 5, 0, 1, 0), WATER] },
    ],
  },
  {
    id: 'wok', name: 'Wok, stir-fry or noodles', label: 'Wok', emoji: '🥡', tags: 'wok stir fry stirfry thai chinese asian vietnamese noodles noodle curry rice takeaway',
    groups: [
      { id: 'base', name: 'Base', one: true, parts: [P('rice', 'Steamed rice', 260, 5, 57, 0.5, 1), P('brown_rice', 'Brown rice', 250, 5, 52, 2, 3), P('egg_noodles', 'Egg noodles', 300, 10, 55, 4, 3), P('rice_noodles', 'Rice noodles', 280, 3, 62, 1, 2), P('fried_rice', 'Fried rice', 380, 9, 55, 13, 2), P('veg_base', 'Extra vegetables instead', 60, 3, 10, 1, 4)] },
      { id: 'protein', name: 'Protein', parts: [P('chicken', 'Chicken', 180, 30, 2, 6), P('beef', 'Beef', 220, 26, 3, 12), P('shrimp', 'Shrimp', 100, 20, 1, 1.5), P('tofu', 'Tofu', 150, 14, 4, 9, 1), P('pork', 'Pork', 240, 24, 2, 15), P('egg', 'Egg', 90, 6, 0.5, 7), P('cashews', 'Cashews', 160, 5, 9, 13, 1)] },
      { id: 'veg', name: 'Vegetables', parts: [P('veg', 'Stir-fried vegetables', 90, 3, 12, 4, 4), P('sprouts', 'Bean sprouts & herbs', 20, 2, 3, 0, 1)] },
      { id: 'sauce', name: 'Sauce', parts: [P('soy', 'Soy or oyster sauce', 40, 1, 7, 0.5), P('sweet_chili', 'Sweet chili', 70, 0, 17, 0), P('sweet_sour', 'Sweet & sour', 110, 0, 27, 0), P('satay', 'Peanut sauce', 170, 6, 8, 13, 2), P('curry', 'Coconut curry', 220, 3, 7, 20, 1), P('teriyaki', 'Teriyaki', 60, 1, 13, 0), P('black_bean', 'Black bean or garlic sauce', 60, 2, 8, 2, 1)] },
      { id: 'side', name: 'On the side', parts: [P('summer_rolls', 'Fresh summer rolls (2)', 160, 7, 28, 2, 2), P('spring_rolls', 'Spring rolls (2)', 200, 4, 24, 10, 2), P('soup', 'Clear or tom yum soup', 80, 6, 7, 3, 1), P('crackers', 'Prawn crackers', 150, 1, 17, 9), WATER, SODA, DIET] },
    ],
  },
  {
    id: 'kebab', name: 'Kebab, falafel or meze', emoji: '🥙', tags: 'kebab doner shawarma falafel gyros souvlaki pita meze mezze lebanese turkish greek hummus',
    groups: [
      { id: 'base', name: 'How it comes', one: true, parts: [P('salad_plate', 'Salad plate', 40, 2, 7, 0, 3), P('bulgur_plate', 'Bulgur plate', 200, 6, 42, 1, 6), P('rice_plate', 'Rice plate', 280, 5, 60, 2, 1), P('pita', 'Pita', 170, 6, 33, 1, 2), P('wrap', 'Wrap', 300, 8, 50, 7, 2), P('fries_plate', 'Fries plate', 340, 4, 43, 17, 4)] },
      { id: 'protein', name: 'Protein', parts: [P('chicken', 'Chicken kebab', 220, 32, 2, 9), P('skewer', 'Grilled skewer', 240, 30, 1, 13), P('falafel', 'Falafel (4)', 250, 8, 24, 14, 6), P('doner', 'Doner meat', 330, 22, 4, 25), P('kofte', 'Köfte', 300, 22, 5, 21, 1), P('halloumi', 'Grilled halloumi', 250, 17, 2, 20)] },
      { id: 'meze', name: 'Salads & meze', parts: [P('salad', 'Salad & vegetables', 20, 1, 4, 0, 2), P('hummus', 'Hummus', 140, 5, 10, 9, 4), P('tabbouleh', 'Tabbouleh', 120, 3, 14, 6, 3), P('tzatziki', 'Tzatziki', 60, 3, 3, 4), P('baba', 'Baba ganoush', 90, 2, 6, 7, 3), P('pickles', 'Pickled vegetables', 10, 0, 2, 0, 1), P('feta', 'Feta', 100, 6, 1, 8), P('olives', 'Olives', 40, 0, 1, 4, 1)] },
      { id: 'sauce', name: 'Sauce', parts: [P('garlic', 'Garlic or yogurt sauce', 90, 1, 2, 9), P('hot', 'Hot sauce', 10, 0, 2, 0), P('tahini', 'Tahini', 90, 3, 3, 8, 1)] },
      { id: 'drink', name: 'Drink', parts: [WATER, P('ayran', 'Ayran', 80, 4, 6, 4), SODA, DIET] },
    ],
  },
  {
    id: 'breakfast', name: 'Breakfast or brunch', plain: true, emoji: '🍳', tags: 'breakfast brunch cafe café hotel eggs oatmeal porridge yogurt granola toast',
    groups: [
      { id: 'eggs', name: 'Eggs', parts: [P('boiled', 'Boiled egg', 75, 6, 0.5, 5), P('scrambled', 'Scrambled eggs (2)', 200, 13, 2, 15), P('omelette', 'Vegetable omelette', 220, 14, 3, 17, 1), P('fried', 'Fried egg', 90, 6, 0.5, 7), P('poached', 'Poached eggs (2)', 150, 12, 1, 10)] },
      { id: 'bowl', name: 'Bowl', parts: [P('porridge', 'Porridge', 220, 8, 38, 4, 5), P('yogurt', 'Natural yogurt', 100, 6, 8, 5), P('greek', 'Greek yogurt', 150, 14, 6, 8), P('granola', 'Granola', 180, 4, 26, 7, 3), P('berries', 'Berries or fruit', 50, 1, 11, 0, 3), P('nuts', 'Nuts & seeds', 100, 3, 3, 9, 2), P('honey', 'Honey', 40, 0, 11, 0)] },
      { id: 'bread', name: 'Bread', parts: [P('wholegrain', 'Wholegrain bread (slice)', 90, 4, 16, 1.5, 3), P('toast', 'Toast with butter', 130, 3, 15, 6, 1), P('avocado_toast', 'Avocado toast', 280, 6, 24, 18, 7), P('croissant', 'Croissant', 230, 5, 26, 12, 1), P('cheese', 'Cheese (slice)', 70, 5, 0, 6), P('ham', 'Ham (slice)', 30, 5, 0, 1), P('salmon', 'Smoked salmon', 100, 13, 0, 5), P('jam', 'Jam', 50, 0, 13, 0)] },
      { id: 'side', name: 'On the side', parts: [P('veg', 'Tomato, cucumber or mushrooms', 30, 2, 4, 0.5, 2), P('fruit_salad', 'Fruit salad', 100, 1, 24, 0, 3), P('beans', 'Baked beans', 160, 10, 27, 1, 8), P('bacon', 'Bacon (2 rashers)', 180, 12, 0, 14), P('sausage', 'Sausage', 180, 8, 3, 15)] },
      { id: 'drink', name: 'Drink', parts: [P('coffee', 'Coffee or tea', 5, 0, 1, 0), P('latte', 'Latte', 190, 10, 15, 10), P('juice', 'Orange juice', 110, 2, 26, 0), P('smoothie', 'Smoothie', 150, 2, 34, 1, 3), WATER] },
    ],
  },
];

const COUNTER = [
  {
    id: 'burrito', name: 'Burrito, bowl or tacos', emoji: '🌯', tags: 'burrito bowl taco tacos wrap mexican chipotle tex mex grill',
    groups: [
      { id: 'base', name: 'Base', one: true, parts: [P('tortilla', 'Burrito (large flour tortilla)', 320, 8, 50, 9, 3), P('bowl', 'Bowl', 0, 0, 0, 0), P('salad', 'Salad bowl', 5, 0, 1, 0, 1), P('soft_tacos', '3 soft tacos', 250, 6, 39, 7, 2), P('crispy_tacos', '3 crispy corn tacos', 200, 3, 27, 9, 3)] },
      { id: 'protein', name: 'Protein', parts: [P('chicken', 'Chicken', 180, 32, 0, 7), P('steak', 'Steak', 150, 21, 1, 6, 1), P('carnitas', 'Pulled pork', 210, 23, 0, 12), P('barbacoa', 'Shredded beef', 170, 24, 2, 7, 1), P('tofu', 'Spiced tofu', 150, 8, 9, 10, 3), P('fajita', 'Grilled veggies', 20, 1, 5, 0, 1)] },
      { id: 'rice', name: 'Rice', parts: [P('white_rice', 'White rice', 210, 4, 40, 4, 1), P('brown_rice', 'Brown rice', 210, 4, 36, 6, 2)] },
      { id: 'beans', name: 'Beans', parts: [P('black_beans', 'Black beans', 130, 8, 22, 1.5, 7), P('pinto', 'Pinto beans', 130, 8, 21, 1.5, 8)] },
      { id: 'salsa', name: 'Veg & salsa', parts: [P('lettuce', 'Lettuce', 5, 0, 1, 0, 1), P('tomato_salsa', 'Tomato salsa', 25, 0, 4, 0, 1), P('corn_salsa', 'Corn salsa', 80, 3, 16, 1.5, 3), P('green_salsa', 'Green chili salsa', 15, 0, 4, 0), P('red_salsa', 'Red chili salsa', 30, 0, 4, 0, 1)] },
      { id: 'extras', name: 'Extras', parts: [P('cheese', 'Cheese', 110, 6, 1, 8), P('sour_cream', 'Sour cream', 110, 2, 2, 9), P('guac', 'Guacamole', 230, 2, 8, 22, 6), P('queso', 'Queso (cheese sauce)', 120, 5, 4, 9)] },
      { id: 'sauce', name: 'Sauce', parts: [P('chipotle_sauce', 'Chipotle mayo sauce', 100, 0, 1, 11), P('hot_sauce', 'Hot sauce', 5, 0, 1, 0), P('ranch', 'Ranch', 140, 1, 1, 15), P('vinaigrette', 'Vinaigrette', 220, 0, 12, 18)] },
      { id: 'side', name: 'On the side', parts: [P('chips', 'Tortilla chips', 540, 7, 73, 25, 7), P('soda', 'Soda (regular)', 210, 0, 55, 0), P('diet_soda', 'Diet soda', 0, 0, 0, 0), WATER] },
    ],
  },
  {
    id: 'sub', name: 'Sandwich or sub', emoji: '🥪', tags: 'sandwich sub subway baguette wrap roll toastie panini deli',
    groups: [
      { id: 'bread', name: 'Bread', one: true, parts: [P('sub6', '6-inch sub roll', 200, 8, 38, 2, 2), P('sub6_whole', '6-inch wholegrain roll', 200, 9, 36, 3, 5), P('sub12', 'Footlong sub roll', 400, 16, 76, 4, 4), P('wrap', 'Wrap', 300, 8, 50, 7, 2), P('baguette', 'Half baguette', 350, 12, 70, 2, 3), P('slices', '2 slices of bread', 160, 6, 30, 2, 3), P('crisp', '2 crispbreads', 70, 2, 14, 0, 4)] },
      { id: 'filling', name: 'Filling', parts: [P('ham', 'Ham', 60, 9, 1, 2), P('turkey', 'Turkey', 60, 10, 1, 1), P('chicken', 'Chicken', 120, 20, 1, 3), P('tuna_mayo', 'Tuna mayo', 200, 12, 0, 16), P('meatballs', 'Meatballs in sauce', 280, 14, 14, 18, 2), P('egg_mayo', 'Egg mayo', 180, 7, 1, 16), P('falafel', 'Falafel', 250, 8, 24, 14, 6), P('bacon', 'Bacon', 130, 9, 0, 10), P('salami', 'Salami', 120, 6, 0, 10)] },
      { id: 'cheese', name: 'Cheese', parts: [P('cheese', 'Cheese slice', 80, 5, 0, 6), P('mozzarella', 'Mozzarella', 90, 6, 1, 7)] },
      { id: 'veg', name: 'Veg', parts: [P('salad', 'Salad & veg', 15, 1, 3, 0, 1), P('avocado', 'Avocado', 80, 1, 4, 7, 3)] },
      { id: 'sauce', name: 'Sauce', parts: [P('mayo', 'Mayo', 100, 0, 0, 11), P('light_mayo', 'Light mayo', 50, 0, 1, 5), P('mustard', 'Mustard', 5, 0, 0, 0), P('sweet_onion', 'Sweet onion sauce', 40, 0, 9, 0), P('chipotle_sauce', 'Chipotle sauce', 90, 0, 1, 10), P('pesto', 'Pesto', 80, 1, 1, 8), P('butter', 'Butter', 70, 0, 0, 8)] },
      { id: 'side', name: 'On the side', parts: [P('fruit', 'Fruit', 80, 1, 19, 0, 3), P('crisps', 'Bag of crisps', 160, 2, 15, 10, 1), P('cookie', 'Cookie', 220, 2, 30, 10, 1), P('soda', 'Soda (regular)', 210, 0, 55, 0), P('diet_soda', 'Diet soda', 0, 0, 0, 0), WATER] },
    ],
  },
  {
    id: 'burger', name: 'Burger meal', emoji: '🍔', tags: 'burger hamburger cheeseburger mcdonalds burger king max fries meal',
    groups: [
      { id: 'bun', name: 'Bun', one: true, parts: [P('bun', 'Burger bun', 150, 5, 27, 2, 1), P('brioche', 'Brioche bun', 200, 6, 32, 6, 1), P('lettuce_wrap', 'Lettuce wrap', 5, 0, 1, 0, 1)] },
      { id: 'patty', name: 'Patty', parts: [P('beef', 'Beef patty', 250, 20, 0, 18), P('double', 'Double beef', 500, 40, 0, 36), P('crispy_chicken', 'Crispy chicken', 300, 20, 20, 15, 1), P('grilled_chicken', 'Grilled chicken', 160, 28, 0, 5), P('veggie', 'Veggie patty', 200, 10, 20, 9, 4)] },
      { id: 'toppings', name: 'Toppings', parts: [P('cheese', 'Cheese', 80, 5, 0, 6), P('bacon', 'Bacon', 90, 6, 0, 7), P('salad', 'Lettuce, tomato, onion', 10, 0, 2, 0, 1), P('fried_onion', 'Fried onions', 60, 1, 5, 4)] },
      { id: 'sauce', name: 'Sauce', parts: [P('ketchup', 'Ketchup', 20, 0, 5, 0), P('mayo', 'Mayo', 100, 0, 0, 11), P('burger_sauce', 'Burger sauce', 90, 0, 3, 9), P('bbq', 'BBQ sauce', 35, 0, 8, 0)] },
      { id: 'side', name: 'Side', parts: [P('fries_s', 'Small fries', 230, 3, 30, 11, 3), P('fries_m', 'Medium fries', 330, 4, 43, 16, 4), P('fries_l', 'Large fries', 480, 6, 63, 23, 6), P('side_salad', 'Side salad', 20, 1, 3, 0, 2), P('onion_rings', 'Onion rings', 300, 4, 35, 16, 2)] },
      { id: 'drink', name: 'Drink', parts: [P('soda', 'Soda (medium)', 210, 0, 55, 0), P('diet_soda', 'Diet soda', 0, 0, 0, 0), P('shake', 'Milkshake (medium)', 550, 12, 80, 18), P('water', 'Water', 0, 0, 0, 0)] },
    ],
  },
  {
    id: 'pizza', name: 'Pizza', emoji: '🍕', tags: 'pizza slice slices pizzeria dominos',
    groups: [
      { id: 'slices', name: 'Slices (of a 30 cm pizza) — tap again for more', steps: COUNT, parts: [P('margherita', 'Margherita', 200, 9, 25, 7, 1), P('pepperoni', 'Pepperoni', 250, 11, 25, 12, 1), P('ham', 'Ham & mushroom', 210, 11, 25, 7, 1), P('veggie', 'Vegetable', 190, 8, 26, 6, 2), P('meat', 'Meat feast', 290, 13, 25, 15, 1), P('kebab', 'Kebab pizza', 300, 15, 26, 15, 1), P('hawaiian', 'Hawaiian', 220, 11, 27, 7, 1)] },
      { id: 'extras', name: 'Extras', parts: [P('garlic_dip', 'Garlic dip', 150, 0, 2, 16), P('pizza_salad', 'Cabbage salad', 40, 1, 5, 2, 2), P('side_salad', 'Side salad', 20, 1, 3, 0, 2), P('soda', 'Soda (regular)', 210, 0, 55, 0), P('beer', 'Beer', 220, 2, 18, 0), WATER] },
    ],
  },
  {
    id: 'salad', name: 'Salad bowl', emoji: '🥗', tags: 'salad bowl poke buddha grain salad bar',
    groups: [
      { id: 'base', name: 'Base', one: true, parts: [P('leaves', 'Mixed leaves', 15, 1, 2, 0, 2), P('grains', 'Leaves + grains', 180, 6, 30, 3, 4), P('pasta', 'Pasta salad base', 250, 8, 45, 4, 3), P('rice', 'Sushi rice', 240, 4, 53, 0, 1)] },
      { id: 'protein', name: 'Protein', parts: [P('chicken', 'Grilled chicken', 165, 31, 0, 4), P('tuna', 'Tuna', 120, 26, 0, 1), P('salmon', 'Salmon', 230, 22, 0, 15), P('egg', '2 eggs', 140, 12, 1, 10), P('feta', 'Feta', 130, 7, 2, 11), P('halloumi', 'Halloumi', 160, 11, 1, 13), P('chickpeas', 'Chickpeas', 130, 7, 20, 2, 6), P('tofu', 'Tofu', 120, 12, 3, 7, 1)] },
      { id: 'toppings', name: 'Toppings', parts: [P('avocado', 'Half avocado', 120, 1.5, 6, 11, 5), P('croutons', 'Croutons', 70, 2, 10, 3, 1), P('seeds', 'Nuts & seeds', 100, 3, 3, 9, 2), P('olives', 'Olives', 40, 0, 1, 4, 1), P('corn', 'Sweetcorn', 40, 1, 8, 0.5, 1), P('beetroot', 'Beetroot', 20, 1, 4, 0, 1), P('cheese', 'Cheese', 110, 7, 0, 9), P('edamame', 'Edamame', 60, 6, 5, 3, 3)] },
      { id: 'dressing', name: 'Dressing', parts: [P('vinaigrette', 'Vinaigrette', 120, 0, 3, 12), P('caesar', 'Caesar', 150, 1, 1, 16), P('ranch', 'Ranch', 140, 1, 1, 15), P('balsamic', 'Balsamic', 30, 0, 6, 0), P('oil', 'Olive oil drizzle', 90, 0, 0, 10), P('yogurt', 'Yogurt dressing', 40, 2, 3, 2), P('soy', 'Soy & sesame', 60, 1, 4, 4)] },
    ],
  },
];

// The order they are offered in: bowls and plates first, then the counter meals.
const byId = (list, id) => list.find((t) => t.id === id);
export const TEMPLATES = [byId(COUNTER, 'salad'), ...LIGHTER, ...COUNTER.filter((t) => t.id !== 'salad')];

export const templateById = (id) => TEMPLATES.find((t) => t.id === id);
export const stepsOf = (g) => g.steps || NORMAL;

/** Templates that match a search ("chipotle" → burrito bar, "subway" → sandwich). */
export function matchTemplates(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) return [];
  return TEMPLATES.filter((t) => words.some((w) => `${t.name} ${t.tags}`.toLowerCase().includes(w)));
}

/** What you built, as one food: name, total and how much of each part. */
export function buildFood(tpl, picks) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  const names = [];
  let base = '';
  for (const g of tpl.groups) {
    for (const part of g.parts) {
      const q = Number(picks[`${g.id}.${part.id}`]) || 0;
      if (!q) continue;
      for (const k of Object.keys(t)) t[k] += part[k] * q;
      if (g.one) base = part.name.replace(/\s*\(.*\)$/, '');
      else names.push(q === 1.5 ? `extra ${part.name.toLowerCase()}` : q > 1 && g.steps ? `${q}× ${part.name.toLowerCase()}` : part.name.toLowerCase());
    }
  }
  // "Burrito with chicken, rice" (named after its base), "Poke bowl with sushi rice, salmon" (a label),
  // or simply the parts: "Lentil soup, wholegrain bread".
  const parts = tpl.label && base ? [base.toLowerCase(), ...names] : names;
  const first = tpl.plain ? '' : tpl.label || base || tpl.name;
  const listed = parts.join(', ');
  const name = (first ? `${first}${listed ? ` with ${listed}` : ''}` : listed ? listed[0].toUpperCase() + listed.slice(1) : tpl.name).slice(0, 110);
  const round = (x) => Math.round(x);
  return { name, portion: '1', kcal: round(t.kcal), p: round(t.p), c: round(t.c), f: round(t.f), fib: round(t.fib), built: tpl.id };
}

import { USDA } from './usda.js';
// Common foods and dishes per typical portion, for logging what you ate off the plan.
// Values are approximate, rounded averages from food composition tables (USDA FoodData Central,
// UK McCance & Widdowson, Swedish Livsmedelsverket) for a standard portion; real portions vary.
// [id, name, portion, kcal, protein g, carbs g, fat g, category]
const R = [
  // Meals & dishes
  ['spaghetti_bolognese', 'Spaghetti bolognese', 'plate', 650, 32, 78, 20, 'meal'],
  ['lasagne', 'Lasagne', 'portion', 600, 30, 45, 32, 'meal'],
  ['mac_cheese', 'Macaroni cheese', 'portion', 620, 24, 65, 28, 'meal'],
  ['carbonara', 'Pasta carbonara', 'plate', 750, 30, 80, 33, 'meal'],
  ['pesto_pasta', 'Pasta with pesto', 'plate', 620, 18, 80, 25, 'meal'],
  ['tomato_pasta', 'Pasta with tomato sauce', 'plate', 480, 15, 88, 8, 'meal'],
  ['chicken_curry', 'Chicken curry', 'portion (no rice)', 400, 32, 14, 24, 'meal'],
  ['tikka_masala', 'Chicken tikka masala', 'portion (no rice)', 480, 34, 16, 30, 'meal'],
  ['butter_chicken', 'Butter chicken', 'portion (no rice)', 500, 32, 14, 34, 'meal'],
  ['dal', 'Lentil dal', 'bowl', 300, 16, 42, 8, 'meal'],
  ['chili_con_carne', 'Chili con carne', 'bowl', 450, 32, 30, 22, 'meal'],
  ['beef_stew', 'Beef stew', 'bowl', 420, 34, 28, 18, 'meal'],
  ['meatballs', 'Meatballs (8)', '8 balls', 440, 26, 12, 32, 'meal'],
  ['meatballs_mash', 'Meatballs with mash and gravy', 'plate', 750, 34, 60, 40, 'meal'],
  ['shepherds_pie', 'Shepherd’s / cottage pie', 'portion', 520, 28, 45, 24, 'meal'],
  ['fish_pie', 'Fish pie', 'portion', 520, 32, 40, 25, 'meal'],
  ['roast_dinner', 'Roast dinner (meat, potatoes, veg, gravy)', 'plate', 800, 45, 70, 35, 'meal'],
  ['roast_chicken', 'Roast chicken (leg)', 'leg', 330, 30, 0, 23, 'meal'],
  ['chicken_breast_cooked', 'Chicken breast, grilled', '150 g', 250, 46, 0, 6, 'meal'],
  ['steak', 'Steak, sirloin', '200 g', 420, 52, 0, 23, 'meal'],
  ['pork_chop', 'Pork chop', '1 chop', 300, 34, 0, 18, 'meal'],
  ['salmon_fillet', 'Salmon fillet, baked', '140 g', 290, 30, 0, 18, 'meal'],
  ['white_fish', 'White fish, baked', '150 g', 150, 32, 0, 2, 'meal'],
  ['fish_fingers', 'Fish fingers (4)', '4 fingers', 220, 12, 20, 10, 'meal'],
  ['fish_and_chips', 'Fish and chips', 'portion', 1000, 40, 100, 50, 'meal'],
  ['sausages', 'Sausage (pork)', '1 sausage', 180, 8, 3, 15, 'meal'],
  ['sausages_2', 'Sausages (2)', '2 sausages', 360, 16, 6, 30, 'meal'],
  ['bratwurst', 'Bratwurst / grilled sausage', '1 sausage', 280, 12, 2, 25, 'meal'],
  ['hot_dog', 'Hot dog in a bun', '1', 300, 11, 26, 17, 'meal'],
  ['sausage_and_mash', 'Sausage and mash', 'plate', 700, 24, 55, 42, 'meal'],
  ['falukorv', 'Fried sausage slices (thick, mild)', '150 g', 400, 15, 9, 34, 'meal'],
  ['pyttipanna', 'Potato and meat hash', 'plate', 600, 22, 50, 34, 'meal'],
  ['stir_fry', 'Chicken stir-fry with noodles', 'plate', 600, 34, 70, 18, 'meal'],
  ['fried_rice', 'Egg fried rice', 'portion', 450, 12, 65, 15, 'meal'],
  ['pad_thai', 'Pad thai', 'plate', 650, 25, 80, 25, 'meal'],
  ['ramen', 'Ramen', 'bowl', 550, 25, 65, 20, 'meal'],
  ['sushi_8', 'Sushi (8 pieces)', '8 pieces', 350, 14, 60, 5, 'meal'],
  ['poke_bowl', 'Poke bowl', 'bowl', 600, 30, 70, 20, 'meal'],
  ['burrito', 'Burrito', '1', 700, 32, 80, 26, 'meal'],
  ['burrito_bowl', 'Burrito bowl', 'bowl', 650, 35, 70, 22, 'meal'],
  ['tacos_3', 'Tacos (3)', '3 tacos', 550, 27, 45, 28, 'meal'],
  ['quesadilla', 'Quesadilla', '1', 600, 28, 45, 34, 'meal'],
  ['nachos', 'Nachos with cheese', 'plate', 800, 22, 75, 45, 'meal'],
  ['omelette', 'Omelette (3 eggs, cheese)', '1', 380, 26, 2, 30, 'meal'],
  ['quiche', 'Quiche', 'slice', 420, 14, 25, 30, 'meal'],
  ['soup_veg', 'Vegetable soup', 'bowl', 150, 5, 22, 4, 'meal'],
  ['soup_cream', 'Creamy soup', 'bowl', 280, 6, 22, 18, 'meal'],
  ['pea_soup', 'Yellow pea soup', 'bowl', 300, 18, 35, 8, 'meal'],
  ['salad_chicken', 'Chicken salad', 'bowl', 400, 35, 12, 22, 'meal'],
  ['caesar_salad', 'Caesar salad', 'bowl', 480, 25, 18, 34, 'meal'],
  ['greek_salad', 'Greek salad', 'bowl', 300, 9, 12, 24, 'meal'],
  ['tuna_salad', 'Tuna salad', 'bowl', 350, 30, 12, 20, 'meal'],
  ['jacket_potato', 'Jacket potato with beans and cheese', '1', 550, 22, 80, 15, 'meal'],
  ['risotto', 'Risotto', 'plate', 600, 16, 80, 22, 'meal'],
  ['paella', 'Paella', 'plate', 600, 32, 70, 20, 'meal'],
  ['kebab_plate', 'Kebab plate with rice', 'plate', 900, 45, 80, 42, 'meal'],
  ['gyros_pita', 'Gyros / kebab in pita', '1', 650, 30, 55, 34, 'meal'],
  ['falafel_wrap', 'Falafel wrap', '1', 600, 18, 70, 28, 'meal'],
  ['pancakes_swedish', 'Pancakes with jam (3)', '3 pancakes', 450, 14, 60, 16, 'meal'],
  ['pizza_slice', 'Pizza (1 slice)', '1 slice', 280, 12, 33, 11, 'meal'],
  ['pizza_whole', 'Pizza (whole, 12")', 'whole', 1600, 70, 190, 60, 'meal'],
  ['kebab_pizza', 'Kebab pizza (whole)', 'whole', 1900, 85, 200, 85, 'meal'],
  // Fast food
  ['burger', 'Burger (single)', '1', 520, 28, 42, 26, 'fast'],
  ['cheeseburger', 'Cheeseburger', '1', 300, 15, 32, 13, 'fast'],
  ['double_burger', 'Double cheeseburger', '1', 450, 25, 34, 24, 'fast'],
  ['big_burger', 'Big burger (restaurant)', '1', 850, 45, 50, 50, 'fast'],
  ['chicken_burger', 'Chicken burger', '1', 500, 25, 50, 22, 'fast'],
  ['veggie_burger', 'Veggie burger', '1', 450, 18, 50, 20, 'fast'],
  ['nuggets_6', 'Chicken nuggets (6)', '6 pieces', 270, 15, 16, 16, 'fast'],
  ['nuggets_9', 'Chicken nuggets (9)', '9 pieces', 400, 22, 24, 24, 'fast'],
  ['fried_chicken', 'Fried chicken (2 pieces)', '2 pieces', 500, 36, 16, 32, 'fast'],
  ['wings_6', 'Chicken wings (6)', '6 wings', 480, 40, 4, 34, 'fast'],
  ['sub_6', 'Sub sandwich (6-inch)', '1', 400, 22, 46, 14, 'fast'],
  ['wrap_chicken', 'Chicken wrap', '1', 500, 28, 45, 22, 'fast'],
  ['club_sandwich', 'Club sandwich', '1', 600, 32, 45, 32, 'fast'],
  ['toastie', 'Ham and cheese toastie', '1', 420, 22, 35, 21, 'fast'],
  ['sandwich', 'Sandwich (shop-bought)', '1', 400, 20, 40, 17, 'fast'],
  ['baguette', 'Filled baguette', '1', 550, 25, 65, 20, 'fast'],
  ['sausage_roll', 'Sausage roll', '1', 330, 8, 25, 22, 'fast'],
  ['pasty', 'Pasty', '1', 600, 15, 55, 36, 'fast'],
  ['bagel_cream_cheese', 'Bagel with cream cheese', '1', 360, 12, 50, 12, 'fast'],
  // Breakfast
  ['porridge', 'Porridge with milk', 'bowl', 280, 11, 45, 7, 'breakfast'],
  ['overnight_oats', 'Overnight oats', 'jar', 350, 15, 50, 10, 'breakfast'],
  ['cereal_milk', 'Cereal with milk', 'bowl', 250, 8, 45, 4, 'breakfast'],
  ['granola_yogurt', 'Granola with yogurt', 'bowl', 400, 14, 50, 16, 'breakfast'],
  ['muesli', 'Muesli with milk', 'bowl', 330, 11, 52, 8, 'breakfast'],
  ['eggs_boiled_2', 'Boiled eggs (2)', '2 eggs', 140, 12, 1, 10, 'breakfast'],
  ['eggs_scrambled', 'Scrambled eggs (2) on toast', 'plate', 380, 18, 30, 20, 'breakfast'],
  ['eggs_fried', 'Fried egg', '1 egg', 90, 6, 0, 7, 'breakfast'],
  ['full_breakfast', 'Full cooked breakfast', 'plate', 900, 45, 50, 58, 'breakfast'],
  ['bacon_2', 'Bacon (2 rashers)', '2 rashers', 180, 12, 0, 14, 'breakfast'],
  ['pancakes_stack', 'Pancakes with syrup (stack)', '3 pancakes', 520, 12, 85, 15, 'breakfast'],
  ['waffle', 'Waffle', '1', 300, 6, 35, 15, 'breakfast'],
  ['avocado_toast', 'Avocado toast', '1 slice', 280, 7, 25, 17, 'breakfast'],
  ['smoothie_bowl', 'Smoothie bowl', 'bowl', 400, 10, 70, 9, 'breakfast'],
  ['croissant', 'Croissant', '1', 230, 5, 26, 12, 'breakfast'],
  ['pain_au_chocolat', 'Pain au chocolat', '1', 300, 5, 32, 17, 'breakfast'],
  // Bread & grains
  ['bread_slice', 'Bread (1 slice)', '1 slice', 90, 3, 16, 1, 'bread'],
  ['toast_butter', 'Toast with butter', '1 slice', 130, 3, 16, 6, 'bread'],
  ['crispbread', 'Crispbread', '1 slice', 40, 1, 7, 0, 'bread'],
  ['open_sandwich', 'Open sandwich (cheese / ham)', '1', 180, 9, 16, 8, 'bread'],
  ['bagel', 'Bagel, plain', '1', 250, 10, 48, 2, 'bread'],
  ['pita', 'Pita bread', '1', 170, 6, 34, 1, 'bread'],
  ['tortilla', 'Tortilla wrap', '1', 180, 5, 30, 4, 'bread'],
  ['naan', 'Naan bread', '1', 300, 9, 50, 7, 'bread'],
  ['rice_cooked', 'Rice, cooked', '1 cup (180 g)', 230, 4, 50, 1, 'bread'],
  ['pasta_cooked', 'Pasta, cooked', '1 cup (180 g)', 280, 10, 56, 2, 'bread'],
  ['couscous', 'Couscous, cooked', '1 cup', 180, 6, 36, 1, 'bread'],
  ['quinoa', 'Quinoa, cooked', '1 cup', 220, 8, 39, 4, 'bread'],
  ['potatoes_boiled', 'Boiled potatoes', '200 g', 170, 4, 38, 0, 'bread'],
  // Dairy & eggs
  ['yogurt_greek', 'Greek yogurt (natural)', '150 g', 150, 14, 6, 8, 'dairy'],
  ['yogurt_fruit', 'Fruit yogurt', '1 pot', 140, 5, 22, 3, 'dairy'],
  ['skyr', 'Skyr / quark', '150 g', 95, 16, 6, 0, 'dairy'],
  ['cottage_cheese', 'Cottage cheese', '150 g', 150, 18, 5, 6, 'dairy'],
  ['cheese_slice', 'Cheese (1 slice)', '1 slice', 70, 5, 0, 6, 'dairy'],
  ['cheese_chunk', 'Cheese (matchbox size)', '30 g', 120, 8, 0, 10, 'dairy'],
  ['milk_glass', 'Milk (glass)', '250 ml', 120, 8, 12, 4, 'dairy'],
  ['oat_milk', 'Oat drink (glass)', '250 ml', 120, 3, 17, 4, 'dairy'],
  ['egg', 'Egg', '1 egg', 75, 6, 0, 5, 'dairy'],
  // Fruit & veg
  ['apple', 'Apple', '1', 80, 0, 21, 0, 'fruit'],
  ['banana', 'Banana', '1', 105, 1, 27, 0, 'fruit'],
  ['orange', 'Orange', '1', 65, 1, 16, 0, 'fruit'],
  ['pear', 'Pear', '1', 100, 1, 27, 0, 'fruit'],
  ['grapes', 'Grapes (handful)', '100 g', 70, 1, 18, 0, 'fruit'],
  ['berries', 'Berries (bowl)', '150 g', 60, 1, 14, 0, 'fruit'],
  ['melon', 'Melon (slice)', '1 slice', 50, 1, 12, 0, 'fruit'],
  ['mango', 'Mango', '1', 200, 3, 50, 1, 'fruit'],
  ['dried_fruit', 'Dried fruit (handful)', '30 g', 90, 1, 22, 0, 'fruit'],
  ['avocado', 'Avocado (half)', '½', 160, 2, 9, 15, 'fruit'],
  ['carrot_sticks', 'Carrot sticks', '100 g', 40, 1, 10, 0, 'fruit'],
  ['raw_veg', 'Raw veggies (bowl)', 'bowl', 50, 2, 10, 0, 'fruit'],
  // Snacks & sweets
  ['crisps_small', 'Crisps (small bag)', '25 g', 130, 2, 13, 8, 'snack'],
  ['crisps_share', 'Crisps (sharing bag)', '150 g', 800, 9, 80, 50, 'snack'],
  ['popcorn', 'Popcorn (cinema, medium)', 'medium', 600, 8, 60, 35, 'snack'],
  ['nuts', 'Nuts (handful)', '30 g', 180, 6, 5, 16, 'snack'],
  ['peanut_butter', 'Peanut butter (1 tbsp)', '15 g', 95, 4, 3, 8, 'snack'],
  ['chocolate_bar', 'Chocolate bar', '45 g', 240, 3, 26, 14, 'snack'],
  ['chocolate_squares', 'Chocolate (2 squares)', '20 g', 110, 1, 12, 6, 'snack'],
  ['sweets', 'Sweets / candy (bag)', '100 g', 350, 3, 85, 0, 'snack'],
  ['lordagsgodis', 'Pick-and-mix (Saturday sweets)', '200 g', 750, 6, 170, 8, 'snack'],
  ['biscuit', 'Biscuit / cookie', '1', 70, 1, 9, 3, 'snack'],
  ['digestive_3', 'Biscuits (3)', '3', 210, 3, 28, 9, 'snack'],
  ['cake_slice', 'Cake (slice)', '1 slice', 350, 4, 45, 17, 'snack'],
  ['cinnamon_bun', 'Cinnamon bun', '1', 300, 5, 40, 13, 'snack'],
  ['muffin', 'Muffin', '1', 420, 6, 55, 20, 'snack'],
  ['donut', 'Doughnut', '1', 270, 4, 31, 15, 'snack'],
  ['brownie', 'Brownie', '1', 260, 3, 33, 13, 'snack'],
  ['ice_cream', 'Ice cream (2 scoops)', '2 scoops', 270, 5, 30, 14, 'snack'],
  ['ice_lolly', 'Ice lolly', '1', 80, 0, 20, 0, 'snack'],
  ['protein_bar', 'Protein bar', '1', 200, 20, 20, 7, 'snack'],
  ['cereal_bar', 'Cereal bar', '1', 120, 2, 20, 4, 'snack'],
  ['rice_cakes', 'Rice cakes (2)', '2', 70, 1, 15, 0, 'snack'],
  ['hummus_pitta', 'Hummus with pitta', 'portion', 300, 9, 35, 14, 'snack'],
  ['dip_chips', 'Chips and dip', 'bowl', 450, 5, 40, 30, 'snack'],
  // Drinks
  ['latte', 'Latte', 'medium', 190, 10, 17, 9, 'drink'],
  ['cappuccino', 'Cappuccino', 'medium', 130, 7, 11, 6, 'drink'],
  ['coffee_milk', 'Coffee with milk', 'mug', 30, 2, 3, 1, 'drink'],
  ['black_coffee', 'Black coffee / tea', 'mug', 5, 0, 0, 0, 'drink'],
  ['frappe', 'Iced blended coffee drink', 'large', 400, 6, 60, 15, 'drink'],
  ['hot_chocolate', 'Hot chocolate', 'mug', 220, 8, 30, 8, 'drink'],
  ['soda', 'Soft drink (can)', '330 ml', 140, 0, 35, 0, 'drink'],
  ['soda_zero', 'Diet / zero soft drink', '330 ml', 1, 0, 0, 0, 'drink'],
  ['juice', 'Orange juice (glass)', '250 ml', 110, 2, 26, 0, 'drink'],
  ['smoothie', 'Smoothie (bottle)', '250 ml', 150, 2, 34, 0, 'drink'],
  ['energy_drink', 'Energy drink (can)', '250 ml', 115, 0, 28, 0, 'drink'],
  ['protein_shake', 'Protein shake (with water)', '1 scoop', 120, 24, 3, 2, 'drink'],
  ['beer', 'Beer (pint / 500 ml)', '500 ml', 220, 2, 18, 0, 'drink'],
  ['beer_light', 'Light beer', '330 ml', 100, 1, 6, 0, 'drink'],
  ['wine_glass', 'Wine (glass)', '150 ml', 125, 0, 4, 0, 'drink'],
  ['cider', 'Cider', '500 ml', 230, 0, 25, 0, 'drink'],
  ['spirit_mixer', 'Spirit with mixer', '1', 160, 0, 15, 0, 'drink'],
  ['cocktail', 'Cocktail', '1', 250, 0, 25, 0, 'drink'],
  // More fruit
  ['kiwi', 'Kiwi', '1 fruit', 42, 1, 10, 0, 'fruit'],
  ['clementine', 'Clementine / mandarin', '1', 35, 1, 9, 0, 'fruit'],
  ['plum', 'Plum', '1', 30, 0, 8, 0, 'fruit'],
  ['peach', 'Peach / nectarine', '1', 60, 1, 14, 0, 'fruit'],
  ['apricots', 'Apricots (3)', '3', 50, 1, 12, 0, 'fruit'],
  ['cherries', 'Cherries (handful)', '100 g', 63, 1, 16, 0, 'fruit'],
  ['strawberries', 'Strawberries (bowl)', '150 g', 48, 1, 11, 0, 'fruit'],
  ['blueberries', 'Blueberries (bowl)', '150 g', 86, 1, 22, 0, 'fruit'],
  ['raspberries', 'Raspberries (bowl)', '150 g', 78, 2, 18, 1, 'fruit'],
  ['lingonberries', 'Lingonberries', '100 g', 50, 1, 11, 1, 'fruit'],
  ['watermelon', 'Watermelon (slice)', '280 g', 85, 2, 21, 0, 'fruit'],
  ['pineapple', 'Pineapple (bowl)', '150 g', 75, 1, 20, 0, 'fruit'],
  ['grapefruit', 'Grapefruit (half)', 'half', 52, 1, 13, 0, 'fruit'],
  ['pomegranate', 'Pomegranate seeds (bowl)', '100 g', 83, 2, 19, 1, 'fruit'],
  ['figs', 'Figs, fresh (2)', '2', 74, 1, 19, 0, 'fruit'],
  ['dates', 'Dates (3)', '3', 200, 1, 54, 0, 'fruit'],
  ['raisins', 'Raisins (small box)', '40 g', 120, 1, 32, 0, 'fruit'],
  ['prunes', 'Prunes (5)', '5', 100, 1, 27, 0, 'fruit'],
  ['papaya', 'Papaya (bowl)', '150 g', 60, 1, 15, 0, 'fruit'],
  ['passion_fruit', 'Passion fruit', '1', 17, 0, 4, 0, 'fruit'],
  ['lychees', 'Lychees (10)', '10', 66, 1, 17, 0, 'fruit'],
  ['fruit_salad', 'Fruit salad (bowl)', 'bowl', 100, 1, 25, 0, 'fruit'],
  ['apple_sauce', 'Apple sauce / fruit purée (pouch)', '100 g', 70, 0, 17, 0, 'fruit'],
  // Vegetables
  ['broccoli', 'Broccoli', '100 g', 35, 3, 7, 0, 'fruit'],
  ['cauliflower', 'Cauliflower', '100 g', 25, 2, 5, 0, 'fruit'],
  ['spinach', 'Spinach, cooked', '100 g', 23, 3, 4, 0, 'fruit'],
  ['salad_leaves', 'Lettuce / salad leaves (bowl)', 'bowl', 15, 1, 3, 0, 'fruit'],
  ['cucumber', 'Cucumber (half)', '150 g', 23, 1, 5, 0, 'fruit'],
  ['tomato', 'Tomato', '1', 22, 1, 5, 0, 'fruit'],
  ['cherry_tomatoes', 'Cherry tomatoes (handful)', '100 g', 18, 1, 4, 0, 'fruit'],
  ['bell_pepper', 'Bell pepper', '1', 30, 1, 7, 0, 'fruit'],
  ['carrot', 'Carrot', '1', 25, 1, 6, 0, 'fruit'],
  ['onion', 'Onion', '1', 44, 1, 10, 0, 'fruit'],
  ['mushrooms', 'Mushrooms, fried', '100 g', 90, 3, 3, 8, 'fruit'],
  ['green_beans', 'Green beans', '100 g', 31, 2, 7, 0, 'fruit'],
  ['asparagus', 'Asparagus (5 spears)', '5', 20, 2, 4, 0, 'fruit'],
  ['courgette', 'Courgette / zucchini', '100 g', 17, 1, 3, 0, 'fruit'],
  ['aubergine', 'Aubergine / eggplant, fried', '100 g', 150, 1, 9, 12, 'fruit'],
  ['kale', 'Kale', '50 g', 25, 2, 4, 0, 'fruit'],
  ['cabbage', 'Cabbage / sauerkraut', '100 g', 25, 1, 6, 0, 'fruit'],
  ['beetroot', 'Beetroot', '100 g', 43, 2, 10, 0, 'fruit'],
  ['sweetcorn', 'Sweetcorn (small tin)', '80 g', 70, 2, 15, 1, 'fruit'],
  ['edamame', 'Edamame beans', '100 g', 120, 11, 9, 5, 'fruit'],
  ['sweet_potato', 'Sweet potato, baked', '1 medium', 115, 2, 27, 0, 'fruit'],
  ['brussels_sprouts', 'Brussels sprouts', '100 g', 43, 3, 9, 0, 'fruit'],
  ['gherkins', 'Pickled gherkins (3)', '3', 15, 0, 3, 0, 'fruit'],
  ['olives', 'Olives (10)', '10', 50, 0, 1, 5, 'fruit'],
  ['mixed_salad', 'Mixed salad, large (no dressing)', 'bowl', 60, 3, 10, 1, 'fruit'],
  // More dairy
  ['kefir', 'Kefir (glass)', '250 ml', 140, 9, 11, 7, 'dairy'],
  ['filmjolk', 'Soured milk (glass)', '250 ml', 140, 9, 10, 7, 'dairy'],
  ['filmjolk_light', 'Soured milk, low fat (glass)', '250 ml', 100, 9, 11, 1, 'dairy'],
  ['buttermilk', 'Buttermilk (glass)', '250 ml', 100, 8, 12, 2, 'dairy'],
  ['yogurt_natural', 'Natural yogurt (bowl)', '200 g', 120, 8, 10, 6, 'dairy'],
  ['yogurt_low', 'Low-fat yogurt (bowl)', '200 g', 80, 8, 10, 0, 'dairy'],
  ['quark', 'Quark (bowl)', '200 g', 120, 22, 7, 0, 'dairy'],
  ['protein_pudding', 'Protein pudding', '200 g', 160, 20, 14, 3, 'dairy'],
  ['milk_skim', 'Skimmed milk (glass)', '250 ml', 85, 9, 12, 0, 'dairy'],
  ['milk_whole', 'Whole milk (glass)', '250 ml', 160, 8, 12, 9, 'dairy'],
  ['soy_milk', 'Soy drink (glass)', '250 ml', 80, 7, 2, 5, 'dairy'],
  ['almond_milk', 'Almond drink (glass)', '250 ml', 35, 1, 1, 3, 'dairy'],
  ['cream_cheese', 'Cream cheese (1 tbsp)', '15 g', 50, 1, 1, 5, 'dairy'],
  ['feta', 'Feta cheese', '30 g', 80, 4, 0, 6, 'dairy'],
  ['mozzarella', 'Mozzarella (half ball)', '60 g', 155, 11, 1, 12, 'dairy'],
  ['halloumi', 'Halloumi (3 slices)', '80 g', 260, 18, 2, 20, 'dairy'],
  ['parmesan', 'Parmesan (1 tbsp grated)', '5 g', 22, 2, 0, 1, 'dairy'],
  ['cream', 'Cream (2 tbsp)', '30 ml', 100, 1, 1, 11, 'dairy'],
  ['sour_cream', 'Sour cream / crème fraîche (2 tbsp)', '30 g', 90, 1, 1, 9, 'dairy'],
  ['butter', 'Butter (1 tsp)', '5 g', 36, 0, 0, 4, 'dairy'],
  ['egg_whites', 'Egg whites (3)', '3', 51, 11, 1, 0, 'dairy'],
  // Meat, fish & beans
  ['chicken_thigh', 'Chicken thigh, cooked', '100 g', 210, 26, 0, 11, 'protein'],
  ['mince_beef', 'Beef mince, fried', '100 g', 250, 26, 0, 16, 'protein'],
  ['mince_lean', 'Lean mince (5% fat), fried', '100 g', 170, 27, 0, 7, 'protein'],
  ['turkey_slices', 'Turkey breast slices (3)', '60 g', 65, 13, 1, 1, 'protein'],
  ['ham_slices', 'Ham (2 slices)', '30 g', 50, 8, 1, 2, 'protein'],
  ['salami', 'Salami (5 slices)', '25 g', 110, 6, 0, 10, 'protein'],
  ['pate', 'Liver pâté', '30 g', 80, 3, 2, 7, 'protein'],
  ['tuna_tin', 'Tuna, tinned in water (1 tin)', '110 g', 120, 27, 0, 1, 'protein'],
  ['smoked_salmon', 'Smoked salmon', '50 g', 90, 11, 0, 5, 'protein'],
  ['mackerel_tin', 'Mackerel in tomato sauce (tin)', '125 g', 250, 17, 5, 18, 'protein'],
  ['herring', 'Pickled herring', '50 g', 120, 5, 8, 8, 'protein'],
  ['prawns', 'Prawns / shrimp', '100 g', 100, 22, 0, 1, 'protein'],
  ['sardines', 'Sardines (tin)', '90 g', 190, 21, 0, 11, 'protein'],
  ['lamb_chop', 'Lamb chop', '1 chop', 250, 20, 0, 19, 'protein'],
  ['pulled_pork', 'Pulled pork', '100 g', 200, 24, 5, 9, 'protein'],
  ['tofu', 'Tofu', '100 g', 120, 13, 2, 7, 'protein'],
  ['quorn', 'Meat-free mince / Quorn', '100 g', 105, 14, 5, 3, 'protein'],
  ['lentils', 'Lentils, cooked (bowl)', '150 g', 175, 13, 30, 1, 'protein'],
  ['chickpeas', 'Chickpeas (half tin)', '120 g', 160, 9, 22, 3, 'protein'],
  ['beans_kidney', 'Kidney / black beans (half tin)', '120 g', 130, 9, 20, 1, 'protein'],
  // More bread & grains
  ['oats_dry', 'Oats, dry', '40 g', 150, 5, 24, 3, 'bread'],
  ['rye_bread', 'Rye bread (1 slice)', '1 slice', 80, 3, 15, 1, 'bread'],
  ['wholegrain_bread', 'Wholegrain bread (1 slice)', '1 slice', 90, 4, 15, 1, 'bread'],
  ['sourdough', 'Sourdough bread (1 slice)', '1 slice', 110, 4, 22, 1, 'bread'],
  ['brown_rice', 'Brown rice, cooked', '180 g', 200, 5, 42, 2, 'bread'],
  ['wholewheat_pasta', 'Wholewheat pasta, cooked', '200 g', 300, 12, 58, 2, 'bread'],
  ['bulgur', 'Bulgur, cooked', '150 g', 125, 5, 28, 0, 'bread'],
  ['egg_noodles', 'Egg noodles, cooked', '200 g', 280, 9, 52, 4, 'bread'],
  ['gnocchi', 'Gnocchi', '250 g', 330, 8, 72, 1, 'bread'],
  ['potato_baked', 'Baked potato, plain', '1 medium', 220, 5, 50, 0, 'bread'],
  ['crackers', 'Crackers (4)', '4', 130, 3, 20, 4, 'bread'],
  ['corn_cakes', 'Corn cakes (2)', '2', 60, 1, 13, 0, 'bread'],
  // Nuts, oils & spreads
  ['almonds', 'Almonds (handful)', '30 g', 175, 6, 6, 15, 'extras'],
  ['walnuts', 'Walnuts (handful)', '30 g', 195, 5, 4, 19, 'extras'],
  ['cashews', 'Cashews (handful)', '30 g', 165, 5, 9, 13, 'extras'],
  ['peanuts', 'Peanuts, salted (handful)', '30 g', 180, 8, 4, 15, 'extras'],
  ['seeds', 'Seeds, sunflower / pumpkin (1 tbsp)', '10 g', 60, 3, 2, 5, 'extras'],
  ['chia', 'Chia seeds (1 tbsp)', '12 g', 60, 2, 5, 4, 'extras'],
  ['nut_butter', 'Nut butter / almond butter (1 tbsp)', '16 g', 100, 3, 3, 9, 'extras'],
  ['olive_oil', 'Olive oil / cooking oil (1 tbsp)', '1 tbsp', 120, 0, 0, 14, 'extras'],
  ['honey', 'Honey (1 tsp)', '1 tsp', 21, 0, 6, 0, 'extras'],
  ['jam', 'Jam (1 tbsp)', '1 tbsp', 50, 0, 13, 0, 'extras'],
  ['choc_spread', 'Chocolate spread (1 tbsp)', '1 tbsp', 100, 1, 11, 6, 'extras'],
  ['sugar', 'Sugar (1 tsp)', '1 tsp', 16, 0, 4, 0, 'extras'],
  ['dressing', 'Salad dressing (1 tbsp)', '1 tbsp', 70, 0, 2, 7, 'extras'],
  ['pesto', 'Pesto (1 tbsp)', '1 tbsp', 70, 1, 1, 7, 'extras'],
  // Fibre add-ins (a level teaspoon of husk, a tablespoon of seeds; typical label values — carbs include the fibre)
  ['psyllium_husk', 'Psyllium husk (fibre supplement)', '5 g', 10, 0.1, 4.4, 0, 'extras'],
  ['chia_seeds', 'Chia seeds (1 tbsp)', '12 g', 58, 2, 5, 3.7, 'extras'],
  ['flaxseed_ground', 'Flaxseed / linseed, ground (1 tbsp)', '7 g', 37, 1.3, 2, 3, 'extras'],
  ['oat_bran', 'Oat bran (2 tbsp)', '15 g', 37, 2.6, 10, 1, 'extras'],
  ['wheat_bran', 'Wheat bran (2 tbsp)', '8 g', 17, 1.2, 5.2, 0.3, 'extras'],
  // More snacks
  ['dark_chocolate', 'Dark chocolate 70%', '25 g', 150, 2, 11, 11, 'snack'],
  ['popcorn_home', 'Popcorn, homemade (bowl)', '30 g', 120, 3, 20, 4, 'snack'],
  ['tortilla_chips', 'Tortilla chips (handful)', '30 g', 140, 2, 18, 7, 'snack'],
  ['pretzels', 'Pretzels (handful)', '30 g', 110, 3, 23, 1, 'snack'],
  ['energy_balls', 'Energy balls (2)', '2', 180, 4, 20, 9, 'snack'],
  ['liquorice', 'Liquorice', '50 g', 170, 2, 40, 0, 'snack'],
  ['rice_pudding', 'Rice pudding (pot)', '1 pot', 150, 4, 25, 3, 'snack'],
  ['fruit_bar', 'Fruit bar', '1', 80, 1, 18, 0, 'snack'],
  // More drinks
  ['flat_white', 'Flat white', '1', 110, 6, 9, 6, 'drink'],
  ['mocha', 'Mocha', '1', 290, 10, 38, 11, 'drink'],
  ['chai_latte', 'Chai latte', '1', 200, 6, 32, 5, 'drink'],
  ['iced_coffee_can', 'Iced coffee (can / carton)', '1', 140, 5, 20, 4, 'drink'],
  ['tea_milk', 'Tea with milk', '1 mug', 20, 1, 2, 1, 'drink'],
  ['apple_juice', 'Apple juice (glass)', '250 ml', 110, 0, 27, 0, 'drink'],
  ['coconut_water', 'Coconut water', '250 ml', 45, 0, 11, 0, 'drink'],
  ['kombucha', 'Kombucha (bottle)', '330 ml', 30, 0, 7, 0, 'drink'],
  ['sports_drink', 'Sports drink (bottle)', '500 ml', 130, 0, 32, 0, 'drink'],
  ['flavoured_water', 'Flavoured / vitamin water', '500 ml', 20, 0, 5, 0, 'drink'],
  ['water', 'Water / sparkling water', 'glass', 0, 0, 0, 0, 'drink'],
  ['milkshake', 'Milkshake', '400 ml', 400, 10, 60, 13, 'drink'],
  ['protein_shake_milk', 'Protein shake (with milk)', '1', 260, 33, 15, 7, 'drink'],
  ['beer_alcohol_free', 'Alcohol-free beer', '330 ml', 70, 1, 15, 0, 'drink'],
  ['sparkling_wine', 'Prosecco / sparkling wine (glass)', '125 ml', 90, 0, 2, 0, 'drink'],
  // More breakfasts
  ['toast_pb', 'Toast with peanut butter', '1 slice', 280, 10, 28, 14, 'breakfast'],
  ['toast_jam', 'Toast with butter and jam', '1 slice', 200, 4, 35, 4, 'breakfast'],
  ['yogurt_muesli_berries', 'Yogurt with muesli and berries', 'bowl', 300, 12, 40, 10, 'breakfast'],
  ['chia_pudding', 'Chia pudding', 'bowl', 220, 7, 22, 12, 'breakfast'],
  ['smoothie_home', 'Smoothie, homemade', 'glass', 200, 5, 40, 2, 'breakfast'],
  // More meals
  ['salmon_potatoes', 'Salmon with potatoes and veg', 'plate', 550, 35, 45, 24, 'meal'],
  ['chicken_rice_veg', 'Chicken with rice and veg', 'plate', 550, 40, 65, 12, 'meal'],
  ['friday_tacos', 'Taco night (plate)', 'plate', 700, 30, 60, 36, 'meal'],
  ['tofu_stir_fry', 'Tofu and vegetable stir-fry', 'plate', 350, 18, 25, 18, 'meal'],
  ['veggie_chilli', 'Bean / veggie chilli', 'bowl', 350, 16, 50, 8, 'meal'],
  ['pho', 'Pho (noodle soup)', 'bowl', 420, 25, 55, 8, 'meal'],
  ['fajitas', 'Fajitas (2)', '2', 550, 30, 55, 22, 'meal'],
  ['moussaka', 'Moussaka', 'portion', 500, 22, 25, 34, 'meal'],
  ['pierogi', 'Dumplings / pierogi (6)', '6', 450, 14, 60, 16, 'meal'],
  ['gyoza', 'Gyoza (6)', '6', 280, 12, 30, 12, 'meal'],
  ['lentil_soup', 'Lentil soup', 'bowl', 250, 14, 38, 4, 'meal'],
  ['tomato_soup', 'Tomato soup', 'bowl', 160, 3, 20, 8, 'meal'],
  ['chicken_soup', 'Chicken soup', 'bowl', 200, 15, 18, 7, 'meal'],
  ['buddha_bowl', 'Grain bowl / Buddha bowl', 'bowl', 550, 20, 60, 24, 'meal'],
];

// Sides: added to a main ("sausage + side salad") so unplanned meals are tracked better.
// Only everyday sides are shown as chips (SHOWN_SIDES); the rest (fries, sauces, drinks, desserts…)
// are just as available through search. Nothing is labelled good or bad, and no food is pushed at you.
const S = [
  ['side_salad', 'Side salad (no dressing)', 25, 1, 4, 0],
  ['side_salad_dressing', 'Side salad with dressing', 120, 1, 5, 11],
  ['coleslaw', 'Coleslaw', 150, 1, 8, 13],
  ['veg_steamed', 'Steamed veggies', 50, 3, 8, 0],
  ['veg_roasted', 'Roasted veggies', 120, 2, 12, 7],
  ['peas', 'Peas', 70, 5, 10, 0],
  ['corn', 'Corn on the cob', 90, 3, 19, 1],
  ['beans_baked', 'Baked beans', 160, 9, 26, 1],
  ['fries_small', 'Fries (small)', 230, 3, 30, 11],
  ['fries_medium', 'Fries (medium)', 340, 4, 44, 16],
  ['fries_large', 'Fries (large)', 490, 6, 63, 23],
  ['sweet_potato_fries', 'Sweet potato fries', 300, 3, 40, 14],
  ['wedges', 'Potato wedges', 280, 5, 40, 11],
  ['mash', 'Mashed potato', 220, 4, 30, 9],
  ['boiled_potatoes', 'Boiled potatoes', 170, 4, 38, 0],
  ['roast_potatoes', 'Roast potatoes', 300, 5, 40, 13],
  ['rice', 'Rice', 230, 4, 50, 1],
  ['fried_rice_side', 'Fried rice', 300, 7, 45, 10],
  ['pasta_side', 'Pasta', 280, 10, 56, 2],
  ['noodles', 'Noodles', 300, 9, 50, 7],
  ['bread_roll', 'Bread roll', 150, 5, 28, 2],
  ['garlic_bread', 'Garlic bread (2 slices)', 220, 5, 26, 11],
  ['naan_side', 'Naan', 300, 9, 50, 7],
  ['onion_rings', 'Onion rings', 300, 4, 34, 17],
  ['mozzarella_sticks', 'Mozzarella sticks', 350, 15, 30, 19],
  ['gravy', 'Gravy', 50, 1, 5, 3],
  ['ketchup', 'Ketchup / sauce', 30, 0, 7, 0],
  ['mayo', 'Mayonnaise (1 tbsp)', 95, 0, 0, 10],
  ['bearnaise', 'Béarnaise sauce', 200, 1, 1, 22],
  ['cheese_sauce', 'Cheese sauce', 150, 6, 6, 11],
  ['dip', 'Dip (sour cream / garlic)', 120, 1, 2, 12],
  ['hummus', 'Hummus', 140, 4, 8, 10],
  ['guacamole', 'Guacamole', 120, 2, 6, 10],
  ['egg_side', 'Fried egg', 90, 6, 0, 7],
  ['cheese_side', 'Extra cheese', 110, 7, 0, 9],
  ['bacon_side', 'Bacon (2 rashers)', 180, 12, 0, 14],
  ['avocado_side', 'Avocado (half)', 160, 2, 9, 15],
  ['soup_side', 'Small soup', 120, 4, 15, 4],
  ['fruit_side', 'Fruit', 80, 1, 20, 0],
  ['soda_side', 'Soft drink', 140, 0, 35, 0],
  ['diet_soda_side', 'Diet soft drink', 1, 0, 0, 0],
  ['water_side', 'Water', 0, 0, 0, 0],
  ['beer_side', 'Beer', 220, 2, 18, 0],
  ['wine_side', 'Glass of wine', 125, 0, 4, 0],
  ['dessert_side', 'Dessert', 350, 5, 45, 16],
  ['ice_cream_side', 'Ice cream', 140, 2, 16, 7],
];

export const FOOD_CATS = { meal: 'Meals', fast: 'Fast food', breakfast: 'Breakfast', bread: 'Bread & grains', dairy: 'Dairy & eggs', fruit: 'Fruit & veg', protein: 'Meat, fish & beans', extras: 'Nuts, oils & spreads', snack: 'Snacks & sweets', drink: 'Drinks' };

// Fibre (g) per portion above, same sources. Kept apart so the rows stay readable; every food has one.
const FIB = {
  spaghetti_bolognese:7, lasagne:4, mac_cheese:3, carbonara:4, pesto_pasta:5, tomato_pasta:7, chicken_curry:3,
  tikka_masala:3, butter_chicken:2, dal:10, chili_con_carne:9, beef_stew:5, meatballs:1, meatballs_mash:4,
  shepherds_pie:5, fish_pie:3, roast_dinner:9, roast_chicken:0, chicken_breast_cooked:0, steak:0, pork_chop:0,
  salmon_fillet:0, white_fish:0, fish_fingers:1, fish_and_chips:8, sausages:0, sausages_2:0, bratwurst:0,
  hot_dog:1, sausage_and_mash:4, falukorv:0, pyttipanna:5, stir_fry:5, fried_rice:2, pad_thai:4, ramen:3,
  sushi_8:2, poke_bowl:5, burrito:9, burrito_bowl:10, tacos_3:6, quesadilla:3, nachos:7, omelette:0, quiche:1,
  soup_veg:5, soup_cream:2, pea_soup:9, salad_chicken:4, caesar_salad:3, greek_salad:4, tuna_salad:4,
  jacket_potato:13, risotto:2, paella:3, kebab_plate:3, gyros_pita:3, falafel_wrap:9, pancakes_swedish:2,
  pizza_slice:2, pizza_whole:12, kebab_pizza:10, burger:2, cheeseburger:2, double_burger:2, big_burger:3,
  chicken_burger:3, veggie_burger:6, nuggets_6:1, nuggets_9:1, fried_chicken:1, wings_6:0, sub_6:4,
  wrap_chicken:3, club_sandwich:3, toastie:2, sandwich:3, baguette:3, sausage_roll:1, pasty:2,
  bagel_cream_cheese:2, porridge:5, overnight_oats:7, cereal_milk:3, granola_yogurt:5, muesli:6, eggs_boiled_2:0,
  eggs_scrambled:2, eggs_fried:0, full_breakfast:7, bacon_2:0, pancakes_stack:2, waffle:1, avocado_toast:6,
  smoothie_bowl:8, croissant:1, pain_au_chocolat:2, bread_slice:1, toast_butter:1, crispbread:2, open_sandwich:2,
  bagel:2, pita:1, tortilla:2, naan:2, rice_cooked:1, pasta_cooked:3, couscous:2, quinoa:5, potatoes_boiled:4,
  yogurt_greek:0, yogurt_fruit:0, skyr:0, cottage_cheese:0, cheese_slice:0, cheese_chunk:0, milk_glass:0,
  oat_milk:2, egg:0, apple:4, banana:3, orange:3, pear:6, grapes:1, berries:4, melon:1, mango:5, dried_fruit:2,
  avocado:7, carrot_sticks:3, raw_veg:3, crisps_small:1, crisps_share:6, popcorn:8, nuts:3, peanut_butter:1,
  chocolate_bar:1, chocolate_squares:1, sweets:0, lordagsgodis:0, biscuit:0, digestive_3:1, cake_slice:1,
  cinnamon_bun:2, muffin:1, donut:1, brownie:1, ice_cream:0, ice_lolly:0, protein_bar:5, cereal_bar:1,
  rice_cakes:1, hummus_pitta:5, dip_chips:3, latte:0, cappuccino:0, coffee_milk:0, black_coffee:0, frappe:0,
  hot_chocolate:2, soda:0, soda_zero:0, juice:1, smoothie:2, energy_drink:0, protein_shake:1, beer:0,
  beer_light:0, wine_glass:0, cider:0, spirit_mixer:0, cocktail:0, kiwi:2, clementine:1, plum:1, peach:2,
  apricots:2, cherries:2, strawberries:3, blueberries:4, raspberries:10, lingonberries:4, watermelon:1,
  pineapple:2, grapefruit:2, pomegranate:4, figs:4, dates:5, raisins:1, prunes:3, papaya:3, passion_fruit:2,
  lychees:1, fruit_salad:4, apple_sauce:1, broccoli:3, cauliflower:2, spinach:2, salad_leaves:1, cucumber:1,
  tomato:1, cherry_tomatoes:1, bell_pepper:2, carrot:2, onion:2, mushrooms:1, green_beans:3, asparagus:2,
  courgette:1, aubergine:3, kale:2, cabbage:3, beetroot:3, sweetcorn:2, edamame:5, sweet_potato:4,
  brussels_sprouts:4, gherkins:1, olives:1, mixed_salad:4, kefir:0, filmjolk:0, filmjolk_light:0, buttermilk:0,
  yogurt_natural:0, yogurt_low:0, quark:0, protein_pudding:0, milk_skim:0, milk_whole:0, soy_milk:1,
  almond_milk:1, cream_cheese:0, feta:0, mozzarella:0, halloumi:0, parmesan:0, cream:0, sour_cream:0, butter:0,
  egg_whites:0, chicken_thigh:0, mince_beef:0, mince_lean:0, turkey_slices:0, ham_slices:0, salami:0, pate:0,
  tuna_tin:0, smoked_salmon:0, mackerel_tin:1, herring:0, prawns:0, sardines:0, lamb_chop:0, pulled_pork:0,
  tofu:1, quorn:6, lentils:12, chickpeas:8, beans_kidney:8, oats_dry:4, rye_bread:3, wholegrain_bread:3,
  sourdough:1, brown_rice:3, wholewheat_pasta:9, bulgur:7, egg_noodles:2, gnocchi:3, potato_baked:4, crackers:1,
  corn_cakes:1, almonds:4, walnuts:2, cashews:1, peanuts:3, seeds:1, chia:4, nut_butter:2, olive_oil:0, honey:0,
  jam:0, choc_spread:1, sugar:0, dressing:0, pesto:0, dark_chocolate:3, popcorn_home:4, tortilla_chips:2,
  pretzels:1, energy_balls:3, liquorice:0, rice_pudding:0, fruit_bar:2, flat_white:0, mocha:2, chai_latte:0,
  iced_coffee_can:0, tea_milk:0, apple_juice:0, coconut_water:0, kombucha:0, sports_drink:0, flavoured_water:0,
  water:0, milkshake:0, protein_shake_milk:1, beer_alcohol_free:0, sparkling_wine:0, toast_pb:3, toast_jam:1,
  yogurt_muesli_berries:6, chia_pudding:10, smoothie_home:5, salmon_potatoes:6, chicken_rice_veg:5,
  friday_tacos:6, tofu_stir_fry:5, veggie_chilli:15, pho:2, fajitas:5, moussaka:5, pierogi:3, gyoza:2,
  lentil_soup:10, tomato_soup:3, chicken_soup:2, buddha_bowl:12, side_salad:2, side_salad_dressing:2, coleslaw:2,
  veg_steamed:4, veg_roasted:4, peas:4, corn:2, beans_baked:7, fries_small:3, fries_medium:4, fries_large:6,
  sweet_potato_fries:5, wedges:4, mash:3, boiled_potatoes:3, roast_potatoes:4, rice:1, fried_rice_side:1,
  pasta_side:3, noodles:2, bread_roll:2, garlic_bread:1, naan_side:2, onion_rings:2, mozzarella_sticks:1,
  gravy:0, ketchup:0, mayo:0, bearnaise:0, cheese_sauce:0, dip:0, hummus:3, guacamole:4, egg_side:0,
  cheese_side:0, bacon_side:0, avocado_side:7, soup_side:2, fruit_side:3, soda_side:0, diet_soda_side:0,
  water_side:0, beer_side:0, wine_side:0, dessert_side:1, ice_cream_side:0,
  psyllium_husk:4.3, chia_seeds:4.1, flaxseed_ground:1.9, oat_bran:2.3, wheat_bran:3.4
};

// Typical weight in grams (millilitres for drinks) of the portion above, so that every food can be
// set by weight: "1 kiwi — about 70 g; I had one and a half, 105 g". Rounded from the same food
// tables and from published serving sizes; a plate or a bowl varies a lot, so these are a place to
// start from, and the app says "about". Foods whose portion is already a weight ("150 g") aren't here.
const W = {
  // Meals & dishes
  spaghetti_bolognese:450, lasagne:400, mac_cheese:350, carbonara:400, pesto_pasta:330, tomato_pasta:400, chicken_curry:300,
  tikka_masala:300, butter_chicken:300, dal:300, chili_con_carne:350, beef_stew:350, meatballs:200, meatballs_mash:450,
  shepherds_pie:400, fish_pie:400, roast_dinner:550, roast_chicken:150, pork_chop:150, fish_fingers:110, fish_and_chips:450,
  sausages:60, sausages_2:120, bratwurst:100, hot_dog:110, sausage_and_mash:450, pyttipanna:400, stir_fry:450, fried_rice:300,
  pad_thai:400, ramen:600, sushi_8:240, poke_bowl:450, burrito:400, burrito_bowl:450, tacos_3:300, quesadilla:250, nachos:350,
  omelette:180, quiche:150, soup_veg:350, soup_cream:350, pea_soup:350, salad_chicken:350, caesar_salad:300, greek_salad:300,
  tuna_salad:350, jacket_potato:450, risotto:400, paella:400, kebab_plate:550, gyros_pita:350, falafel_wrap:300,
  pancakes_swedish:240, pizza_slice:110, pizza_whole:650, kebab_pizza:800,
  salmon_potatoes:450, chicken_rice_veg:450, friday_tacos:400, tofu_stir_fry:350, veggie_chilli:350, pho:700, fajitas:300,
  moussaka:350, pierogi:240, gyoza:150, lentil_soup:350, tomato_soup:350, chicken_soup:350, buddha_bowl:400,
  // Fast food
  burger:220, cheeseburger:115, double_burger:165, big_burger:350, chicken_burger:220, veggie_burger:220, nuggets_6:100,
  nuggets_9:150, fried_chicken:200, wings_6:190, sub_6:230, wrap_chicken:250, club_sandwich:280, toastie:160, sandwich:180,
  baguette:250, sausage_roll:100, pasty:250, bagel_cream_cheese:130,
  // Breakfast
  porridge:300, overnight_oats:280, cereal_milk:240, granola_yogurt:250, muesli:250, eggs_boiled_2:100, eggs_scrambled:200,
  eggs_fried:50, full_breakfast:500, bacon_2:40, pancakes_stack:230, waffle:100, avocado_toast:130, smoothie_bowl:350,
  croissant:60, pain_au_chocolat:70, toast_pb:60, toast_jam:60, yogurt_muesli_berries:280, chia_pudding:200, smoothie_home:300,
  // Bread & grains
  bread_slice:35, toast_butter:40, crispbread:12, open_sandwich:80, bagel:95, pita:60, tortilla:60, naan:110, rice_cooked:180,
  pasta_cooked:180, couscous:160, quinoa:185, rye_bread:35, wholegrain_bread:40, sourdough:45, potato_baked:230, crackers:30,
  corn_cakes:16,
  // Dairy & eggs
  yogurt_fruit:150, cheese_slice:20, milk_glass:250, oat_milk:250, egg:50, kefir:250, filmjolk:250, filmjolk_light:250,
  buttermilk:250, milk_skim:250, milk_whole:250, soy_milk:250, almond_milk:250, cream:30, egg_whites:100, rice_pudding:150,
  // Fruit & veg
  apple:150, banana:120, orange:140, pear:170, melon:150, mango:330, avocado:100, raw_veg:200, kiwi:70, clementine:75, plum:65,
  peach:150, apricots:105, grapefruit:125, figs:100, dates:72, prunes:40, passion_fruit:20, lychees:100, fruit_salad:200,
  salad_leaves:80, tomato:120, bell_pepper:150, carrot:60, onion:110, asparagus:100, sweet_potato:130, gherkins:90, olives:40,
  mixed_salad:250,
  // Meat
  lamb_chop:100,
  // Nuts, oils & spreads
  olive_oil:14, honey:7, jam:20, choc_spread:19, sugar:4, dressing:15, pesto:15,
  // Snacks & sweets
  popcorn:120, biscuit:15, digestive_3:45, cake_slice:100, cinnamon_bun:90, muffin:115, donut:65, brownie:60, ice_cream:130,
  ice_lolly:75, protein_bar:55, cereal_bar:30, rice_cakes:18, hummus_pitta:130, dip_chips:120, energy_balls:45, fruit_bar:25,
  // Drinks (ml)
  latte:350, cappuccino:300, coffee_milk:250, black_coffee:250, frappe:470, hot_chocolate:250, soda:330, soda_zero:330,
  juice:250, smoothie:250, energy_drink:250, protein_shake:330, beer:500, beer_light:330, wine_glass:150, cider:500,
  spirit_mixer:200, cocktail:200, flat_white:180, mocha:350, chai_latte:350, iced_coffee_can:250, tea_milk:250,
  apple_juice:250, coconut_water:250, kombucha:330, sports_drink:500, flavoured_water:500, water:250, milkshake:400,
  protein_shake_milk:330, beer_alcohol_free:330, sparkling_wine:125,
  // Sides
  side_salad:100, side_salad_dressing:115, coleslaw:100, veg_steamed:150, veg_roasted:150, peas:85, corn:100, beans_baked:200,
  fries_small:75, fries_medium:110, fries_large:155, sweet_potato_fries:115, wedges:150, mash:200, boiled_potatoes:200,
  roast_potatoes:200, rice:180, fried_rice_side:180, pasta_side:180, noodles:200, bread_roll:55, garlic_bread:60, naan_side:110,
  onion_rings:90, mozzarella_sticks:110, gravy:60, ketchup:30, mayo:14, bearnaise:40, cheese_sauce:60, dip:40, hummus:50,
  guacamole:75, egg_side:50, cheese_side:30, bacon_side:40, avocado_side:100, soup_side:200, fruit_side:150, soda_side:330,
  diet_soda_side:330, water_side:250, beer_side:500, wine_side:150, dessert_side:110, ice_cream_side:65,
};
// Measured in millilitres rather than grams (1 ml of a drink weighs about 1 g).
const POURED = new Set(['soda_side', 'diet_soda_side', 'water_side', 'beer_side', 'wine_side', 'smoothie_home']);

export const FOOD_DB = R.map(([id, name, portion, kcal, p, c, f, cat]) => ({ id, name, portion, kcal, p, c, f, fib: FIB[id] ?? 0, cat }));
export const SIDES = S.map(([id, name, kcal, p, c, f]) => ({ id, name, portion: 'side', kcal, p, c, f, fib: FIB[id] ?? 0, cat: 'side', side: true }));
export const FIBRE_IDS = Object.keys(FIB);
const SHOWN = new Set(['side_salad', 'side_salad_dressing', 'veg_steamed', 'veg_roasted', 'peas', 'corn', 'beans_baked', 'boiled_potatoes', 'mash', 'rice', 'pasta_side', 'noodles', 'bread_roll', 'hummus', 'avocado_side', 'egg_side', 'soup_side', 'fruit_side', 'water_side']);
/** The side chips shown without searching. */
export const SHOWN_SIDES = SIDES.filter((x) => SHOWN.has(x.id));

/** Lower case without accents ("Crème fraîche" → "creme fraiche"). */
const plain = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const r1 = (x) => Math.round(x * 10) / 10;

// Every food gets a weight, so any amount can be set: the weight its portion states ("150 g"), or a
// typical one (W, marked `approx`). Drinks are measured in millilitres (`ml`).
for (const x of [...FOOD_DB, ...SIDES]) {
  const m = /^(\d+) g$/.exec(x.portion);
  const g = m ? Number(m[1]) : W[x.id];
  if (!g) continue;
  x.g = g;
  if (!m) x.approx = true;
  if (x.cat === 'drink' || /\bml$/.test(x.portion) || POURED.has(x.id)) x.ml = true;
  x.units = [[x.portion, g], ['100 g', 100]];
  x.per100 = { kcal: (x.kcal * 100) / g, p: (x.p * 100) / g, c: (x.c * 100) / g, f: (x.f * 100) / g, fib: (x.fib * 100) / g };
}
export const WEIGHT_IDS = Object.keys(W);

// USDA foods: everything per 100 g, with the household portions USDA weighed (1 fruit, 1 cup, 1 slice…).
const USDA_CAT = { '0100': 'dairy', '0400': 'extras', '0500': 'protein', '0600': 'meal', '0700': 'protein', '0800': 'breakfast', '0900': 'fruit', '1000': 'protein', '1100': 'fruit', '1200': 'extras', '1300': 'protein', '1400': 'drink', '1500': 'protein', '1600': 'protein', '1700': 'protein', '1800': 'bread', '1900': 'snack', '2000': 'bread', '2100': 'fast', '2200': 'meal', '2500': 'snack', '3600': 'fast' };
const slug = (t) => plain(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
export const USDA_FOODS = USDA.map(([name, kcal, p, c, f, fib, grp, units]) => {
  const all = [...units.filter(([, g]) => g > 0), ['100 g', 100]];
  const g = all[0][1];
  const k = g / 100;
  return { id: `u:${slug(name)}`, name, portion: all[0][0], g, units: all, per100: { kcal, p, c, f, fib }, kcal: Math.round(kcal * k), p: r1(p * k), c: r1(c * k), f: r1(f * k), fib: r1(fib * k), cat: USDA_CAT[grp] || 'meal', src: 'usda' };
});

// Your own foods (state.foods.own), registered whenever the state is loaded or changes.
let OWN = [];
let OWN_BY_ID = new Map();
export function setOwnFoods(list = []) {
  OWN = (Array.isArray(list) ? list : []).map((x) => {
    const g = Number(x.g) > 0 ? Number(x.g) : 0;
    const base = { ...x, cat: 'own', src: 'own' };
    if (!g) return base;
    const k = 100 / g;
    return { ...base, g, units: [[x.portion || `${g} g`, g], ['100 g', 100]], per100: { kcal: x.kcal * k, p: x.p * k, c: (x.c || 0) * k, f: (x.f || 0) * k, fib: (x.fib || 0) * k } };
  });
  OWN_BY_ID = new Map(OWN.map((x) => [x.id, x]));
}
export const ownFoods = () => OWN;
export const newFoodId = (prefix = 'food') => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const BY_ID = new Map([...FOOD_DB, ...SIDES, ...USDA_FOODS].map((x) => [x.id, x]));
export const foodById = (id) => OWN_BY_ID.get(id) || BY_ID.get(id);
/** The food behind a picked item: a stored food, or one built on the spot (a burrito you built). */
export const foodOf = (it) => it?.food || foodById(it?.id);
export const FOOD_COUNT = FOOD_DB.length + SIDES.length + USDA_FOODS.length;

/** "kiwis" finds "Kiwi", "berries" finds "Berry…" (a simple plural trim, kept loose). */
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) : w.length > 3 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
// British and Swedish-English words for what the US tables call something else.
const ALIAS = { yoghurt: 'yogurt', aubergine: 'eggplant', courgette: 'zucchini', prawn: 'shrimp', coriander: 'cilantro', porridge: 'oat', mince: 'ground', minced: 'ground', rocket: 'arugula', beetroot: 'beet', crisp: 'chip', sweetcorn: 'corn', chip: 'fries', biscuit: 'cookie', jam: 'jelly', scone: 'biscuit', swede: 'rutabaga', mangetout: 'snow pea', 'spring onion': 'scallion', candy: 'sweet', soda: 'soft drink', fizzy: 'carbonated', kiwifruit: 'kiwi', fiberhusk: 'psyllium', fibrehusk: 'psyllium', husk: 'psyllium', metamucil: 'psyllium', ispaghula: 'psyllium', fiber: 'fibre', linseed: 'flaxseed', flax: 'flaxseed' };
const INDEX = [...FOOD_DB, ...SIDES, ...USDA_FOODS].map((x) => ({ x, name: plain(x.name), tier: x.src === 'usda' ? 2 : 1 }));
const has = (name, w) => name.includes(w) || (ALIAS[w] && name.includes(ALIAS[w]));
const rank = (name, w) => (name.startsWith(w) ? 0 : name.split(/\W+/).some((t) => t.startsWith(w)) ? 1 : 2);

/** Search your foods, common foods, sides and the USDA tables by words in any order; best matches first. */
export function searchFoods(q, limit = 40) {
  const words = plain(q).split(/\s+/).filter(Boolean).map(stem);
  if (!words.length) return [];
  const scored = [];
  const own = OWN.map((x) => ({ x, name: plain(x.name), tier: 0 }));
  for (const e of [...own, ...INDEX]) {
    if (!words.every((w) => has(e.name, w))) continue;
    scored.push([rank(e.name, words[0]) * 3 + e.tier, e.x]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, limit).map((s) => s[1]);
}

/**
 * How much of a food a picked item is. Items are { id, n } (n portions), { id, n, u } (n of unit u)
 * or { id, n, u: 'g' } (n grams); built foods carry their own { food }.
 */
export function gramsOf(it, x = foodOf(it)) {
  if (!x?.units) return 0;
  const n = Number(it.n) || 0;
  if (it.u === 'g') return n;
  return n * (x.units[Number(it.u) || 0]?.[1] || x.g || 0);
}
export function nutritionOf(it) {
  const x = foodOf(it);
  if (!x) return { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  if (x.per100 && (it.u === 'g' || Number(it.u) > 0)) {
    const k = gramsOf(it, x) / 100;
    return { kcal: x.per100.kcal * k, p: x.per100.p * k, c: x.per100.c * k, f: x.per100.f * k, fib: x.per100.fib * k };
  }
  const n = Number(it.n) || 1;
  return { kcal: x.kcal * n, p: x.p * n, c: (x.c || 0) * n, f: (x.f || 0) * n, fib: (x.fib || 0) * n };
}
/** "2 × 1 fruit", "150 g", "1 cup, sliced" — how much, in words. */
export function amountLabel(it) {
  const x = foodOf(it);
  if (!x) return '';
  const n = Number(it.n) || 1;
  if (it.u === 'g') return `${n} g`;
  const unit = x.units ? x.units[Number(it.u) || 0]?.[0] : x.portion;
  return n === 1 ? unit : `${n} × ${unit}`;
}

/** Total of picked items. */
export function totalOf(items = []) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0 };
  for (const it of items) {
    const v = nutritionOf(it);
    for (const k of Object.keys(t)) t[k] += v[k];
  }
  return { fib: Math.round(t.fib), kcal: Math.round(t.kcal), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f) };
}

/** "Sausages (2) + Side salad + Kiwi, green, raw (150 g)" */
export function describe(items = []) {
  return items.map((it) => {
    const x = foodOf(it);
    if (!x) return '';
    const n = Number(it.n) || 1;
    if (it.u === 'g' || Number(it.u) > 0) return `${x.name} (${amountLabel(it)})`;
    return n === 1 ? x.name : `${n}× ${x.name}`;
  }).filter(Boolean).join(' + ');
}

/**
 * Fibre in something logged before fibre was saved, read back from its label
 * ("2× Kiwi + Side salad (no dressing)"). Unknown parts count as 0.
 */
export function fibreFromLabel(label) {
  let g = 0;
  for (const part of String(label || '').split(' + ')) {
    const m = part.match(/^(\d+(?:\.\d+)?)× (.+)$/);
    const x = NAME_INDEX.get((m ? m[2] : part).trim().toLowerCase());
    if (x) g += x.fib * (m ? Number(m[1]) : 1);
  }
  return Math.round(g);
}
const NAME_INDEX = new Map([...FOOD_DB, ...SIDES].map((x) => [x.name.toLowerCase(), x]));

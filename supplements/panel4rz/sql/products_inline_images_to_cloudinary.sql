-- One-off migration: move inline base64 images in product rich text to Cloudinary.
-- The storefront now also renders inline images, so this is a size/performance cleanup.
-- Originals were exported before generating this file.
-- Generated 2026-12-10T14:38:49.840Z
--
-- APPLIED to production on 2026-12-10: 35/35 rows updated and verified
-- (0 products still contain "data:image"). Re-running is harmless/idempotent.
-- Converts 35 inline images (~1.94M chars) into 35 Cloudinary URLs (~5.5K chars),
-- stored under bybens-nutritional-facts/ and bybens-descriptions/.

BEGIN;

-- Clear Whey + Collagen 600g (nutritional_facts): 36,193 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913426/bybens-nutritional-facts/prod-1785944656009_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1785944656009';

-- Clear Whey Protein Powder - Splash (nutritional_facts): 59,749 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913427/bybens-nutritional-facts/prod-1786793661177_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786793661177';

-- 100% Whey Prime 1000g + Creatine (nutritional_facts): 63,473 -> 147 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913428/bybens-nutritional-facts/1782256521832_nutritional_facts_0.png" alt=""><br>' WHERE id = '1782256521832';

-- Essential Whey Protein Shake (nutritional_facts): 35,513 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913428/bybens-nutritional-facts/prod-1789186046440_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1789186046440';

-- Impact Hydrate | Electrolyte Powder (nutritional_facts): 45,045 -> 143 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913429/bybens-nutritional-facts/1782257034490_nutritional_facts_0.png" alt="">' WHERE id = '1782257034490';

-- Pancake 500 g (nutritional_facts): 22,969 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913429/bybens-nutritional-facts/prod-1791199049564_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1791199049564';

-- Peanut Butter 250g (nutritional_facts): 21,385 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913431/bybens-nutritional-facts/prod-1791197709539_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1791197709539';

-- Whey Protein Fusion (nutritional_facts): 61,833 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913431/bybens-nutritional-facts/prod-1792473697761_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1792473697761';

-- Hydrolyzed Whey Protein (nutritional_facts): 37,913 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913432/bybens-nutritional-facts/prod-1786193995375_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786193995375';

-- Origin Pre-Workout (nutritional_facts): 20,865 -> 143 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913433/bybens-nutritional-facts/1775748782805_nutritional_facts_0.png" alt="">' WHERE id = '1775748782805';

-- Prebiotic Inulin Fibre Powder (nutritional_facts): 56,589 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913433/bybens-nutritional-facts/prod-1786193822931_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786193822931';

-- Digestive Probiotic 10 Billion (nutritional_facts): 82,505 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913434/bybens-nutritional-facts/prod-1787912739707_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1787912739707';

-- Creatine Creapure® (nutritional_facts): 6,089 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913434/bybens-nutritional-facts/prod-1786473163797_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786473163797';

-- Supreme Whey Protein (nutritional_facts): 32,169 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913435/bybens-nutritional-facts/prod-1791576257060_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1791576257060';

-- X-Boost - Ultimate Gaming Pre-Workout (nutritional_facts): 59,553 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913436/bybens-nutritional-facts/prod-1796912433872_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1796912433872';

-- Multi Probiotic 10 Billion (nutritional_facts): 76,605 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913436/bybens-nutritional-facts/prod-1787913097597_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1787913097597';

-- Essential Whey Protein (nutritional_facts): 37,525 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913437/bybens-nutritional-facts/prod-1789186257973_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1789186257973';

-- Biotin Tablets (nutritional_facts): 11,977 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913437/bybens-nutritional-facts/prod-1788941583134_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1788941583134';

-- 100% Hydro Beef Protein (description): 287,607 -> 531 chars
UPDATE products SET description = '<div>Get complete animal protein. 100% Hydro Beef Protein swaps milk-derived whey for hydrolyzed beef isolate, so you can rotate your protein source without giving up what whey does well. It’s made from <strong>hydrolyzed beef protein isolate</strong>, broken down into <strong>smaller peptides</strong> during processing for a <strong>smooth, easy-to-mix shake</strong>.</div><div><img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913438/bybens-descriptions/prod-1786792741495_description_0.png" alt=""><br></div>' WHERE id = 'prod_1786792741495';

-- 100% Hydro Beef Protein (nutritional_facts): 27,753 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913438/bybens-nutritional-facts/prod-1786792741495_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786792741495';

-- Zero Diet Whey 750g (nutritional_facts): 80,801 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913439/bybens-nutritional-facts/prod-1787913570686_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1787913570686';

-- Beef Hydro Isolate ULTIMATE SERIES 907g (nutritional_facts): 74,181 -> 152 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913440/bybens-nutritional-facts/prod-1787912112297_nutritional_facts_0.png" alt=""><br>' WHERE id = 'prod_1787912112297';

-- Protein Pancake Mix (nutritional_facts): 52,041 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913440/bybens-nutritional-facts/prod-1787253773227_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1787253773227';

-- Yogo Whey + Creatine - High-Protein Shake (nutritional_facts): 47,997 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913441/bybens-nutritional-facts/prod-1785945770914_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1785945770914';

-- Zinc & Magnesium (nutritional_facts): 191,665 -> 143 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913442/bybens-nutritional-facts/1775493721296_nutritional_facts_0.png" alt="">' WHERE id = '1775493721296';

-- Peanut Whey Protein (nutritional_facts): 40,453 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913442/bybens-nutritional-facts/prod-1786118024144_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786118024144';

-- Creatine GlycoFusion (nutritional_facts): 9,197 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913443/bybens-nutritional-facts/prod-1795777459515_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1795777459515';

-- Origin Pump Pre-Workout | Stim & Caffeine-Free (nutritional_facts): 18,865 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913443/bybens-nutritional-facts/prod-1789186447642_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1789186447642';

-- Whey Hydro Isolate Black Series (nutritional_facts): 62,177 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913443/bybens-nutritional-facts/prod-1792402950048_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1792402950048';

-- 100% Egg White Albumin 900g (nutritional_facts): 27,369 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913444/bybens-nutritional-facts/prod-1785770668690_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1785770668690';

-- Zero Break Duo Milk Chocolate - 6 bars (nutritional_facts): 34,001 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913445/bybens-nutritional-facts/prod-1788808557787_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1788808557787';

-- Clear Whey Protein Powder (nutritional_facts): 51,105 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913445/bybens-nutritional-facts/prod-1786793419875_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1786793419875';

-- THE Electrofuel - HYROX | Carbohydrate & Electrolyte Powder (nutritional_facts): 40,341 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913445/bybens-nutritional-facts/prod-1791217050985_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1791217050985';

-- Multi Probiotic 25 Billion (nutritional_facts): 87,357 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913447/bybens-nutritional-facts/prod-1787913232389_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1787913232389';

-- Origin Shred Pre-Workout (nutritional_facts): 43,585 -> 148 chars
UPDATE products SET nutritional_facts = '<img src="https://res.cloudinary.com/dbxna1ipc/image/upload/v1796913447/bybens-nutritional-facts/prod-1791217628103_nutritional_facts_0.png" alt="">' WHERE id = 'prod_1791217628103';

COMMIT;

-- After running, expect 0:
-- SELECT count(*) FROM products WHERE description LIKE '%data:image%' OR nutritional_facts LIKE '%data:image%' OR benefits LIKE '%data:image%';
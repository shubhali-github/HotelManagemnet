// "Load sample menu" button on the dashboard: adds ingredients, dishes and tables
// so you can try the app straight away. Edit or delete them later.
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase.js';
import { hotelPath } from '../tenant.js';

const hcol = (name) => collection(db, ...hotelPath(name));

// [name, Hindi, Marathi]
const INGREDIENTS = [
  ['Paneer', 'पनीर', 'पनीर'],
  ['Mushroom', 'मशरूम', 'मशरूम'],
  ['Chicken', 'चिकन', 'चिकन'],
  ['Mutton', 'मटन', 'मटण'],
  ['Fish', 'मछली', 'मासे'],
  ['Basmati Rice', 'बासमती चावल', 'बासमती तांदूळ'],
  ['Cream', 'क्रीम', 'क्रीम'],
  ['Baby Corn', 'बेबी कॉर्न', 'बेबी कॉर्न'],
];

// Sample photos: Wikimedia Commons (free licences, CC BY-SA etc.). Replace with the hotel's own photos any time.
const W = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/';
const U = 'https://upload.wikimedia.org/wikipedia/commons/';
const DISHES = [
  // name, Hindi, Marathi, category, price, veg, ingredients, photo
  ['Paneer Tikka', 'पनीर टिक्का', 'पनीर टिक्का', 'Starters', 260, true, ['Paneer'], W + 'f/f2/Paneer_tikka.jpg/960px-Paneer_tikka.jpg'],
  ['Mushroom Chilli', 'मशरूम चिली', 'मशरूम चिली', 'Starters', 230, true, ['Mushroom'], W + 'd/db/Mushroom_Manchurian_dry.jpg/960px-Mushroom_Manchurian_dry.jpg'],
  ['Chicken Tikka', 'चिकन टिक्का', 'चिकन टिक्का', 'Starters', 300, false, ['Chicken'], U + 'b/bd/Tandoorimumbai.jpg'],
  ['Crispy Baby Corn', 'क्रिस्पी बेबी कॉर्न', 'क्रिस्पी बेबी कॉर्न', 'Starters', 210, true, ['Baby Corn'], W + '4/46/Babycorn-Manchurian.jpg/960px-Babycorn-Manchurian.jpg'],
  ['Veg Manchow Soup', 'वेज मनचाउ सूप', 'व्हेज मनचाऊ सूप', 'Soups', 130, true, [], W + 'b/b0/Chicken_Manchow_Soup.jpg/960px-Chicken_Manchow_Soup.jpg'],
  ['Tomato Soup', 'टमाटर सूप', 'टोमॅटो सूप', 'Soups', 120, true, ['Cream'], W + '8/8c/Tomato_soup%2C_plant-based_%2844040252791%29.jpg/960px-Tomato_soup%2C_plant-based_%2844040252791%29.jpg'],
  ['Paneer Butter Masala', 'पनीर बटर मसाला', 'पनीर बटर मसाला', 'Main Course', 280, true, ['Paneer', 'Cream'], U + '5/5c/Paneer_Makhani_Veggie.jpeg'],
  ['Kadai Paneer', 'कड़ाही पनीर', 'कढई पनीर', 'Main Course', 270, true, ['Paneer'], U + '7/7d/Kadai_Paneer-Delhi-12.jpg'],
  ['Mushroom Masala', 'मशरूम मसाला', 'मशरूम मसाला', 'Main Course', 250, true, ['Mushroom'], W + 'd/d1/Mushroom_Masala_by_Dr._Raju_Kasambe_IMG_20190701_%289%29.jpg/960px-Mushroom_Masala_by_Dr._Raju_Kasambe_IMG_20190701_%289%29.jpg'],
  ['Dal Tadka', 'दाल तड़का', 'डाळ तडका', 'Main Course', 180, true, [], W + 'f/f0/Dal_Tadka-Delhi.jpg/960px-Dal_Tadka-Delhi.jpg'],
  ['Saoji Chicken', 'सावजी चिकन', 'सावजी चिकन', 'Main Course', 320, false, ['Chicken'], W + 'a/a2/Chicken_Curry_4.jpg/960px-Chicken_Curry_4.jpg'],
  ['Mutton Rogan Josh', 'मटन रोगन जोश', 'मटण रोगन जोश', 'Main Course', 420, false, ['Mutton'], W + '6/67/Rogan_Josh_Kashmiri.jpg/960px-Rogan_Josh_Kashmiri.jpg'],
  ['Fish Curry', 'फिश करी', 'माशांची करी', 'Main Course', 360, false, ['Fish'], W + 'f/fc/Meen_curry_2_%28cropped%29.JPG/960px-Meen_curry_2_%28cropped%29.JPG'],
  ['Butter Naan', 'बटर नान', 'बटर नान', 'Breads', 50, true, [], W + '4/4e/Annapurna_Naan.jpg/960px-Annapurna_Naan.jpg'],
  ['Tandoori Roti', 'तंदूरी रोटी', 'तंदूरी रोटी', 'Breads', 25, true, [], W + 'e/e0/Tandoori-rotis.jpg/960px-Tandoori-rotis.jpg'],
  ['Veg Biryani', 'वेज बिरयानी', 'व्हेज बिर्याणी', 'Rice', 220, true, ['Basmati Rice'], W + '5/5a/%22Hyderabadi_Dum_Biryani%22.jpg/960px-%22Hyderabadi_Dum_Biryani%22.jpg'],
  ['Chicken Biryani', 'चिकन बिरयानी', 'चिकन बिर्याणी', 'Rice', 290, false, ['Basmati Rice', 'Chicken'], W + '7/7c/Hyderabadi_Chicken_Biryani.jpg/960px-Hyderabadi_Chicken_Biryani.jpg'],
  ['Jeera Rice', 'जीरा राइस', 'जिरा राईस', 'Rice', 150, true, ['Basmati Rice'], W + '5/5e/Jeera-rice.JPG/960px-Jeera-rice.JPG'],
  ['Hakka Noodles', 'हक्का नूडल्स', 'हक्का नूडल्स', 'Chinese', 180, true, [], W + 'a/a0/Tasty_hakka_noodles_image.jpg/960px-Tasty_hakka_noodles_image.jpg'],
  ['Gulab Jamun', 'गुलाब जामुन', 'गुलाबजाम', 'Desserts', 80, true, [], U + 'c/c1/Gulab-jamun-wallpaper-1.jpg'],
  ['Sweet Lassi', 'मीठी लस्सी', 'गोड लस्सी', 'Beverages', 70, true, [], W + 'f/f1/Salt_lassi.jpg/960px-Salt_lassi.jpg'],
  ['Masala Chaas', 'मसाला छाछ', 'मसाला ताक', 'Beverages', 50, true, [], U + 'c/c8/Triangle_chaas.jpg'],
  // packaged: straight to the bill, not to the kitchen
  ['Mineral Water 1L', 'पानी की बोतल 1L', 'पाण्याची बाटली 1L', 'Beverages', 20, true, [], '', true],
  ['Cold Drink 250ml', 'कोल्ड ड्रिंक 250ml', 'कोल्ड ड्रिंक 250ml', 'Beverages', 40, true, [], '', true],
  ['Roasted Papad', 'रोस्टेड पापड़', 'भाजलेला पापड', 'Starters', 30, true, [], '', true],
];

// Rooms with a rows x columns layout. In `layout`, '' = blank cell (no table there).
const ROOMS = [
  { name: 'AC Hall', rowLabels: ['Window side', 'Centre', 'Near counter'], layout: [['T1', 'T2', 'T3'], ['T4', '', 'T5'], ['T6', 'T7', '']] },
  { name: 'Family', rowLabels: ['Cabins'], layout: [['F1', 'F2', 'F3']] },
  { name: 'Garden', rowLabels: ['', ''], layout: [['G1', '', 'G2'], ['', 'G3', '']] },
  { name: 'Parcel', rowLabels: [''], layout: [['P1', 'P2']] },
];
const SEATS = { F: 6, P: 1 };

export async function loadSampleData() {
  const batch = writeBatch(db);
  const ingIds = {};
  for (const [name, nameHi, nameMr] of INGREDIENTS) {
    const ref = doc(hcol('ingredients'));
    ingIds[name] = ref.id;
    batch.set(ref, { name, nameHi, nameMr, available: true, createdAt: serverTimestamp() });
  }
  for (const [name, nameHi, nameMr, category, price, veg, ings, image, direct = false] of DISHES) {
    batch.set(doc(hcol('dishes')), {
      name,
      nameHi,
      nameMr,
      category,
      price,
      veg,
      description: '',
      image,
      direct,
      ingredientIds: ings.map((i) => ingIds[i]),
      available: true,
      orderCount: 0,
      prepMin: 15,
      createdAt: serverTimestamp(),
    });
  }
  ROOMS.forEach((r, ri) => {
    const roomRef = doc(hcol('rooms'));
    batch.set(roomRef, { name: r.name, rows: r.layout.length, cols: r.layout[0].length, rowLabels: r.rowLabels, sort: ri + 1, createdAt: serverTimestamp() });
    r.layout.forEach((cells, row) =>
      cells.forEach((name, col) => {
        if (!name) return;
        batch.set(doc(hcol('tables')), {
          name,
          seats: SEATS[name[0]] || 4,
          roomId: roomRef.id,
          area: r.name,
          row,
          col,
          status: 'free',
          createdAt: serverTimestamp(),
        });
      })
    );
  });
  await batch.commit();
}

/**
 * Menu page "Add sample dishes": adds the sample dishes with photos to the CURRENT branch.
 * Skips dishes whose name already exists; gives a photo to an existing dish that has none. Tables are not touched.
 * Returns { added, photos }.
 */
export async function loadSampleDishes(existingDishes = [], existingIngredients = []) {
  const batch = writeBatch(db);
  const key = (s) => String(s || '').trim().toLowerCase();
  const ingIds = Object.fromEntries(existingIngredients.map((i) => [key(i.name), i.id]));
  for (const [name, nameHi, nameMr] of INGREDIENTS) {
    if (ingIds[key(name)]) continue;
    const ref = doc(hcol('ingredients'));
    ingIds[key(name)] = ref.id;
    batch.set(ref, { name, nameHi, nameMr, available: true, createdAt: serverTimestamp() });
  }
  const byName = Object.fromEntries(existingDishes.map((d) => [key(d.name), d]));
  let added = 0;
  let photos = 0;
  for (const [name, nameHi, nameMr, category, price, veg, ings, image, direct = false] of DISHES) {
    const old = byName[key(name)];
    if (old) {
      if (!old.image && image) {
        batch.update(doc(hcol('dishes'), old.id), { image, nameHi: old.nameHi || nameHi, nameMr: old.nameMr || nameMr, updatedAt: serverTimestamp() });
        photos++;
      }
      continue;
    }
    batch.set(doc(hcol('dishes')), {
      name, nameHi, nameMr, category, price, veg,
      description: '',
      image,
      direct,
      ingredientIds: ings.map((i) => ingIds[key(i)]).filter(Boolean),
      available: true,
      orderCount: 0,
      prepMin: 15,
      createdAt: serverTimestamp(),
    });
    added++;
  }
  await batch.commit();
  return { added, photos };
}

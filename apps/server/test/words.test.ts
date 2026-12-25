import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDINGS, HOSTELS, TRAVEL } from '@iter/shared';
import { isAbusive, wordFilter } from '../src/words.ts';

const NAMES = `Aarav Aditya Akash Amrita Ananya Anil Anjali Ankita Arjun Asha Ashis Assamita Bandana Bhagyashree Bhabani Bhangarh Bibhu Bikash Biswajit Chandan Chandu Chinmay
  Choudhury Chowdhury Chutki Debasis Deepak Dhananjay Dibya Diksha Dikshit Dixit Gandharba Gandhi Ganda Gopal Gyana Harapriya Haramohan Haris Hrushikesh Ishita Jagannath Jhunu
  Kamini Kaminee Karan Khandelwal Kunal Lalit Lipsa Lodha Lundup Madan Madhab Madhusmita Magan Mahapatra Manas Manisha Mohanty Mishra Mukund Mukherjee Nandini Negi Nigam Nishit Nityananda
  Pallishree Panda Parashar Patnaik Pinky Pooja Pradeep Prasant Prusty Rabindra Rajat Randeep Randhir Randhawa Ranjan Rashmi Ritu Routray Sahoo Sakshi Saswat Shaktiman Shital Shitanshu
  Shitikantha Sitakanta Smruti Sudipta Sushant Swagatika Swain Tanmay Titli Tushar Umashankar Vaibhav Yashaswini Chutia Bal Banda Rapeti Laudhar Lodhi Mangaraj Masturam Sexena Saxena
  गांधी रणधीर चंदन कामिनी लंदन ଗାନ୍ଧୀ ଜଗନ୍ନାଥ ରଣଧୀର ବିଆସ`.split(/\s+/);
const FINE = [
  'Block G and H are open', 'R and I went to the lab', 'who re you with', 'the pen is mine', 'room 455 at 5 45', 'BH-10 vs LH-1, 7 45 pm', 'A. S. S. Rao sir', 'class assignment pass',
  'chod do yaar', 'chhod do', 'chuda dahi khaiba', 'chuttiyan kab hai', 'chutney', 'kutta so raha hai', 'chakka maara!', 'pakki baat', 'SPIC MACAY concert', 'retardation is 5 m/s2', 'Relic Rush at 4:20!',
  'गांधी जयंती की छुट्टी', 'चुटकी', 'ଆମେ ମାଗି ଆଣିଲୁ', 'cocktail', 'grapes', 'Rapid test', 'Scunthorpe', 'saala match hai', '@OYO garden 6!!', 'goal!!! 5-0',
];

test('ordinary names, hostels, places and chat are not blocked', () => {
  for (const n of [...NAMES, ...HOSTELS, ...TRAVEL.map((z) => z.label), ...BUILDINGS.map((b) => b.label), 'Campus Bot']) assert.ok(!isAbusive(n, true), `name: ${n}`);
  for (const t of [...FINE, ...NAMES.filter((n) => n !== 'Chutia'), ...HOSTELS.map((h) => `${h} rocks`)]) assert.ok(!isAbusive(t), `chat: ${t}`);
});

test('abuse is blocked in English, Hindi and Odia, in either script', () => {
  for (const t of ['fuck you', 'Bitches', 'you are a chutiya', 'chutiyapa', 'saale madarchod', 'BHENCHOD', 'gandu hai tu', 'randi', 'teri maa ki chut', 'mu gehibi', 'tu maghia', 'randipua',
    'मादरचोद', 'तू चूतिया है', 'भोसड़ीके', 'गांडू', 'ମାଗିଆ', 'ରାଣ୍ଡିପୁଅ', 'ଗେହିବି']) assert.ok(isAbusive(t), t);
  assert.ok(isAbusive('gandu', true) && isAbusive('F.u.c.k', true), 'names too');
  assert.ok(isAbusive('oye chutia') && !isAbusive('Chutia', true), 'a surname may be a name but not an insult');
});

test('spacing, repeats, digits, symbols and lookalike letters do not get round it', () => {
  for (const t of ['f u c k', 'f.u.c.k', 'fuuuuck', 'FuCk1', 'gandu69', 'g4ndu', 'ch0du', 'b1tch', 's1ut', '$lut', 'b!tch', 'a$$hole', 'chu tiya', 'madar-chod', 'm a d a r c h o d', 'bhen  chod',
    'mad4rch0d', 'g a n d u', 'fúck', 'fu\u200bck', 'fuсk', 'ｆｕｃｋ', 'chutiyaaaa', 'r@ndi']) assert.ok(isAbusive(t), t);
});

test('the word file format: alone, start, anywhere, not in names', () => {
  const bad = wordFilter('# note\nfoo\nbar*\n*baz*\n~qux\n');
  assert.deepEqual(['foo', 'food', 'barn', 'rebar', 'xbazx', 'qux', 'note'].map((t) => bad(t)), [true, false, true, false, true, true, false]);
  assert.ok(!bad('qux', true));
  assert.ok(!wordFilter('')('anything'), 'an empty file blocks nothing');
});

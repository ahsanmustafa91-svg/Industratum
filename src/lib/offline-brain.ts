// Kisan Dost — a free, fully offline agronomy brain.
// Matches a farmer's question against built-in knowledge and answers like a
// friendly village agriculture officer, in Urdu/Sindhi script or English.
// No network, no AI credits — works in the field with zero connectivity.

type Topic = {
  id: string;
  keys: string[];
  ur: string;
  en: string;
};

const TOPICS: Topic[] = [
  {
    id: "wheat",
    keys: ["گندم", "ڪڻڪ", "کنک", "wheat", "kanak", "gandum"],
    ur: "گندم کے لیے یاد رکھیں۔ پہلا پانی بوائی کے 20 سے 25 دن بعد لگائیں، یہ سب سے اہم پانی ہے۔ یوریا دو حصوں میں ڈالیں، آدھی پہلے پانی پر اور آدھی دوسرے پانی پر۔ پتوں پر زنگ یا بھورے داغ نظر آئیں تو فوراً ماہر کو پتہ دکھا کر سپرے کریں۔ کٹائی اس وقت کریں جب دانہ دانتوں تلے سخت لگے۔",
    en: "For wheat: give the first irrigation 20 to 25 days after sowing — it matters most. Split urea into two doses, half at first watering and half at the second. If leaves show rust or brown spots, show a leaf to an expert and spray. Harvest when the grain feels hard between your teeth.",
  },
  {
    id: "urea",
    keys: ["یوریا", "خاد", "کھاد", "ڊي اي پي", "dap", "urea", "fertilizer", "fertiliser", "يوريا", "nitrogen"],
    ur: "کھاد کا اصول: یوریا کبھی خشک زمین پر نہ ڈالیں، ہمیشہ پانی لگاتے وقت یا بارش سے پہلے ڈالیں۔ ڈی اے پی بوائی کے وقت زمین میں ملا کر ڈالیں، بعد میں ڈالنے سے فائدہ کم ہوتا ہے۔ ایک ایکڑ کے لیے پوری فصل میں تقریباً ڈیڑھ سے دو بوری یوریا کافی ہے، ایک ساتھ نہ ڈالیں۔ زیادہ یوریا سے پودا کمزور ہوتا ہے اور کیڑا بڑھتا ہے۔",
    en: "Fertilizer rule: never spread urea on dry soil — apply with irrigation or just before rain. DAP should go in at sowing, mixed into the soil. About 1.5 to 2 bags of urea per acre for the whole season is enough, split into doses. Excess urea weakens the plant and attracts pests.",
  },
  {
    id: "cotton",
    keys: ["کپاس", "cotton", "ڪپاه", "پھٹی", "سنڈی گلابی"],
    ur: "کپاس میں گلابی سنڈی سب سے بڑا خطرہ ہے۔ گری ہوئی مونڈیاں اور پھول جمع کر کے جلا دیں۔ ہفتے میں دو بار کھیت کے مختلف حصے دیکھیں۔ پھول یا ٹینڈا گرنے لگے تو ماہر سے دوا پوچھ کر شام کے وقت سپرے کریں۔ پانی اعتدال سے دیں، زیادہ پانی سے پودا بڑھتا ہے مگر ٹینڈا کم بنتا ہے۔",
    en: "In cotton, pink bollworm is the biggest threat. Collect and burn fallen bolls and flowers. Scout different spots twice a week. If flowers or bolls start dropping, get an expert recommendation and spray in the evening. Water moderately — too much water grows leaves, not bolls.",
  },
  {
    id: "rice",
    keys: ["چاول", "rice", "paddy", "مونجی", "دھان", "ڪمند نه", "سٺو چانور", "چانور"],
    ur: "چاول میں پانی کھڑا رکھیں مگر پودے ڈوبیں نہیں، دو سے تین انچ کافی ہے۔ نرسری 25 سے 30 دن کی ہو تو منتقل کریں۔ دانہ پکنے کے وقت پانی آہستہ آہستہ کم کریں۔ پتوں میں سوراخ یا سفید بالیاں نظر آئیں تو تنے کی سنڈی ہے، فوراً مشورہ لیں۔",
    en: "For rice, keep two to three inches of standing water but never submerge the plants. Transplant seedlings at 25 to 30 days. Reduce water gradually as grain matures. Holes in leaves or white empty panicles mean stem borer — get advice at once.",
  },
  {
    id: "maize",
    keys: ["مکئی", "مکئي", "maize", "corn", "بھٹہ"],
    ur: "مکئی جلد بوائی سے اچھی پیداوار دیتی ہے۔ پودوں کا فاصلہ ایک بالشت رکھیں۔ پہلا پانی 15 سے 20 دن بعد دیں اور بھٹہ بنتے وقت پانی ہرگز نہ روکیں، ورنہ دانے ادھورے رہ جاتے ہیں۔ گرمی میں ہر 8 سے 10 دن بعد پانی دیں۔",
    en: "Maize yields best with early sowing. Keep about a hand-span between plants. First irrigation after 15 to 20 days, and never skip water while the cob is forming or the kernels stay empty. In hot weather, irrigate every 8 to 10 days.",
  },
  {
    id: "sugarcane",
    keys: ["گنا", "sugarcane", "ڪماد", "کماد", "ڳنو"],
    ur: "گنے میں صحت مند اور بیماری سے پاک بیج لگائیں۔ بوائی کے فوراً بعد ہلکا پانی دیں۔ گوڑی وقت پر کریں تاکہ جڑی بوٹیاں نہ بڑھیں۔ رتوا سے بچنے کے لیے متاثرہ پودے جڑ سے نکال کر جلا دیں۔",
    en: "Plant clean, disease-free sugarcane setts. Give a light irrigation right after planting. Weed on time so weeds do not take over. To avoid red rot, uproot and burn infected plants.",
  },
  {
    id: "mango",
    keys: ["آم", "mango", "انب", "امب", "باغ", "orchard"],
    ur: "آم میں پھل گرنے کی بڑی وجہ پانی کا اتار چڑھاؤ ہے، پانی برابر دیں۔ پھل مٹر کے دانے جتنا ہو تو پھل مکھی کے لیے ماہر کے مشورے سے ٹریپ یا سپرے لگائیں۔ کٹائی کے فوراً بعد چھنٹائی کریں تاکہ اگلے سال بہار اچھی آئے۔",
    en: "Mango fruit drop is usually caused by uneven watering — keep it steady. When fruit is pea-sized, use expert-advised traps or spray for fruit fly. Prune right after harvest so next year's flowering is strong.",
  },
  {
    id: "pest",
    keys: ["کیڑا", "کیڑے", "سنڈی", "مکھی", "pest", "insect", "سپرے", "spray", "تيلا", "چيٽ", "سست تیلا", "لشکری"],
    ur: "ایک کیڑا دیکھ کر فوراً سپرے نہ کریں۔ پہلے کھیت کے چار کونوں سے دس دس پودے دیکھیں کہ کیڑا کتنا ہے۔ ہلکا حملہ ہو تو ایک ہفتہ رکیں، دوست کیڑے خود کام کرتے ہیں۔ سپرے شام کے وقت کریں، منہ اور ہاتھ ڈھانپیں، اور صرف ماہر کی بتائی دوا مقررہ مقدار میں استعمال کریں۔ ایک ہی دوا بار بار نہ ڈالیں۔",
    en: "Do not spray at the sight of one insect. First check ten plants in each of four corners to judge the level. For a light attack, wait a week — natural predators help. If you must spray, do it in the evening, cover face and hands, use only the recommended product at the correct dose, and rotate chemicals.",
  },
  {
    id: "weather",
    keys: ["بارش", "موسم", "rain", "weather", "مينهن", "طوفان", "سردی", "گرمی", "کہرا", "پالا", "frost"],
    ur: "بارش سے پہلے سپرے یا یوریا نہ ڈالیں، پیسہ بہہ جائے گا۔ بارش کے بعد کھیت میں پانی کھڑا نہ رہنے دیں، نکاسی کی نالی بنائیں۔ کہرا یا پالا پڑنے کا خطرہ ہو تو شام کو ہلکا پانی لگا دیں، اس سے فصل محفوظ رہتی ہے۔",
    en: "Do not spray or apply urea right before rain — it washes away. After rain, drain standing water from the field. If frost is expected, apply a light evening irrigation; it protects the crop.",
  },
  {
    id: "sowing",
    keys: ["بوائی", "کاشت", "بیج", "sowing", "seed", "پوک", "کب لگائیں", "when to sow"],
    ur: "بوائی وقت پر کریں: گندم نومبر میں، کپاس اپریل مئی میں، چاول مئی جون میں، مکئی فروری یا جولائی میں۔ تصدیق شدہ صاف بیج لیں اور بوائی سے پہلے زمین میں ہلکی نمی یقینی بنائیں۔ دیر سے بوائی ہر ہفتے کے حساب سے پیداوار گھٹاتی ہے۔",
    en: "Sow on time: wheat in November, cotton April-May, rice May-June, maize February or July. Use certified clean seed and sow into soil with light moisture. Every week of delay costs yield.",
  },
  {
    id: "water",
    keys: ["پانی", "آبپاشی", "سنچائی", "irrigation", "water", "پاڻي", "کب پانی"],
    ur: "پانی کا اصول سادہ ہے: زمین نہ بالکل سوکھے، نہ ڈوبے۔ مٹھی میں مٹی لیں، گیند بن جائے تو پانی کی ضرورت نہیں، بکھر جائے تو پانی دیں۔ پھول اور دانہ بننے کے وقت پانی کبھی نہ روکیں۔ اگر رپورٹ میں بارش ہے تو پانی آگے بڑھا دیں۔",
    en: "Water rule: never let soil go bone dry or flood it. Squeeze soil in your fist — if it forms a ball, no water needed; if it crumbles, irrigate. Never skip water at flowering and grain filling. If rain is forecast, delay the irrigation.",
  },
  {
    id: "soil",
    keys: ["زمین", "مٹی", "soil", "land", "زمين", "کلر", "salinity", "سیم", "تھور"],
    ur: "زمین کی جانچ ہر دو سال میں کروائیں تاکہ پتہ چلے کون سی خوراک کم ہے۔ ہل گہرا چلائیں تاکہ پانی نیچے جائے۔ کلراٹھی یا تھور والی زمین میں جپسم ڈالیں اور اضافی پانی سے دھلائی کریں۔ ہر سال ایک ہی فصل نہ لگائیں، مونگ یا تل زمین کو طاقت دیتے ہیں۔",
    en: "Test your soil every two years to see which nutrient is short. Plough deep so water soaks in. For saline or sodic land, apply gypsum and leach with extra water. Do not grow the same crop each year — mung bean or sesame restores the soil.",
  },
  {
    id: "regenerative",
    keys: ["regenerative", "regeneration", "organic farming", "قدرتی کھیتی", "نامیاتی", "نامياتي", "ری جنریٹو", "soil cover", "کم ہل"],
    ur: "زمین کی بہتری کے لیے فصلوں کی باری بدلیں، جہاں ممکن ہو دال والی فصل شامل کریں، فصل کی باقیات زمین پر رکھیں اور مٹی کو زیادہ نہ چھیڑیں۔ اچھی طرح پکی اور صاف کمپوسٹ استعمال کریں، تازہ گوبر نہیں۔ پہلے چھوٹے حصے پر آزمائیں اور مٹی کا ٹیسٹ کروائیں۔",
    en: "To rebuild soil, rotate crops and include a legume where suitable, keep clean crop residues as soil cover, disturb soil less, and use only mature, safe compost. Try changes on a small area first and use a soil test to guide decisions.",
  },
  {
    id: "gap-export",
    keys: ["gap", "globalgap", "global.g.a.p", "export", "export quality", "buyer audit", "food safety", "traceability", "برآمد", "ایکسپورٹ", "گلوبل گیپ"],
    ur: "برآمد کے لیے ہر کھیت اور فصل کی شناخت، بیج و کھاد و دوا کا ریکارڈ، دوا کا لیبل اور کٹائی سے پہلے کا وقفہ، مزدوروں کی حفاظت، صاف آبپاشی پانی، صفائی اور فصل کے لاٹ کا سراغ محفوظ رکھیں۔ خریدار اور منزل کے ملک کے باقیات کی حد اور معیار الگ ہو سکتے ہیں؛ درست فہرست اسی کے مطابق لیں۔ یہ مشورہ سرٹیفکیٹ نہیں ہے۔",
    en: "For export readiness, keep field and harvest-lot traceability, input and spray records, label directions and pre-harvest intervals, worker-safety records, clean irrigation water, and harvest hygiene. Residue limits and buyer requirements vary by crop and destination; confirm them with the buyer or certification body. This advice is not certification.",
  },
  {
    id: "disease",
    keys: ["بیماری", "بيماري", "زنگ", "disease", "fungus", "پیلے", "پیلا", "داغ", "کانگیاری", "blight"],
    ur: "پتوں پر داغ، زنگ یا پیلاہٹ ہو تو متاثرہ پتے توڑ کر کھیت سے باہر جلائیں۔ گیلے اور بند موسم میں بیماری تیز پھیلتی ہے، اس لیے پانی اعتدال سے دیں اور پودوں میں ہوا کا گزر رکھیں۔ سپرے سے پہلے متاثرہ پتہ قریبی زرعی مرکز میں دکھائیں تاکہ صحیح دوا ملے۔",
    en: "For leaf spots, rust or yellowing, remove and burn infected leaves outside the field. Disease spreads fast in humid, still weather — water moderately and keep air moving between plants. Before spraying, show an infected leaf at the nearest agriculture centre to get the right product.",
  },
  {
    id: "weeds",
    keys: ["جڑی", "بوٹی", "گھاس", "weed", "کھڑپت", "نلائی", "گوڈی"],
    ur: "جڑی بوٹیاں فصل کی خوراک اور پانی کھا جاتی ہیں۔ پہلا صفایا بوائی کے 20 سے 30 دن کے اندر کریں، بعد میں فائدہ کم ہوتا ہے۔ ہاتھ سے گوڈی سب سے سستی ہے۔ دوا استعمال کرنی ہو تو فصل اور بوٹی کے مطابق دوا لیں اور مٹی نم ہونے پر ڈالیں۔",
    en: "Weeds steal water and nutrients. Do the first weeding within 20 to 30 days of sowing — later is much less useful. Hand weeding is cheapest. If using a herbicide, match it to the crop and weed type and apply when the soil is moist.",
  },
  {
    id: "livestock",
    keys: ["جانور", "دودھ", "بھینس", "گائے", "animal", "cow", "buffalo", "milk", "ڍور", "بکری", "goat"],
    ur: "دودھ دینے والے جانور کو دن میں کئی بار صاف پانی پلائیں۔ ونڈا اور ہرا چارہ ملا کر دیں، صرف سوکھا چارہ دودھ کم کرتا ہے۔ باڑہ خشک اور صاف رکھیں، تھن دودھ نکالنے سے پہلے اور بعد میں دھوئیں۔ تھنیلا یا بخار ہو تو فوراً ڈاکٹر بلائیں۔ ہر سال منہ کھر کی ویکسین لگوائیں۔",
    en: "Give milking animals clean water several times a day. Mix concentrate with green fodder — dry fodder alone cuts milk. Keep the shed dry and clean, and wash the udder before and after milking. Call a vet at once for mastitis or fever, and vaccinate yearly for foot-and-mouth disease.",
  },
  {
    id: "vegetables",
    keys: ["سبزی", "پیاز", "آلو", "ٹماٹر", "onion", "potato", "tomato", "vegetable", "مرچ", "chilli"],
    ur: "سبزیوں میں ہلکا اور بار بار پانی بہتر ہے، ڈرپ ہو تو سب سے اچھا۔ پیاز نرم بھربھری زمین میں لگائیں اور کٹائی سے دو ہفتے پہلے پانی بند کر دیں۔ ٹماٹر اور مرچ کو سہارا دیں تاکہ پھل زمین سے نہ لگے۔ آلو میں مٹی چڑھانا ضروری ہے ورنہ آلو ہرا ہو جاتا ہے۔",
    en: "Vegetables do best with light, frequent watering — drip is ideal. Plant onions in soft, loose soil and stop watering two weeks before harvest. Stake tomatoes and chillies so fruit stays off the ground. Earth up potatoes or the tubers turn green.",
  },
  {
    id: "market",
    keys: ["قیمت", "منڈی", "بیچ", "price", "market", "منافع", "خرچ", "cost"],
    ur: "منڈی میں فصل ایک ساتھ نہ بیچیں، تھوڑی تھوڑی بیچنے سے قیمت بہتر ملتی ہے۔ کٹائی کے فوراً بعد قیمت سب سے کم ہوتی ہے، اگر ذخیرہ کر سکیں تو کچھ ہفتے رکھیں۔ اپنا خرچ لکھ کر رکھیں: بیج، کھاد، پانی، مزدوری — تب ہی اصل منافع پتہ چلتا ہے۔",
    en: "Do not sell your whole crop at once — selling in lots usually gets a better price. Prices are lowest right after harvest, so store some if you can. Write down every cost — seed, fertilizer, water, labour — that is the only way to know your real profit.",
  },
  {
    id: "app",
    keys: ["ایپ", "رپورٹ", "نقشہ", "app", "report", "map", "کھیت شامل", "field"],
    ur: "اس ایپ میں اپنا کھیت نقشے پر بنائیں، پھر ہر ہفتے رپورٹ میں موسم، فصل کی صحت کے اشاریے اور مشورے ملیں گے۔ رپورٹ والے صفحے پر کھیت چنیں اور ہفتہ وار مشورہ دیکھیں۔ نیٹ ورک نہ ہو تو پرانی رپورٹ اور یہ مفت مشورہ پھر بھی کام کرتے ہیں۔",
    en: "In this app, draw your field on the map, then each week the report page shows weather, crop health indices and suggestions. Pick your field on the Reports page to see the weekly advice. With no network, saved reports and this free assistant still work.",
  },
];

const GREETING_KEYS = ["سلام", "اسلام", "hello", "hi ", "hey", "salam", "assalam", "کیسے ہو", "خیر"];

const GREETING = {
  ur: "وعلیکم السلام! میں کسان دوست ہوں، آپ کا مفت زرعی مشیر۔ مجھ سے گندم، کپاس، چاول، مکئی، گنا، آم، سبزی، کھاد، پانی، کیڑے، بیماری یا جانوروں کے بارے میں پوچھیں۔ آپ صرف فصل کا نام اور مسئلہ بتائیں۔",
  en: "Assalam-o-Alaikum! I am Kisan Dost, your free farm adviser. Ask me about wheat, cotton, rice, maize, sugarcane, mango, vegetables, fertilizer, water, pests, disease or livestock. Just tell me the crop and the problem.",
};

const IDENTITY_KEYS = ["تم کون", "آپ کون", "who are you", "تنهنجو نالو", "نام کیا", "کسان دوست"];

const IDENTITY = {
  ur: "میں کسان دوست ہوں۔ میں بغیر انٹرنیٹ کے آپ کے موبائل پر ہی کام کرتا ہوں اور بالکل مفت مشورہ دیتا ہوں۔ کھیت، فصل، کھاد، پانی، کیڑے یا جانور — جو پوچھنا ہو پوچھیں۔",
  en: "I am Kisan Dost. I run right on your phone without internet and my advice is completely free. Ask me anything about your field, crop, fertilizer, water, pests or livestock.",
};

const THANKS_KEYS = ["شکریہ", "مہربانی", "thanks", "thank you", "ڀلي"];

const THANKS = {
  ur: "اللہ آپ کی فصل میں برکت دے۔ جب بھی کوئی مسئلہ ہو، مجھ سے پوچھ لیں۔",
  en: "May your harvest be blessed. Ask me again whenever a problem comes up.",
};

const FALLBACK = {
  ur: "میں آپ کی بات پوری طرح سمجھ نہیں سکا۔ براہ کرم فصل کا نام بتائیں، مثلاً گندم، کپاس، چاول، مکئی، گنا، آم یا سبزی، اور ساتھ مسئلہ بتائیں — جیسے پانی کب دیں، کھاد کتنی ڈالیں، یا پتے پیلے ہو رہے ہیں۔",
  en: "I could not fully understand that. Please name the crop — wheat, cotton, rice, maize, sugarcane, mango or a vegetable — and the problem, for example when to irrigate, how much fertilizer, or leaves turning yellow.",
};

const RTL_RE = /[\u0600-\u06FF\u0750-\u077F]/;

function includesAny(haystack: string, keys: string[]) {
  return keys.some((key) => haystack.includes(key.trim().toLowerCase()));
}

/** Scores a topic by how many of its keys appear in the question. */
function scoreTopic(question: string, topic: Topic) {
  let score = 0;
  for (const key of topic.keys) {
    const k = key.trim().toLowerCase();
    if (k.length > 1 && question.includes(k)) score += k.length > 3 ? 2 : 1;
  }
  return score;
}

/**
 * Answers a farmer's question from the Kisan Dost knowledge base.
 * Combines up to two matching topics so answers feel like a real adviser.
 */
export function answerOffline(question: string): { answer: string; rtl: boolean } {
  const q = question.toLowerCase();
  const rtl = RTL_RE.test(question);
  const pick = (pair: { ur: string; en: string }) => (rtl ? pair.ur : pair.en);

  if (!q.trim()) return { answer: pick(FALLBACK), rtl };
  if (includesAny(q, IDENTITY_KEYS)) return { answer: pick(IDENTITY), rtl };

  const scored = TOPICS.map((topic) => ({ topic, score: scoreTopic(q, topic) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    if (includesAny(q, THANKS_KEYS)) return { answer: pick(THANKS), rtl };
    if (includesAny(q, GREETING_KEYS)) return { answer: pick(GREETING), rtl };
    return { answer: pick(FALLBACK), rtl };
  }

  const parts = scored.slice(0, 2).map((entry) => pick(entry.topic));
  return { answer: parts.join(rtl ? "\n" : "\n"), rtl };
}

// Free, fully offline agronomy brain. Matches the farmer's question against
// built-in crop knowledge and answers in simple spoken Urdu (or English).
// No network, no AI credits — works in the field with zero connectivity.

type Topic = {
  keys: string[];
  ur: string;
  en: string;
};

const TOPICS: Topic[] = [
  {
    keys: ["گندم", "ڪڻڪ", "wheat", "kanak"],
    ur: "گندم کے لیے اہم مشورے۔ پہلا پانی تقریباً 20 سے 25 دن بعد لگائیں، یہ جڑوں کے لیے سب سے اہم ہے۔ یوریا پہلے پانی کے وقت آدھی اور دوسرے پانی کے وقت آدھی ڈالیں۔ اگر پتے پیلے ہوں تو زنگ کی بیماری چیک کریں اور مخصوص سپرے کرائیں۔ کٹائی اس وقت کریں جب دانہ سخت ہو جائے۔",
    en: "For wheat: give the first irrigation about 20 to 25 days after sowing — it is the most important one. Split urea into two doses, half at first watering and half at second. If leaves turn yellow with brown spots, check for rust and spray a recommended fungicide. Harvest when the grain is hard.",
  },
  {
    keys: ["یوریا", "خاد", "کھاد", "urea", "fertilizer", "fertiliser", "يوريا"],
    ur: "یوریا کبھی خشک زمین پر نہ ڈالیں۔ ہمیشہ پانی لگانے کے وقت یا بارش سے پہلے ڈالیں تاکہ جڑوں تک پہنچے۔ ایک ایکڑ گندم یا کپاس کے لیے تقریباً ڈیڑھ سے دو بوری پوری فصل میں کافی ہے، ایک ساتھ ساری نہ ڈالیں۔ زیادہ یوریا سے پودا سوکھتا ہے اور کیڑے بڑھتے ہیں۔",
    en: "Never spread urea on dry soil. Apply it with irrigation or just before rain so it reaches the roots. For one acre of wheat or cotton, about 1.5 to 2 bags for the whole season is enough — never all at once. Too much urea burns the plant and increases pests.",
  },
  {
    keys: ["کپاس", "cotton", "ڪپاه"],
    ur: "کپاس میں گلابی سنڈی سب سے خطرناک ہے۔ کھیت میں پھٹی ہوئی مونڈیاں جمع کر کے جلا دیں۔ ہفتے میں دو بار کھیت دیکھیں، اگر پھول یا گھونگا گر رہا ہو تو ماہر سے مشورہ کر کے سپرے کریں۔ پانی اعتدال سے دیں، زیادہ پانی سے پودا کمزور ہوتا ہے۔",
    en: "In cotton, pink bollworm is the most dangerous pest. Collect and burn fallen bolls. Scout the field twice a week; if flowers or bolls are dropping, consult an expert and spray. Water moderately — too much water weakens the plant.",
  },
  {
    keys: ["چاول", "ڻوڻ", "rice", "paddy", "مونجی", "دھان"],
    ur: "چاول کے کھیت میں پانی کھڑا رکھیں لیکن پودے ڈوبنے نہ پائیں۔ نرسری 25 سے 30 دن کی ہو تو منتقل کریں۔ دانہ بننے کے وقت پانی کم کر دیں۔ تنے کی سنڈی کے لیے پتے پر سوراخ دیکھیں اور ضرورت ہو تو سپرے کرائیں۔",
    en: "Keep standing water in the rice field but do not submerge the plants. Transplant nursery seedlings at 25 to 30 days old. Reduce water when grains form. Check leaves for holes from stem borer and spray if needed.",
  },
  {
    keys: ["مکئی", "مکئي", "maize", "corn"],
    ur: "مکئی جلدی بوائی سے اچھی پیداوار دیتی ہے۔ پودوں کا فاصلہ تقریباً ایک بالشت رکھیں۔ پہلا پانی 15 سے 20 دن بعد اور بھٹہ بننے کے وقت پانی ضرور دیں۔ گرمی میں پانی کی کمی بھٹے کو خراب کرتی ہے۔",
    en: "Maize gives the best yield with early sowing. Keep about a hand-span between plants. Give the first water after 15 to 20 days, and never skip irrigation when the cob is forming — water stress at that stage ruins the cob.",
  },
  {
    keys: ["گنا", "ئيخ", "sugarcane", "ڪماد"],
    ur: "گنے میں بیج اچھا اور صحت مند لگائیں۔ بوائی کے بعد ہلکا پانی دیں۔ گوڑی وقت پر کریں تاکہ کھڑپت وار نہ بڑھیں۔ رتوا کی بیماری سے بچنے کے لیے صاف بیج استعمال کریں اور متاثرہ پودے اکھاڑ دیں۔",
    en: "Plant healthy, clean sugarcane seed sets. Give light water after planting. Weed on time so weeds do not take over. Use disease-free seed to avoid red rot, and uproot any infected plants.",
  },
  {
    keys: ["آم", "mango", "انب", "امب"],
    ur: "آم کے باغ میں پھل گرنے سے بچانے کے لیے پانی کا خیال رکھیں، نہ بہت کم نہ بہت زیادہ۔ پھل نما دانے پر کیڑوں کا سپرے ماہر کے مشورے سے کریں۔ بوری میں بند نمونے سے مکھی روکیں۔ درختوں کی چھنٹائی فصل کے بعد کریں۔",
    en: "To stop mango fruit drop, keep watering steady — neither too little nor too much. Spray for fruit fly only with expert advice when fruit is pea-sized. Bagging fruit protects it from flies. Prune trees after harvest.",
  },
  {
    keys: ["کیڑا", "کیڑے", "سنڈی", "مکھی", "pest", "insect", "سپرے", "spray", "تيلا", "چيٽ"],
    ur: "کیڑے دیکھتے ہی سپرے نہ کریں۔ پہلے کھیت کے چار حصے دیکھیں کہ کیڑا کتنا پھیلا ہے۔ ہلکا کیڑا ہو تو ہفتہ انتظار کریں، قدرتی دوست کیڑے بھی کام کرتے ہیں۔ سپرے کرنا ہو تو شام کے وقت کریں، میشک کے پتے اور ہاتھ ڈھانپ کر رکھیں، اور صرف ماہر کی بتائی دوا استعمال کریں۔",
    en: "Do not spray the moment you see one insect. First check four spots in the field to see how far it has spread. For light attack, wait a week — friendly insects also work for you. If spraying is needed, do it in the evening, cover your face and hands, and use only expert-recommended medicine.",
  },
  {
    keys: ["بارش", "موسم", "rain", "weather", "مينهن", "طوفان"],
    ur: "بارش سے پہلے سپرے یا یوریا نہ ڈالیں، پیسہ ضائع ہو جائے گا۔ بارش کے بعد کھیت میں پانی کھڑا نہ رہنے دیں، نکاسی کا راستہ بنائیں۔ اگر رپورٹ میں بارش دکھائی دے تو پانی لگانے کا وقت آگے بڑھا دیں۔",
    en: "Do not spray or apply urea just before rain — the money goes to waste. After rain, do not let water stand in the field; make a drainage path. If your report shows rain coming, delay the next irrigation.",
  },
  {
    keys: ["بوائی", "کاشت", "بیج", "sowing", "seed", "پوک"],
    ur: "بوائی ہمیشہ وقت پر کریں۔ گندم نومبر میں، کپاس اپریل مئی میں، چاول مئی جون میں۔ بیج صاف اور تصدیق شدہ لیں۔ بوائی سے پہلے زمین میں وائیگا ہو، یعنی مٹی میں ہلکی نمی۔ دیر سے بوائی پیداوار کم کرتی ہے۔",
    en: "Always sow on time. Wheat in November, cotton in April-May, rice in May-June. Use clean certified seed. Sow when the soil has light moisture. Late sowing reduces yield.",
  },
  {
    keys: ["پانی", "آبپاشی", "سنچائی", "irrigation", "water", "پاڻي"],
    ur: "پانی کا اصول سادہ ہے: زمین کو مکمل سوکھنے نہ دیں اور مکمل ڈبونے نہ دیں۔ مٹی ہاتھ میں لیں، اگر گیند بن جائے تو پانی کی ضرورت نہیں، اگر بکھر جائے تو پانی دیں۔ فصل کے دانہ اور پھول کے وقت پانی کبھی نہ روکیں۔",
    en: "The rule of water is simple: never let the soil dry out completely and never flood it. Take soil in your hand — if it forms a ball, no water needed; if it crumbles, irrigate. Never skip water at flowering and grain filling stages.",
  },
  {
    keys: ["زمین", "مٹی", "soil", "land", "ٽٽل", "زمين"],
    ur: "زمین کی جانچ ہر دو سال میں کرائیں تاکہ پتہ چلے کونسی خاد کم ہے۔ ہل گہرا چلائیں تاکہ پانی اندر تک جائے۔ ہر سال ایک ہی فصل نہ لگائیں، مونگ یا تل جیسی فصل زمین کو تازہ کرتی ہے۔",
    en: "Get your soil tested every two years to know which nutrient is low. Plough deep so water soaks in. Do not grow the same crop every year — legumes like mung bean refresh the soil.",
  },
  {
    keys: ["بیماری", "بيماري", "زنگ", "disease", "fungus", "رسّا", "پیلے", "پیلا"],
    ur: "پتے پر داغ یا زنگ نظر آئے تو متاثرہ پتے توڑ کر کھیت سے باہر جلائیں۔ گیلے موسم میں بیماری تیز پھیلتی ہے، اس لیے پانی اعتدال سے دیں۔ سپرے سے پہلے قریبی زرعی دکان یا ماہر کو پتہ دکھائیں تاکہ صحیح دوا ملے۔",
    en: "If you see spots or rust on leaves, remove and burn infected leaves outside the field. Disease spreads fast in humid weather, so water moderately. Before spraying, show a leaf to the nearest agri shop or expert to get the right medicine.",
  },
  {
    keys: ["جانور", "دودھ", "بھینس", "گائے", "animal", "cow", "buffalo", "milk", "ڍور"],
    ur: "دودھ دینے والے جانور کو صاف پانی دن میں کئی بار پلائیں۔ ونڈا اور ہرا چارہ ملا کر دیں، صرف سُکا چارہ دودھ کم کرتا ہے۔ جانور کا پاؤں اور تھن صاف رکھیں۔ تھنیلا بیماری پر فوراً ڈاکٹر کو بلائیں۔",
    en: "Give a milking animal clean water several times a day. Mix feed concentrate with green fodder — dry fodder alone reduces milk. Keep hooves and udder clean. Call a vet immediately for mastitis.",
  },
  {
    keys: ["سبزی", "پیاز", "آلو", "ٹماٹر", "onion", "potato", "tomato", "vegetable"],
    ur: "سبزیوں میں پیاز اور آلو پانی کا خیال رکھیں، چھینٹا یا ڈرپ سچائی بہتر ہے۔ پیاز کی گودی نرم مٹی میں کریں۔ ٹماٹر میں ڈنٹھل کا سہارا دیں۔ دانہ سنبھالنے سے پہلے پانی بند کریں تاکہ گلن نہ ہو۔",
    en: "For vegetables like onion and potato, steady light watering or drip works best. Plant onion in soft soil. Stake tomato plants. Stop watering onions before harvest so bulbs do not rot.",
  },
];

const FALLBACK = {
  ur: "میں آپ کا سوال سمجھنے کی کوشش کر رہا ہوں۔ براہ کرم فصل کا نام بتائیں، مثلاً گندم، کپاس، چاول یا آم، اور پوچھیں کہ پانی کب دیں، خاد کتنی ڈالیں، یا کیڑے کا کیا علاج ہے۔",
  en: "I am trying to understand your question. Please tell me the crop name — for example wheat, cotton, rice or mango — and ask when to water, how much fertilizer to use, or how to treat pests.",
};

const RTL_RE = /[\u0600-\u06FF\u0750-\u077F]/;

/**
 * Answers a farmer's question from the built-in knowledge base.
 * Returns the answer text and whether it should render right-to-left.
 */
export function answerOffline(question: string): { answer: string; rtl: boolean } {
  const q = question.toLowerCase();
  const rtl = RTL_RE.test(question);

  let best: Topic | null = null;
  let bestScore = 0;
  for (const topic of TOPICS) {
    let score = 0;
    for (const key of topic.keys) {
      if (q.includes(key.toLowerCase())) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }

  if (!best) {
    return { answer: rtl ? FALLBACK.ur : FALLBACK.en, rtl };
  }
  return { answer: rtl ? best.ur : best.en, rtl };
}

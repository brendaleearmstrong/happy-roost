// Happy Roost: writes the caretaker's reply to a child's letter, tailored to the child, the rooster and the letter.
// Uses Claude when ANTHROPIC_API_KEY is set; otherwise a hand-written template engine.

export type Farm = { name: string; keeper: string; en: string; no: string };
export type Ctx = {
  child: string; rooster: string; breed: string | null; temper: string | null; country: string;
  farm: Farm; letter: string; lang: "en" | "no"; mates: string[]; seed: string; adopted: boolean;
};

const MATES: Record<string, string[]> = {
  NO: ["Bjørn", "Frost", "Tufsen", "Solan"], CA: ["Captain", "Puffin", "Biscuit", "Skipper"],
  US: ["Rusty", "Maple", "Clover", "Dusty"], IT: ["Bruno", "Gelato", "Paolo", "Oliva"], ES: ["Paco", "Churro", "Nube", "Rayo"],
};
export const matesFor = (c: string) => MATES[c] ?? MATES.NO;

function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
}
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

export function detectLang(text: string, fallback: "en" | "no"): "en" | "no" {
  if (/[æøå]/i.test(text) || /\b(jeg|deg|du|hei|kjære|savner|hilsen|ikke|og)\b/i.test(text)) return "no";
  if (/\b(the|you|dear|miss|love|and|are)\b/i.test(text)) return "en";
  return fallback;
}

const PLACES: Record<string, { en: string[]; no: string[] }> = {
  NO: { en: ["on the hillside above the fjord", "by the old stone wall", "in the meadow behind the red farmhouse"], no: ["i lia over fjorden", "ved den gamle steinmuren", "på enga bak det røde våningshuset"] },
  CA: { en: ["on the grassy hill above the cove", "by the fence where you can see the boats", "next to the little red shed"], no: ["på bakken over vika", "ved gjerdet der man ser båtene", "ved den lille røde boden"] },
  US: { en: ["in the big pasture", "along the split-rail fence", "under the apple tree by the barn"], no: ["på den store beitemarka", "langs skigardsgjerdet", "under epletreet ved låven"] },
  IT: { en: ["in the shade of the olive trees", "by the stone farmhouse", "on the sunny slope with the cypress trees"], no: ["i skyggen under oliventrærne", "ved steinhuset", "i den solrike bakken med sypressene"] },
  ES: { en: ["in the sunny courtyard", "under the pink flowers by the door", "in the olive grove"], no: ["på det solfylte tunet", "under de rosa blomstene ved døra", "i olivenlunden"] },
};
const TEMPER: Record<string, { en: string; no: string }> = {
  "Calm and friendly": { en: "He's as calm and friendly as ever, and he lets the younger roosters go first at the feeder.", no: "Han er like rolig og vennlig som alltid, og han lar de yngste hanene gå først ved fôret." },
  "Shy": { en: "He was a bit shy when he first arrived, but now he walks right up to me at breakfast.", no: "Han var litt sjenert da han kom, men nå går han rett bort til meg ved frokosten." },
  "Bossy but kind": { en: "He likes to be in charge, but he always calls the others over when he finds something tasty.", no: "Han liker å bestemme, men han roper alltid på de andre når han finner noe godt." },
  "Full of energy": { en: "He still has more energy than any rooster on the farm. He runs to the gate every morning!", no: "Han har fortsatt mer energi enn alle hanene på gården. Han løper til porten hver morgen!" },
  "Very loud": { en: "He is still the loudest rooster here. He crows before the sun is even up!", no: "Han er fortsatt den mest høylytte hanen her. Han galer før sola i det hele tatt har stått opp!" },
};

function topics(text: string) {
  const t = text.toLowerCase();
  return {
    miss: /miss|savner/.test(t), love: /love|elsker|glad i/.test(t),
    friends: /friend|venn/.test(t), food: /eat|food|corn|treat|worm|mat|mais|spis|godbit|mark/.test(t),
    cold: /cold|snow|winter|warm|kald|snø|vinter|varm|frys/.test(t), sleep: /sleep|bed|night|sov|natt|seng/.test(t),
    happy: /happy|ok\b|okay|glad|fint|bra/.test(t), visit: /visit|see you|besøk|se deg/.test(t),
    question: /\?/.test(t), drawing: /draw|picture|tegn/.test(t), newHome: /family|adopt|familie|adopter/.test(t),
  };
}

export function templateReply(c: Ctx): string {
  const r = rng(c.seed), no = c.lang === "no", n = c.rooster, k = c.child;
  const T = topics(c.letter), mate = pick(r, c.mates), place = pick(r, (PLACES[c.country] ?? PLACES.NO)[c.lang]);
  const lines: string[] = [];
  lines.push(no ? `Kjære ${k},` : `Dear ${k},`);
  lines.push(no
    ? pick(r, [`Takk for det fine brevet ditt! Jeg leste det høyt for ${n} ved kveldsfôringen i går.`, `Brevet ditt kom i går, og jeg leste det for ${n} med en gang.`, `For et fint brev! Jeg tok det med ut i hønsehuset og leste det for ${n}.`])
    : pick(r, [`Thank you for your lovely letter! I read it out loud to ${n} at the evening feed yesterday.`, `Your letter arrived yesterday, and I read it to ${n} straight away.`, `What a lovely letter! I took it out to the coop and read it to ${n}.`]));
  if (T.miss || T.love) lines.push(no ? `Da jeg kom til navnet ditt, blåste han seg opp og galte høyt. Jeg tror han savner deg også, og han vet at du fortsatt er glad i ham.` : `When I got to your name, he puffed up his feathers and gave a big crow. I think he misses you too, and he knows you still care about him.`);
  else lines.push(no ? `Han la hodet på skrå og lyttet til hvert ord.` : `He tilted his head and listened to every word.`);
  const ans: string[] = [];
  if (T.friends) ans.push(no ? `Du spurte om venner: bestevennen hans heter ${c.mates[0]}. De to går sammen nesten hele dagen, og de sover ved siden av hverandre på vaglen.` : `You asked about friends: his best friend here is ${c.mates[0]}. The two of them go everywhere together, and they sleep side by side on the roost.`);
  if (T.food) ans.push(no ? `Han spiser godt! Favoritten hans er mais om morgenen, og han er flink til å finne mark ${place}.` : `He's eating well! His favourite is corn in the morning, and he's very good at finding worms ${place}.`);
  if (T.cold) ans.push(no ? `Ikke vær redd for at han fryser. Hønsehuset er lunt, med masse halm, og fjærene hans er som en tykk vinterjakke.` : `Don't worry about him being cold. The coop is snug with lots of straw, and his feathers are like a thick winter coat.`);
  if (T.sleep) ans.push(no ? `Om kvelden hopper han opp på vaglen før de andre og sover godt til sola står opp.` : `At night he hops up onto the roost before the others and sleeps soundly until sunrise.`);
  if (T.visit) ans.push(no ? `Gården er langt unna, så det er brevene dine som er den beste måten å holde kontakten på. Han blir alltid glad når det kommer et nytt.` : `The farm is a long way away, so your letters are the best way to stay in touch. He always perks up when a new one arrives.`);
  if (T.drawing) ans.push(no ? `Tegningen din henger på låveveggen nå, rett ved siden av der han liker å sitte.` : `Your drawing is pinned up on the barn wall now, right next to where he likes to sit.`);
  if (T.newHome) ans.push(c.adopted
    ? (no ? `Og ja, han har fått en ny familie med høner som han passer godt på. De sender meg nyheter om ham, og jeg sender dem videre til deg.` : `And yes, he has a new family now, with hens he looks after very well. They send me news about him, and I'll pass it on to you.`)
    : (no ? `Han venter fortsatt på den rette familien. Vi har ikke hastverk, for vi vil finne et hjem der han får være sjefen for sin egen flokk.` : `He's still waiting for just the right family. We're taking our time, because we want a home where he can be the boss of his own flock.`));
  if (!ans.length) ans.push(no ? `I dag har han og ${mate} vært ute ${place} hele formiddagen og lett etter insekter.` : `Today he and ${mate} spent the whole morning ${place}, looking for bugs.`);
  lines.push(...ans.slice(0, 3));
  const tm = c.temper && TEMPER[c.temper]; if (tm) lines.push(tm[c.lang]);
  lines.push(no
    ? pick(r, [`Skriv gjerne igjen snart. Jeg leser alle brevene dine for ham.`, `Han gleder seg til neste brev fra deg!`, `Jeg skal si hei fra deg i morgen tidlig.`])
    : pick(r, [`Please write again soon. I read every one of your letters to him.`, `He's looking forward to your next letter!`, `I'll say hello to him from you first thing tomorrow.`]));
  lines.push(no ? `Kjærlig hilsen ${c.farm.keeper}\n${c.farm.name}` : `Love from ${c.farm.keeper}\n${c.farm.name}`);
  return lines.join("\n\n");
}

export async function writeReply(c: Ctx): Promise<string> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return templateReply(c);
  const place = (c.lang === "no" ? c.farm.no : c.farm.en);
  const sys = `You are ${c.farm.keeper}, the kind caretaker at ${c.farm.name} (${place}), a rescue farm where roosters live in a happy all-rooster flock while they wait to be adopted. You write back to children who used to care for a rooster. This is a gentle make-believe story that parents use to help their children feel okay. Rules: write in ${c.lang === "no" ? "Norwegian bokmål" : "English"}; 90-150 words; warm, simple words a 5-10 year old can read; answer the child's actual questions and mention specific things from their letter; include one concrete, believable farm detail about the rooster and name one of his flock friends (${c.mates.join(", ")}); only happy news: never mention illness, injury, death, predators, food for people, or anything sad or scary; never promise visits, phone calls, photos or meetings, and never ask for personal details or addresses; never say the farm is pretend. Start with "${c.lang === "no" ? "Kjære" : "Dear"} ${c.child}," and end with "${c.lang === "no" ? "Kjærlig hilsen" : "Love from"} ${c.farm.keeper}" then "${c.farm.name}" on its own line.`;
  const user = `Rooster: ${c.rooster}${c.breed ? `, a ${c.breed}` : ""}${c.temper ? `, personality: ${c.temper}` : ""}. Status: ${c.adopted ? "adopted by a new family with hens" : "living at the farm, waiting for a new family"}.\n\nThe child's letter (from ${c.child}):\n"""${c.letter.slice(0, 2000)}"""`;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: Deno.env.get("REPLY_MODEL") ?? "claude-haiku-5-5", max_tokens: 600, system: sys, messages: [{ role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    const text = (j.content ?? []).map((b: { text?: string }) => b.text ?? "").join("").trim();
    return text.length > 40 ? text : templateReply(c);
  } catch { return templateReply(c); }
}

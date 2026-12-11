// Happy Roost: sends story emails to parents. Runs every 10 minutes (pg_cron), protected by a secret stored in the database (private.settings).
import { createClient } from "npm:@supabase/supabase-js@2.47.10";
import { writeReply, detectLang, matesFor } from "./replies.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const RESEND = Deno.env.get("RESEND_API_KEY");
const FROM = Deno.env.get("EMAIL_FROM") ?? "Happy Roost <onboarding@resend.dev>";
const SITE = (Deno.env.get("SITE_URL") ?? "https://happy-roost.netlify.app").replace(/\/$/, "");

const FARMS: Record<string, { name: string; keeper: string; en: string; no: string; img: string }> = {
  NO: { name: "Fjordly Farm", keeper: "Ingrid", en: "Sunnfjord, Norway", no: "Sunnfjord, Norge", img: "norway.jpg" },
  CA: { name: "Puffin Cove Farm", keeper: "Maggie", en: "Newfoundland, Canada", no: "Newfoundland, Canada", img: "newfoundland.jpg" },
  US: { name: "Green Hill Farm", keeper: "Sam", en: "Vermont, USA", no: "Vermont, USA", img: "usa.jpg" },
  IT: { name: "Fattoria del Sole", keeper: "Lucia", en: "Tuscany, Italy", no: "Toscana, Italia", img: "italy.jpg" },
  ES: { name: "Cortijo Los Olivos", keeper: "Carmen", en: "Andalusia, Spain", no: "Andalucía, Spania", img: "spain.jpg" },
};
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const list = (a: string[], and: string) => (a.length > 1 ? a.slice(0, -1).join(", ") + ` ${and} ` + a[a.length - 1] : a[0] ?? "");
const daysAgo = (d: string | null, n: number) => !!d && Date.now() - new Date(d).getTime() >= n * 864e5;

type R = { id: string; owner: string; rooster: string; parent_name: string; country: string; status: string; decided: string | null; arrival: string | null; lang: string; breed: string | null; temper: string | null; home: string | null; kids: { id: string; name: string; token: string }[]; email_log: { kind: string }[] };

function layout(f: typeof FARMS[string], lang: string, title: string, body: string, cta?: { href: string; label: string }) {
  return `<!doctype html><html><body style="margin:0;background:#fbe7b0;font-family:Arial,Helvetica,sans-serif;color:#1e3a2f">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:3px solid #1e3a2f">
  <tr><td style="padding:22px 28px;border-bottom:3px solid #f2c14e"><img src="${SITE}/img/mark.svg" width="40" height="40" alt="" style="vertical-align:middle"> <b style="font-size:22px;vertical-align:middle">Happy Roost</b><br><span style="color:#c8641e;font-size:13px">${esc(f.name)} · ${esc(lang === "no" ? f.no : f.en)}</span></td></tr>
  <tr><td><img src="${SITE}/img/${f.img}" width="600" alt="" style="display:block;width:100%;height:auto"></td></tr>
  <tr><td style="padding:28px;font-size:17px;line-height:1.6"><h1 style="font-size:26px;margin:0 0 16px">${title}</h1>${body}
  ${cta ? `<p style="margin:26px 0 8px"><a href="${cta.href}" style="background:#d8342b;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 22px;display:inline-block">${esc(cta.label)}</a></p>` : ""}
  <p style="margin-top:26px">${lang === "no" ? "Kjærlig hilsen" : "With love from the farm,"}<br><b>${esc(f.keeper)}</b>, ${esc(f.name)}</p></td></tr>
  <tr><td style="padding:16px 28px;background:#1e3a2f;color:#cfe0d2;font-size:12px">${lang === "no" ? "Happy Roost er en fantasifortelling for familier. Du får denne e-posten fordi du meldte på en hane." : "Happy Roost is a make-believe story for families. You're getting this email because you signed up a rooster."}</td></tr>
  </table></td></tr></table></body></html>`;
}

function build(kind: string, r: R, extra: { from?: string; msg?: string; reply?: string } = {}) {
  const f = FARMS[r.country] ?? FARMS.NO, no = r.lang === "no", n = esc(r.rooster), p = esc(r.parent_name);
  const kids = list(r.kids.map((k) => esc(k.name)), no ? "og" : "and");
  const links = r.kids.map((k) => `<li><a href="${SITE}/#kid-${k.token}" style="color:#c8641e">${esc(k.name)}</a></li>`).join("");
  const arrival = r.arrival ? new Date(r.arrival).toLocaleDateString(no ? "nb-NO" : "en-GB", { day: "numeric", month: "long" }) : "";
  const T: Record<string, [string, string, string, { href: string; label: string }?]> = no ? {
    received: [`Vi har mottatt påmeldingen for ${r.rooster}`, `Vi har mottatt påmeldingen for ${n}`, `<p>Kjære ${p},</p><p>Takk for at du meldte på <b>${n}</b>. Vi ser på påmeldingen nå og sjekker at det er en varm plass på vaglen til ham.</p><p>Du får en e-post så snart vi har bestemt oss.</p>`, { href: `${SITE}/#status`, label: "Se påmeldingen" }],
    accepted: [`${r.rooster} har fått plass på ${f.name}!`, `${n} har fått plass!`, `<p>Kjære ${p},</p><p>Vi er glade for å fortelle at <b>${n}</b> har fått plass på ${esc(f.name)}. Han kommer til gården ${esc(arrival)} og blir med i den glade flokken vår av redningshaner mens han venter på å bli adoptert.</p>${kids ? `<p>Si gjerne til ${kids} at ${n} er i veldig gode hender. Her er de private hanesidene deres:</p><ul>${links}</ul>` : ""}`, { href: `${SITE}/#status`, label: "Les godkjenningsbrevet" }],
    declined: [`Om påmeldingen for ${r.rooster}`, `Ikke denne gangen`, `<p>Kjære ${p},</p><p>Takk for at du meldte på <b>${n}</b>. Hønsehuset vårt er fullt denne sesongen, så vi kan dessverre ikke ta imot ham akkurat nå. Vi tar kontakt så snart det blir ledig plass.</p>`],
    settled: [`${r.rooster} har funnet seg til rette`, `${n} har funnet seg til rette`, `<p>Kjære ${p},</p><p>${n} har vært noen dager på ${esc(f.name)} nå. Han har funnet seg en favorittplass på vaglen og har allerede fått nye venner.</p><p>Barna kan se flokken hans og skrive til ham på hanesidene sine.</p>${links ? `<ul>${links}</ul>` : ""}`, { href: `${SITE}/#staff`, label: "Legg ut en nyhet om ham" }],
    news: [`Tid for nytt fra ${r.rooster}?`, `Tid for nytt fra ${n}?`, `<p>Kjære ${p},</p><p>Det har gått to uker siden ${n} kom til gården. En kort nyhet på hanesiden hans er en fin måte å holde fortellingen i gang for barna.</p><p>Gårdskontoret har forslag du kan bruke.</p>`, { href: `${SITE}/#staff`, label: "Åpne Gårdskontoret" }],
    letter: [`${extra.from} har fått svar fra ${f.keeper}`, `${esc(extra.from)} har fått svar`, `<p>Kjære ${p},</p><p><b>${esc(extra.from)}</b> skrev til ${n}, og ${esc(f.keeper)} har svart. Svaret ligger nå på hanesiden.</p><p style="border-left:4px solid #f2c14e;padding-left:14px;color:#55665d">${esc(extra.msg).replace(/\n/g, "<br>")}</p><p style="border-left:4px solid #c8641e;padding-left:14px">${esc(extra.reply).replace(/\n/g, "<br>")}</p>`, { href: `${SITE}/#status`, label: "Se hanesidene" }],
  } : {
    received: [`We've received ${r.rooster}'s sign-up`, `We've received ${n}'s sign-up`, `<p>Dear ${p},</p><p>Thank you for signing up <b>${n}</b>. We're looking at his details now and making sure there's a warm spot waiting for him on the roost.</p><p>We'll email you as soon as we've decided.</p>`, { href: `${SITE}/#status`, label: "See the sign-up" }],
    accepted: [`${r.rooster} has a place at ${f.name}!`, `${n} has a place at the farm!`, `<p>Dear ${p},</p><p>We're happy to tell you that <b>${n}</b> has been accepted at ${esc(f.name)}. He'll arrive on ${esc(arrival)} and join our happy flock of rescue roosters while he waits to be adopted.</p>${kids ? `<p>Please tell ${kids} that ${n} is in very good hands. Here are their private rooster pages:</p><ul>${links}</ul>` : ""}`, { href: `${SITE}/#status`, label: "Read the acceptance letter" }],
    declined: [`About ${r.rooster}'s sign-up`, `Not this time`, `<p>Dear ${p},</p><p>Thank you for signing up <b>${n}</b>. Our henhouse is full for this season, so we can't welcome him right now. We'll be in touch as soon as a spot opens up.</p>`],
    settled: [`${r.rooster} has settled in`, `${n} has settled in`, `<p>Dear ${p},</p><p>${n} has been at ${esc(f.name)} for a few days now. He's found a favourite spot on the roost and has already made new friends.</p><p>The children can see his flock and write to him on their rooster pages.</p>${links ? `<ul>${links}</ul>` : ""}`, { href: `${SITE}/#staff`, label: "Post some news about him" }],
    news: [`Time for news from ${r.rooster}?`, `Time for news from ${n}?`, `<p>Dear ${p},</p><p>It's been two weeks since ${n} arrived at the farm. A short update on his page is a lovely way to keep the story going for the children.</p><p>The Farm office has ideas you can use.</p>`, { href: `${SITE}/#staff`, label: "Open the Farm office" }],
    letter: [`${extra.from} got a reply from ${f.keeper}`, `${esc(extra.from)} got a reply`, `<p>Dear ${p},</p><p><b>${esc(extra.from)}</b> wrote to ${n}, and ${esc(f.keeper)} has written back. The reply is on their rooster page now.</p><p style="border-left:4px solid #f2c14e;padding-left:14px;color:#55665d">${esc(extra.msg).replace(/\n/g, "<br>")}</p><p style="border-left:4px solid #c8641e;padding-left:14px">${esc(extra.reply).replace(/\n/g, "<br>")}</p>`, { href: `${SITE}/#status`, label: "See the rooster pages" }],
  };
  const [subject, title, body, cta] = T[kind];
  return { subject, html: layout(f, r.lang, title, body, cta) };
}

const emails = new Map<string, string | null>();
async function emailOf(uid: string) {
  if (!emails.has(uid)) { const { data } = await sb.auth.admin.getUserById(uid); emails.set(uid, data?.user?.email ?? null); }
  return emails.get(uid);
}
async function send(to: string, m: { subject: string; html: string }) {
  const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to, subject: m.subject, html: m.html }) });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

Deno.serve(async (req) => {
  const { data: ok } = await sb.rpc("check_cron_secret", { p: req.headers.get("x-cron-secret") ?? "" });
  if (ok !== true) return new Response("Unauthorized", { status: 401 });
  const sent: string[] = [], failed: string[] = [], replied: string[] = [];
  const { data: rs, error } = await sb.from("roosters").select("id,owner,rooster,parent_name,country,status,decided,arrival,lang,breed,temper,home,kids(id,name,token),email_log(kind)").limit(500);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  // 1. Caretaker replies: each child's letter gets a tailored reply 2-5 hours after it arrives.
  const { data: waiting } = await sb.from("letters").select("id,rooster_id,kid_id,from_name,msg,created_at").is("reply", null).not("kid_id", "is", null).lt("created_at", new Date(Date.now() - 2 * 3600e3).toISOString()).limit(50);
  for (const l of waiting ?? []) {
    let h = 0; for (const ch of l.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const delayH = 2 + (h % 180) / 60; // 2-5 hours
    if (Date.now() - new Date(l.created_at).getTime() < delayH * 3600e3) continue;
    const r = (rs as R[]).find((x) => x.id === l.rooster_id); if (!r || r.status !== "approved") continue;
    const f = FARMS[r.country] ?? FARMS.NO;
    const kid = r.kids.find((k) => k.id === l.kid_id);
    const lang = detectLang(l.msg, r.lang === "no" ? "no" : "en");
    try {
      const reply = await writeReply({ child: l.from_name || kid?.name || "", rooster: r.rooster, breed: r.breed, temper: r.temper, country: r.country, farm: f, letter: l.msg, lang, mates: matesFor(r.country), seed: l.id, adopted: !!r.home });
      const { error: ue } = await sb.from("letters").update({ reply, reply_at: new Date().toISOString() }).eq("id", l.id).is("reply", null);
      if (ue) throw ue; replied.push(l.id);
    } catch (e) { failed.push(`reply:${l.id}:${(e as Error).message}`); }
  }

  if (!RESEND) return Response.json({ replied, emails: "skipped: RESEND_API_KEY is not set" });
  for (const r of (rs ?? []) as R[]) {
    const done = new Set(r.email_log.map((e) => e.kind));
    const due: string[] = [];
    if (!done.has("received")) due.push("received");
    if (r.status === "approved" && !done.has("accepted")) due.push("accepted");
    if (r.status === "declined" && !done.has("declined")) due.push("declined");
    if (r.status === "approved" && done.has("accepted") && !done.has("settled") && daysAgo(r.decided, 3)) due.push("settled");
    if (r.status === "approved" && done.has("settled") && !done.has("news") && daysAgo(r.decided, 14)) due.push("news");
    for (const kind of due.slice(0, 1)) { // at most one email per rooster per run
      const to = await emailOf(r.owner); if (!to) continue;
      try { await send(to, build(kind, r)); await sb.from("email_log").insert({ rooster_id: r.id, kind }); sent.push(`${kind}:${r.id}`); }
      catch (e) { failed.push(`${kind}:${r.id}:${(e as Error).message}`); }
    }
  }
  const { data: ls } = await sb.from("letters").select("id,rooster_id,from_name,kid_id,msg,reply").eq("notified", false).not("reply", "is", null).not("kid_id", "is", null).limit(100);
  for (const l of ls ?? []) {
    const r = (rs as R[]).find((x) => x.id === l.rooster_id); if (!r) continue;
    const to = await emailOf(r.owner); if (!to) continue;
    try { await send(to, build("letter", r, { from: l.from_name, msg: l.msg, reply: l.reply })); await sb.from("letters").update({ notified: true }).eq("id", l.id); sent.push(`letter:${l.id}`); }
    catch (e) { failed.push(`letter:${l.id}:${(e as Error).message}`); }
  }
  return Response.json({ replied, sent, failed });
});

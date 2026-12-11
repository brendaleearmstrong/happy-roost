// Happy Roost: sends story emails to parents. Runs every 10 minutes (pg_cron), protected by a secret stored in the database (private.settings).
import { createClient } from "npm:@supabase/supabase-js@2.47.10";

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

type R = { id: string; owner: string; rooster: string; parent_name: string; country: string; status: string; decided: string | null; arrival: string | null; lang: string; kids: { name: string; token: string }[]; email_log: { kind: string }[] };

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

function build(kind: string, r: R, extra: { from?: string } = {}) {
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
    letter: [`${extra.from} har skrevet til ${r.rooster}`, `Nytt brev til ${n}`, `<p>Kjære ${p},</p><p><b>${esc(extra.from)}</b> har skrevet et brev til ${n}. Et vennlig svar fra ${esc(f.keeper)} er allerede skrevet for deg på Gårdskontoret, så du kan sende det med ett klikk.</p>`, { href: `${SITE}/#staff`, label: "Svar på brevet" }],
  } : {
    received: [`We've received ${r.rooster}'s sign-up`, `We've received ${n}'s sign-up`, `<p>Dear ${p},</p><p>Thank you for signing up <b>${n}</b>. We're looking at his details now and making sure there's a warm spot waiting for him on the roost.</p><p>We'll email you as soon as we've decided.</p>`, { href: `${SITE}/#status`, label: "See the sign-up" }],
    accepted: [`${r.rooster} has a place at ${f.name}!`, `${n} has a place at the farm!`, `<p>Dear ${p},</p><p>We're happy to tell you that <b>${n}</b> has been accepted at ${esc(f.name)}. He'll arrive on ${esc(arrival)} and join our happy flock of rescue roosters while he waits to be adopted.</p>${kids ? `<p>Please tell ${kids} that ${n} is in very good hands. Here are their private rooster pages:</p><ul>${links}</ul>` : ""}`, { href: `${SITE}/#status`, label: "Read the acceptance letter" }],
    declined: [`About ${r.rooster}'s sign-up`, `Not this time`, `<p>Dear ${p},</p><p>Thank you for signing up <b>${n}</b>. Our henhouse is full for this season, so we can't welcome him right now. We'll be in touch as soon as a spot opens up.</p>`],
    settled: [`${r.rooster} has settled in`, `${n} has settled in`, `<p>Dear ${p},</p><p>${n} has been at ${esc(f.name)} for a few days now. He's found a favourite spot on the roost and has already made new friends.</p><p>The children can see his flock and write to him on their rooster pages.</p>${links ? `<ul>${links}</ul>` : ""}`, { href: `${SITE}/#staff`, label: "Post some news about him" }],
    news: [`Time for news from ${r.rooster}?`, `Time for news from ${n}?`, `<p>Dear ${p},</p><p>It's been two weeks since ${n} arrived at the farm. A short update on his page is a lovely way to keep the story going for the children.</p><p>The Farm office has ideas you can use.</p>`, { href: `${SITE}/#staff`, label: "Open the Farm office" }],
    letter: [`${extra.from} wrote to ${r.rooster}`, `A new letter for ${n}`, `<p>Dear ${p},</p><p><b>${esc(extra.from)}</b> has written a letter to ${n}. A friendly reply from ${esc(f.keeper)} is already written for you in the Farm office, so you can send it in one click.</p>`, { href: `${SITE}/#staff`, label: "Reply to the letter" }],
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
  if (!RESEND) return Response.json({ skipped: "RESEND_API_KEY is not set" });
  const sent: string[] = [], failed: string[] = [];
  const { data: rs, error } = await sb.from("roosters").select("id,owner,rooster,parent_name,country,status,decided,arrival,lang,kids(name,token),email_log(kind)").limit(500);
  if (error) return Response.json({ error: error.message }, { status: 500 });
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
  const { data: ls } = await sb.from("letters").select("id,rooster_id,from_name,kid_id").eq("notified", false).is("reply", null).not("kid_id", "is", null).limit(100);
  for (const l of ls ?? []) {
    const r = (rs as R[]).find((x) => x.id === l.rooster_id); if (!r) continue;
    const to = await emailOf(r.owner); if (!to) continue;
    try { await send(to, build("letter", r, { from: l.from_name })); await sb.from("letters").update({ notified: true }).eq("id", l.id); sent.push(`letter:${l.id}`); }
    catch (e) { failed.push(`letter:${l.id}:${(e as Error).message}`); }
  }
  return Response.json({ sent, failed });
});

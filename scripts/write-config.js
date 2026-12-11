// Writes config.js from Netlify environment variables (both values are public by design;
// the database is protected by row-level security).
const fs = require("fs");
const url = process.env.SUPABASE_URL || "";
const key = process.env.SUPABASE_ANON_KEY || "";
fs.writeFileSync("config.js", `window.HAPPY_ROOST = ${JSON.stringify({ supabaseUrl: url, supabaseAnonKey: key })};\n`);
console.log(url && key ? "config.js written" : "config.js written without Supabase settings");

// Builds subscribable calendar feeds (cal-everyone.ics, cal-mum.ics …) from src/data.js.
// Phones subscribe once (webcal://) and pick up changes automatically. No costs, payment or cancellation dates.
import { readFileSync, writeFileSync } from "node:fs";
const { TRIP } = new Function(readFileSync("src/data.js", "utf8") + "; return { TRIP };")();
const ICON = { flight: "✈️", stay: "🛏️", drive: "🚗", car: "🚙", activity: "⭐", ferry: "⛴️" };
const at = (d, t, tz) => new Date(`${d}T${t}:00${tz || "+00:00"}`);
const dt = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
const dd = d => d.replace(/-/g, "");
const addDay = d => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/[,;]/g, m => "\\" + m).replace(/\n/g, "\\n");
const fold = l => { const out = []; let b = Buffer.from(l); while (b.length > 73) { let n = 73; while ((b[n] & 0xc0) === 0x80) n--; out.push(b.subarray(0, n).toString()); b = Buffer.concat([Buffer.from(" "), b.subarray(n)]); } out.push(b.toString()); return out.join("\r\n"); };
const maps = q => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
const STATUS = { tobook: " (to book)", requested: " (requested)", details: "", booked: "", idea: "", free: "" };

function event(i) {
  const who = Object.keys(TRIP.people).filter(w => i.who.includes(w)).map(w => TRIP.people[w]).join(", ");
  const title = `${i.icon || ICON[i.type]} ${i.title}${STATUS[i.status] || ""}`;
  const lines = [`Who: ${who}`];
  if (i.type === "stay" && i.checkIn) lines.push(`Check-in ${i.checkIn} · check-out ${i.checkOut} (local time)`);
  if (i.type === "drive") lines.push([i.km && `${i.km} km`, i.hrs].filter(Boolean).join(" · "));
  if (i.bags) lines.push(`Luggage: ${i.bags}`);
  if (i.held) lines.push(`Booking: ${i.held}`);
  if (i.status === "tobook") lines.push("Not booked yet");
  if (i.status === "requested") lines.push("Requested – waiting to hear back");
  if (i.notes) lines.push("", i.notes);
  const loc = i.type === "drive" ? null : i.place;
  const url = i.type === "drive" && i.from
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(i.from + ", Australia")}&destination=${encodeURIComponent(i.to + ", Australia")}&travelmode=driving`
    : i.mapUrl ? i.mapUrl : loc ? maps(loc) : null;
  if (url) lines.push("", (i.type === "drive" ? "Route: " : "Map: ") + url);
  const L = ["BEGIN:VEVENT", `UID:${i.id}@macsaus27`, `DTSTAMP:${dt(new Date())}`];
  let s, e;
  if (i.type === "stay") { L.push(`DTSTART;VALUE=DATE:${dd(i.date)}`, `DTEND;VALUE=DATE:${dd(i.endDate)}`, "TRANSP:TRANSPARENT"); }
  else if (i.depTime) {
    s = at(i.date, i.depTime, i.depTz);
    e = i.arrTime ? at(i.arrDate || i.date, i.arrTime, i.arrTz) : i.time ? at(i.date, i.time, i.tz) : new Date(+s + 3600e3);
    if (e < s) s = at(i.date, i.depTime, i.depTz); // safety
    L.push(`DTSTART:${dt(s)}`, `DTEND:${dt(e > s ? e : new Date(+s + 3600e3))}`);
  } else if (i.time) {
    s = at(i.date, i.time, i.tz);
    e = i.endTime ? at(i.date, i.endTime, i.tz) : new Date(+s + (i.type === "drive" ? 5 : 1) * 3600e3);
    L.push(`DTSTART:${dt(s)}`, `DTEND:${dt(e)}`);
  } else { L.push(`DTSTART;VALUE=DATE:${dd(i.date)}`, `DTEND;VALUE=DATE:${dd(addDay(i.date))}`, "TRANSP:TRANSPARENT"); }
  L.push(`SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(lines.join("\n"))}`);
  if (loc) L.push(`LOCATION:${esc(loc)}`);
  if (url) L.push(`URL:${url}`);
  if (i.type === "flight" && s) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "TRIGGER:-PT3H", "END:VALARM");
  L.push("END:VEVENT");
  return L.map(fold).join("\r\n");
}
const feeds = { everyone: null, ...Object.fromEntries(Object.keys(TRIP.people).map(p => [p, p])) };
for (const [name, p] of Object.entries(feeds)) {
  const items = TRIP.items.filter(i => i.status !== "idea" || i.type === "drive").filter(i => !p || i.who.includes(p));
  const calName = p ? `Mac's Aus 27 – ${TRIP.people[p]}` : "Mac's Aus 27";
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MacsAus27//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calName)}`, "X-WR-TIMEZONE:Europe/London", "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H",
    ...items.map(event), "END:VCALENDAR"].join("\r\n") + "\r\n";
  writeFileSync(`cal-${name}.ics`, out);
}
console.log("Calendars:", Object.keys(feeds).map(n => `cal-${n}.ics`).join(", "));

// Surf and Tides alerts. GitHub runs this on a timer (.github/workflows/alerts.yml). It works out what is worth telling and asks OneSignal to send it to everyone who tapped Accept.
// The OneSignal API key is the GitHub secret ONESIGNAL_KEY. Never write it in a file.
const NODE = { store: {} };
globalThis.localStorage = { getItem: k => NODE.store[k] ?? null, setItem: (k, v) => { NODE.store[k] = v; } };
globalThis.matchMedia = () => ({ matches: false });
globalThis.document = { getElementById: () => ({ style: {}, classList: { toggle() {} }, setAttribute() {} }) };
const realFetch = globalThis.fetch; globalThis.fetch = (u, o = {}) => realFetch(u, { ...o, headers: { "User-Agent": "surf-tides (github.com/cjcarline10-ux/surf-tides)", Accept: "*/*", ...o.headers } });
globalThis.window = globalThis; globalThis.location ??= { protocol: "node:", hostname: "" };
// Beach Haven Crest, Long Beach Island NJ: today's ocean tide (NOAA CO-OPS Atlantic City, the nearest ocean tide station) over today's bay tide (NOAA Beach Haven Crest, inside), tap Ocean or Bay to pick whose times show, and the swell now from NDBC buoy 44091 off Barnegat.
// Ocean leads with the swell, Bay with the wind. Tap along the tide lines to see the swell, wind and both tide levels at that time: the buoy for the past, the Open-Meteo forecast ahead.
const STATION = "8534720", BAY = "8534048", BUOY = "44091", BEACH = "Beach Haven", PLACE = "Beach Haven Crest";
const TZ = "America/New_York";
const TIDES = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=SurfAndTides&datum=MLLW&time_zone=lst_ldt&units=english&interval=hilo&format=json&station=";
const SPEC = "https://www.ndbc.noaa.gov/data/5day2/" + BUOY + "_5day.spec";
const PAGE = "https://www.ndbc.noaa.gov/station_page.php?station=" + BUOY;
// Wind now and by the hour at Beach Haven Crest (Open-Meteo, no key), in mph. Waves by the hour just off the beach (the model, in meters).
const WIND = "https://api.open-meteo.com/v1/forecast?latitude=39.62&longitude=-74.21&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m&daily=sunrise,sunset&temperature_unit=fahrenheit&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,pressure_msl,cloud_cover,precipitation&wind_speed_unit=mph&timeformat=unixtime&past_days=1&forecast_days=8";
const MARINE = "https://marine-api.open-meteo.com/v1/marine?latitude=39.58&longitude=-74.14&hourly=wave_height,wind_wave_height,swell_wave_height,swell_wave_period,swell_wave_direction&timeformat=unixtime&past_days=1&forecast_days=8";
// The newest water temperature at Atlantic City, the nearest NOAA station with a sensor.
const WATER = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_temperature&application=SurfAndTides&date=latest&time_zone=lst_ldt&units=english&format=json&station=" + STATION;
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const NAMES = { ocean: "Ocean", bay: "Bay" };

const DAY = 86400000, HOUR = 3600000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const pad = n => String(n).padStart(2, "0");
const ymd = day => { const p = partsOf(day); return p.year + pad(p.month) + pad(p.n); };
// A wall time in the zone ("2026-11-30 14:05") as ms.
const offsetAt = (t, zone) => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(t))) p[type] = +value; return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(t / 60000) * 60000; };
const localMs = (y, mo, d, h = 0, mi = 0) => { const g = Date.UTC(y, mo - 1, d, h, mi); return g - offsetAt(g - offsetAt(g, TZ), TZ); };
const midnightOf = day => { const p = partsOf(day); return localMs(p.year, p.month, p.n); };

const accent = "Good", gray = "None";
const M2FT = 3.28084;
const metric = ctx => ctx.units.system !== "us";
const unit = ctx => (metric(ctx) ? "m" : "ft");
const ht = (ft, ctx, digits = 1) => (metric(ctx) ? ft * 0.3048 : ft).toFixed(digits);
const timeIn = (ctx, o) => formatOf(ctx.locale, { hour: "numeric", hour12: ctx.units.hours === 12, timeZone: TZ, ...o });
// period: what becomes of AM or PM. The default makes "a. m." shorter, to "am".
const said = (format, ms, period = s => s.replace(/[.\s]/g, "")) => format.formatToParts(new Date(ms)).map(p => (p.type === "dayPeriod" ? period(p.value) : p.value)).join("").replace(/\s+/g, " ").trim();
const clock = (ms, ctx, period) => said(timeIn(ctx, { minute: "2-digit" }), ms, period);
// The shortest time, "5:55a", for the tight lines of the medium widget.
const tiny = (ms, ctx) => clock(ms, ctx, s => s.replace(/[.\s]/g, "").slice(0, 1).toLowerCase()).replace(/\s(?=[a-z]$)/, "");
const hourOf = (ms, ctx) => said(timeIn(ctx), ms);
const per = (s, d) => (s != null ? Math.round(s) + "s" : "") + (d ? " " + d : "");
const num = v => (v == null || v === "MM" || v === "N/A" || isNaN(+v) ? null : +v);
const word = v => (v == null || v === "MM" || v === "N/A" ? null : v);
const placeOf = ctx => (ctx.state.place === "bay" ? "bay" : "ocean");
const tidesOf = (d, k) => (d ? (k === "bay" ? d.bay ?? [] : d.tides ?? []) : []);
const turn = p => (p.k > 0 ? "High " : "Low ");
// The ocean tide at tm, and the low and high around it (for the Lock Screen gauge and bar).
const tideNow = (d, tm) => { const all = d?.tides ?? [], i = all.findIndex(p => p.t >= tm); if (i < 1) return null; const a = all[i - 1], b = all[i], e = s => a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * s)) / 2, s = (tm - a.t) / (b.t - a.t);
  const hs = all.filter(p => Math.abs(p.t - tm) <= 13 * HOUR).map(p => p.h), lo = Math.min(...hs), hi = Math.max(...hs); return hi > lo ? { h: Math.min(hi, Math.max(lo, e(s))), up: e(Math.min(1, s + 0.02)) > e(s), lo, hi } : null; };
// Bay wind waves in feet. No buoy or model covers the bay, so this is an estimate from the wind (mph): the shallow-water fetch formula (CERC).
// FETCH is the rough open water in km that the wind crosses to the island's bay side, by where it blows from (N to NW). DEEP is the depth in m.
// Gusts add a third of what they blow above the steady wind. Flat means a steady wind under 4 mph, or waves under 0.15 ft.
const FETCH = [6, 5, 1.5, 1.5, 4, 9, 6, 7], DEEP = 1.5, FLAT = 0.15;
const chop = w => { if (!w || w.s == null) return null; if (w.s < 4) return 0; const U = (w.s + Math.max(0, (w.g ?? w.s) - w.s) / 3) * 0.44704;
  const F = (w.dir == null ? 5 : FETCH[Math.round(w.dir / 45) % 8]) * 1000, a = Math.tanh(0.53 * (9.81 * DEEP / (U * U)) ** 0.75);
  return 0.283 * U * U / 9.81 * a * Math.tanh(0.0125 * (9.81 * F / (U * U)) ** 0.42 / a) * M2FT; };
const waveStr = (ft, ctx) => (ft == null ? "–" : ft < FLAT ? "Flat" : ht(ft, ctx) + " " + unit(ctx));
const chopTrend = (ctx, tm) => { const a = chop(windAt(ctx, tm + 30 * 60000)), b = chop(windAt(ctx, tm - 30 * 60000)); if (a == null || b == null || (a < FLAT && b < FLAT)) return ""; const x = +ht(a, ctx), y = +ht(b, ctx); return x > y ? "↑" : x < y ? "↓" : ""; };
// Hourly series from Open-Meteo, as { t0, v }: a value for each hour from t0, read between the hours.
const toMs = x => (typeof x === "number" ? (x < 1e11 ? x * 1000 : x) : Date.parse(x + "Z"));
const series = (times, values) => (times?.length && values ? { t0: toMs(times[0]), v: values.map(x => (x == null || isNaN(+x) ? null : Math.round(+x * 100) / 100)) } : null);
const at = (s, tm) => { if (!s) return null; const x = (tm - s.t0) / HOUR, i = Math.floor(x); if (x < 0 || i >= s.v.length) return null; const a = s.v[i], b = s.v[i + 1]; return a == null ? null : b == null ? a : a + (b - a) * (x - i); };
const near = (s, tm) => (s ? s.v[Math.round((tm - s.t0) / HOUR)] ?? null : null);
const dirWord = deg => (deg == null ? null : POINTS[Math.round(deg / 45) % 8]);
// What every size needs: the reading of now (6 hours old at most) and the next 2 turns of the tide where the person looks.
const facts = ctx => { const d = ctx.state.d, k = placeOf(ctx); return { d, k, wave: swellAt(ctx, ctx.now), next: tidesOf(d, k).filter(p => p.k && p.t > ctx.now).slice(0, 2) }; };
// The swell as the buoy gave it in the last hour (3 readings, 30 min apart, newest first), at 0.1 ft or 0.1 m.
const shown = (ft, ctx) => +ht(ft, ctx);
// The height of the whole wave (swell and wind waves together); the swell alone if a reading lacks it.
const tot = p => p.h ?? p.sh;
const recent = ctx => { const d = ctx.state.d, r = d ? d.reads.filter(p => p.t <= ctx.now && ctx.now - p.t < 3 * HOUR) : []; return r.filter(p => r[0].t - p.t <= 65 * 60000); };
const span2 = (v, ctx) => { if (!v.length) return null; const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? lo.toFixed(1) : lo.toFixed(1) + "–" + hi.toFixed(1); };
// "1.6–2.0", or just "1.6" when the last hour agrees. It moves with every new reading.
const rangeOf = ctx => span2(recent(ctx).map(p => shown(tot(p), ctx)), ctx);
// An arrow when the newest reading is above or below the one before it.
const trendOf = ctx => { const r = recent(ctx); if (r.length < 2) return ""; const a = shown(tot(r[0]), ctx), b = shown(tot(r[1]), ctx); return a > b ? "↑" : a < b ? "↓" : ""; };
// The swell at time tm, with the fields of a buoy reading: the buoy's own reading within 40 min, else the forecast moved to meet the newest reading.
const swellAt = (ctx, tm) => { const d = ctx.state.d; if (!d) return null; let r = null;
  for (const p of d.reads) if (p.t <= ctx.now && (!r || Math.abs(p.t - tm) < Math.abs(r.t - tm))) r = p;
  if (r && Math.abs(r.t - tm) <= 40 * 60000) return r;
  const fc = d.fc, m = fc ? at(fc.sh, tm) : null; if (m == null) return null;
  const n = d.reads.find(p => p.t <= ctx.now && ctx.now - p.t < 6 * HOUR), m0 = n ? at(fc.sh, n.t) : null;
  const all = at(fc.h, tm), all0 = n && n.h != null ? at(fc.h, n.t) : null;
  return { t: tm, sh: Math.max(0, m + (n && m0 != null ? n.sh - m0 : 0)), sp: at(fc.sp, tm), sd: dirWord(near(fc.sd, tm)), wh: at(fc.wh, tm), wp: null, wd: null, h: all == null ? null : Math.max(0, all + (all0 != null ? n.h - all0 : 0)), ap: null }; };
const rangeAt = (ctx, tm) => span2([-30, 0, 30].map(m => swellAt(ctx, tm + m * 60000)).filter(Boolean).map(p => shown(tot(p), ctx)), ctx);
const trendAt = (ctx, tm) => { const a = swellAt(ctx, tm + 45 * 60000), b = swellAt(ctx, tm - 45 * 60000); if (!a || !b) return ""; const x = shown(tot(a), ctx), y = shown(tot(b), ctx); return x > y ? "↑" : x < y ? "↓" : ""; };
// The wind at time tm: the reading of now when it is fresh, else the hourly forecast.
const km = ctx => ctx.units.system === "metric", spd = (x, ctx) => Math.round(km(ctx) ? x * 1.609 : x), wunit = ctx => (km(ctx) ? "km/h" : "mph");
const windAt = (ctx, tm) => { const d = ctx.state.d, w = d?.wind, f = d?.fw; if (!d) return null; const now = Math.abs(tm - ctx.now) < 20 * 60000;
  if (w && w.s != null && now && ctx.now - w.t < 45 * 60000) return w;
  const s = f ? at(f.s, tm) : null; if (s != null) return { s, g: at(f.g, tm), dir: near(f.d, tm) };
  return w && w.s != null && now && ctx.now - w.t <= 3 * HOUR ? w : null; };
// "SW 12–20 mph": speed to gusts.
const windStr = (w, ctx, short) => { if (!w || w.s == null) return null; const s = spd(w.s, ctx), g = w.g != null ? spd(w.g, ctx) : null;
  return (w.dir != null ? dirWord(w.dir) + " " : "") + s + (g != null && g > s ? "–" + g : "") + (short && km(ctx) ? "" : " " + wunit(ctx)); };
const windTrend = (ctx, tm) => { const a = windAt(ctx, tm + 30 * 60000), b = windAt(ctx, tm - 30 * 60000); if (!a || !b) return ""; const x = spd(a.s, ctx), y = spd(b.s, ctx); return x > y ? "↑" : x < y ? "↓" : ""; };
const parseTides =(tj, today) => (tj.predictions ?? []).map(p => { const [y, mo, d, h, mi] = p.t.match(/\d+/g).map(Number); return { t: localMs(y, mo, d, h, mi), h: +p.v, k: p.type === "H" ? 1 : p.type === "L" ? -1 : 0 }; })
  .filter(p => !isNaN(p.t) && !isNaN(p.h) && Math.abs(dayOf(p.t, TZ) - today) <= 1).sort((a, b) => a.t - b.t).slice(0, 16);

// Good to go? Boating on the bay (a small boat) goes by wind and chop; boarding at the beach by wave height and wind. "Dark" outside daylight.
const sunOf = (d, tm) => (d?.sun ?? []).find(x => dayOf(x[0], TZ) === dayOf(tm, TZ));
// A score out of 10 for the water itself, with a word. Bay: flat is 10, chop and wind take points off. Beach: clean 2 to 4.5 ft waves are 10, flat or blown out is low.
const score = (ctx, kind, tm) => { const w = windAt(ctx, tm); if (!w || w.s == null) return null; const g = w.g ?? w.s, in10 = n => Math.max(1, Math.min(10, Math.round(n)));
  // Set for a light 14 ft aluminum boat (Grumman, 9.9 hp): it feels chop early.
  if (kind === "bay") { const c = chop(w); let n = in10(10 - Math.max(0, c - FLAT) * 8 - Math.max(0, w.s - 5) * 0.4 - Math.max(0, g - 12) * 0.15);
    n = w.s >= 15 || g >= 20 || c >= 1 ? Math.min(n, 2) : w.s >= 10 || g >= 15 || c >= 0.5 ? Math.min(n, 6) : n;
    return { n, word: n <= 2 ? "Stay in" : c < FLAT ? "Flat" : w.s >= 10 || c >= 0.5 ? "Choppy" : "Light chop" }; }
  const p = swellAt(ctx, tm), h = p ? tot(p) : null; if (h == null) return null;
  const to = dirWord(w.dir), on = ["NE", "E", "SE", "S"].includes(to), off = ["W", "NW", "SW"].includes(to);
  const base = h < 0.5 ? 1 : h < 1 ? 2 : h < 1.5 ? 4 : h < 2 ? 7 : h <= 4.5 ? 10 : h <= 6 ? 7 : 2;
  let n = in10(base - (on ? Math.max(0, w.s - 6) * 0.4 : off ? Math.max(0, w.s - 14) * 0.35 : Math.max(0, w.s - 8) * 0.35));
  if (w.s >= 20) n = Math.min(n, 3);
  return { n, word: h < 0.5 ? "Flat" : h < 1 ? "Tiny" : h > 6 ? "Too big" : on && w.s >= 12 ? "Choppy" : w.s >= 20 ? "Windy" : n >= 8 ? "Good waves" : h < 1.5 ? "Small" : "Fair" }; };
const rate = (ctx, kind, tm) => { const x = sunOf(ctx.state.d, tm);
  if (x && (tm < x[0] - HOUR / 2 || tm > x[1] + HOUR / 4)) return "Dark";
  const r = score(ctx, kind, tm); return !r ? null : r.word === "Flat" && kind === "ocean" || r.word === "Tiny" ? "Small" : r.n >= 8 ? "Good" : r.n >= 4 ? "OK" : "Skip"; };
const outOf = r => (r ? r.n + "/10 · " + r.word : null);
const toneOf = r => tone(!r ? null : r.n >= 8 ? "Good" : r.n >= 4 ? "OK" : "Skip");
const tone = v => (v === "Good" ? accent : v === "OK" ? "#FFD166" : v === "Skip" ? "#FF8A80" : gray);
// The best score in the daylight of 1 day.
const dayBest = (ctx, kind, [rise, set]) => { let top = null; for (let tm = Math.ceil(rise / HOUR) * HOUR; tm <= set; tm += HOUR) { const r = score(ctx, kind, tm); if (r && (!top || r.n > top.n)) top = r; } return top; };
// The first run of the best daylight hours, today from now, else tomorrow.
const best = (ctx, kind) => { const d = ctx.state.d; for (const [rise, set] of d?.sun ?? []) { if (set <= ctx.now + HOUR) continue;
    const hs = []; for (let tm = Math.ceil(Math.max(rise, ctx.now) / HOUR) * HOUR; tm <= set; tm += HOUR) hs.push([tm, { Good: 2, OK: 1 }[rate(ctx, kind, tm)] ?? 0]);
    if (!hs.length) continue; const top = Math.max(...hs.map(h => h[1])), day = dayOf(rise, TZ) === dayOf(ctx.now, TZ) ? "Today" : formatOf(ctx.locale, { weekday: "short", timeZone: TZ }).format(new Date(rise));
    if (!top) return day + ": skip it"; let i = hs.findIndex(h => h[1] === top), j = i; while (hs[j + 1]?.[1] === top) j++;
    return day + " " + hourOf(hs[i][0], ctx) + (j > i ? "–" + hourOf(hs[j][0], ctx) : "") + (top === 1 ? " (OK)" : ""); }
  return "–"; };
const deg = (f, ctx) => (f == null ? "–" : Math.round(ctx.units.temperature === "celsius" ? (f - 32) / 1.8 : f) + (ctx.units.temperature === "celsius" ? "°C" : "°F"));
// What to wear and carry, by the water temperature (°F).
const gear = (kind, f) => { const suit = f == null ? "wetsuit" : f < 50 ? "5/4 hooded suit, boots, gloves" : f < 60 ? "4/3 wetsuit, boots" : f < 68 ? "3/2 wetsuit" : "rash guard";
  return kind === "bay" ? "Life jacket, whistle, dry bag" : suit[0].toUpperCase() + suit.slice(1); };

// Fishing: a score out of 10, from the boat in the bay or from the beach (surf). Moving tide, dawn or dusk, light wind, clouds and falling pressure help; hard wind and rain hurt. In the surf some waves help and big ones hurt. A rule of thumb, not a report of catches.
const fishScore = (ctx, tm, surf) => { const d = ctx.state.d, w = windAt(ctx, tm), turns = (surf ? d?.oturns ?? d?.tides : d?.turns ?? d?.bay) ?? []; if (!w || w.s == null || !turns.length) return null;
  const off = Math.min(...turns.map(p => Math.abs(p.t - tm))) / HOUR, sun = sunOf(d, tm), f = d.fw ?? {}, g = w.g ?? w.s, sea = surf ? swellAt(ctx, tm) : null, h = sea ? tot(sea) : null;
  const p0 = at(f.p, tm - 3 * HOUR), p1 = at(f.p, tm), fall = p0 != null && p1 != null ? p0 - p1 : 0;
  let n = 3 + (off >= 1.5 ? 3 : off >= 0.75 ? 2 : 0) + (sun && Math.min(Math.abs(tm - sun[0]), Math.abs(tm - sun[1])) <= 1.5 * HOUR ? 2 : 0)
    + (surf ? (w.s < 15 ? 0 : w.s >= 20 || g >= 28 ? -3 : -1) : w.s < 10 ? 1 : w.s >= 15 || g >= 20 ? -3 : 0) + (h == null ? 0 : h >= 1 && h <= 4 ? 1 : h > 5 ? -3 : 0)
    + (fall >= 1 ? 1 : fall <= -2 ? -1 : 0) + ((at(f.c, tm) ?? 0) >= 60 ? 1 : 0) - ((at(f.r, tm) ?? 0) >= 1 ? 2 : 0);
  const no = surf ? (h ?? 0) > 6 || w.s >= 25 || g >= 35 : (score(ctx, "bay", tm)?.n ?? 0) <= 2;   // too rough to go
  n = Math.max(1, Math.min(no ? 2 : 10, n));
  return { n, no, word: no ? "Too rough" : n >= 8 ? "Great" : n >= 6 ? "Good" : n >= 4 ? "Fair" : "Slow" }; };
// The sky of 1 hour as an icon with its name.
const skyOf = (ctx, tm) => { const f = ctx.state.d?.fw ?? {}, c = at(f.c, tm), r = near(f.r, tm), tp = at(f.t, tm), sun = sunOf(ctx.state.d, tm), night = sun && (tm < sun[0] || tm > sun[1]);
  return r != null && r >= 0.1 ? (tp != null && tp <= 33 ? ["cloud-snow", "Snow"] : ["cloud-rain", "Rain"]) : c == null ? null : c >= 70 ? ["cloud", "Cloudy"] : c >= 30 ? (night ? ["cloud-moon", "Some clouds"] : ["cloud-sun", "Some clouds"]) : night ? ["moon", "Clear"] : ["sun", "Sunny"]; };
// The score of 1 spot: the boat in the bay, the beach (surf) or crabbing from the boat.
const spotScore = (ctx, tm, spot) => { if (spot !== "crab") return fishScore(ctx, tm, spot === "surf"); const r = act(ctx, "crab", tm); return r && { ...r, no: r.n <= 2 }; };
// The best run of hours of 1 day, day or night. Hours too rough to go do not count.
const fishBest = (ctx, rise, spot) => { const hs = [], from = midnightOf(dayOf(rise, TZ)); for (let tm = Math.ceil(Math.max(from, ctx.now) / HOUR) * HOUR; dayOf(tm, TZ) === dayOf(rise, TZ); tm += HOUR) { const r = spotScore(ctx, tm, spot); if (r) hs.push([tm, r.n, r.no, r.word]); }
  if (!hs.length) return null; const ok = hs.filter(h => !h[2]); if (!ok.length) return { day: rise, n: 1, no: true, when: spot === "crab" ? (hs.find(h => h[3] !== "Dark") ?? hs[0])[3] : "Too rough" };
  const top = Math.max(...ok.map(h => h[1])); let i = ok.findIndex(h => h[1] === top), j = i; while (ok[j + 1]?.[1] === top && ok[j + 1][0] - ok[j][0] === HOUR) j++;
  return { day: rise, n: top, when: hourOf(ok[i][0], ctx) + (j > i ? "–" + hourOf(ok[j][0], ctx) : "") }; };
// New Jersey's 2026 saltwater rules (eregulations.com/newjersey), by month * 100 + day; b: from the boat in the bay, s: from the beach. Striped bass stay open all year in the ocean within 3 miles.
const FISH = [["Striped bass", "28–31 in · keep 1", 301, 1231, "b"], ["Striped bass", "28–31 in · keep 1", 101, 1231, "s"], ["Tautog", "15 in · keep 5", 1116, 1231, "bs"], ["Bluefish", "any size · keep 5", 101, 1231, "bs"], ["Winter flounder", "12 in · keep 2", 301, 1231, "b"]];

// What the 14 ft Grumman can do on the bay, each with its own score out of 10. Rules of thumb. Too rough or dark caps them all.
const ACTS = { cruise: "Cruise", fish: "Fishing", speed: "Speed", crab: "Crabbing", swim: "Swim" }, SHORT = { ...ACTS, fish: "Fish", crab: "Crab" };
const act = (ctx, key, tm) => { const r = score(ctx, "bay", tm), w = windAt(ctx, tm), d = ctx.state.d, sun = sunOf(d, tm), f = d?.water, c = chop(w) ?? 0; if (!r) return null;
  const to = n => Math.max(1, Math.min(10, Math.round(n))), dark = sun && (tm < sun[0] || tm > sun[1]);
  if (r.n <= 2) return { n: r.n, word: "Too rough" };
  if ((key === "crab" && f < 50 || key === "swim" && f < 60) && f != null) return { n: 1, word: "Too cold" };
  if (dark) return { n: 2, word: "Dark" };
  if (key === "cruise") return r;
  if (key === "fish") return fishScore(ctx, tm);
  if (key === "speed") { const n = to(10 - Math.max(0, c - FLAT) * 14 - Math.max(0, w.s - 6) * 0.4); return { n, word: n >= 8 ? "Smooth" : n >= 5 ? "Bumpy" : "Slow down" }; }
  if (f == null) return null;
  if (key === "crab") { const n = f < 50 ? 1 : to((f < 60 ? 3 : f < 70 ? 7 : 9) - Math.max(0, w.s - 8) * 0.4); return { n, word: f < 50 ? "Too cold" : n >= 8 ? "Great" : n >= 6 ? "Good" : "Slow" }; }
  const air = at(d.fw?.t, tm) ?? 70, n = f < 60 ? 1 : to((f < 68 ? 4 : f < 74 ? 7 : 10) - (air < 72 ? 2 : 0) - c * 4); return { n, word: f < 60 ? "Too cold" : n >= 8 ? "Great" : n >= 5 ? "Good" : "Chilly" }; };
// Why it has that score. parts: [what, points or null for a hard limit]; the points are those of the score above.
const LIKE = { rough: { cruise: "Like a dirt road full of potholes", fish: "Like threading a needle on a trampoline", speed: "Like hitting speed bumps at full speed", crab: "Like holding a kite string in a storm", swim: "Like swimming in a washing machine" },
  mid: { cruise: "Like a gravel road: doable but bumpy", fish: "Like a slow day at the store", speed: "Like a bumpy road, so ease off the gas", crab: "Like fishing with half the crabs asleep", swim: "Like a pool before the heater kicks in" },
  good: { cruise: "Like a freshly paved road", fish: "Like dinner time: they're feeding", speed: "Like an empty, smooth highway", crab: "Like the lunch rush: they're hungry", swim: "Like a warm, calm pool" } };
const whyAct = (ctx, key, tm) => { const r = act(ctx, key, tm); if (!r) return null;
  const w = windAt(ctx, tm), g = w.g ?? w.s, c = chop(w) ?? 0, d = ctx.state.d, f = d.water, fw = d.fw ?? {}, sun = sunOf(d, tm), u = " " + wunit(ctx), mph = x => spd(x, ctx) + u, wv = c < FLAT ? "flat water" : waveStr(c, ctx) + " chop", bay = score(ctx, "bay", tm), T0 = x => deg(x, ctx);
  const dark = sun && (tm < sun[0] || tm > sun[1]), cold = f != null && (key === "crab" && f < 50 || key === "swim" && f < 60), parts = [], add = (name, pts) => { if (pts == null || Math.abs(pts) >= 0.05) parts.push([name, pts]); };
  const out = (because, like, fix) => ({ ...r, parts, because, like, fix });
  const coldPart = () => add("Water " + T0(f) + (key === "crab" ? ": crabs are buried in the mud" : ": too cold to swim safely"), null), warm = key === "crab" ? "Water at " + T0(50) + " or warmer" : "Water at " + T0(60) + " or warmer";
  if (bay.n <= 2) { const hard = [w.s >= 15 && ["Wind " + mph(w.s), "stay in at " + mph(15)], g >= 20 && ["gusts " + mph(g), "stay in at " + mph(20)], c >= 1 && [wv, "stay in at " + ht(1, ctx) + " " + unit(ctx)]].filter(Boolean);
    hard.forEach(x => add(x[0][0].toUpperCase() + x[0].slice(1) + ": " + x[1], null)); if (!hard.length) add("Wind, gusts and chop add up", null); if (cold) coldPart();
    const txt = (hard.length ? hard.map(x => x[0]) : ["Wind " + mph(w.s), wv]).join(", ").replace(u + ", gusts", ", gusts"); return out(txt[0].toUpperCase() + txt.slice(1), LIKE.rough[key], "Wind under " + spd(15, ctx) + ", gusts under " + mph(20) + ", chop under " + ht(1, ctx) + " " + unit(ctx) + (cold ? ", and w" + warm.slice(1) : "")); }
  if (cold) { coldPart(); return out("Water is only " + T0(f), key === "crab" ? "Like bears: they sleep through winter" : "Like jumping into an ice bath", warm); }
  if (dark) { add("The sun is down: hard to see markers and other boats", null); return out("The sun is down", "Like riding a bike with no lights", "Go between sunrise and sunset"); }
  const like = LIKE[r.n >= 8 ? "good" : "mid"][key];
  if (key === "cruise" || key === "speed") { const fast = key === "speed"; add("Start", 10); add(wv[0].toUpperCase() + wv.slice(1), -Math.max(0, c - FLAT) * (fast ? 14 : 8)); add("Wind " + mph(w.s), -Math.max(0, w.s - (fast ? 6 : 5)) * 0.4);
    if (!fast) { add("Gusts " + mph(g), -Math.max(0, g - 12) * 0.15); if (r.n === 6) add("6 is the most with wind " + spd(10, ctx) + "+, gusts " + spd(15, ctx) + "+ or " + ht(0.5, ctx) + " " + unit(ctx) + " chop", null); }
    return out("Wind " + mph(w.s) + ", " + wv, like, r.n >= 9 ? null : "Lighter wind and flatter water"); }
  if (key === "fish") { const turns = (d.turns ?? d.bay) ?? [], off = Math.min(...turns.map(x => Math.abs(x.t - tm))) / HOUR, p0 = at(fw.p, tm - 3 * HOUR), p1 = at(fw.p, tm), fall = p0 != null && p1 != null ? p0 - p1 : 0, low = sun && Math.min(Math.abs(tm - sun[0]), Math.abs(tm - sun[1])) <= 1.5 * HOUR;
    const run = off >= 1.5 ? 3 : off >= 0.75 ? 2 : 0, wp = w.s < 10 ? 1 : w.s >= 15 || g >= 20 ? -3 : 0; add("Start", 3); parts.push([run ? "Tide is moving" : "Tide is barely moving", run]); parts.push([low ? "Near sunrise or sunset" : "Not near sunrise or sunset", low ? 2 : 0]); parts.push(["Wind " + mph(w.s), wp]);
    if (fall >= 1) add("Pressure dropping", 1); if (fall <= -2) add("Pressure rising fast", -1); if ((at(fw.c, tm) ?? 0) >= 60) add("Cloudy", 1); if ((at(fw.r, tm) ?? 0) >= 1) add("Rain", -2);
    return out((run ? "Tide is moving" : "Tide is barely moving") + (low ? ", sun is low" : ", wind " + mph(w.s)), like, r.n >= 9 ? null : [run < 3 && "a moving tide", !low && "sunrise or sunset", wp < 1 && "wind under " + mph(10)].filter(Boolean).join(", ").replace(/^./, x => x.toUpperCase()) || null); }
  if (key === "crab") { add("Water " + T0(f), f < 60 ? 3 : f < 70 ? 7 : 9); add("Wind " + mph(w.s), -Math.max(0, w.s - 8) * 0.4); return out("Water " + T0(f) + ", wind " + mph(w.s), like, r.n >= 9 ? null : f < 70 ? "Water at " + T0(70) + " or warmer" : "Wind under " + mph(8)); }
  const air = at(fw.t, tm) ?? 70; add("Water " + T0(f), f < 68 ? 4 : f < 74 ? 7 : 10); if (air < 72) add("Air " + T0(air), -2); add(wv[0].toUpperCase() + wv.slice(1), -c * 4);
  return out("Water " + T0(f) + ", " + wv, like, r.n >= 9 ? null : [f < 74 && "water at " + T0(74) + " or warmer", air < 72 && "air at " + T0(72) + " or warmer", c >= FLAT && "flat water"].filter(Boolean).join(", ").replace(/^./, x => x.toUpperCase()) || null); };
const $ = id => document.getElementById(id), MIN = 60000, KEY = "surf-and-tides-";
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const keep = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };
const read = (k, or) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? or; } catch { return or; } };
const st = { tab: read("tab", "bay"), day: 0, mins: null, act: "cruise", spot: "boat", plan: "fish", failed: [], busy: false };
const ctx = { locale: "en-US", units: { system: "us", hours: 12, temperature: "fahrenheit" }, state: { d: read("data", null) }, now: Date.now() };
const HUES = { ocean: "#4FE0D0", bay: "#FFD166", boat: "#8DB8FF", fish: "#FFA45C", plan: "#9BE37A" };
const ICONS = { ocean: ["Ocean", "M2 9c3-4 6-4 8 0s5 4 8 0 3-2 4-2M2 16c3-4 6-4 8 0s5 4 8 0 3-2 4-2"], bay: ["Bay", "M12 3v13M12 4c5 3 7 7 7 11h-7M10 7c-3 3-5 5-5 8h5M3 18h18l-3 3H6z"], boat: ["Boat", "M2 12h20l-4 7H6zM5 12V7h5v5M5 9H2v5"], fish: ["Fish", "M3 12c4-6 11-6 15 0-4 6-11 6-15 0zM18 12l4-4v8zM7.500 11.500h.01"], plan: ["Plan", "M5 5h14v16H5zM9 3h6v4H9zM8.500 13l2.500 2.500 4.500-5"] };

// NOAA's own tide predictions, saved 2026-12-23, so the tides show even with no internet. [ocean, bay], as YYMMDDhhmm:hundredths of a foot.
const SAVED = ["2612220517:497 2612221156:-38 2612221747:351 2612222342:-59 2612230612:523 2612231251:-63 2612231844:363 2612240036:-74 2612240707:537 2612241342:-78 2612241940:373 2612250130:-79 2612250759:537 2612251433:-83 2612252033:379 2612260223:-73 2612260851:521 2612261524:-77 2612262128:381 2612270319:-55 2612270945:492 2612271618:-65 2612272225:381 2612280419:-30 2612281040:454 2612281711:-49 2612282322:380 2612290521:-6 2612291135:412 2612291804:-32 2612300019:379 2612300624:17 2612301230:370 2612301855:-14 2612310117:378 2612310728:34 2612311328:333 2612311944:1 2701010213:383 2701010832:42 2701011427:306 2701012038:13 2701020311:388 2701020934:42 2701021527:290 2701022130:20 2701030402:396 2701031030:36 2701031620:284 2701032218:20 2701040449:406 2701041121:25 2701041708:285 2701042304:15 2701050534:416 2701051207:13 2701051755:290 2701052347:9 2701060616:425 2701061249:1 2701061839:297 2701070029:2 2701070657:432 2701071327:-8 2701071919:304 2701080107:-2 2701080735:433 2701081402:-13 2701081957:309 2701090144:-1 2701090810:428 2701091435:-13 2701092033:312 2701100219:5 2701100844:416 2701101508:-10 2701102109:314 2701110255:14 2701110918:400 2701111541:-5 2701112145:317 2701120334:25 2701120953:380 2701121617:-1 2701122223:324", "2612220220:-11 2612220752:213 2612221522:-14 2612222026:168 2612230315:-17 2612230846:223 2612231617:-23 2612232119:175 2612240412:-22 2612240938:227 2612241710:-29 2612242213:180 2612250508:-24 2612251031:225 2612251801:-32 2612252308:181 2612260602:-22 2612261125:218 2612261850:-31 2612270005:181 2612270654:-17 2612271221:207 2612271939:-26 2612280104:180 2612280748:-9 2612281318:194 2612282029:-19 2612290201:179 2612290845:2 2612291414:180 2612292123:-10 2612300256:177 2612300949:10 2612301507:166 2612302219:-2 2612310348:176 2612311055:15 2612311600:154 2612312312:3 2701010436:174 2701011155:15 2701011651:144 2701020006:7 2701020530:172 2701021252:14 2701021749:138 2701030056:9 2701030625:173 2701031344:10 2701031848:136 2701040143:9 2701040717:176 2701041431:6 2701041941:139 2701050228:8 2701050803:180 2701051516:2 2701052028:143 2701060312:7 2701060846:183 2701061600:-2 2701062110:146 2701070356:6 2701070925:184 2701071642:-5 2701072150:149 2701080439:4 2701081003:184 2701081721:-7 2701082229:150 2701090520:5 2701091039:181 2701091758:-8 2701092306:149 2701100558:6 2701101113:176 2701101832:-7 2701102343:148 2701110634:8 2701111148:170 2701111904:-5 2701120020:148 2701120708:11 2701121224:163 2701121935:-3"].map(s => s.split(" ").map(x => { const n = i => +x.slice(i, i + 2), h = +x.slice(11) / 100; return { t: localMs(2000 + n(0), n(2), n(4), n(6), n(8)), h, k: h > 1 ? 1 : -1 }; }));
// Sunrise and sunset worked out from the date, for when the forecast is missing (good to a few minutes).
const sunCalc = day => { const R = Math.PI / 180, n = day - 10957 + 74.21 / 360, M = (357.5291 + 0.98560028 * n) * R, L = M + (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * R + 282.9372 * R, noon = n + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L), dec = Math.asin(Math.sin(L) * Math.sin(23.44 * R)), w = Math.acos((Math.sin(-0.833 * R) - Math.sin(39.62 * R) * Math.sin(dec)) / (Math.cos(39.62 * R) * Math.cos(dec))) / (2 * Math.PI), ms = x => (x + 10957.5) * DAY; return [ms(noon - w), ms(noon + w)]; };
const fill = d => { const t0 = dayOf(ctx.now, TZ), good = a => a?.length && a[0].t < ctx.now && a[a.length - 1].t > ctx.now + DAY; d = { reads: [], ...d };
  for (const [k, u, i] of [["tides", "oturns", 0], ["bay", "turns", 1]]) if (!good(d[k])) { d[k] = SAVED[i]; d[u] = SAVED[i].map(p => ({ t: p.t })); }
  const have = d.sun ?? []; d.sun = Array.from({ length: 9 }, (_, i) => have.find(x => dayOf(x[0], TZ) === t0 - 1 + i) ?? sunCalc(t0 - 1 + i)); if (d.fw && at(d.fw.s, ctx.now) == null) d.fw = d.fc = undefined; return d; };
const live = () => !!ctx.state.d?.fw, framed = (() => { try { return self !== top; } catch { return true; } })();
const WAIT = () => st.busy ? "Loading wind and waves…" : framed ? "Wind and waves are blocked in this preview. Open the app in Safari or Chrome to get them." : "Wind and waves didn't load. Check your internet, then tap refresh.";

// ---------- Data. Each source may fail alone; the last good answer stays.
const get = (u, kind = "json") => fetch(u, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }).then(r => { if (!r.ok) throw Error(r.status); return r[kind](); });
const tideList = j => { if (!j.predictions?.length) throw Error("empty"); return j.predictions.map(p => { const [y, mo, d, h, mi] = p.t.match(/\d+/g).map(Number); return { t: localMs(y, mo, d, h, mi), h: +p.v, k: p.type === "H" ? 1 : -1 }; }).filter(p => p.t && !isNaN(p.h)).sort((a, b) => a.t - b.t); };
// The backup when Open-Meteo is down: the National Weather Service's own hourly numbers for this spot.
const GRID = "https://api.weather.gov/gridpoints/PHI/85,68";
const gridWind = (p, d) => { const run = (k, f) => { const v = p[k]?.values ?? []; if (!v.length) return null; const t0 = Math.floor(Date.parse(v[0].validTime.split("/")[0]) / HOUR) * HOUR, out = [];
    for (const x of v) { const [a, dur] = x.validTime.split("/"), m = dur.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/), h0 = Math.round((Date.parse(a) - t0) / HOUR), n = (+(m?.[1] ?? 0)) * 24 + (+(m?.[2] ?? 0)) || 1; for (let i = 0; i < n && h0 + i < 240; i++) out[h0 + i] = x.value == null ? null : Math.round(f(x.value) * 100) / 100; }
    return { t0, v: Array.from(out, x => x ?? null) }; };
  const mph = x => x * 0.621371, fw = { s: run("windSpeed", mph), g: run("windGust", mph), d: run("windDirection", x => x), t: run("temperature", x => x * 1.8 + 32), c: run("skyCover", x => x) };
  if (at(fw.s, ctx.now) == null) throw Error("empty"); d.fw = fw; d.windAt = ctx.now; d.wind = { s: at(fw.s, ctx.now), g: at(fw.g, ctx.now), dir: near(fw.d, ctx.now), t: ctx.now }; d.air = at(fw.t, ctx.now); };
async function load() {
  if (st.busy) return; st.busy = true; ctx.now = Date.now(); say("");
  const today = dayOf(ctx.now, TZ), span = "&begin_date=" + ymd(today - 1) + "&end_date=" + ymd(today + 7), old = ctx.state.d ?? {}, d = { reads: [], ...old }, failed = [];
  const job = (name, p, use) => p.then(use).catch(() => failed.push(name));
  await Promise.all([
    job("ocean tides", get(TIDES + STATION + span), j => { d.tides = tideList(j); d.oturns = d.tides.map(p => ({ t: p.t })); }),
    job("bay tides", get(TIDES + BAY + span), j => { d.bay = tideList(j); d.turns = d.bay.map(p => ({ t: p.t })); }),
    job("wind and weather", get(WIND).then(j => { if (!j.hourly?.time?.length) throw Error("empty"); return j; }).then(j => { const c = j.current ?? {}, h = j.hourly, s = k => series(h.time, h[k]);
      d.windAt = ctx.now; d.wind = { s: num(c.wind_speed_10m), g: num(c.wind_gusts_10m), dir: num(c.wind_direction_10m), t: Math.min(toMs(c.time), ctx.now) }; d.air = num(c.temperature_2m);
      d.fw = { s: s("wind_speed_10m"), g: s("wind_gusts_10m"), d: s("wind_direction_10m"), t: s("temperature_2m"), p: s("pressure_msl"), c: s("cloud_cover"), r: s("precipitation") };
      const sun = (j.daily?.sunrise ?? []).map((r, i) => [toMs(r), toMs(j.daily.sunset[i])]).filter(x => x[1] > x[0]); if (sun.length) d.sun = sun; }).catch(() => get(GRID).then(j => gridWind(j.properties, d))), () => {}),
    job("ocean waves", get(MARINE), j => { const h = j.hourly, ft = k => series(h.time, h[k].map(x => (x == null ? null : x * M2FT)));
      d.fc = { sh: ft("swell_wave_height"), sp: series(h.time, h.swell_wave_period), sd: series(h.time, h.swell_wave_direction), wh: ft("wind_wave_height"), h: ft("wave_height") }; }),
    job("weather warnings", getWarn(), w => { d.warn = w; d.warnAt = ctx.now; }),
    job("marine forecast", get(CWF), j => { d.marine = readMarine(j); }),
    job("water temperature", get(WATER), j => { const v = num(j.data?.[0]?.v); if (v == null) throw Error(); d.water = v; }),
    // Browsers may refuse the buoy's file. Then the wave forecast stands alone.
    get(SPEC, "text").then(s => { d.reads = s.split("\n").filter(l => l.trim() && l.trim()[0] !== "#").map(l => l.trim().split(/\s+/)).filter(c => c.length >= 14).map(c => ({ t: Date.UTC(+c[0], c[1] - 1, +c[2], +c[3], +c[4]), sh: num(c[6]), sp: num(c[7]), sd: POINTS.includes(c[10]) ? c[10] : null, wh: num(c[8]), h: num(c[5]) }))
      .filter(r => r.t && r.sh != null && ctx.now - r.t < 2 * DAY).sort((a, b) => b.t - a.t).slice(0, 100).map(r => ({ ...r, sh: r.sh * M2FT, wh: r.wh == null ? null : r.wh * M2FT, h: r.h == null ? null : r.h * M2FT })); }).catch(() => { d.reads = (d.reads ?? []).filter(r => ctx.now - r.t < 6 * HOUR); }),
  ]);
  st.failed = failed; st.busy = false;
  if (!failed.length) d.at = ctx.now; if (failed.length < 7) keep("data", d); ctx.state.d = fill(d);
  const old2 = live() && failed.includes("wind and weather");
  say(!failed.length ? "" : !live() ? "Tides are real NOAA predictions. " + WAIT() : old2 ? "Couldn't get new wind numbers. These are the last ones it got" + (ctx.state.d.at ? ", from " + dayWord(dayOf(ctx.state.d.at, TZ)) + " " + clock(ctx.state.d.at, ctx) : "") + "." : "Couldn't update: " + failed.join(", ") + ".");
  draw(); strip(); marine(); tell();
}
// The refresh button spins, says how it went, and picks up a newer version of the site if there is one.
let turning = false, toastT = 0; const toast = t => { $("toast").textContent = t; $("toast").classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("show"), 3500); };
const refresh = async () => { if (turning) return; turning = true; $("refresh").classList.add("spin"); $("refresh").setAttribute("aria-label", "Refreshing"); toast("Getting new numbers…"); const t0 = Date.now();
  try { const page = await fetch("./?v=" + t0, { cache: "no-store" }).then(r => r.ok ? r.text() : "").catch(() => ""), v = page.match(/const BUILD = "(\w+)"/)?.[1]; if (v && v !== BUILD && read("tried", "") !== v) { keep("tried", v); toast("New version. Loading it…"); location.replace("./?v=" + v); return; }
    while (st.busy) await new Promise(r => setTimeout(r, 200)); await load(); await new Promise(r => setTimeout(r, Math.max(0, 700 - (Date.now() - t0)))); toast(st.failed.length > 5 ? "Couldn't connect. Check your internet." : st.failed.length ? "Updated, but some numbers didn't load" : "Updated " + clock(Date.now(), ctx)); }
  finally { turning = false; $("refresh").classList.remove("spin"); $("refresh").setAttribute("aria-label", "Refresh"); } };
const say = s => { $("note").textContent = s; };

// ---------- Alerts. ANZ451 is the ocean and inlets off LBI, NJZ026 is coastal Ocean County.
const NWS = "https://api.weather.gov/alerts/active?zone=ANZ451,NJZ026";
const getWarn = () => get(NWS).then(j => { if (!Array.isArray(j.features)) throw Error("empty"); return j.features.map(f => f.properties).filter(p => p.status === "Actual" && p.messageType !== "Cancel").map(p => ({ ev: String(p.event), from: Date.parse(p.onset ?? p.effective), to: Date.parse(p.ends ?? p.expires), rank: ["Extreme", "Severe", "Moderate"].indexOf(p.severity) })).filter(w => w.to > 0); });
const sea = ev => /Gale|Storm W|Small Craft|Marine|Hurricane|Tropical|Thunder|Tornado|Wind|Freezing Spray|Hazardous Seas/.test(ev);
const warns = () => { const best = {}; for (const w of ctx.state.d?.warn ?? []) if (w.to > ctx.now && !(best[w.ev]?.to >= w.to)) best[w.ev] = w; return Object.values(best).sort((a, b) => sea(b.ev) - sea(a.ev) || a.from - b.from); };
const when = tm => dayWord(dayOf(tm, TZ)).replace("Today", "today") + " " + clockShort(tm);
const warnSpan = w => ((w.from > ctx.now ? when(w.from) + " to " : "Now until ") + when(w.to)).replace(/^t/, "T");
const doIt = ev => (sea(ev) ? "Stay off the water." : /Flood/.test(ev) ? "Low roads near the bay can flood." : /Rip|Surf|Beach/.test(ev) ? "Stay out of the ocean." : "Check the forecast before you go out.");
const KINDS = { warn: ["Safety warnings", "Gale, small craft, storm, rip current and flood warnings, and when each one is over"], tide: ["Extra high tides", "Before a tide of 5.2 ft or more at the ocean"], rough: ["Bay getting rough", "When it will get too rough for a small boat, and when it calms down"], waves: ["Good beach days", "When the waves score 8 or more"], fish: ["Good fishing", "When fishing scores 8 or more"], boat: ["Good boating", "When the bay scores 8 or more"] };
const partsHour = tm => (tm - midnightOf(dayOf(tm, TZ))) / HOUR;
// What is worth telling right now (GitHub runs this, see alerts.js). Each has a key, so it is told once. At night only what can't wait.
const notices = () => { const sent = read("sent", {}); return allNotices().filter(n => n.keys.some(k => !sent[k])); };
const allNotices = () => { const d = ctx.state.d, now = ctx.now, out = [], day = today(), h = partsHour(now), night = h < 7 || h >= 22, sent = read("sent", {});
  const fresh = warns().map(w => ({ ...w, key: "w|" + w.ev + "|" + w.to })).filter(w => !sent[w.key] && (!night || (w.rank >= 0 && w.rank < 2 && !/Watch/.test(w.ev))));
  if (fresh.length > 2) out.push({ kind: "warn", keys: fresh.map(w => w.key), title: fresh.length + " weather warnings for LBI", body: fresh.map(w => w.ev).join(", ") + ". " + (fresh.some(w => sea(w.ev)) ? "Stay off the water." : "Open the site to see when."), urgent: true });
  else for (const w of fresh) out.push({ kind: "warn", keys: [w.key], title: w.ev, body: warnSpan(w) + ". " + doIt(w.ev), urgent: true });
  if (night) return out;
  // A warning we told about that is gone from the live list: it ended or was canceled. Only from a list read just now.
  if (now - (d.warnAt ?? 0) < 15 * MIN) { const told = {}, still = warns(); for (const k of Object.keys(sent)) { const [a, ev, to] = k.split("|"); if (a === "w" && !(told[ev] >= +to)) told[ev] = +to; }
    const over = Object.entries(told).filter(([ev, to]) => !still.some(w => w.ev === ev) && now - to < 12 * HOUR && !sent["o|" + ev + "|" + to]);
    if (over.length) out.push({ kind: "warn", keys: over.map(([ev, to]) => "o|" + ev + "|" + to), title: over.length > 1 ? over.length + " warnings are over" : over[0][0] + " is over", body: (over.length > 1 ? over.map(x => x[0]).join(", ") + ". " : "") + (still.length ? "Still active: " + still.map(w => w.ev).join(", ") + "." : "No warnings right now. Water can stay rough for a while, so check before you go.") }); }
  // An extra high tide: told the evening before a morning one, else up to 4 hours ahead.
  const hi = (d.tides ?? []).find(p => p.k > 0 && p.h >= 5.2 && p.t > now && (p.t - now <= 4 * HOUR || (h >= 17 && p.t - now <= 16 * HOUR)));
  if (hi) out.push({ kind: "tide", keys: ["t|" + hi.t], title: "Extra high tide " + when(hi.t), body: hi.h.toFixed(1) + " ft at the ocean. Keep your stuff far up the beach, and watch for water on low roads." });
  if (!live() || now - (d.windAt ?? 0) > 2 * HOUR) return out;   // no guesses from old wind
  const s = sunOf(d, now), bay = tm => score(ctx, "bay", tm);
  if (s && now > s[0] - HOUR && now < s[1] && (bay(now)?.n ?? 0) > 2) for (let tm = Math.ceil(now / HOUR) * HOUR; tm <= Math.min(s[1], now + 6 * HOUR); tm += HOUR) if ((bay(tm)?.n ?? 9) <= 2) { const w = windAt(ctx, tm); out.push({ kind: "rough", keys: ["r|" + day], title: "Bay gets too rough around " + clockShort(tm), body: "Wind " + Math.round(w.s) + " mph, gusts " + Math.round(w.g ?? w.s) + ". Get small boats back to the dock before then.", urgent: true }); break; }
  // It was too rough earlier today and it has settled, with time left to use it.
  if (s && now > s[0] && s[1] - now > 1.5 * HOUR && !warns().some(w => sea(w.ev) && w.from < now + 12 * HOUR) && [0, 1, 2].every(i => (bay(now + i * HOUR)?.n ?? 0) >= 4)) for (let tm = now - HOUR; tm >= s[0]; tm -= HOUR) if ((bay(tm)?.n ?? 9) <= 2) { const w = windAt(ctx, now); out.push({ kind: "rough", keys: ["c|" + day], title: "The bay has calmed down", body: "Wind " + Math.round(w.s) + " mph, gusts " + Math.round(w.g ?? w.s) + ". Bay is " + bay(now).n + "/10. Sunset is " + clock(s[1], ctx) + "." }); break; }
  // Good days: tomorrow's in the evening, today's in the morning if it wasn't told. Never while a warning covers it.
  const on = h >= 17 && h < 21 ? day + 1 : h < 11 ? day : null; if (on == null) return out;
  const say = on === day ? "today" : "tomorrow", top = ks => ks.map(k => ({ k, b: bestRun(on, PLANS[k][1], true) })).filter(x => x.b?.n >= 8 && !warns().some(w => w.from < midnightOf(on + 1) && w.to > midnightOf(on))).sort((a, b) => b.b.n - a.b.n)[0];
  const wv = top(["board"]), l = wv && surfLook(wv.b.from); if (l) out.push({ kind: "waves", keys: ["wv|" + on], title: "Good waves " + say, body: l.label + ", " + l.h.toFixed(1) + " ft. Best " + runStr(wv.b) + "." + (d.water != null ? " Water " + deg(d.water, ctx) + "." : "") });
  const fi = top(["fish", "surf"]); if (fi) out.push({ kind: "fish", keys: ["f|" + on], title: "Good fishing " + say, body: (fi.k === "surf" ? "From the beach" : "On the bay") + ", " + fi.b.n + "/10. Best " + runStr(fi.b) + "." });
  const bo = top(["cruise"]); if (bo) out.push({ kind: "boat", keys: ["b|" + on], title: "Good boating " + say, body: "Bay " + bo.b.n + "/10. Best " + runStr(bo.b) + "." + (d.water < 60 ? " Cold water, so wear a life jacket." : "") });
  return out; };

// ---------- Who gets them. OneSignal keeps the list of devices that tapped Accept. Its App ID is in alerts-id.txt and is no secret.
const phoneApple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), standalone = navigator.standalone || matchMedia("(display-mode:standalone)").matches;
// What is going on right now, for the Alerts tab.
const nowList = () => { const d = ctx.state.d, now = ctx.now, ws = warns(), rows = ws.map(w => [w.ev, (w.from > now ? "Starts " + when(w.from) + ", until " : "On now until ") + when(w.to) + ". " + doIt(w.ev), w.from > now ? "OK" : "Skip", w.from > now ? "Coming" : "Active"]);
  const b = d && live() ? score(ctx, "bay", now) : null, w = windAt(ctx, now), s = d && sunOf(d, now), stale = !d?.warnAt || now - d.warnAt > HOUR;
  if (b) { const rough = b.n <= 2; let next = null; if (!rough) for (let tm = Math.ceil(now / HOUR) * HOUR; tm <= now + 12 * HOUR; tm += HOUR) if ((score(ctx, "bay", tm)?.n ?? 9) <= 2) { next = tm; break; } let ends = null; if (rough) for (let tm = Math.ceil(now / HOUR) * HOUR; tm <= now + 48 * HOUR; tm += HOUR) if ((score(ctx, "bay", tm)?.n ?? 0) > 2) { ends = tm; break; }
    const held = ws.some(w => sea(w.ev) && w.from < now + 12 * HOUR); if (held) ends = null;
    rows.push(["Bay", "Wind " + Math.round(w.s) + " mph, gusts " + Math.round(w.g ?? w.s) + ". " + (rough ? "Too rough for small boats" + (ends ? ". Should ease around " + when(ends) : "") : next ? "Gets too rough around " + when(next) : held ? "Stay off while the warnings last" : "No rough water in the next 12 hours") + ".", rough || held ? "Skip" : next || b.n < 7 ? "OK" : "Good", held && !rough ? "Warnings" : rough ? "Too rough" : b.word]); }
  const hi = (d?.tides ?? []).find(p => p.k > 0 && p.h >= 5.2 && p.t > now && p.t - now < DAY); if (hi) rows.push(["Extra high tide", hi.h.toFixed(1) + " ft at the ocean, " + when(hi.t) + ".", "OK", "Coming"]);
  return `<h2 style="margin-top:4px">Happening now</h2>${stale ? '<p class="small" style="color:var(--ok)">The warning list couldn\'t be checked just now, so one may be missing.</p>' : ws.length ? "" : '<p class="Good"><b>No weather warnings right now</b></p>'}<div class="rows">${rows.map(r => `<div style="align-items:flex-start"><span style="flex:1"><b style="text-align:left">${esc(r[0])}</b><br><span class="small dim">${esc(r[1])}</span></span><b class="${r[2]} small" style="flex:none">${esc(r[3])}</b></div>`).join("")}</div>${stale ? "" : `<p class="dim small">Warnings checked ${when(d.warnAt)}.</p>`}`; };
let OS = null, ready = false, broken = false, panel = false, local = false;   // local: no App ID yet, so the open page sends them itself
const allowed = () => "Notification" in window && Notification.permission === "granted";
const isOn = () => (working || (!local && read("pending", false)) ? false : local ? read("localOn", false) && allowed() : !!OS?.User.PushSubscription.optedIn), wants = k => read("alerts", {})[k] !== false;
async function alertsInit() { if (framed || !location.protocol.startsWith("http")) return; let id = ""; try { id = (await get("alerts-id.txt", "text")).trim(); } catch {} if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) { local = ready = true; strip(); tell(); return; }
  ready = true; strip(); if (phoneApple && !standalone) return;   // a tab on an iPhone can't ask
  const dir = location.pathname.replace(/[^/]*$/, ""); window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async o => { try { await o.init({ appId: id, serviceWorkerPath: dir.slice(1) + "sw.js", serviceWorkerParam: { scope: dir }, autoResubscribe: true, welcomeNotification: { title: "You're signed up", message: "We'll tell you about warnings and good days at LBI." } }); OS = o; o.User.PushSubscription.addEventListener("change", () => strip()); if ((read("localOn", false) || read("pending", false)) && allowed()) finish(); } catch { broken = true; } strip(); });
  const x = document.createElement("script"); x.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"; x.defer = true; x.onerror = () => { broken = true; strip(); }; document.head.append(x); }
const tagAll = () => OS.User.addTags(Object.fromEntries(Object.keys(KINDS).map(k => [k, wants(k) ? "1" : "0"])));
const pop = async (title, body, tag) => { const o = { body, tag, icon: "icon-192.png", badge: "icon-192.png", renotify: true, data: { local: true } }; try { await navigator.serviceWorker.register("sw.js"); const r = await Promise.race([navigator.serviceWorker.ready, new Promise(x => setTimeout(x, 5000))]); if (!r) throw 0; await r.showNotification(title, o); return true; } catch { try { new Notification(title, { body, tag, icon: o.icon }); return true; } catch { return false; } } };
let telling = false; const tell = async () => { if (!local || !isOn() || telling) return; telling = true; try { for (const n of notices()) if (wants(n.kind) && await pop(n.title, n.body, n.keys[0])) { const x = read("sent", {}); for (const k of n.keys) x[k] = ctx.now; keep("sent", Object.fromEntries(Object.entries(x).filter(e => ctx.now - e[1] < 10 * DAY))); } } finally { telling = false; } };
const accept = async () => { if (local) { try { if (await Notification.requestPermission() === "granted") { keep("localOn", true); keep("asked", true); strip(); await pop("Notifications are on", "We'll tell you about warnings and good days at LBI.", "hello"); tell(); } } catch { broken = true; } return strip(); }
  // Ask in the same instant as the tap: iPhones drop the question if anything runs first. OneSignal signs the device up after that.
  if (allowed() && OS) return finish();
  let answer; try { answer = Notification.requestPermission(); } catch { trouble = "This phone didn't let the site ask."; return strip(); }
  answer = await answer; if (answer !== "granted") { trouble = answer === "denied" ? "" : "The question didn't get an answer. Tap Accept again, then Allow."; return strip(); }
  keep("pending", true); trouble = ""; working = true; strip(); if (OS) finish(); };
let trouble = "", working = false;
// OneSignal only writes its problems to the console, so keep the last few to show if a sign-up fails.
const notes = []; for (const k of ["error", "warn"]) { const was = console[k]?.bind(console); console[k] = (...a) => { try { notes.push(a.map(x => x?.message ?? x?.name ?? (typeof x === "string" ? x : JSON.stringify(x))).join(" ").slice(0, 140)); if (notes.length > 6) notes.shift(); } catch {} was?.(...a); }; }
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error("took too long")), ms))]);
const pushMade = async () => { try { const r = await within(navigator.serviceWorker.getRegistration(), 3000); return !!(await within(r?.pushManager?.getSubscription() ?? Promise.resolve(null), 3000)); } catch { return false; } };
// Signed up means: this phone has a push address and OneSignal has it. Its ID can come late, so it isn't needed.
const finish = async () => { if (finishing) return; finishing = working = true; strip(); const S = OS.User.PushSubscription; let step = "start", made = false;
  const go = async (name, f, ms) => { step = name; try { await within(Promise.resolve().then(f), ms); } catch (e) { notes.push(name + ": " + (e?.message ?? e)); } };
  await go("permission", () => OS.Notifications.requestPermission(), 20000); if (!S.optedIn) await go("opt in", () => S.optIn(), 10000);
  for (let i = 0; i < 20 && !made; i++) { made = S.optedIn && !!(S.id || S.token) && await pushMade(); if (!made) await new Promise(r => setTimeout(r, 500)); }
  if (made) { try { tagAll(); } catch {} keep("asked", true); keep("pending", false); keep("localOn", false); trouble = ""; }
  else trouble = "You said yes, but signing up didn't finish. Send Claude a picture of this: [" + [Notification.permission, "in " + S.optedIn, "id " + !!S.id, "token " + !!S.token, "push " + await pushMade(), "sw " + !!navigator.serviceWorker?.controller, standalone ? "app" : "tab", ...notes.slice(-4)].join(" | ") + "]";
  finishing = working = false; strip(); };
let finishing = false;
const strip = () => { const ws = warns(), on = isOn(), first = ready && !on && !panel && !read("asked", false), denied = "Notification" in window && Notification.permission === "denied";
  $("bell").style.display = ""; $("bellnum").textContent = ws.length || ""; const y = $("ask").firstChild?.scrollTop ?? 0; $("bell").classList.toggle("on", on); $("belltext").textContent = on ? "Alerts on" : "Alerts"; $("bell").setAttribute("aria-label", "Alerts, " + (ws.length ? ws.length + " active" : "none active") + (on ? ", notifications on" : ""));
  $("alerts").innerHTML = ws.length ? `<div class="card bad"><b>${ws.length > 1 ? ws.length + " weather warnings" : "Weather warning"}</b><div class="rows">${ws.map(w => `<div><span>${esc(w.ev)}</span><b class="small">${warnSpan(w)}</b></div>`).join("")}</div>${ws.some(w => sea(w.ev)) ? '<p style="margin-top:6px">Stay off the water while these last, even if a score looks good.</p>' : ""}</div>` : "";
  const tab = phoneApple && !standalone, how = tab ? "iPhones only allow this from your Home Screen:<br>1. Tap Share, then Add to Home Screen<br>2. Open Surf and Tides from the new icon<br>3. Tap Accept" : !("Notification" in window) ? "This browser can't show notifications. Try Chrome or Safari." : broken ? "Something is stopping notifications, maybe an ad blocker. Turn it off for this site and reload." : denied && phoneApple ? "Notifications are blocked. On your iPhone, open Settings, then Notifications, then Surf and Tides, and turn on Allow Notifications." : denied ? "Notifications are blocked. Click the icon at the left of the web address, set Notifications to Allow, then reload." : "";
  const fine = local ? '<p class="dim small">For now they come while this site is open. They can be late, so never count on them in an emergency. Turn them off any time with the bell.</p>' : '<p class="dim small">They can come late or not at all, so never count on them in an emergency. OneSignal stores an ID for this device to send them. Turn them off any time with the bell.</p>';
  const buttons = on ? '<button class="btn go" id="askdone">Done</button><button class="btn" id="askoff">Turn notifications off</button>' : (how || !ready ? "" : `<button class="btn go" id="askyes" ${working ? "disabled" : ""}>${working ? "Signing up…" : trouble ? "Try again" : "Accept"}</button>`) + `<button class="btn" id="askno">${how || !ready ? "Close" : "Decline"}</button>`;
  const ask = `<p>Get told about weather warnings, extra high tides, rough water, and good days for waves, fishing and boating at LBI. You also get told when a danger is over.</p>${how || trouble ? `<p style="color:var(--ok)" role="status">${how || trouble}</p>` : ""}${fine}`;
  $("ask").innerHTML = !(first || panel) ? "" : `<div class="sheet" role="dialog" aria-labelledby="askh"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h2 id="askh" style="margin:0">${panel ? "Alerts" : "Allow notifications?"}</h2>${panel ? '<button id="askx" aria-label="Close" style="width:44px;height:44px;margin:-8px -10px -8px 0;font-size:26px">×</button>' : ""}</div>${panel ? nowList() + (ready ? `<h2 style="margin-top:22px">${on ? "Notify me about" : "Allow notifications?"}</h2>` : "") : ""}${on ? `<div class="rows">${Object.entries(KINDS).map(([k, [n, t]]) => `<label class="tog"><span>${n}<br><span class="dim small">${t}</span></span><input type="checkbox" data-alert="${k}" ${wants(k) ? "checked" : ""}></label>`).join("")}</div>${fine}` : ready ? ask : ""}<div class="field" style="margin-top:14px">${buttons}</div></div>`;
  if (y && $("ask").firstChild) $("ask").firstChild.scrollTop = y; };

// ---------- The marine forecast, read and shortened right here on the page.
const CWF = "https://api.weather.gov/products/types/CWF/locations/PHI/latest";
const kts = n => Math.round(n * 1.15078);
const readMarine = j => { const all = String(j.productText ?? "").replace(/\r/g, ""), one = z => { const i = all.indexOf(z + "-"); return i < 0 ? "" : all.slice(i, all.indexOf("$$", i)); }, flat = x => x.replace(/\s+/g, " ").trim(), sec1 = one("ANZ451"), rows = [];
  for (const m of sec1.matchAll(/^\.([A-Z][A-Z ]*)\.\.\.([\s\S]*?)(?=^\.[A-Z]|\n\s*\n|$(?![\s\S]))/gm)) { const text = flat(m[2]), parts = text.split(/(?<=\.)\s+/), blow = parts.filter(p => /\bkt\b/.test(p)).join(" "), seas = parts.filter(p => /^Seas/.test(p)).join(" ");
    let gust = 0; const calm = blow.replace(/gusts? up to (\d+) kt(?:, \w+ to (\d+) kt)?/gi, (_, a, b) => { gust = Math.max(gust, +a, +(b ?? 0)); return ""; }), w = [...calm.matchAll(/(\d+) (?:to (\d+) )?kt/g)].flatMap(x => [+x[1], +(x[2] ?? x[1])]), h = [...seas.matchAll(/(\d+) (?:to\s+(\d+) )?(?:ft|foot)/g)].flatMap(x => [+x[1], +(x[2] ?? x[1])]), dirs = [...new Set([...calm.matchAll(/\b(N|NE|E|SE|S|SW|W|NW)\b(?= winds| \d| in | after|,)/g)].map(x => x[1]))]; if (!w.length) continue;
    const sky = parts.filter(p => !/\bkt\b|^Seas|Wave Detail|^\d|seconds/.test(p)).join(" ").replace(/tstms?/g, "thunderstorms"), top = Math.max(...w, gust), big = h.length ? Math.max(...h) : 0;
    rows.push({ name: m[1].toLowerCase().replace(/\b(mon|tue|wed|thu|fri|sat|sun)\b/g, x => x[0].toUpperCase() + x.slice(1)).replace(/^\w/, x => x.toUpperCase()), dir: dirs.join(" then "), lo: kts(Math.min(...w)), hi: kts(Math.max(...w)), gust: gust > Math.max(...w) ? kts(gust) : null, seas: h.length ? [Math.min(...h), big] : null, sky, top, big }); }
  if (!rows.length) throw Error("empty");
  const heads = [...sec1.matchAll(/^\.\.\.([\s\S]*?)\.\.\.$/gm)].map(x => { const t = flat(x[1]).toLowerCase().replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, d => d[0].toUpperCase() + d.slice(1)); return t[0].toUpperCase() + t.slice(1); });
  return { t: Date.parse(j.issuanceTime), heads, rows, big: flat(one("ANZ400").split(/BAY\s*\.\.\./)[1] ?? "") }; };
const seaWord = r => (r.top >= 34 || r.big >= 9 ? ["Dangerous", "Skip"] : r.top >= 25 || r.big >= 5 ? ["Rough", "Skip"] : r.top >= 15 || r.big >= 4 ? ["Choppy", "OK"] : ["Calm", "Good"]);
let marOpen = false;
const marine = () => { const m = ctx.state.d?.marine, el = $("marine"); if (!m || ctx.now - m.t > DAY) { el.innerHTML = ""; return; } const best = m.rows.reduce((a, b) => (b.top + b.big * 3 < a.top + a.big * 3 ? b : a)), bw = seaWord(best), bad = []; for (const r of m.rows) { if (seaWord(r)[1] !== "Skip") break; bad.push(r); }
  const long = n => n.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g, x => ({ Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" })[x]), wind = r => (r.dir ? r.dir + " " : "") + (r.lo === r.hi ? "about " + r.hi : r.lo + "–" + r.hi) + " mph" + (r.gust ? ", gusts " + r.gust : ""), short = (bad.length === m.rows.length ? "Too rough for small boats all week." : bad.length ? "Too rough for small boats through " + long(bad[bad.length - 1].name).replace(/^(Tonight|Today|This|Rest)/, x => x.toLowerCase()) + "." : "Now: " + seaWord(m.rows[0])[0].toLowerCase() + ".") + (bw[1] === "Skip" ? "" : " Calmest: " + long(best.name) + (bw[0] === "Choppy" ? ", still a little choppy." : "."));
  el.innerHTML = `<details class="card" ${marOpen ? "open" : ""}><summary><span><b>Marine forecast</b><br><span class="small">${esc(short)}</span></span><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>${m.heads.map(h => `<p class="Skip"><b>${esc(h)}</b></p>`).join("")}<div class="rows">${m.rows.map(r => `<div style="align-items:flex-start"><span style="flex:1"><b style="text-align:left">${esc(long(r.name))}</b><br><span class="small">Wind ${esc(wind(r))}${r.seas ? "<br>Waves " + (r.seas[0] === r.seas[1] ? r.seas[0] : r.seas[0] + "–" + r.seas[1]) + " ft" : ""}${r.sky ? `<br><span class="dim">${esc(r.sky)}</span>` : ""}</span></span><b class="${seaWord(r)[1]}" style="flex:none">${seaWord(r)[0]}</b></div>`).join("")}</div>${m.big ? `<p style="margin-top:12px"><b>What's going on</b></p><p class="small">${esc(m.big)}</p>` : ""}<p class="dim small" style="margin-top:12px">For the ocean from Manasquan Inlet to Little Egg Inlet, out to 20 miles. From the National Weather Service, ${esc(when(m.t))}. The bay is usually calmer.</p></details>`;
  el.firstChild?.addEventListener("toggle", e => { marOpen = e.target.open; }); };

// ---------- The picked time, and the score of each tab at any time
const today = () => dayOf(ctx.now, TZ), picked = () => today() + st.day;
const curT = () => (st.mins == null && !st.day ? ctx.now : midnightOf(picked()) + (st.mins ?? 720) * MIN);
const isNow = () => st.mins == null && !st.day;
const PLANS = { fish: ["Fish the bay", tm => boatSafe(tm, spotScore(ctx, tm, "boat")), "boat"], cruise: ["Boat ride", tm => act(ctx, "cruise", tm), "boat"], surf: ["Surf fish", tm => spotScore(ctx, tm, "surf"), "surf"], crab: ["Crab", tm => act(ctx, "crab", tm), "boat"], board: ["Ride waves", tm => sunUp(tm) ? surfScore(tm) : { n: 1, word: "Dark" }, "board"] };
const sunUp = tm => { const x = sunOf(ctx.state.d, tm); return !x || (tm >= x[0] && tm <= x[1]); };
const boatSafe = (tm, r) => (r && !sunUp(tm) ? { n: 2, word: "Dark" } : r);
const fn = () => ({ ocean: PLANS.board[1], bay: tm => boatSafe(tm, score(ctx, "bay", tm)), boat: tm => act(ctx, st.act, tm), fish: tm => spotScore(ctx, tm, st.spot), plan: PLANS[st.plan][1] })[st.tab];
const level = r => (!r ? "None" : r.n >= 8 ? "Good" : r.n >= 4 ? "OK" : "Skip");
const hoursOf = day => { const a = midnightOf(day), b = midnightOf(day + 1), out = []; for (let tm = a; tm < b; tm += HOUR) out.push(tm); return out; };
// The best run of hours of a day, from now on; daylight only for the water tabs.
const bestRun = (day, f, light) => { const hs = hoursOf(day).filter(tm => tm + HOUR > ctx.now && (!light || sunUp(tm))).map(tm => ({ tm, r: f(tm) })).filter(h => h.r); if (!hs.length) return null;
  const n = Math.max(...hs.map(h => h.r.n)), i = hs.findIndex(h => h.r.n === n); let j = i; while (hs[j + 1]?.r.n === n) j++; return { n, word: hs[i].r.word, from: Math.max(hs[i].tm, Math.min(ctx.now, hs[i].tm + HOUR)), to: hs[j].tm + HOUR }; };
const runStr = b => clockShort(b.from) + "–" + clockShort(b.to), clockShort = tm => ((tm % HOUR) ? clock(tm, ctx) : hourOf(tm, ctx));
const dayWord = (day, long) => (day === today() ? "Today" : day === today() + 1 && long ? "Tomorrow" : formatOf("en-US", { weekday: long ? "long" : "short", timeZone: "UTC" }).format(day * DAY));
const lvl = (all, tm) => { const i = all.findIndex(p => p.t >= tm); if (i < 1) return null; const a = all[i - 1], b = all[i], s = (tm - a.t) / (b.t - a.t); return b.t - a.t > 10 * HOUR ? null : a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * s)) / 2; };
const oceanSide = () => st.tab === "ocean" || (st.tab === "fish" && st.spot === "surf") || (st.tab === "plan" && ["surf", "board"].includes(st.plan));
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14), LUNAR = 29.530588853 * DAY, moonAge = tm => (((tm - NEW_MOON) % LUNAR) + LUNAR) % LUNAR / LUNAR;
const moonWord = a => ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"][Math.round(a * 8) % 8];

// How the surf looks. The beach at Beach Haven Crest faces about 120 degrees, so wind from about 300 (west-northwest) blows straight offshore and holds the wave up, and wind from the southeast blows straight in and chops it. Between them it is a mix. Gusts count a quarter. tex: 0 glass, 1 blown out. hollow: 0 soft, 1 throwing a barrel.
const surfLook = T => { const d = ctx.state.d, sw = d ? swellAt(ctx, T) : null; if (!sw) return null; const w = windAt(ctx, T), h = tot(sw), per = sw.sp ?? 7, v = w?.s == null ? null : w.s + Math.max(0, (w.g ?? w.s) - w.s) * 0.25, face = w?.dir == null ? 0 : Math.cos((w.dir - 300) * Math.PI / 180), off = face > 0.6;
  const cl = x => Math.max(0, Math.min(1, x)), into = (1 - face) / 2, tex = v == null ? 0.25 : v < 4 ? 0.03 : cl(cl(0.04 + (v - 17) * 0.03) * (1 - into) + cl((v - 3) / 13) * Math.min(1, into * 1.25));
  const hollow = v == null ? 0.2 : cl((per - 5) / 5) * cl((h - 1) / 1.4) * (v < 4 ? 0.62 : v > 25 ? 0.3 : 0.12 + 0.88 * cl((face - 0.2) / 0.5)) * (1 - tex * 0.7);
  const why = v == null ? "" : v < 4 ? "Almost no wind, so the water stays glassy." : off ? (v > 20 ? "Strong wind from the beach holds the waves up, but it's hard to paddle into." : "Wind from the beach (" + dirWord(w.dir) + ") smooths the waves and holds them up.") : face < -0.5 ? "Wind off the ocean (" + dirWord(w.dir) + ") pushes chop into the waves. " + (tex > 0.38 ? "The stronger it blows, the rougher they get." : "It's light enough that they're still OK.") : "Wind along the beach (" + dirWord(w.dir) + ") makes " + (tex > 0.38 ? "side chop." : "a few bumps.");
  const word = v == null ? "Wind not loaded" : h < 0.7 ? (tex < 0.2 ? "Flat and smooth" : "Flat with chop") : tex > 0.75 ? "Blown out" : tex > 0.38 ? "Choppy" : hollow > 0.55 ? "Clean, could barrel" : v < 4 ? "Glassy" : tex < 0.2 ? "Clean" : "A little bumpy";
  const size = Math.max(1, Math.min(10, Math.round(h < 1 ? 1 + h * 3 : h < 2 ? 4 + (h - 1) * 3 : 7 + (h - 2) * 2))), smooth = v == null ? null : Math.max(1, Math.min(10, Math.round(10.4 - tex * 10)));
  const big = h < 0.7 ? "Flat" : h < 1.5 ? "Small" : h < 2.5 ? "Medium" : h < 4 ? "Good size" : "Big", feel = tex > 0.75 ? "blown out" : tex > 0.38 ? "choppy" : v < 4 ? "glassy" : tex < 0.2 ? "clean" : "a little bumpy", label = v == null ? big : hollow > 0.42 ? big + ", " + feel + ", could barrel" : big + " and " + feel;
  return { h, per, tex, hollow, word, wind: v, off, why, size, smooth, label, barrel: hollow > 0.42 }; };
// One number from the two: both have to be high for a high score.
const surfScore = T => { const l = surfLook(T); return !l || l.smooth == null ? null : { n: Math.max(1, Math.round(Math.min(Math.sqrt(l.size * l.smooth), Math.min(l.size, l.smooth) + 2))), word: l.label, look: l }; };
const bars2 = l => `<div style="display:grid;grid-template-columns:56px minmax(0,1fr) 46px;gap:6px 10px;align-items:center;width:100%">${[["Size", l.size], ["Smooth", l.smooth]].map(([n, v]) => `<span class="small dim">${n}</span><span class="meter ${level({ n: v })}"><i style="width:${(v ?? 0) * 10}%"></i></span><b class="${level({ n: v })} small" style="text-align:right">${v ?? "–"}/10</b>`).join("")}</div>`;
// Each day's daylight: the range of heights, and the two ratings at its best hour.
const surfWeek = () => `<div class="rows">${Array.from({ length: 7 }, (_, i) => { const day = today() + i, hs = hoursOf(day).filter(tm => sunUp(tm) && tm + HOUR > ctx.now).map(tm => ({ tm, r: surfScore(tm), l: surfLook(tm) })).filter(x => x.r); if (!hs.length) return `<button data-day="${i}"><span>${dayWord(day)}</span><span class="dim small">${i ? "No forecast yet" : "Dark for today"}</span></button>`;
  const top = hs.reduce((a, x) => (x.r.n > a.r.n ? x : a)), H = hs.map(x => x.l.h), lo = Math.round(Math.min(...H)), hi = Math.round(Math.max(...H)), rng = hi < 1 ? "Under 1 ft" : lo === hi ? hi + " ft" : lo + "–" + hi + " ft", rough = x => x && x.l.tex > 0.38, turn = !rough(top) ? (rough(hs[hs.length - 1]) ? ". Choppy later" : rough(hs[0]) ? ". Choppy early" : "") : "";
  return `<button data-day="${i}" style="display:block;padding:14px 0"><span style="display:flex;justify-content:space-between;gap:10px"><b style="text-align:left">${dayWord(day)} <span style="font-size:20px;margin-left:6px">${rng}</span></b><span class="dim small">Best ${hourOf(top.tm, ctx)}</span></span><span class="${level(top.r)}" style="display:block;margin:4px 0 8px">${esc(top.r.word)}${turn}</span>${bars2(top.l)}</button>`; }).join("")}</div>`;

// ---------- Drawing the words and charts
const tag = r => `<span class="${level(r)}">${r ? r.n + "/10 " + esc(r.word) : "No forecast"}</span>`;
const stat = (v, name) => `<div><b>${esc(v)}</b><span>${name}</span></div>`, row = (a, b) => `<div><span class="dim">${a}</span><b>${b}</b></div>`;
const sec = (title, html, cls = "") => `<section class="${cls}"><h2>${title}</h2>${html}</section>`;
const seg = (act, list, on) => `<div class="seg">${list.map(([k, n]) => `<button data-${act}="${k}" aria-pressed="${k === on}">${n}</button>`).join("")}</div>`;
const hourChart = () => { if (!live()) return `<p class="dim">${WAIT()}</p>`; const f = fn(), hs = hoursOf(picked()), cur = curT(); return `<div class="hours">${hs.map(tm => { const r = f(tm); return `<button class="${level(r)}" data-at="${(tm - hs[0]) / MIN}" aria-pressed="${cur >= tm && cur < tm + HOUR}" aria-label="${hourOf(tm, ctx)}, ${r ? r.n + " out of 10, " + esc(r.word) : "no forecast"}"><i style="height:${r ? r.n * 9.5 : 3}%"></i></button>`; }).join("")}</div><div class="axis"><span>12 AM</span><span>6 AM</span><span>Noon</span><span>6 PM</span><span>11 PM</span></div>`; };
const tideWeek = () => `<div class="rows">${Array.from({ length: 7 }, (_, i) => { const l = tidesOf(ctx.state.d, oceanSide() ? "ocean" : "bay").filter(p => dayOf(p.t, TZ) === today() + i), f = k => l.filter(p => p.k === k).map(p => clock(p.t, ctx)).join(", ") || "–"; return `<button data-day="${i}"><span>${dayWord(today() + i)}</span><span class="small" style="text-align:right">High ${f(1)}<br><span class="dim">Low ${f(-1)}</span></span></button>`; }).join("")}</div>`;
const weekRows = light => !live() ? `<p class="dim">High and low tides</p>` + tideWeek() : `<div class="rows">${Array.from({ length: 7 }, (_, i) => { const b = bestRun(today() + i, fn(), light); return `<button data-day="${i}"><span style="width:46px">${dayWord(today() + i)}</span><span class="meter ${level(b)}"><i style="width:${(b?.n ?? 0) * 10}%"></i></span><b class="${level(b)}" style="width:52px">${b ? b.n + "/10" : "–"}</b><span class="dim small" style="width:112px;text-align:right">${b ? (b.n <= 2 ? esc(b.word) : runStr(b)) : ""}</span></button>`; }).join("")}</div>`;
const LISTS = { boat: ["Life jackets on, one for each person", "Whistle or horn", "Charged phone in a dry bag", "Full gas can and engine kill cord", "Anchor and line", "Bow and stern lights", "Water and snacks", "Someone on shore has your plan"], fish: ["Rods, rigs and pliers", "Bait on ice", "Net and tape measure", "Saltwater registry card"], surf: ["Rod, sand spike and pliers", "Clams or bunker for bait", "Tape measure", "Boots or waders with a belt", "Headlamp if it gets dark", "Saltwater registry card"], crab: ["Hand lines or folding traps", "Chicken or bunker for bait", "Bucket with a wet towel", "Crab gauge: 4½ in for hard crabs"], board: ["Board and leash", "Towel and dry clothes", "Check for lifeguards or flags", "Go with a buddy"] };
const listFor = k => [...(PLANS[k][2] === "boat" ? LISTS.boat : []), ...(k === "cruise" ? [] : LISTS[k] ?? [])];
// Keeper rules: New Jersey 2026. [name, least inches, most inches, from, to (month * 100 + day) in the bay, limit]
const KEEP = [["Striped bass", 28, 31, 301, 1231, "keep 1"], ["Tautog", 15, 999, 1116, 1231, "keep 5"], ["Bluefish", 0, 999, 101, 1231, "keep 5"], ["Winter flounder", 12, 999, 301, 1231, "keep 2"], ["Hard crab", 4.5, 999, 101, 1231, "1 bushel a day"], ["Something else", null]];
// Daily limits, for 1 person. Fish that were let go don't count. Saves from before this rule have no day of their own: read it from their text.
const limitOf = name => +(KEEP.find(k => k[0] === name)?.[5] ?? "").match(/^keep (\d+)/)?.[1] || null;
const keptToday = name => { const word = formatOf("en-US", { month: "short", day: "numeric", timeZone: TZ }).format(Date.now()) + ","; return read("log", []).filter(c => c.name === name && !c.released && (c.at ? dayOf(c.at, TZ) === dayOf(Date.now(), TZ) : String(c.when).startsWith(word))).length; };
const full = name => { const n = limitOf(name); return n != null && keptToday(name) >= n; };
const keeper = (name, inches, where) => { const k = KEEP.find(x => x[0] === name), p = partsOf(today()), md = p.month * 100 + p.n; if (!k || !(inches > 0)) return null;
  if (full(name)) return ["Skip", "Daily limit reached: " + keptToday(name) + " of " + limitOf(name) + " kept today. Let this one go"];
  if (p.year !== 2026 || k[1] == null) return ["OK", "Check New Jersey's rules before you keep it"];
  if (!(name === "Striped bass" && where === "surf") && (md < k[3] || md > k[4])) return ["Skip", "Closed or changing season today. Let it go, or check NJ's rules"];
  return inches < k[1] ? ["Skip", "Too short by " + +(k[1] - inches).toFixed(2) + " in. Let it go"] : name === "Striped bass" ? inches > 31 ? ["Skip", "Over the slot. Let it go"] : ["Good", "In the slot, " + k[5]] : ["Good", "Long enough, " + k[5]]; };

let plan = null;
function planHtml() {
  const [name, f, kind] = PLANS[st.plan], day = picked(), b = bestRun(day, f), d = ctx.state.d, sun = d?.sun?.find(x => dayOf(x[0], TZ) === day), ocean = oceanSide(), lists = listFor(st.plan), done = read("list-" + st.plan, []);
  const others = Array.from({ length: 7 }, (_, i) => ({ i, b: bestRun(today() + i, f) })).filter(x => x.b), top = others.reduce((a, x) => (!a || x.b.n > a.b.n ? x : a), null);
  let out = seg("plan", Object.entries(PLANS).map(([k, v]) => [k, v[0]]), st.plan); plan = null;
  if (!b || b.n <= 3) out += `<p class="say Skip">${!live() ? WAIT() : b ? "Not a good day: " + esc(b.word.toLowerCase()) : "No daylight or forecast left"}</p>`;
  else { const boat = kind === "boat", ev = [], back = Math.min(b.to, b.from + 4 * HOUR, boat && sun ? sun[1] - 45 * MIN : b.to);
    const go = b.from, soon = go - 60 * MIN < ctx.now;
    if (boat && back - go < 45 * MIN) out += `<p class="say Skip">Not enough daylight left for a safe trip</p>`;
    else { if (!soon) ev.push([go - 60 * MIN, "Get ready: check the forecast again and pack"]); ev.push([go, boat ? "Launch the Grumman" : st.plan === "surf" ? "Lines in the water" : "Paddle out"]);
      for (const p of tidesOf(d, ocean ? "ocean" : "bay")) if (p.t > go && p.t < back + HOUR) ev.push([p.t, (p.k > 0 ? "High" : "Low") + " tide, " + p.h.toFixed(1).replace(/^-0.0$/, "0.0").replace("-", "−") + " ft"]);
      ev.push([back, boat ? "Be back at the dock" : "Wrap up"]); if (sun) ev.push([sun[1], "Sunset"]); ev.sort((a, c) => a[0] - c[0]);
      plan = { name, day, go, back, boat };
      out += `<p class="say">${dayWord(day, true)}: ${clockShort(go)} to ${clockShort(back)} · ${tag(b)}</p><dl class="time" style="margin:12px 0">${ev.map(e => `<dt>${clock(e[0], ctx)}</dt><dd>${esc(e[1])}</dd>`).join("")}</dl><button class="btn go" id="copy">Copy plan to text someone</button>`; } }
  if (top && top.b.n > (b?.n ?? 0) && top.b.n > 3) out += `<p style="margin-top:14px"><button class="btn" data-day="${top.i}">Best day: ${dayWord(today() + top.i, true)}, ${top.b.n}/10</button></p>`;
  if (d?.water != null && d.water < 60) out += `<p class="warn">The water is ${deg(d.water, ctx)}. Falling in is dangerous fast. Keep a life jacket on, dress for the water and don't go alone.</p>`;
  return sec("Plan a day", out) + sec("Pack", `<div class="rows">${lists.map((x, i) => `<label class="check"><input type="checkbox" id="c${i}" data-item="${esc(x)}" ${done.includes(x) ? "checked" : ""}>${esc(x)}</label>`).join("")}</div><p style="margin-top:14px"><button class="btn" id="clear">Uncheck all</button></p>`);
}
function fuel() { const g = Math.max(0, Math.min(30, +$("gal")?.value || 0)), el = $("fuelsay"); if (el) el.innerHTML = g ? `<p class="say">Go out ${(g / 3 * 10).toFixed(0)} miles at most</p><p class="dim small">Uses a third of the gas out, a third back and keeps a third spare. Figures about 1 gallon an hour at 10 mph for a 9.9. Time your own engine to be sure.</p>` : ""; }
function catches() { const log = read("log", []); return log.length ? `<div class="rows">${log.map((c, i) => `<div><span>${esc(c.name)}, ${esc(c.inches)} in<br><span class="dim small">${c.released ? "Let go" : "Kept"} · ${esc(c.when)}</span></span><button class="btn" data-drop="${i}" aria-label="Delete this catch">Delete</button></div>`).join("")}</div>` : `<p class="dim">No catches yet. The first one goes here.</p>`; }

// Someone 5 ft 8 standing at the low-tide line, with the tide and the waves drawn to the same scale.
const BODY = [[0.15, "below your feet"], [0.6, "ankle deep"], [1.3, "up to your shins"], [2, "knee deep"], [3, "thigh deep"], [3.8, "waist deep"], [4.8, "chest deep"], [5.7, "neck deep"], [99, "over your head"]], deep = h => BODY.find(x => h < x[0])[1];
function scale(k) { const d = ctx.state.d, T = curT(), all = tidesOf(d, k), h = lvl(all, T), sw = d ? swellAt(ctx, T) : null, wv = k === "ocean" ? (sw ? tot(sw) : null) : chop(windAt(ctx, T)), nx = all.find(p => p.t > T), F = 21, Y = 166;
  if (h == null) return `<div><h2>${NAMES[k]}</h2><p class="dim">Tide on the way</p></div>`;
  const rate = (lvl(all, T + 30 * MIN) ?? h) - (lvl(all, T - 30 * MIN) ?? h), w = Math.min(6, wv ?? 0), y = Y - h * F, L = k === "ocean" ? 90 : 36, a = w * F / 2, pts = []; for (let x = -L; x <= 180 + L; x += 3) pts.push(x + "," + (y - a * (k === "ocean" ? 1.15 * Math.sin(x / L * 2 * Math.PI) ** 3 * 0.55 + 0.45 * Math.sin(x / L * 2 * Math.PI) : Math.sin(x / L * 2 * Math.PI))).toFixed(1));
  const c = HUES[k], body = `<g transform="translate(112 ${Y}) scale(1 -1)"><circle cy="${5.28 * F}" r="8.2" fill="#f0c9a4"/><g fill="none" stroke="#1d2733" stroke-linecap="round" stroke-linejoin="round"><path d="M-3.500 58L-4.500 6M3.500 58L4.500 6" stroke-width="7"/><path d="M-9 94L-12 62M9 94L12 62" stroke-width="5"/></g><path d="M-10 98Q0 103 10 98L7 54H-7z" fill="#1d2733"/><path d="M-9 84h18l-.6-6h-16.800z" fill="#e5483c"/><path d="M-8 3h7M1 3h7" stroke="#f0c9a4" stroke-width="5" stroke-linecap="round"/></g>`;
  return `<div><h2>${NAMES[k]}</h2><svg viewBox="0 0 180 176" style="width:100%;display:block;border-radius:14px;background:linear-gradient(#24557a,#7fb0c6)" role="img" aria-label="${NAMES[k]}: tide ${h.toFixed(1)} feet, waves ${wv == null ? "unknown" : wv.toFixed(1) + " feet"}">${[1, 2, 3, 4, 5, 6].map(f => `<path d="M0 ${Y - f * F}h7" stroke="#fff"/><text x="10" y="${Y - f * F + 4}" font-size="11" fill="#fff">${f}</text>`).join("")}${body}<g><polygon points="${-L},180 ${pts.join(" ")} ${180 + L},180" fill="#0d5568" fill-opacity=".72"/><polyline points="${pts.join(" ")}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.5"/>${still ? "" : `<animateTransform attributeName="transform" type="translate" from="${-L} 0" to="0 0" dur="${k === "ocean" ? Math.max(4, Math.min(12, sw?.sp ?? 7)) : 2.2}s" repeatCount="indefinite"/>`}</g><path d="M0 ${Y}q90-5 180 0v12H0z" fill="#c9ad7c"/></svg>
    <p style="margin-top:10px"><b style="color:${c}">${deep(h)[0].toUpperCase() + deep(h).slice(1)}</b></p><p class="small">Tide ${h.toFixed(1).replace(/^-0.0$/, "0.0").replace("-", "−")} ft, ${Math.abs(rate) < 0.08 ? "barely moving" : (rate > 0 ? "rising " : "dropping ") + Math.abs(rate).toFixed(1) + " ft an hour"}</p><p class="small">Waves ${wv == null ? "–" : wv < FLAT ? "flat" : wv.toFixed(1) + " ft"}${wv == null ? "" : ", crests " + deep(h + wv / 2)}</p><p class="small dim">${nx ? (nx.k > 0 ? "High " : "Low ") + nx.h.toFixed(1).replace(/^-0.0$/, "0.0").replace("-", "−") + " ft at " + clock(nx.t, ctx) : ""}</p></div>`; }
// The surf at 4 times of the picked day. A tap shows that time in the scene.
// The reasons behind the picked score, for the time on the slider.
const whyBox = () => { const y = whyAct(ctx, st.act, curT()); if (!y) return ""; const pt = n => (n == null ? '<b class="Skip">Limit</b>' : `<b class="${n > 0 ? "Good" : n < 0 ? "Skip" : "dim"}">${n > 0 ? "+" : n < 0 ? "−" : ""}${String(+Math.abs(n).toFixed(1))}</b>`);
  return sec("Why " + ACTS[st.act].toLowerCase() + " is " + y.n + "/10", `<p class="say" style="margin:0">${esc(y.like)}</p><div class="rows" style="margin-top:10px">${y.parts.map(([n, v]) => `<div><span>${esc(n)}</span>${n === "Start" ? `<b class="dim">${v}</b>` : pt(v)}</div>`).join("")}</div>${y.fix ? `<p style="margin-top:12px"><span class="dim">To score higher:</span> ${esc(y.fix)}</p>` : ""}<p class="dim small" style="margin-top:8px">${y.parts.some(x => x[1] == null) ? "A limit holds the score down no matter how good the rest is." : "Points add up to the score, rounded, from 1 to 10."} Tap another circle to see its reasons.</p>`); };
const surfNow = () => { const l = surfLook(curT()); if (!l) return ""; return sec(isNow() ? "Wave rating now" : "Wave rating at " + clock(curT(), ctx), `<p class="say" style="margin:0 0 12px">${esc(l.label)}</p>${bars2(l)}<p style="margin-top:12px">${esc(l.why)}</p><p class="dim small" style="margin-top:8px">Size 10 is about 3½ ft or more. Smooth 10 is glass. Both at 10 means big, smooth, near-perfect waves.${l.barrel ? " They could barrel if the sandbars are good." : ""}</p>${l.h >= 4.5 ? `<p class="warn">Big surf with strong currents. A high rating means good waves, not safe ones. Experienced surfers only, and never alone.</p>` : ""}`); };
const surfDay = () => { const day = picked(), a = midnightOf(day), x = ctx.state.d?.sun?.find(q => dayOf(q[0], TZ) === day), rise = x ? Math.ceil((x[0] - a) / HOUR) : 7, set = x ? Math.floor((x[1] - a) / HOUR) : 17, mid = Math.round((rise + set) / 2), T = curT();
  return sec("Surf through the day", `<div class="rows">${[["Early", rise], ["Midday", Math.round((rise + mid) / 2)], ["Afternoon", Math.round((mid + set) / 2)], ["Last light", set - 1]].map(([n, h]) => { const tm = a + h * HOUR, l = surfLook(tm), r = surfScore(tm); return `<button data-at="${h * 60 - 30}" aria-pressed="${Math.abs(tm - T) < HOUR}"><span>${n}<br><span class="dim small">${hourOf(tm, ctx)}</span></span><span style="text-align:right"><b class="${level(r)}">${l ? esc(l.label) : "–"}</b><br><span class="dim small">${l ? l.h.toFixed(1) + " ft" : ""}${r ? " · size " + l.size + " · smooth " + l.smooth : ""}</span></span></button>`; }).join("")}</div>`); };
const sideBySide = () => sec("How high is the water?", `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;max-width:620px">${scale("ocean")}${scale("bay")}</div><p class="dim small" style="margin-top:12px">Drawn to scale for someone 5 ft 8 standing at the low-tide line. Holes and channels are deeper, so this isn't a wading guide.</p>`, "wide");

function body() {
  const d = ctx.state.d, T = curT(), w = windAt(ctx, T), sw = d ? swellAt(ctx, T) : null, c = chop(w), sun = d?.sun?.find(x => dayOf(x[0], TZ) === picked()), air = isNow() && d?.air != null ? d.air : at(d?.fw?.t, T), rain = near(d?.fw?.r, T), sky = d ? skyOf(ctx, T) : null;
  if (!live() && ["ocean", "bay"].includes(st.tab)) return sideBySide() + sec("Tides this week", tideWeek()) + sec("Wind and waves", `<p class="dim">${WAIT()}</p>`);
  const common = [stat(w ? (dirWord(w.dir) ?? "") + " " + Math.round(w.s) : "–", "Wind, mph"), stat(w?.g != null ? Math.round(w.g) : "–", "Gusts, mph"), stat(deg(d?.water, ctx), "Water now"), stat(deg(air, ctx), "Air"), stat(sky ? sky[1] : "–", rain >= 0.1 ? "Bring a jacket" : "Sky"), stat(moonWord(moonAge(T)).split(" ")[0], moonWord(moonAge(T)).split(" ").slice(1).join(" "))];
  if (st.tab === "ocean") return surfNow() + surfDay() + sideBySide().replace('class="wide"', "") + sec("On the beach", `<div class="stats">${stat(sw ? tot(sw).toFixed(1) + " ft" : "–", "Waves")}${stat(sw ? sw.sh.toFixed(1) + " ft" : "–", "Swell" + (sw?.sd ? " from " + esc(sw.sd) : ""))}${stat(sw?.sp != null ? Math.round(sw.sp) + " sec" : "–", "Between waves")}${stat(sw?.wh != null ? sw.wh.toFixed(1) + " ft" : "–", "Wind waves")}${common.join("")}</div>`) + sec("Rating by the hour", hourChart() + `<div class="rows" style="margin-top:14px">${row("Wear", esc(gear("ocean", d?.water)))}${row("Sunrise and sunset", sun ? clock(sun[0], ctx) + " · " + clock(sun[1], ctx) : "–")}</div>`) + sec("Surf this week", surfWeek(), "wide");
  if (st.tab === "bay") return sideBySide() + sec("On the bay", `<div class="stats">${stat(waveStr(c, ctx), "Wind waves")}${common.slice(0, 5).join("")}</div>`) + sec("Bay by the hour", hourChart() + `<div class="rows" style="margin-top:14px">${row("Sunrise and sunset", sun ? clock(sun[0], ctx) + " · " + clock(sun[1], ctx) : "–")}</div>`) + sec("This week", weekRows(true), "wide");
  if (st.tab === "boat") { const b = bestRun(picked(), fn()); return sec("14 ft Grumman", `<div class="rings">${Object.entries(SHORT).map(([k, n]) => { const r = act(ctx, k, T); return `<button data-act="${k}" aria-pressed="${k === st.act}" aria-label="${n}, ${r ? r.n + " out of 10" : "no forecast"}"><svg class="${level(r)}" viewBox="0 0 60 60"><circle cx="30" cy="30" r="25" fill="none" stroke="#ffffff29" stroke-width="6"/>${r ? `<circle cx="30" cy="30" r="25" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" pathLength="10" stroke-dasharray="${r.n} 20" transform="rotate(-90 30 30)"/>` : ""}<text x="30" y="37" text-anchor="middle" font-size="20" font-weight="700" fill="#fff">${r ? r.n : "–"}</text></svg>${n}</button>`; }).join("")}</div><p class="say">${ACTS[st.act]}: ${tag(act(ctx, st.act, T))}</p><p class="dim">${b && b.n > 2 ? "Best " + dayWord(picked(), true).toLowerCase() + ": " + runStr(b) : live() ? "No good time left this day" : "Ratings need live wind"}</p>`) + whyBox() + sec(ACTS[st.act] + " by the hour", hourChart() + `<div class="stats" style="margin-top:18px">${stat(waveStr(c, ctx), "Wind waves")}${common.slice(0, 5).join("")}</div>`)
    + sec("Gas check", `<div class="field"><label for="gal">Gallons in the tank<input id="gal" type="number" inputmode="decimal" min="0" max="30" step="0.5" value="${esc(read("gal", 3))}"></label></div><div id="fuelsay"></div>`) + sec("This week", weekRows()); }
  if (st.tab === "fish") { const b = bestRun(picked(), fn()), p = partsOf(picked()), md = p.month * 100 + p.n, crab = st.spot === "crab", surf = st.spot === "surf";
    const rules = crab ? [["Hard crab", "4½ in or more"], ["Soft crab", "3½ in or more"], ["Limit", "1 bushel a day"], ["Egg-bearing female", "Throw back"]] : p.year === 2026 ? FISH.filter(x => md >= x[2] && md <= x[3] && x[4].includes(surf ? "s" : "b")).map(x => [x[0], x[1]]) : [["New year", "Check NJ's new rules"]];
    return sec("Best time to fish", seg("spot", [["boat", "Bay boat"], ["surf", "From the beach"], ["crab", "Crab"]], st.spot) + `<p class="say">${b && b.n > 2 ? dayWord(picked(), true) + " " + runStr(b) + " · " + tag(b) : !live() ? "Tides are below. The score needs wind" : `<span class="Skip">${b ? esc(b.word) : "No time left"} ${b ? dayWord(picked(), true).toLowerCase() : "today"}</span>`}</p><div style="margin-top:16px">${hourChart()}</div><p class="dim small" style="margin-top:12px">${crab ? "Chicken or bunker on a line near pilings. Crabs get moving above 50°F." : surf ? "Cast to the deep cuts by the sandbars. Stay off wet jetties." : "Drift the channel edges on a moving tide. Head in if the wind builds."}${surf ? "" : " A good score after dark doesn't make it safe to be out in the boat."}</p>`)
      + sec("Is it a keeper?", `<div class="field"><label for="kind">What is it?<select id="kind">${KEEP.map(k => `<option>${k[0]}</option>`).join("")}</select></label><label for="inch">Length in inches<input id="inch" type="number" inputmode="decimal" min="0" step="0.25"></label></div><div class="field" style="margin-top:12px"><button class="btn go" id="save">I kept it</button><button class="btn" id="freed">I let it go</button></div><p class="say" id="keepsay" aria-live="polite"></p><p class="dim small">For 1 person, by NJ's 2026 rules. Only fish you kept count toward the limit.</p>`)
      + sec("My catches", `<div id="log">${catches()}</div>`) + sec("In season (NJ)", `<div class="rows">${rules.map(r => row(...r)).join("")}</div>`) + sec("This week", weekRows(), "wide"); }
  return planHtml();
}
function tideDraw() {
  const k = oceanSide() ? "ocean" : "bay", all = tidesOf(ctx.state.d, k), svg = $("curve"), W = svg.clientWidth || 340, H = 112, a = midnightOf(picked()), span = midnightOf(picked() + 1) - a, T = curT(), hue = HUES[st.tab];
  const v = Array.from({ length: 97 }, (_, i) => lvl(all, a + i * span / 96)), ok = v.filter(x => x != null); $("tidesay").innerHTML = `<b>${isNow() ? "Now" : dayWord(picked()) + " " + clock(T, ctx)}</b>`;
  $("now").style.visibility = isNow() ? "hidden" : ""; svg.setAttribute("viewBox", `0 0 ${W} ${H}`); if (ok.length < 90) { svg.innerHTML = ""; $("tidesay").innerHTML += " · tides on the way"; return; }
  const lo = Math.min(...ok), hi = Math.max(...ok), x = tm => (tm - a) / span * W, y = h => 84 - (h - lo) / Math.max(0.5, hi - lo) * 52, pts = v.map((h, i) => h == null ? "" : (i * W / 96).toFixed(1) + "," + y(h).toFixed(1)).filter(Boolean).join(" "), h = lvl(all, T), up = lvl(all, T + 5 * MIN) > h;
  $("tidesay").innerHTML += ` · ${NAMES[k]} tide <b>${h == null ? "–" : h.toFixed(1).replace(/^-0.0$/, "0.0").replace("-", "−")} ft</b> ${up ? "rising" : "falling"}`;
  svg.innerHTML = `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${hue}" stop-opacity=".5"/><stop offset="1" stop-color="${hue}" stop-opacity=".05"/></linearGradient></defs><path d="M0,112 L${pts} L${W},112Z" fill="url(#g)"/><polyline points="${pts}" fill="none" stroke="${hue}" stroke-width="3"/>` + all.filter(p => p.t >= a && p.t < a + span).map(p => `<text x="${Math.max(30, Math.min(W - 30, x(p.t)))}" y="${p.k > 0 ? 18 : 106}" text-anchor="middle" font-size="13" font-weight="600" fill="#fff">${clock(p.t, ctx)}</text>`).join("") + (h == null ? "" : `<line x1="${x(T)}" x2="${x(T)}" y1="24" y2="112" stroke="#fff" stroke-opacity=".5"/><circle cx="${x(T)}" cy="${y(h)}" r="7" fill="#fff"/>`);
}
function hero() {
  const d = ctx.state.d, T = curT(), r = d ? fn()(T) : null, w = windAt(ctx, T), sw = d ? swellAt(ctx, T) : null, c = chop(w); let big, line;
  if (!live() && st.tab !== "plan") { const k = oceanSide() ? "ocean" : "bay", all = tidesOf(d, k), h = lvl(all, T), nx = all.find(p => p.t > T); if (h != null) { $("hero").innerHTML = `<b>${h.toFixed(1).replace(/^-0.0$/, "0.0").replace("-", "−")} ft tide</b><p>${NAMES[k]}, ${nx?.k > 0 ? "rising to high" : "falling to low"} at ${nx ? clock(nx.t, ctx) : "–"}</p><p>${d.water != null ? "Water " + deg(d.water, ctx) : st.busy ? "Loading wind and waves" : "Wind and waves not loaded"}</p>`; return; } }
  if (st.tab === "ocean") { big = sw ? tot(sw).toFixed(1) + " ft waves" : "No wave data"; line = "Boards"; } else if (st.tab === "bay") { big = c == null ? "No wind data" : c < FLAT ? "Flat bay" : c.toFixed(1) + " ft chop"; line = "Grumman"; }
  else if (st.tab === "boat") { const q = act(ctx, "cruise", T); big = !q ? "No forecast" : q.n <= 2 ? "Stay in" : q.n <= 6 ? "Take it easy" : "Go boating"; line = ACTS[st.act]; } else if (st.tab === "fish") { big = r ? r.word + (["Great", "Good", "Fair", "Slow"].includes(r.word) ? st.spot === "crab" ? " crabbing" : " fishing" : "") : "No forecast"; line = "Score"; } else { big = "Plan your day"; line = PLANS[st.plan][0]; }
  const lk = st.tab === "ocean" ? surfLook(T) : null;
  $("hero").innerHTML = `<b>${esc(big)}</b><p>${lk && r && r.word !== "Dark" ? `<span class="${level(r)}">${esc(lk.label)}</span></p><p>Size <b style="display:inline;font-size:inherit">${lk.size}/10</b> · Smooth <b style="display:inline;font-size:inherit">${lk.smooth}/10</b>` : line + " " + tag(r)}</p><p>${w ? "Wind " + esc(windStr(w, ctx)) + " · " : ""}Water ${deg(d.water, ctx)}</p>`;
}
function draw(only) {
  document.documentElement.style.setProperty("--hue", HUES[st.tab]);
  hero(); tideDraw(); look();
  $("slide").value = Math.round((curT() - midnightOf(picked())) / MIN / 5) * 5; $("slide").setAttribute("aria-valuetext", clock(curT(), ctx));
  if (only && (st.tab === "plan" || st.tab === "fish")) { if (st.tab === "fish") document.querySelectorAll(".hours button").forEach(b => b.setAttribute("aria-pressed", String(Math.floor((curT() - midnightOf(picked())) / HOUR) * 60 === +b.dataset.at))); return; }
  const f = fn(); $("days").innerHTML = Array.from({ length: 7 }, (_, i) => { const b = bestRun(today() + i, f, ["ocean", "bay"].includes(st.tab)); return `<button data-day="${i}" aria-pressed="${i === st.day}">${dayWord(today() + i)}<b class="${level(b)}">${b ? b.n + "/10" : partsOf(today() + i).n}</b></button>`; }).join("");
  $("nav").innerHTML = Object.entries(ICONS).map(([k, [n, p]]) => `<button data-tab="${k}" aria-pressed="${k === st.tab}"><svg viewBox="0 0 24 24"><path d="${p}"/></svg>${n}</button>`).join("");
  const typed = ["gal", "inch", "kind"].map(id => [id, $(id)?.value]), focus = document.activeElement?.id; $("body").innerHTML = body();
  for (const [id, v] of typed) if (v != null && $(id)) $(id).value = v; if (["gal", "inch", "kind"].includes(focus)) $(focus)?.focus(); fuel(); keepSay();
  const d = ctx.state.d; $("foot").innerHTML = `<p>${d?.at ? "Last full update " + dayWord(dayOf(d.at, TZ)) + " " + clock(d.at, ctx) + ". " : ""}Where the numbers come from: NOAA Tides and Currents (tides and water temperature; the ocean tide and temperature are read at Atlantic City), Open-Meteo (wind, weather and wave forecast), National Weather Service (warnings)${d?.reads?.length ? ' and NOAA buoy 44091 (waves now)' : ""}.</p><p style="margin-top:8px">Scores are rules of thumb, bay chop is worked out from the wind, and none of this is for navigation. Check the marine forecast and look at the water before you go.</p>`;
}
function keepSay() { const el = $("keepsay"); if (!el) return; const k = keeper($("kind").value, +$("inch").value, st.spot); el.className = "say " + (k?.[0] ?? ""); el.textContent = k?.[1] ?? (full($("kind").value) ? "You already kept your limit today" : ""); }


// ---------- The sender. This replaces the page's own drawing.
function draw() {}
(async () => {
  const fs = require("fs"), { createHash } = require("crypto"), FILE = "sent.json", key = process.env.ONESIGNAL_KEY?.trim();
  let id = ""; try { id = fs.readFileSync("alerts-id.txt", "utf8").trim(); } catch {}
  if (!key || !id) { console.log("Not set up yet: " + [!id && "add alerts-id.txt with the OneSignal App ID", !key && "add the secret ONESIGNAL_KEY"].filter(Boolean).join(", and ") + "."); process.exitCode = 1; return; }
  try { keep("sent", JSON.parse(fs.readFileSync(FILE, "utf8"))); } catch {}
  await load(); console.log("Couldn't load:", st.failed.join(", ") || "nothing, all good");
  const list = notices(); if (!list.length) console.log("Nothing new to say");
  for (const n of list) try {
    // The same alert always has the same ID, so OneSignal drops it if it is ever sent twice.
    const x = createHash("sha256").update(id + n.keys.join()).digest("hex"), once = `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`;
    const r = await fetch("https://api.onesignal.com/notifications?c=push", { method: "POST", headers: { Authorization: "Key " + key, "Content-Type": "application/json" }, body: JSON.stringify({ app_id: id, target_channel: "push", headings: { en: n.title }, contents: { en: n.body }, filters: [{ field: "tag", key: n.kind, relation: "!=", value: "0" }], url: "https://cjcarline10-ux.github.io/surf-tides/", ttl: n.urgent ? 6 * 3600 : 12 * 3600, priority: n.urgent ? 10 : 5, idempotency_key: once }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { process.exitCode = 1; console.log("OneSignal said no (" + r.status + "): " + JSON.stringify(j.errors ?? "").slice(0, 200)); continue; }
    if (!j.id) { console.log("Nobody is signed up for this yet: " + n.title); continue; }
    const sent = read("sent", {}); for (const k of n.keys) sent[k] = Date.now(); keep("sent", sent); console.log("Sent: " + n.title + " | " + n.body);
  } catch (e) { process.exitCode = 1; console.log("Couldn't reach OneSignal for: " + n.title); }
  fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.entries(read("sent", {})).filter(x => Date.now() - x[1] < 10 * DAY))));
})();

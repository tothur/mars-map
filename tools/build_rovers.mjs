// Writes public/data/rovers.json: the rover paths shown until NASA answers, or when it cannot be reached, and the final ones of
// Spirit, Opportunity, Zhurong and Ingenuity. The app fetches newer NASA paths by itself, so this only needs running now and then:  node tools/build_rovers.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const file = f => new URL('../public/' + f, import.meta.url);
const { ROVERS, latest, round, thin } = new Function(readFileSync(file('rover-worker.js'), 'utf8') + '\nreturn { ROVERS, latest, round, thin };')();

// The finished routes, as compiled by azmth.space (CC BY 4.0). Zhurong's positions are from the labels of its navigation camera
// pictures (CNSA/GRAS, CC BY 4.0, in doi.org/10.6084/m9.figshare.29946872), the others from NASA/JPL-Caltech: Spirit and
// Opportunity by the science team, via the Washington University Analyst's Notebook, Ingenuity from the Mars 2020 map.
//
// `ties` moves a route onto the CTX mosaic under this map: from that sol on, by so many metres east and north, blending from one
// tie to the next. Nothing is turned or stretched. Each comes from a spot where the lander, the rover or its tracks show in a HiRISE
// picture (found by github.com/chipi/orrery), and from matching that picture to the mosaic:
//   Zhurong: the tracks in ESP_073225_2055. The route stays within 3 m of them in the middle case and ends 1 m from the parked
//     rover in ESP_077511_2055
//   Spirit: the lander in PSP_001513_1655. The route then touches Bonneville's rim and circles Home Plate, as it should
//   Opportunity: the lander in ESP_050177_1780 (PSP_001414_1780 agrees within 5 m), Duck Bay in PSP_001414_1780 and Spirit Point in
//     PSP_010486_1775. The route then enters Endurance and follows Victoria's rim
//   Ingenuity: none, it shares Perseverance's frame
const DONE = [
  { id: 'opportunity', ties: [[1, 95, 139], [952, 87, 149], [2681, 128, 154]] },
  { id: 'spirit', ties: [[1, 271, -465]] },
  { id: 'zhurong', ties: [[1, 876, -962]] },
  { id: 'ingenuity', ties: [[1, 0, 0]] }
];
const METRE = Math.PI / 180 * 3396190;
async function finished({ id, ties }) {
  const r = await fetch(`https://azmth.space/data/mars-traverses/${id}.json`); if (!r.ok) throw new Error(`${id}: ${r.status}`);
  const d = await r.json(), { sol } = d.path, raw = d.path.lon.map((x, i) => [(x + 180) % 360 - 180, d.path.lat[i]]);
  const k = Math.cos(raw[0][1] * Math.PI / 180), far = [0];
  for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + Math.hypot((raw[i][0] - raw[i - 1][0]) * k, raw[i][1] - raw[i - 1][1]));
  const at = ties.map(([s, e, n], i) => [i ? far[sol.findLastIndex(v => v <= s)] : 0, e, n]);
  const all = raw.map(([x, y], i) => {
    const j = at.findLastIndex(t => t[0] <= far[i]), [a, e, n] = at[j], b = at[j + 1], f = b ? (far[i] - a) / (b[0] - a) : 0;
    return [x + (e + (b ? (b[1] - e) * f : 0)) / METRE / k, y + (n + (b ? (b[2] - n) * f : 0)) / METRE];
  });
  const [lon, lat] = all.at(-1).map(round);
  // Stops: where each sol, or flight, ended
  const last = new Map(sol.map((s, i) => [s, i])), stops = d.flights ? d.flights.map(f => [...all[f.i1 - 1].map(round), f.n]) : [...last].map(([s, i]) => [...all[i].map(round), s]);
  return { id, stamp: 'final', sol: d.current.sol, date: d.current.asOf, km: d.totals.officialOdometryM / 1000, ...(d.flights && { flights: d.flights.length }), lon, lat, path: [thin(all).map(c => c.map(round))], stops };
}

const rovers = await Promise.all([...ROVERS.map(r => latest(r)), ...DONE.map(finished)]);
writeFileSync(file('data/rovers.json'), JSON.stringify(rovers));
for (const r of rovers) console.log(`${r.id}: sol ${r.sol} (${r.date}), ${r.km} km, ${r.path.flat().length} points, ${r.stops.length} stops, ${r.lon} ${r.lat}`);

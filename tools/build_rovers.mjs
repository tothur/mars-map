// Writes public/data/rovers.json: the rover paths shown until NASA answers, or when it cannot be reached, and Zhurong's, which
// is final. The app fetches newer NASA paths by itself, so this only needs running now and then:  node tools/build_rovers.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const file = f => new URL('../public/' + f, import.meta.url);
const { ROVERS, latest, round } = new Function(readFileSync(file('rover-worker.js'), 'utf8') + '\nreturn { ROVERS, latest, round };')();

// Zhurong's position at 110 stops, from the labels of its navigation camera pictures (CNSA/GRAS, CC BY 4.0, in
// doi.org/10.6084/m9.figshare.29946872), compiled by azmth.space. Their frame is over a kilometre off, so the route is moved, not
// turned or stretched. Fitted to the wheel tracks in HiRISE ESP_073225_2055 (as traced by github.com/chipi/orrery) it stays
// within 3 m of them in the middle case and ends 1 m from the parked rover in ESP_077511_2055. That picture was then matched to
// the CTX mosaic under this map, which lies 80 m west and 184 m north of it. Together, in metres:
const EAST = 876, NORTH = -962;
async function zhurong() {
  const d = await (await fetch('https://azmth.space/data/mars-traverses/zhurong.json')).json(), metre = Math.PI / 180 * 3396190;
  const at = d.path.lat.map((lat, i) => [round(d.path.lon[i] + EAST / metre / Math.cos(lat * Math.PI / 180)), round(lat + NORTH / metre)]);
  const [lon, lat] = at.at(-1), sol = d.current.sol;
  return { id: 'zhurong', stamp: 'final', sol, date: d.current.asOf, km: d.totals.officialOdometryM / 1000, lon, lat, path: [at], stops: d.waypoints.map((w, i) => [...at[i], w.sol]) };
}

const rovers = await Promise.all([...ROVERS.map(r => latest(r)), zhurong()]);
writeFileSync(file('data/rovers.json'), JSON.stringify(rovers));
for (const r of rovers) console.log(`${r.id}: sol ${r.sol} (${r.date}), ${r.km} km, ${r.path.flat().length} points, ${r.stops.length} stops, ${r.lon} ${r.lat}`);

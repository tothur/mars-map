// Writes public/data/rovers.json, the rover paths shown until NASA answers, or when it cannot be reached.
// The app fetches newer ones by itself, so this only needs running now and then:  node tools/build_rovers.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const file = f => new URL('../public/' + f, import.meta.url);
const { ROVERS, latest } = new Function(readFileSync(file('rover-worker.js'), 'utf8') + '\nreturn { ROVERS, latest };')();
const rovers = await Promise.all(ROVERS.map(r => latest(r)));
writeFileSync(file('data/rovers.json'), JSON.stringify(rovers));
for (const r of rovers) console.log(`${r.id}: sol ${r.sol} (${r.date}), ${r.km} km, ${r.path.flat().length} points, ${r.stops.length} stops`);

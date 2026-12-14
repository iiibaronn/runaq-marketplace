import { DatabaseSync } from 'node:sqlite';

const [slug, action] = process.argv.slice(2);
if (!slug || !['activate', 'deactivate'].includes(action)) {
  console.error('Usage: npm run subscription -- STORE_SLUG activate|deactivate');
  process.exit(1);
}
const db = new DatabaseSync(process.env.RUNAQ_DB || 'data/runaq.sqlite');
const updated = db.prepare('UPDATE stores SET featured=? WHERE slug=? AND owner IS NOT NULL').run(Number(action === 'activate'), slug);
db.close();
if (!updated.changes) {
  console.error('Merchant store not found.');
  process.exit(1);
}
console.log('Subscription updated for '+slug);

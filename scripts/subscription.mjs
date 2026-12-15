import { openDatabase } from '../database.mjs';

const [slug, action] = process.argv.slice(2);
if (!slug || !['activate', 'deactivate'].includes(action)) {
  console.error('Usage: npm run subscription -- STORE_SLUG activate|deactivate');
  process.exit(1);
}
const db = openDatabase();
try {
  const updated = await db.run('UPDATE @stores SET featured=? WHERE slug=? AND owner IS NOT NULL',Number(action === 'activate'),slug);
  if (!updated.changes) {
    console.error('Merchant store not found.');
    process.exitCode=1;
  } else console.log('Subscription updated for '+slug);
} finally {
  await db.close();
}

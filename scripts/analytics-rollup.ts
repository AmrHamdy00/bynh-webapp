/** By hand: roll up finished days and apply raw-event retention (lib/analytics-rollup.ts).  npm run analytics:rollup */
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { dbUrl, isPooled } from '../lib/db/url';
import { analyticsMaintenance } from '../lib/analytics-rollup';

const url = dbUrl(true);
const client = postgres(url, { max: 1, prepare: !isPooled(url), onnotice: () => {} });
analyticsMaintenance(drizzle(client), console.log)
  .then(() => client.end())
  .catch((e) => { console.error('analytics rollup failed:', e.message); process.exit(1); });

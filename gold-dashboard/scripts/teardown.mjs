// Removes everything this dashboard added to the Supabase project: schedules, the `gold` schema,
// the `gold-dashboard` bucket and the refresh function. Nothing else is touched.
import { api, BUCKET, FUNCTION, serviceKey, sqlFile, storage } from './lib.mjs';

await sqlFile(new URL('../supabase/sql/teardown.sql', import.meta.url));
const key = await serviceKey();
try {
  await storage(key, `bucket/${BUCKET}/empty`, { method: 'POST' });
  await storage(key, `bucket/${BUCKET}`, { method: 'DELETE' });
} catch (e) { console.log(String(e)); }
try { await api(`/functions/${FUNCTION}`, { method: 'DELETE' }); } catch (e) { console.log(String(e)); }
try { await api('/secrets', { method: 'DELETE', body: JSON.stringify(['GOLD_REFRESH_KEY']) }); } catch (e) { console.log(String(e)); }
console.log('removed');

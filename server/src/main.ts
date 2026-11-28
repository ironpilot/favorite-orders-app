import { createApp, dataSourceOf } from './app';
import { describePg, loadEnv, pgSettings } from './config/env';
import { addAdminRestaurant } from './database/admin';

async function bootstrap() {
  loadEnv();
  const port = Number(process.env.PORT ?? 3000);
  const app = await createApp({}, ['log', 'error', 'warn']);
  // Administrator-owned restaurants are managed outside the app, e.g. ADMIN_RESTAURANTS="Taco Bell,Subway".
  for (const name of (process.env.ADMIN_RESTAURANTS ?? '').split(',')) {
    if (name.trim()) await addAdminRestaurant(dataSourceOf(app), name);
  }
  await app.listen(port);
  console.log(`Favorite Order API listening on http://localhost:${port} (db: ${describePg(pgSettings())})`);
}

bootstrap().catch((e) => {
  console.error(`Failed to start: ${e?.message ?? e}`);
  process.exit(1);
});

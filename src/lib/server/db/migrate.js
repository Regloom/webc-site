import { initDb } from './index.js';

const url = process.env.DATABASE_URL || 'file:./data/dev.db';
const { client } = await initDb(url, { runMigrations: true });
client.close();
console.log(`Migrations applied to ${url}`);

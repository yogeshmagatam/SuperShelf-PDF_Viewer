// drizzle-kit configuration: `npm run db:generate` turns schema changes into SQL migrations.
export default {
  dialect: 'postgresql',
  schema: './db/schema.js',
  out: './db/migrations'
};

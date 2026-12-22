import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { testDatabase } from '../../scripts/testing/database.mjs';

// Share expensive extensions within a serial suite; roll back each app schema.
// The separate committed smoke proves migration installation from scratch.
export function databaseSuite({ seedCatalog = false } = {}) {
  const fixtureExtensions = [];
  let fixtureExtensionsSchema = false;
  before(async () => {
    const client = testDatabase();
    try {
      await client.connect();
      const schema = await client.query("SELECT to_regnamespace('extensions') IS NOT NULL AS present");
      if (!schema.rows[0].present) {
        // Model the pre-existing platform namespace; migrations must not create it.
        await client.query('CREATE SCHEMA extensions');
        await client.query('GRANT USAGE ON SCHEMA extensions TO PUBLIC');
        fixtureExtensionsSchema = true;
      }
      const present = new Set((await client.query('SELECT extname FROM pg_extension')).rows.map((row) => row.extname));
      for (const extension of ['postgis','vector']) {
        if (!present.has(extension)) {
          await client.query(`CREATE EXTENSION ${extension} WITH SCHEMA extensions CASCADE`);
          fixtureExtensions.push(extension);
        }
      }
    } finally { await client.end(); }
  });
  after(async () => {
    const client = testDatabase();
    try {
      await client.connect();
      for (const extension of [...fixtureExtensions].reverse()) await client.query(`DROP EXTENSION ${extension}`);
      if (fixtureExtensionsSchema) await client.query('DROP SCHEMA extensions');
      await client.query('CHECKPOINT');
    } finally { await client.end(); }
  });
  return async function withDatabase(run,{beforeMigration}={}) {
    const client = testDatabase();
    try {
      await client.connect();
      await client.query('BEGIN');
      for (const role of ['anon','authenticated','service_role']) {
        const existing = await client.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=$1',[role]);
        if (!existing.rowCount) await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
        else assert.deepEqual(existing.rows[0],{rolsuper:false,rolbypassrls:false});
      }
      await client.query(await readFile(new URL('../fixtures/auth.sql',import.meta.url),'utf8'));
      const directory = new URL('../../migrations/',import.meta.url);
      const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
      assert.ok(names.length,'canonical migrations must exist');
      for (const name of names) {
        assert.match(name,/^\d{14}_[a-z0-9_]+\.sql$/);
        if(beforeMigration)await beforeMigration(client,name);
        await client.query(await readFile(new URL(name,directory),'utf8'));
      }
      if (seedCatalog) await client.query(await readFile(new URL('../fixtures/catalog.sql',import.meta.url),'utf8'));
      await run(client);
    } finally {
      try { await client.query('ROLLBACK'); } finally { await client.end(); }
    }
  };
}

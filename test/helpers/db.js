const db = require("../../src/db/knex");

async function assertTestDatabase() {
  const { rows } = await db.raw("select current_database() as name");
  const name = rows[0].name;
  if (!name.endsWith("_test")) {
    throw new Error(
      `Тести дозволені лише на базі з суфіксом _test, зараз: ${name}`,
    );
  }
}

async function resetDb() {
  await assertTestDatabase();
  await db.raw(`
        truncate cart_item, order_product, orders, payment_data, address, product, customer
        restart identity cascade
    `);
}

module.exports = { db, assertTestDatabase, resetDb };

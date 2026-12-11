//ProductRepository "перекладач з JS на SQL".  його завдання прийняти параметри, виконати SQL-запит через knex та повернути сирі рядки з БД
"use strict";

class ProductRepository {
  constructor(db) {
    this.db = db;
  }

  // приймає масив товарів, робить транзакцію через knex (trx), з масиву збирає лише назви, прибирає зайві пробіли .trim(). Збирає масив описів, якщо опису немає ставить null. Збирає масив цін, перетворюючи їх на рядки. Збирає масив кількостей на складі. Потім робить SQL-запит через unnest() для всіх 4-х масивів і повертає результат
  async createMany(products) {
    return this.db.transaction(async (trx) => {
      const names = products.map((p) => p.name.trim());
      const descriptions = products.map((p) => p.description ?? null);
      const prices = products.map((p) => String(p.price));
      const stocks = products.map((p) => p.stock_quantity);

      const sql = `
        INSERT INTO product (name, description, price, stock_quantity)
        SELECT
          unnest(?::text[]),
          unnest(?::text[]),
          unnest(?::numeric(12, 2)[]),
          unnest(?::integer[])
        RETURNING product_id, name, description, price, stock_quantity, deleted_at
      `;

      const res = await trx.raw(sql, [names, descriptions, prices, stocks]);
      return res.rows;
    });
  }
}

module.exports = ProductRepository;
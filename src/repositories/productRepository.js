//ProductRepository "перекладач з JS на SQL".  його завдання прийняти параметри, виконати SQL-запит через knex та повернути сирі рядки з БД
"use strict";

class ProductRepository {
  constructor(db) {
    this.db = db;
  }

  // приймає масив товарів, робить транзакцію через knex (trx), з масиву збирає лише назви, прибирає зайві пробіли .trim(). Збирає масив описів, якщо опису немає ставить null. Збирає масив цін, перетворюючи їх на рядки. Збирає масив кількостей на складі. Потім робить SQL-запит через unnest() для всіх 4-х масивів і повертає результат
  async createMany(products) {
    return this.db.transaction(async (trx) => { // починаємо транзакцію через knex. Транзакція це послідовність однієї або декількох операцій (наприклад, INSERT, UPDATE, DELETE), які об'єднані в єдиний неподільний блок. Наприклад, перевести гроші від А до Б. отже одночасно списати в А і перевести Б. Основні властивості транзакції (ACID) (Атомарність) «все чи нічого». Атомарність гарантує, що кожну транзакцію буде виконано повністю або не буде виконано зовсім. Не допускаються проміжні стани. Consistency (Узгодженість) Завдяки тому, що транзакція не допускає проміжних результатів, база залишається консистентною. після транзакції база переходить з одного коректного стану до іншого, не порушуючи правила (PRIMARY KEY, FOREIGN KEY, CHECK, тригери тощо). Isolation (Ізольованість)Під час виконання транзакції паралельні транзакції не повинні впливати на її результат. Durability (Довговічність) Якщо користувач отримав підтвердження від системи, що транзакція виконана, він може бути впевнений, що зроблені ним зміни не будуть скасовані через будь-який збій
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
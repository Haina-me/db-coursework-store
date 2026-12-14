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

      // звичайний SQL-запит у вигляді рядка всередині JS, який передається в PostgreSQL через Knex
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

  // Новий метод для оновлення ціни або попвнення/списання з блокуванням
  async updateWithLock(productId, { price, stockQuantity, stockDelta } = {}) {
    return this.db.transaction(async (trx) => {
      const selectSql = `
        SELECT product_id, name, description, price, stock_quantity, deleted_at
        FROM product
        WHERE product_id = ? AND deleted_at IS NULL  
        FOR UPDATE
      `; //де product_id дорівнює переданому ID товару І товар не видалено
 

      //Виконай SQL-запит selectSql з підставленим productId, візьми перший знайдений товар з результату і, якщо такого товару немає (або він видалений), покажи помилку NOT_FOUND
      const selectRes = await trx.raw(selectSql, [productId]);
      const current = selectRes.rows[0];

      //Якщо товар з таким ID не знайшовся створи помилку з текстом Product <id> not found, та відразу перерви виконання (зупини транзакцію)
      if (!current) {
        const err = new Error(`Product ${productId} not found`);
        err.code = "NOT_FOUND";
        throw err;
      }

// 1. Знаходимо і блокуємо активний рядок товару до кінця транзакції (щоб паралельні транзакції не змінили його в цей момент)
// 2. Перевіряємо, що товар існує (якщо ні показуємо помилку, не чіпаючи дані)
// 3. Рахуємо нову ціну/залишок уже на гарантовано актуальному стані та записуємо зміни


// порахувати ітогову ціну та залишок на складі на базі/основі поточного овару, якзо кігцевий залишок не ціле число або меншеза нуль, перервати та видати помилку Insufficient stock or invalid stock_quantity. Інакше оновити товар у БД і повернути оновлений рядок
      const nextPrice = price !== undefined ? String(price) : current.price;

      let nextStock = Number(current.stock_quantity);
      if (stockQuantity !== undefined) {
        nextStock = Number(stockQuantity);
      }
      if (stockDelta !== undefined) {
        nextStock += Number(stockDelta);
      }

      if (!Number.isInteger(nextStock) || nextStock < 0) {
        const err = new Error("Insufficient stock or invalid stock_quantity");
        err.code = "INVALID_STOCK";
        throw err;
      }

      const updateSql = `
        UPDATE product
        SET price = ?::numeric(12, 2), stock_quantity = ?::integer
        WHERE product_id = ? AND deleted_at IS NULL
        RETURNING product_id, name, description, price, stock_quantity, deleted_at
      `; //задай нові значення (онови) в колонку price запиши передане значення, приведене до точного десяткового числа з максимум 12 цифрами всього і 2 знаками після коми і в колонку stock_quantity запиши передане значення, приведене до цілого числа

      const updateRes = await trx.raw(updateSql, [nextPrice, nextStock, productId]);
      return updateRes.rows[0];
    });
  }
 
// Пошук товарів за назвою/описом (ILIKE) ILIKE це оператор пошуку за шаблоном у PostgreSQL, який працює без урахування регістру
  async searchByQuery(query) {
    const pattern = `%${query}%`; // створення шаблону для пошуку, який включає символи підстановки % перед і після запиту, щоб знайти товари, що містять цей запит у назві або описі

    // Знайди та виведи активні товари (які не видалені), у яких шуканий текст зустрічається в назві або описі без урахування регістру, і відсортуй їх за ID від меншого до більшого
    const sql = `
      SELECT product_id, name, description, price, stock_quantity, deleted_at
      FROM product
      WHERE deleted_at IS NULL AND ( name ILIKE ? OR COALESCE(description, '') ILIKE ?)
      ORDER BY product_id ASC
    `;

    const res = await this.db.raw(sql, [pattern, pattern]);
    return res.rows;
  }

  // Каталог активних товарів із фільтрацією за діапазоном цін, сортуванням та пагінацією
  async findCatalog({
      minPrice = 0,
      maxPrice = 999999999,
      limit = 10,
      offset = 0,
    } = {}) {
      const sql = `
        SELECT product_id, name, description, price, stock_quantity, deleted_at
        FROM product
        WHERE deleted_at IS NULL AND price >= ? AND price <= ?
        ORDER BY product_id ASC
        LIMIT ? OFFSET ?
      `; // Вибираємо активні товари в потрібному ціновому діапазоні, сортуємо за ID за зростанням та повертаємо потрібну сторінку через LIMIT та OFFSET

      const res = await this.db.raw(sql, [minPrice, maxPrice, limit, offset]);
      return res.rows;
    }

    // Soft delete Рядок залишається в таблиці, але для нього ставиться позначка, що він видалений, щоб його не враховувати в запитах. Це дозволяє зберігати історію та відновлювати дані при потребі.
    // Hard delete Рядок повністю назавжди стирається з таблиці командою DELETE FROM. З плюсів це те, що не залишається непотребу у в таблицях, простіші запити (не треба фільтрувати deleted_at IS NULL). Але відновити без бекапу вже не вийде, а якщо на запис посилаються інші таблиці, база може заблокувати видалення через FK або порушити цілісність даних
    // Перевіряє, чи є товар хоча б в одному замовленні
  async hasOrders(productId, trx = this.db) {
    const res = await trx.raw(
      `SELECT 1 FROM order_product WHERE product_id = ? LIMIT 1`,
      [productId]
    );
    return res.rows.length > 0;
  }

  // Soft delete: позначає товар видаленим через deleted_at
  async softDelete(productId, trx = this.db) {
    const res = await trx.raw(
      `
      UPDATE product
      SET deleted_at = NOW()
      WHERE product_id = ? AND deleted_at IS NULL
      RETURNING product_id, name, description, price, stock_quantity, deleted_at
      `,
      [productId]
    );
    return res.rows[0] || null;
  }

  // Hard delete: прибирає товар з кошиків і видаляє сам запис з product
  async hardDelete(productId, trx = this.db) {
    await trx.raw(`DELETE FROM cart_item WHERE product_id = ?`, [productId]);

    const res = await trx.raw(
      `
      DELETE FROM product
      WHERE product_id = ?
      RETURNING product_id
      `,
      [productId]
    );
    return res.rows.length > 0;
  }

  // Топ товарів за виручкою та їхня частка в загальних продажах (CTE + RANK()/ROW_NUMBER() + SUM() OVER)
  async getTopProductsByRevenue(limit = 10, trx = this.db) {
    const res = await trx.raw(
      // початок СТЕ
      `WITH product_revenue AS (
      SELECT p.product_id, p.name, SUM(op.quantity * op.price_at_purchase) AS revenue
      FROM product p
      JOIN order_product op ON op.product_id = p.product_id
      JOIN orders o ON o.order_id = op.order_id
      WHERE o.status <> 'Cancelled'
      GROUP BY p.product_id, p.name
      )
      SELECT 
      -- віконна функція 
      RANK() OVER (ORDER BY revenue DESC) AS rank_by_revenue,
      product_id, name, revenue,
      ROUND( revenue * 100.0 / NULLIF(SUM(revenue) OVER (), 0), 2) AS share_pct
      FROM product_revenue
      ORDER BY rank_by_revenue ASC, product_id ASC
      LIMIT ?`, 
      [limit]
    );
     // Перетворюємо рядки з бази на об'єкти з потрібними типами даних (числа, рядки)
    return res.rows.map((row) => ({
      rank_by_revenue: Number(row.rank_by_revenue),
      product_id: Number(row.product_id),
      name: row.name,
      revenue: Number(row.revenue),
      share_pct: Number(row.share_pct),
    }));
  }
}

module.exports = ProductRepository;

// just to make a commit
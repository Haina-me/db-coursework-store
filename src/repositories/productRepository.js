//ProductRepository "перекладач з JS на SQL".  його завдання прийняти параметри, виконати SQL-запит через knex та повернути сирі рядки з БД
"use strict";

class ProductRepository {
  constructor(db) {
    this.db = db;
  }

  // робить транзакцію через knex (trx), прибирає зайві пробіли .trim()
  async createMany(products) {
    return this.db.transaction(async (trx) => { // починаємо транзакцію 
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

  // Новий метод для оновлення ціни або попвнення/списання з блокуванням
  async updateWithLock(productId, { price, stockQuantity, stockDelta } = {}) {
    return this.db.transaction(async (trx) => {
      const selectSql = `
        SELECT product_id, name, description, price, stock_quantity, deleted_at
        FROM product
        WHERE product_id = ? AND deleted_at IS NULL  
        FOR UPDATE
      `; 
 
      const selectRes = await trx.raw(selectSql, [productId]);
      const current = selectRes.rows[0];

      if (!current) {
        const err = new Error(`Product ${productId} not found`);
        err.code = "NOT_FOUND";
        throw err;
      }
      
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
      `;
      const updateRes = await trx.raw(updateSql, [nextPrice, nextStock, productId]);
      return updateRes.rows[0];
    });
  }
 
// Пошук товарів за назвою/описом (ILIKE) 
  async searchByQuery(query) {
    const pattern = `%${query}%`; // створення шаблону для пошуку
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
      `; 

      const res = await this.db.raw(sql, [minPrice, maxPrice, limit, offset]);
      return res.rows;
    }

    // Софт +хард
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
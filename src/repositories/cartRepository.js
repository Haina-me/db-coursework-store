const db = require("../db");

function lockActiveCustomer(customerId, trx) {
  return trx("customer")
    .where({ customer_id: customerId })
    .whereNull("deleted_at")
    .forShare()
    .first("customer_id");
}

function lockActiveProduct(productId, trx) {
  return trx("product")
    .where({ product_id: productId })
    .whereNull("deleted_at")
    .forUpdate()
    .first("product_id", "stock_quantity");
}

function findCartItem(customerId, productId, trx) {
  return trx("cart_item")
    .where({ customer_id: customerId, product_id: productId })
    .forUpdate()
    .first();
}

function upsertCartItem(customerId, productId, quantity, trx) {
  return trx("cart_item")
    .insert({ customer_id: customerId, product_id: productId, quantity })
    .onConflict(["customer_id", "product_id"])
    .merge({ quantity: trx.raw("cart_item.quantity + excluded.quantity") })
    .returning("*");
}

function findCartByCustomer(customerId, { limit, offset }) {
  return db("cart_item as ci")
    .join("product as p", "p.product_id", "ci.product_id")
    .where("ci.customer_id", customerId)
    .select(
      "ci.product_id",
      "p.name as product_name",
      "p.price",
      "ci.quantity",
      "ci.added_at",
      db.raw("p.deleted_at IS NULL AS is_available"),
      db.raw("p.price * ci.quantity AS line_total"),
      db.raw(`COALESCE(SUM(p.price * ci.quantity)
                    FILTER (WHERE p.deleted_at IS NULL) OVER (), 0) AS cart_total`),
    )
    .orderBy([{ column: "ci.added_at" }, { column: "ci.product_id" }])
    .limit(limit)
    .offset(offset);
}

function findInsufficientStockItems({ customerId, limit, offset }) {
  const query = db("cart_item as ci")
    .join("product as p", "p.product_id", "ci.product_id")
    .select(
      "ci.customer_id",
      "ci.product_id",
      "p.name as product_name",
      "ci.quantity",
      "p.stock_quantity",
      db.raw("ci.quantity - p.stock_quantity AS shortage"),
    )
    .where("ci.quantity", ">", db.ref("p.stock_quantity"))
    .whereNull("p.deleted_at")
    .orderBy([
      { column: "shortage", order: "desc" },
      { column: "ci.customer_id" },
      { column: "ci.product_id" },
    ])
    .limit(limit)
    .offset(offset);

  if (customerId !== undefined) {
    query.where("ci.customer_id", customerId);
  }
  return query;
}

function updateCartItemQuantity(customerId, productId, quantity, trx) {
  return trx("cart_item")
    .where({ customer_id: customerId, product_id: productId })
    .update({ quantity })
    .returning("*");
}

function deleteCartItem(customerId, productId, trx = db) {
  return trx("cart_item")
    .where({ customer_id: customerId, product_id: productId })
    .del()
    .returning("*");
}

function deleteAllCartItems(customerId, trx = db) {
  return trx("cart_item")
    .where({ customer_id: customerId })
    .del()
    .returning("*");
}

const ABANDONED_CARTS_SQL = `WITH product_lost AS (
    SELECT p.product_id,
           p.name AS product_name,
           COUNT(DISTINCT ci.customer_id) AS customers_count,
           SUM(ci.quantity) AS units_in_carts,
           SUM(ci.quantity * p.price) AS lost_revenue
    FROM cart_item ci
    JOIN customer c ON c.customer_id = ci.customer_id
    JOIN product p ON p.product_id = ci.product_id
    WHERE c.deleted_at IS NULL
      AND p.deleted_at IS NULL
      AND ci.added_at < now() - make_interval(days => ?::int)
      AND NOT EXISTS (
          SELECT 1
          FROM orders o
          JOIN order_product op ON op.order_id = o.order_id
          WHERE o.customer_id = ci.customer_id
            AND op.product_id = ci.product_id
            AND o.status <> 'Cancelled'
            AND o.order_date >= ci.added_at
      )
    GROUP BY p.product_id, p.name
)
SELECT product_id, product_name, customers_count, units_in_carts, lost_revenue,
       RANK() OVER (ORDER BY lost_revenue DESC) AS revenue_rank,
       ROUND(100 * lost_revenue / SUM(lost_revenue) OVER (), 1) AS share_percent
FROM product_lost
ORDER BY revenue_rank, product_id
LIMIT ?`;

async function findAbandonedCartsReport({ days, limit }) {
  const result = await db.raw(ABANDONED_CARTS_SQL, [days, limit]);
  return result.rows;
}

module.exports = {
  findAbandonedCartsReport,
  updateCartItemQuantity,
  deleteCartItem,
  deleteAllCartItems,

  findInsufficientStockItems,
  lockActiveCustomer,
  lockActiveProduct,
  findCartItem,
  upsertCartItem,
  findCartByCustomer,
};

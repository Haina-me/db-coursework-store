const db = require("../db/knex");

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
      db.raw("p.deleted_at is null as is_available"),
      db.raw("p.price * ci.quantity as line_total"),
      db.raw(`coalesce(sum(p.price * ci.quantity)
                    filter (where p.deleted_at is null) over (), 0) as cart_total`),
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

module.exports = {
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

"use strict";

const db = require("../db/knex");

const INSERT_CUSTOMER_SQL = `
  INSERT INTO customer (name, email, password_hash, phone, deleted_at)
  VALUES (btrim(?), lower(btrim(?)), ?, btrim(?), NULL)
  ON CONFLICT (lower(email)) WHERE deleted_at IS NULL
  DO NOTHING
  RETURNING customer_id, name, email, phone
`;

function insertCustomer({ name, email, passwordHash, phone }, trx = db) {
  return trx.raw(INSERT_CUSTOMER_SQL, [name, email, passwordHash, phone]);
}

const INSERT_DEFAULT_ADDRESS_SQL = `
  INSERT INTO address (customer_id, city, street, is_default, deleted_at)
  VALUES (?, btrim(?), btrim(?), TRUE, NULL)
  RETURNING address_id, customer_id, city, street, is_default
`;

function insertDefaultAddress(customerId, { city, street }, trx = db) {
  return trx.raw(INSERT_DEFAULT_ADDRESS_SQL, [customerId, city, street]);
}

const INSERT_DEFAULT_PAYMENT_SQL = `
  INSERT INTO payment_data (
    customer_id, card_type, card_mask, expiration_date, is_default, deleted_at
  )
  VALUES (?, ?::card_type_enum, ?, ?, TRUE, NULL)
  RETURNING payment_data_id, customer_id, card_type, card_mask, expiration_date, is_default
`;

function insertDefaultPayment(
  customerId,
  { cardType, cardMask, expirationDate },
  trx = db,
) {
  return trx.raw(INSERT_DEFAULT_PAYMENT_SQL, [
    customerId,
    cardType,
    cardMask,
    expirationDate,
  ]);
}

const LOCK_ACTIVE_ADDRESSES_SQL = `
  SELECT address_id
  FROM address
  WHERE customer_id = ?
    AND deleted_at IS NULL
  ORDER BY address_id ASC
  FOR UPDATE
`;

function lockActiveAddresses(customerId, trx) {
  return trx.raw(LOCK_ACTIVE_ADDRESSES_SQL, [customerId]);
}

const FIND_ACTIVE_ADDRESS_SQL = `
  SELECT address_id
  FROM address
  WHERE address_id = ?
    AND customer_id = ?
    AND deleted_at IS NULL
`;

function findActiveAddress(customerId, addressId, trx) {
  return trx.raw(FIND_ACTIVE_ADDRESS_SQL, [addressId, customerId]);
}

const CLEAR_DEFAULT_ADDRESS_SQL = `
  UPDATE address
  SET is_default = FALSE
  WHERE customer_id = ?
    AND deleted_at IS NULL
    AND is_default = TRUE
`;

function clearDefaultAddress(customerId, trx) {
  return trx.raw(CLEAR_DEFAULT_ADDRESS_SQL, [customerId]);
}

const SET_DEFAULT_ADDRESS_SQL = `
  UPDATE address
  SET is_default = TRUE
  WHERE address_id = ?
    AND customer_id = ?
    AND deleted_at IS NULL
  RETURNING address_id, customer_id, city, street, is_default
`;

function setDefaultAddress(customerId, addressId, trx) {
  return trx.raw(SET_DEFAULT_ADDRESS_SQL, [addressId, customerId]);
}

const LOCK_ACTIVE_PAYMENTS_SQL = `
  SELECT payment_data_id
  FROM payment_data
  WHERE customer_id = ?
    AND deleted_at IS NULL
  ORDER BY payment_data_id ASC
  FOR UPDATE
`;

function lockActivePayments(customerId, trx) {
  return trx.raw(LOCK_ACTIVE_PAYMENTS_SQL, [customerId]);
}

const FIND_ACTIVE_PAYMENT_SQL = `
  SELECT payment_data_id
  FROM payment_data
  WHERE payment_data_id = ?
    AND customer_id = ?
    AND deleted_at IS NULL
`;

function findActivePayment(customerId, paymentDataId, trx) {
  return trx.raw(FIND_ACTIVE_PAYMENT_SQL, [paymentDataId, customerId]);
}

const CLEAR_DEFAULT_PAYMENT_SQL = `
  UPDATE payment_data
  SET is_default = FALSE
  WHERE customer_id = ?
    AND deleted_at IS NULL
    AND is_default = TRUE
`;

function clearDefaultPayment(customerId, trx) {
  return trx.raw(CLEAR_DEFAULT_PAYMENT_SQL, [customerId]);
}

const SET_DEFAULT_PAYMENT_SQL = `
  UPDATE payment_data
  SET is_default = TRUE
  WHERE payment_data_id = ?
    AND customer_id = ?
    AND deleted_at IS NULL
  RETURNING payment_data_id, customer_id, card_type, card_mask, expiration_date, is_default
`;

function setDefaultPayment(customerId, paymentDataId, trx) {
  return trx.raw(SET_DEFAULT_PAYMENT_SQL, [paymentDataId, customerId]);
}

const SOFT_DELETE_CUSTOMER_SUMMARY_SQL = `
  WITH params AS (
    SELECT ?::integer AS cid, now() AS ts
  ),
  upd_customer AS (
    UPDATE customer c
    SET deleted_at = p.ts
    FROM params p
    WHERE c.customer_id = p.cid
      AND c.deleted_at IS NULL
    RETURNING c.customer_id, c.deleted_at
  ),
  upd_address AS (
    UPDATE address a
    SET deleted_at = p.ts,
        is_default = FALSE
    FROM params p, upd_customer uc
    WHERE a.customer_id = uc.customer_id
      AND a.deleted_at IS NULL
    RETURNING a.address_id
  ),
  upd_payment AS (
    UPDATE payment_data pd
    SET deleted_at = p.ts,
        is_default = FALSE
    FROM params p, upd_customer uc
    WHERE pd.customer_id = uc.customer_id
      AND pd.deleted_at IS NULL
    RETURNING pd.payment_data_id
  ),
  del_cart AS (
    DELETE FROM cart_item ci
    USING params p, upd_customer uc
    WHERE ci.customer_id = uc.customer_id
    RETURNING ci.product_id
  )
  SELECT
    (SELECT count(*)::int FROM upd_customer) AS customer_updated,
    (SELECT max(deleted_at) FROM upd_customer) AS deleted_at,
    (SELECT count(*)::int FROM upd_address) AS addresses_updated,
    (SELECT count(*)::int FROM upd_payment) AS payments_updated,
    (SELECT count(*)::int FROM del_cart) AS cart_items_deleted
`;

function softDeleteCustomerSummary(customerId, trx) {
  return trx.raw(SOFT_DELETE_CUSTOMER_SUMMARY_SQL, [customerId]);
}

const FIND_ACTIVE_CUSTOMER_PROFILE_SQL = `
  SELECT
    c.customer_id,
    c.name,
    c.email,
    c.phone,
    a.address_id,
    a.city,
    a.street,
    a.is_default AS is_default_address,
    pd.payment_data_id,
    pd.card_type,
    pd.card_mask,
    pd.expiration_date,
    pd.is_default AS is_default_card
  FROM customer c
  LEFT JOIN address a
    ON a.customer_id = c.customer_id
   AND a.deleted_at IS NULL
  LEFT JOIN payment_data pd
    ON pd.customer_id = c.customer_id
   AND pd.deleted_at IS NULL
  WHERE c.customer_id = ?
    AND c.deleted_at IS NULL
  ORDER BY
    a.is_default DESC NULLS LAST,
    a.address_id,
    pd.is_default DESC NULLS LAST,
    pd.payment_data_id
`;

function findActiveCustomerProfile(customerId, trx = db) {
  return trx.raw(FIND_ACTIVE_CUSTOMER_PROFILE_SQL, [customerId]);
}

const FIND_ACTIVE_CUSTOMERS_SQL = `
  SELECT DISTINCT
    c.customer_id,
    c.name,
    c.email,
    c.phone
  FROM customer c
  LEFT JOIN address a
    ON a.customer_id = c.customer_id
   AND a.deleted_at IS NULL
  WHERE c.deleted_at IS NULL
    AND (?::text IS NULL OR a.city ILIKE ?)
  ORDER BY c.customer_id
  LIMIT ? OFFSET ?
`;

function findActiveCustomers(
  { city = null, limit = 10, offset = 0 },
  trx = db,
) {
  return trx.raw(FIND_ACTIVE_CUSTOMERS_SQL, [city, city, limit, offset]);
}

const PRODUCT_REVENUE_BY_SHIPPING_SQL = `
  WITH order_line_items AS (
    SELECT
      o.shipping_method,
      p.product_id,
      p.name AS product_name,
      CASE WHEN p.deleted_at IS NULL THEN 'Активний' ELSE 'Видалений' END AS product_status,
      op.order_id,
      op.quantity,
      (op.quantity * op.price_at_purchase)::numeric(12, 2) AS line_revenue
    FROM order_product op
    JOIN orders o
      ON o.order_id = op.order_id
    JOIN product p
      ON p.product_id = op.product_id
    LEFT JOIN customer c
      ON c.customer_id = o.customer_id
    LEFT JOIN address a
      ON a.address_id = o.shipping_address_id
     AND a.customer_id = o.customer_id
    WHERE o.status <> 'Cancelled'
      AND (?::shipping_method_enum IS NULL OR o.shipping_method = ?::shipping_method_enum)
  ),
  shipping_product_summary AS (
    SELECT
      shipping_method,
      product_id,
      product_name,
      product_status,
      COUNT(DISTINCT order_id)::int AS orders_count,
      SUM(quantity)::int AS units_sold,
      SUM(line_revenue)::numeric(12, 2) AS product_revenue
    FROM order_line_items
    GROUP BY
      shipping_method,
      product_id,
      product_name,
      product_status
    HAVING SUM(line_revenue) > ?::numeric
  )
  SELECT
    shipping_method,
    product_id,
    product_name,
    product_status,
    orders_count,
    units_sold,
    product_revenue,
    SUM(product_revenue) OVER (PARTITION BY shipping_method)::numeric(12, 2) AS shipping_total_revenue,
    ROUND(
      (product_revenue / NULLIF(SUM(product_revenue) OVER (PARTITION BY shipping_method), 0)) * 100,
      2
    ) AS revenue_share_pct,
    DENSE_RANK() OVER (
      PARTITION BY shipping_method
      ORDER BY product_revenue DESC, units_sold DESC
    )::int AS rank_in_shipping_method
  FROM shipping_product_summary
  ORDER BY
    shipping_method,
    rank_in_shipping_method,
    product_name
`;

async function findProductRevenueByShipping(
  { shippingMethod = null, minRevenue = 0 },
  trx = db,
) {
  const result = await trx.raw(PRODUCT_REVENUE_BY_SHIPPING_SQL, [
    shippingMethod,
    shippingMethod,
    minRevenue,
  ]);
  return result.rows;
}

module.exports = {
  db,
  insertCustomer,
  insertDefaultAddress,
  insertDefaultPayment,
  lockActiveAddresses,
  findActiveAddress,
  clearDefaultAddress,
  setDefaultAddress,
  lockActivePayments,
  findActivePayment,
  clearDefaultPayment,
  setDefaultPayment,
  softDeleteCustomerSummary,
  findActiveCustomerProfile,
  findActiveCustomers,
  findProductRevenueByShipping,
};

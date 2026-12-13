"use strict";

const db = require("../db/knex");

// Реєстрація клієнта з опціональною початковою адресою та карткою
// Повертає null, якщо активний клієнт з таким email уже існує

async function registerCustomer({
  name,
  email,
  passwordHash,
  phone,
  address = null,
  payment = null,
}) {
  return db.transaction(async (trx) => {
    const customerRes = await trx.raw(
      `
      INSERT INTO customer (name, email, password_hash, phone, deleted_at)
      VALUES (btrim(?), lower(btrim(?)), ?, btrim(?), NULL)
      ON CONFLICT (lower(email)) WHERE deleted_at IS NULL
      DO NOTHING
      RETURNING customer_id, name, email, phone
      `,
      [name, email, passwordHash, phone],
    );

    const createdCustomer = customerRes.rows[0];
    if (!createdCustomer) {
      return null;
    }

    let createdAddress = null;
    if (address && address.city && address.street) {
      const addrRes = await trx.raw(
        `
        INSERT INTO address (customer_id, city, street, is_default, deleted_at)
        VALUES (?, btrim(?), btrim(?), TRUE, NULL)
        RETURNING address_id, customer_id, city, street, is_default
        `,
        [createdCustomer.customer_id, address.city, address.street],
      );
      createdAddress = addrRes.rows[0] || null;
    }

    let createdPayment = null;
    if (
      payment &&
      payment.cardType &&
      payment.cardMask &&
      payment.expirationDate
    ) {
      const payRes = await trx.raw(
        `
        INSERT INTO payment_data (
          customer_id, card_type, card_mask, expiration_date, is_default, deleted_at
        )
        VALUES (?, ?::card_type_enum, ?, ?, TRUE, NULL)
        RETURNING payment_data_id, customer_id, card_type, card_mask, expiration_date, is_default
        `,
        [
          createdCustomer.customer_id,
          payment.cardType,
          payment.cardMask,
          payment.expirationDate,
        ],
      );
      createdPayment = payRes.rows[0] || null;
    }

    return {
      ...createdCustomer,
      address: createdAddress,
      payment: createdPayment,
    };
  });
}

// Зміна основної адреси (is_default = TRUE) в одній транзакції з FOR UPDATE

async function setDefaultAddress(customerId, addressId) {
  return db.transaction(async (trx) => {
    await trx.raw(
      `
      SELECT address_id
      FROM address
      WHERE customer_id = ?
        AND deleted_at IS NULL
      FOR UPDATE
      `,
      [customerId],
    );

    const targetRes = await trx.raw(
      `
      SELECT address_id
      FROM address
      WHERE address_id = ?
        AND customer_id = ?
        AND deleted_at IS NULL
      `,
      [addressId, customerId],
    );

    if (!targetRes.rows[0]) {
      return null;
    }

    await trx.raw(
      `
      UPDATE address
      SET is_default = FALSE
      WHERE customer_id = ?
        AND deleted_at IS NULL
        AND is_default = TRUE
      `,
      [customerId],
    );

    const updatedRes = await trx.raw(
      `
      UPDATE address
      SET is_default = TRUE
      WHERE address_id = ?
        AND customer_id = ?
        AND deleted_at IS NULL
      RETURNING address_id, customer_id, city, street, is_default
      `,
      [addressId, customerId],
    );

    return updatedRes.rows[0] || null;
  });
}

// Зміна основної картки (is_default = TRUE) в одній транзакції з FOR UPDATE

async function setDefaultPayment(customerId, paymentDataId) {
  return db.transaction(async (trx) => {
    await trx.raw(
      `
      SELECT payment_data_id
      FROM payment_data
      WHERE customer_id = ?
        AND deleted_at IS NULL
      FOR UPDATE
      `,
      [customerId],
    );

    const targetRes = await trx.raw(
      `
      SELECT payment_data_id
      FROM payment_data
      WHERE payment_data_id = ?
        AND customer_id = ?
        AND deleted_at IS NULL
      `,
      [paymentDataId, customerId],
    );

    if (!targetRes.rows[0]) {
      return null;
    }

    await trx.raw(
      `
      UPDATE payment_data
      SET is_default = FALSE
      WHERE customer_id = ?
        AND deleted_at IS NULL
        AND is_default = TRUE
      `,
      [customerId],
    );

    const updatedRes = await trx.raw(
      `
      UPDATE payment_data
      SET is_default = TRUE
      WHERE payment_data_id = ?
        AND customer_id = ?
        AND deleted_at IS NULL
      RETURNING payment_data_id, customer_id, card_type, card_mask, expiration_date, is_default
      `,
      [paymentDataId, customerId],
    );

    return updatedRes.rows[0] || null;
  });
}

// Софт деліт клієнта, його активних адрес та карток (з is_default = FALSE)
// очищення кошика в одній транзакції з міткою deleted_at.

async function softDeleteCustomer(customerId) {
  return db.transaction(async (trx) => {
    const res = await trx.raw(
      `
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
        uc.customer_id,
        uc.deleted_at,
        (SELECT count(*)::int FROM upd_address) AS addresses_deactivated,
        (SELECT count(*)::int FROM upd_payment) AS payments_deactivated,
        (SELECT count(*)::int FROM del_cart) AS cart_items_removed
      FROM upd_customer uc
      `,
      [customerId],
    );

    return res.rows[0] || null;
  });
}

// Профіль активного клієнта з його активними адресами та картками

async function getCustomerProfile(customerId) {
  const res = await db.raw(
    `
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
      pd.is_default AS is_default_payment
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
      a.address_id ASC NULLS LAST,
      pd.is_default DESC NULLS LAST,
      pd.payment_data_id ASC NULLS LAST
    `,
    [customerId],
  );

  return res.rows;
}

// Список активних клієнтів із фільтрацією за містом (активна адреса) та пагінацією

async function listActiveCustomers({ city = null, limit = 10, offset = 0 }) {
  const res = await db.raw(
    `
    SELECT
      c.customer_id,
      c.name,
      c.email,
      c.phone
    FROM customer c
    WHERE c.deleted_at IS NULL
      AND (
        ?::text IS NULL
        OR EXISTS (
          SELECT 1
          FROM address a
          WHERE a.customer_id = c.customer_id
            AND a.deleted_at IS NULL
            AND a.city ILIKE ?
        )
      )
    ORDER BY c.customer_id ASC
    LIMIT ? OFFSET ?
    `,
    [city, city, limit, offset],
  );

  return res.rows;
}

async function getProductRevenueByShippingMethod() {
  const res = await db.raw(
    `
    WITH order_line_revenue AS (
      SELECT
        o.shipping_method,
        p.product_id,
        p.name AS product_name,
        CASE WHEN p.deleted_at IS NULL THEN 'Активний' ELSE 'Архівний' END AS product_status,
        op.quantity,
        op.quantity * op.price_at_purchase AS line_revenue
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
    ),
    shipping_product_agg AS (
      SELECT
        shipping_method,
        product_id,
        product_name,
        product_status,
        SUM(quantity)::int AS total_units_sold,
        ROUND(SUM(line_revenue)::numeric, 2) AS product_revenue
      FROM order_line_revenue
      GROUP BY
        shipping_method,
        product_id,
        product_name,
        product_status
    )
    SELECT
      shipping_method,
      product_id,
      product_name,
      product_status,
      total_units_sold,
      product_revenue,
      ROUND(SUM(product_revenue) OVER (PARTITION BY shipping_method)::numeric, 2) AS shipping_total_revenue,
      ROUND(
        (product_revenue / NULLIF(SUM(product_revenue) OVER (PARTITION BY shipping_method), 0)) * 100,
        2
      ) AS revenue_share_pct,
      DENSE_RANK() OVER (
        PARTITION BY shipping_method
        ORDER BY product_revenue DESC, total_units_sold DESC
      )::int AS rank_in_shipping_method
    FROM shipping_product_agg
    ORDER BY
      shipping_method,
      rank_in_shipping_method,
      product_name
    `,
  );

  return res.rows;
}

module.exports = {
  registerCustomer,
  setDefaultAddress,
  setDefaultPayment,
  softDeleteCustomer,
  getCustomerProfile,
  listActiveCustomers,
  getProductRevenueByShippingMethod,
};

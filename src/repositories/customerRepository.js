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

module.exports = {
  registerCustomer,
  setDefaultAddress,
  setDefaultPayment,
  softDeleteCustomer,
};

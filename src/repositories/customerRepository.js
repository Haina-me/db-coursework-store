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

module.exports = {
  registerCustomer,
};

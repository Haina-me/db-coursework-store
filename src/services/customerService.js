"use strict";

const crypto = require("crypto");
const db = require("../db/knex");
const customerRepository = require("../repositories/customerRepository");
const {
  isValidEmail,
  isValidCardMask,
  isValidExpirationDate,
} = require("../utils/validators");

const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const ALLOWED_CARD_TYPES = new Set(["Visa", "Mastercard"]);
const ALLOWED_SHIPPING_METHODS = new Set([
  "Нова Пошта",
  "Укрпошта",
  "Самовивіз",
  "Кур'єр",
]);

function createAppError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function parsePositiveInt(value, fieldName) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw createAppError(400, `${fieldName} має бути додатним цілим числом`);
  }
  return num;
}

function validateCustomerInput({ name, email, password, phone }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const cleanPhone = typeof phone === "string" ? phone.trim() : "";
  const plainPassword = typeof password === "string" ? password : "";

  if (cleanName.length < 2 || cleanName.length > 255) {
    throw createAppError(400, "Ім'я має містити від 2 до 255 символів");
  }
  if (!isValidEmail(cleanEmail) || cleanEmail.length > 255) {
    throw createAppError(400, "Некоректний формат email");
  }
  if (plainPassword.length < 8) {
    throw createAppError(400, "Пароль має містити щонайменше 8 символів");
  }
  if (!PHONE_REGEX.test(cleanPhone) || cleanPhone.length > 20) {
    throw createAppError(400, "Некоректний формат номера телефону");
  }

  return {
    name: cleanName,
    email: cleanEmail,
    passwordHash: hashPassword(plainPassword),
    phone: cleanPhone,
  };
}

function normalizeOptionalAddress(address) {
  if (!address) return null;
  const city = typeof address.city === "string" ? address.city.trim() : "";
  const street =
    typeof address.street === "string" ? address.street.trim() : "";

  if (!city && !street) return null;
  if (!city || city.length > 100 || !street || street.length > 255) {
    throw createAppError(400, "Адреса має містити дійсне місто та вулицю");
  }

  return { city, street };
}

function normalizeOptionalPayment(payment) {
  if (!payment) return null;
  const cardType =
    typeof payment.card_type === "string"
      ? payment.card_type.trim()
      : typeof payment.cardType === "string"
        ? payment.cardType.trim()
        : "";
  const cardMask =
    typeof payment.card_mask === "string"
      ? payment.card_mask.trim()
      : typeof payment.cardMask === "string"
        ? payment.cardMask.trim()
        : "";
  const expirationDate =
    typeof payment.expiration_date === "string"
      ? payment.expiration_date.trim()
      : typeof payment.expirationDate === "string"
        ? payment.expirationDate.trim()
        : "";

  if (!cardType && !cardMask && !expirationDate) return null;
  if (!ALLOWED_CARD_TYPES.has(cardType)) {
    throw createAppError(400, "Непідтримуваний тип картки");
  }
  if (!isValidCardMask(cardMask)) {
    throw createAppError(
      400,
      "Маска картки має відповідати формату '**** **** **** 1234'",
    );
  }
  if (!isValidExpirationDate(expirationDate)) {
    throw createAppError(
      400,
      "Дата закінчення має відповідати формату 'MM/YY'",
    );
  }

  return { cardType, cardMask, expirationDate };
}

async function registerCustomer(payload) {
  const base = validateCustomerInput(payload || {});
  const address = normalizeOptionalAddress(payload && payload.address);
  const payment = normalizeOptionalPayment(payload && payload.payment);

  const created = await db.transaction(async (trx) => {
    const customerRes = await customerRepository.insertCustomer(base, trx);
    const createdCustomer = customerRes.rows[0];
    if (!createdCustomer) {
      return null;
    }

    let createdAddress = null;
    if (address) {
      const addrRes = await customerRepository.insertDefaultAddress(
        createdCustomer.customer_id,
        address,
        trx,
      );
      createdAddress = addrRes.rows[0] || null;
    }

    let createdPayment = null;
    if (payment) {
      const payRes = await customerRepository.insertDefaultPayment(
        createdCustomer.customer_id,
        payment,
        trx,
      );
      createdPayment = payRes.rows[0] || null;
    }

    return {
      ...createdCustomer,
      address: createdAddress,
      payment: createdPayment,
    };
  });

  if (!created) {
    throw createAppError(409, "Активний клієнт з цим email вже існує");
  }

  return created;
}

async function setDefaultAddress(customerId, addressId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const aid = parsePositiveInt(addressId, "addressId");

  const updated = await db.transaction(async (trx) => {
    await customerRepository.lockActiveAddresses(cid, trx);
    const targetRes = await customerRepository.findActiveAddress(cid, aid, trx);
    if (!targetRes.rows[0]) {
      return null;
    }

    await customerRepository.clearDefaultAddress(cid, trx);
    const updatedRes = await customerRepository.setDefaultAddress(
      cid,
      aid,
      trx,
    );
    return updatedRes.rows[0] || null;
  });

  if (!updated) {
    throw createAppError(404, "Активну адресу клієнта не знайдено");
  }

  return updated;
}

async function setDefaultPayment(customerId, paymentDataId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const pid = parsePositiveInt(paymentDataId, "paymentDataId");

  const updated = await db.transaction(async (trx) => {
    await customerRepository.lockActivePayments(cid, trx);
    const targetRes = await customerRepository.findActivePayment(cid, pid, trx);
    if (!targetRes.rows[0]) {
      return null;
    }

    await customerRepository.clearDefaultPayment(cid, trx);
    const updatedRes = await customerRepository.setDefaultPayment(
      cid,
      pid,
      trx,
    );
    return updatedRes.rows[0] || null;
  });

  if (!updated) {
    throw createAppError(404, "Активний метод оплати клієнта не знайдено");
  }

  return updated;
}

async function softDeleteCustomer(customerId) {
  const cid = parsePositiveInt(customerId, "customerId");

  const summary = await db.transaction(async (trx) => {
    const res = await customerRepository.softDeleteCustomerSummary(cid, trx);
    const row = res.rows[0];
    if (!row || row.customer_updated === 0) {
      return null;
    }

    return {
      customer_id: cid,
      deleted_at: row.deleted_at,
      addresses_deactivated: row.addresses_updated,
      payments_deactivated: row.payments_updated,
      cart_items_removed: row.cart_items_deleted,
    };
  });

  if (!summary) {
    throw createAppError(404, "Активного клієнта не знайдено");
  }

  return summary;
}

async function getCustomerProfile(customerId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const res = await customerRepository.findActiveCustomerProfile(cid);
  const rows = res.rows;

  if (!rows.length) {
    throw createAppError(404, "Активного клієнта не знайдено");
  }

  const first = rows[0];
  const addressesMap = new Map();
  const paymentsMap = new Map();

  for (const row of rows) {
    if (row.address_id && !addressesMap.has(row.address_id)) {
      addressesMap.set(row.address_id, {
        address_id: row.address_id,
        city: row.city,
        street: row.street,
        is_default: row.is_default_address,
      });
    }
    if (row.payment_data_id && !paymentsMap.has(row.payment_data_id)) {
      paymentsMap.set(row.payment_data_id, {
        payment_data_id: row.payment_data_id,
        card_type: row.card_type,
        card_mask: row.card_mask,
        expiration_date: row.expiration_date,
        is_default: row.is_default_card,
      });
    }
  }

  return {
    customer_id: first.customer_id,
    name: first.name,
    email: first.email,
    phone: first.phone,
    addresses: Array.from(addressesMap.values()),
    payments: Array.from(paymentsMap.values()),
  };
}

async function listActiveCustomers({
  city = null,
  limit = 10,
  offset = 0,
} = {}) {
  let normalizedCity = null;
  if (city !== undefined && city !== null && String(city).trim() !== "") {
    normalizedCity = String(city).trim();
  }

  const parsedLimit = Number(limit);
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    throw createAppError(
      400,
      "Параметр limit має бути цілим числом від 1 до 100",
    );
  }

  const parsedOffset = Number(offset);
  if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
    throw createAppError(400, "Параметр offset має бути цілим числом >= 0");
  }

  const res = await customerRepository.findActiveCustomers({
    city: normalizedCity,
    limit: parsedLimit,
    offset: parsedOffset,
  });

  return res.rows;
}

async function getProductRevenueByShipping({
  shippingMethod = null,
  minRevenue = 0,
} = {}) {
  let normalizedShippingMethod = null;
  if (
    shippingMethod !== undefined &&
    shippingMethod !== null &&
    String(shippingMethod).trim() !== ""
  ) {
    normalizedShippingMethod = String(shippingMethod).trim();
    if (!ALLOWED_SHIPPING_METHODS.has(normalizedShippingMethod)) {
      throw createAppError(400, "Непідтримуваний спосіб доставки");
    }
  }

  const parsedMinRevenue = Number(minRevenue);
  if (!Number.isFinite(parsedMinRevenue) || parsedMinRevenue < 0) {
    throw createAppError(400, "Параметр minRevenue має бути числом >= 0");
  }

  return customerRepository.findProductRevenueByShipping({
    shippingMethod: normalizedShippingMethod,
    minRevenue: parsedMinRevenue,
  });
}

module.exports = {
  registerCustomer,
  setDefaultAddress,
  setDefaultPayment,
  softDeleteCustomer,
  getCustomerProfile,
  listActiveCustomers,
  getProductRevenueByShipping,
};

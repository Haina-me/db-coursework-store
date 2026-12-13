"use strict";

const crypto = require("crypto");
const customerRepository = require("../repositories/customerRepository");

const EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const CARD_MASK_REGEX = /^\*{4} \*{4} \*{4} [0-9]{4}$/;
const EXPIRATION_REGEX = /^(0[1-9]|1[0-2])\/[0-9]{2}$/;
const ALLOWED_CARD_TYPES = new Set(["Visa", "Mastercard"]);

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
    throw createAppError(400, `${fieldName} має бути додатнім цілим числом`);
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
    throw createAppError(400, "Ім'я має бути довжиною від 2 до 255 символів");
  }
  if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 255) {
    throw createAppError(400, "Невірний формат email");
  }
  if (plainPassword.length < 8) {
    throw createAppError(400, "Пароль має бути не менше 8 символів");
  }
  if (!PHONE_REGEX.test(cleanPhone) || cleanPhone.length > 20) {
    throw createAppError(400, "Невірний формат номера телефону");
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
  if (!CARD_MASK_REGEX.test(cardMask)) {
    throw createAppError(
      400,
      "Маска картки має відповідати формату '**** **** **** 1234'",
    );
  }
  if (!EXPIRATION_REGEX.test(expirationDate)) {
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

  const created = await customerRepository.registerCustomer({
    ...base,
    address,
    payment,
  });

  if (!created) {
    throw createAppError(409, "Активний клієнт з цим email вже існує");
  }

  return created;
}

async function setDefaultAddress(customerId, addressId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const aid = parsePositiveInt(addressId, "addressId");

  const updated = await customerRepository.setDefaultAddress(cid, aid);
  if (!updated) {
    throw createAppError(404, "Активна адреса клієнта не знайдена");
  }
  return updated;
}

async function setDefaultPayment(customerId, paymentDataId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const pid = parsePositiveInt(paymentDataId, "paymentDataId");

  const updated = await customerRepository.setDefaultPayment(cid, pid);
  if (!updated) {
    throw createAppError(404, "Активний метод оплати клієнта не знайдено");
  }
  return updated;
}

async function softDeleteCustomer(customerId) {
  const validCustomerId = parsePositiveInt(customerId, "customerId");
  const result = await customerRepository.softDeleteCustomer(validCustomerId);

  if (!result) {
    throw createAppError(404, "Активного клієнта не знайдено");
  }

  return result;
}

module.exports = {
  registerCustomer,
  setDefaultAddress,
  setDefaultPayment,
  softDeleteCustomer,
};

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
    throw createAppError(400, `${fieldName} must be a positive integer`);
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
    throw createAppError(400, "Name must be between 2 and 255 characters");
  }
  if (!EMAIL_REGEX.test(cleanEmail) || cleanEmail.length > 255) {
    throw createAppError(400, "Invalid email format");
  }
  if (plainPassword.length < 8) {
    throw createAppError(400, "Password must be at least 8 characters long");
  }
  if (!PHONE_REGEX.test(cleanPhone) || cleanPhone.length > 20) {
    throw createAppError(400, "Invalid phone number format");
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
    throw createAppError(400, "Address must include valid city and street");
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
    throw createAppError(400, "Unsupported card type");
  }
  if (!CARD_MASK_REGEX.test(cardMask)) {
    throw createAppError(400, "Card mask must match '**** **** **** 1234'");
  }
  if (!EXPIRATION_REGEX.test(expirationDate)) {
    throw createAppError(400, "Expiration date must match 'MM/YY'");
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
    throw createAppError(409, "Active customer with this email already exists");
  }

  return created;
}

async function setDefaultAddress(customerId, addressId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const aid = parsePositiveInt(addressId, "addressId");

  const updated = await customerRepository.setDefaultAddress(cid, aid);
  if (!updated) {
    throw createAppError(404, "Active customer address not found");
  }
  return updated;
}

async function setDefaultPayment(customerId, paymentDataId) {
  const cid = parsePositiveInt(customerId, "customerId");
  const pid = parsePositiveInt(paymentDataId, "paymentDataId");

  const updated = await customerRepository.setDefaultPayment(cid, pid);
  if (!updated) {
    throw createAppError(404, "Active customer payment method not found");
  }
  return updated;
}

module.exports = {
  registerCustomer,
  setDefaultAddress,
  setDefaultPayment,
};

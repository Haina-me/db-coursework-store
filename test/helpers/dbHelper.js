"use strict";

require("dotenv").config();
const knex = require("knex");
const knexConfig = require("../../knexfile");

const testEnv = process.env.NODE_ENV === "test" || process.env.TEST_DB_NAME ? "test" : "test";
const db = knex(knexConfig[testEnv]);

let seq = 0;

async function resetDatabase() {
  const conn = db.client.config.connection;
  const dbName = typeof conn === "string" ? conn : conn.database;
  if (!String(dbName).endsWith("_test")) {
    throw new Error(`Небезпечно очищати не тестову БД: ${dbName}`);
  }

  seq = 0;
  await db.raw(`
    TRUNCATE TABLE order_product, orders, payment_data, address, product, customer
    RESTART IDENTITY CASCADE
  `);
}

async function createCustomer(overrides = {}) {
  const n = ++seq;
  const [row] = await db("customer")
    .insert({
      name: `Test Customer ${n}`,
      email: `user${n}@example.com`,
      password_hash: "hash",
      phone: "+380501234567",
      ...overrides,
    })
    .returning("*");
  return row;
}

async function createProduct(overrides = {}) {
  const n = ++seq;
  const [row] = await db("product")
    .insert({
      name: `Product ${n}`,
      price: "100.00",
      stock_quantity: 10,
      ...overrides,
    })
    .returning("*");
  return row;
}

async function createCustomerWithDefaults() {
  const customer = await createCustomer();
  const [address] = await db("address")
    .insert({
      customer_id: customer.customer_id,
      street: "Khreshchatyk 1",
      city: "Kyiv",
      is_default: true,
    })
    .returning("*");
  const [payment] = await db("payment_data")
    .insert({
      customer_id: customer.customer_id,
      card_type: "Visa",
      card_mask: "**** **** **** 4242",
      expiration_date: "12/30",
      is_default: true,
    })
    .returning("*");
  return { customer, address, payment };
}

module.exports = {
  db,
  resetDatabase,
  createCustomer,
  createProduct,
  createCustomerWithDefaults,
};



















/*
"use strict";

const db = require("../../src/db");

let seq = 0;

async function resetDatabase() {
  const conn = db.client.config.connection;
  const dbName = typeof conn === "string" ? conn : conn.database;
  if (!String(dbName).endsWith("_test")) {
    throw new Error(`Небезпечно очищати не тестову БД: ${dbName}`);
  }

  seq = 0;
  await db.raw(`
    TRUNCATE TABLE order_product, orders, payment_data, address, product, customer
    RESTART IDENTITY CASCADE
  `);
}

async function createCustomer(overrides = {}) {
  const n = ++seq;
  const [row] = await db("customer")
    .insert({
      name: `Test Customer ${n}`,
      email: `user${n}@example.com`,
      password_hash: "hash",
      phone: "+380501234567",
      ...overrides,
    })
    .returning("*");
  return row;
}

async function createProduct(overrides = {}) {
  const n = ++seq;
  const [row] = await db("product")
    .insert({
      name: `Product ${n}`,
      price: "100.00",
      stock_quantity: 10,
      ...overrides,
    })
    .returning("*");
  return row;
}

async function createCustomerWithDefaults() {
  const customer = await createCustomer();
  const [address] = await db("address")
    .insert({
      customer_id: customer.customer_id,
      street: "Khreshchatyk 1",
      city: "Kyiv",
      is_default: true,
    })
    .returning("*");
  const [payment] = await db("payment_data")
    .insert({
      customer_id: customer.customer_id,
      card_type: "Visa",
      card_mask: "**** **** **** 4242",
      expiration_date: "12/30",
      is_default: true,
    })
    .returning("*");
  return { customer, address, payment };
}

module.exports = {
  db,
  resetDatabase,
  createCustomer,
  createProduct,
  createCustomerWithDefaults,
};

*/

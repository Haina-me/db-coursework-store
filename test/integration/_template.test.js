"use strict";

const request = require("supertest");
const app = require("../../src/app");
const {
  db,
  resetDatabase,
  createProduct,
  createCustomerWithDefaults,
} = require("../helpers/dbHelper");

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await db.destroy();
});

describe("Назва модуля", () => {
  test("приклад тесту", async () => {
    const { customer, address, payment } = await createCustomerWithDefaults();
    const product = await createProduct({ stock_quantity: 5 });

    const res = await request(app)
      .post("/api/orders")
      .send({
        customer_id: customer.customer_id,
        shipping_address_id: address.address_id,
        payment_data_id: payment.payment_data_id,
        shipping_method: "Нова Пошта",
        items: [{ product_id: product.product_id, quantity: 2 }],
      });

    expect(res.status).toBe(201);
  });
});

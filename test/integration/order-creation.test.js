"use strict";

const { db, resetDb } = require("../helpers/db");
const {
  createProduct,
  createCustomerWithDefaults,
} = require("../helpers/factories");
const {
  createOrder,
  InsufficientStockError,
  NotFoundError,
} = require("../../src/services/order.service");

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await db.destroy();
});

describe("createOrder", () => {
  test("створює замовлення з позиціями та зменшує залишок", async () => {
    const { customer, address, payment } = await createCustomerWithDefaults(db);
    const p1 = await createProduct(db, { price: "10.00", stock_quantity: 10 });
    const p2 = await createProduct(db, { price: "15.50", stock_quantity: 5 });

    const order = await createOrder(db, {
      customerId: customer.customer_id,
      addressId: address.address_id,
      paymentDataId: payment.payment_data_id,
      shippingMethod: "Нова Пошта",
      items: [
        { productId: p1.product_id, quantity: 2 },
        { productId: p2.product_id, quantity: 1 },
      ],
    });

    expect(order.order_id).toBeDefined();
    expect(order.status).toBe("Pending");
    expect(order.items).toHaveLength(2);

    const updated = await db("product")
      .where({ product_id: p1.product_id })
      .first();
    expect(updated.stock_quantity).toBe(8);
  });

  test("відкат при нестачі товару: часткових змін немає", async () => {
    const { customer, address, payment } = await createCustomerWithDefaults(db);
    const ok = await createProduct(db, { stock_quantity: 10 });
    const scarce = await createProduct(db, { stock_quantity: 1 });

    await expect(
      createOrder(db, {
        customerId: customer.customer_id,
        addressId: address.address_id,
        paymentDataId: payment.payment_data_id,
        shippingMethod: "Укрпошта",
        items: [
          { productId: ok.product_id, quantity: 3 },
          { productId: scarce.product_id, quantity: 5 },
        ],
      }),
    ).rejects.toBeInstanceOf(InsufficientStockError);

    const [{ count: orders }] = await db("orders").count();
    const [{ count: items }] = await db("order_product").count();
    expect(Number(orders)).toBe(0);
    expect(Number(items)).toBe(0);
    expect(
      (await db("product").where({ product_id: ok.product_id }).first())
        .stock_quantity,
    ).toBe(10);
  });

  test("видалений (soft delete) товар не можна замовити", async () => {
    const { customer, address, payment } = await createCustomerWithDefaults(db);
    const product = await createProduct(db, { deleted_at: new Date() });

    await expect(
      createOrder(db, {
        customerId: customer.customer_id,
        addressId: address.address_id,
        paymentDataId: payment.payment_data_id,
        shippingMethod: "Самовивіз",
        items: [{ productId: product.product_id, quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("адреса іншого покупця порушує складений зовнішній ключ", async () => {
    const a = await createCustomerWithDefaults(db);
    const b = await createCustomerWithDefaults(db);
    const product = await createProduct(db);

    await expect(
      createOrder(db, {
        customerId: a.customer.customer_id,
        addressId: b.address.address_id, // чужа адреса
        paymentDataId: a.payment.payment_data_id,
        shippingMethod: "Кур'єр",
        items: [{ productId: product.product_id, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: "23503" }); // foreign_key_violation
  });
});

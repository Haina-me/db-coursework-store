"use strict";

const db = require("../../src/db/knex");
const customerService = require("../../src/services/customerService");

async function cleanTestTables() {
  await db.raw(`
    TRUNCATE TABLE
      order_product,
      orders,
      cart_item,
      payment_data,
      address,
      product,
      customer
    RESTART IDENTITY CASCADE
  `);
}

beforeEach(async () => {
  await cleanTestTables();
});

afterAll(async () => {
  await cleanTestTables();
  await db.destroy();
});

describe("Аналітичний запит виручки товарів за способами доставки", () => {
  test("рахує виручку, частку в доставці, ранг і фільтрує через HAVING (без скасованих замовлень)", async () => {
    const customer = await customerService.registerCustomer({
      name: "Аналітика Клієнт",
      email: "analytics@example.com",
      password: "Password1234",
      phone: "+380503330001",
      address: { city: "Київ", street: "вул. Хрещатик, 10" },
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 2222",
        expiration_date: "11/29",
      },
    });

    const addressRow = await db("address")
      .where({ customer_id: customer.customer_id })
      .first();
    const paymentRow = await db("payment_data")
      .where({ customer_id: customer.customer_id })
      .first();

    const [p1, p2, p3] = await db("product")
      .insert([
        {
          name: "Товар А",
          description: "Опис А",
          price: 1000.0,
          stock_quantity: 20,
          deleted_at: null,
        },
        {
          name: "Товар Б",
          description: "Опис Б",
          price: 500.0,
          stock_quantity: 20,
          deleted_at: null,
        },
        {
          name: "Скасований товар",
          description: "Опис В",
          price: 9000.0,
          stock_quantity: 20,
          deleted_at: null,
        },
      ])
      .returning("*");

    const [deliveredOrder, cancelledOrder] = await db("orders")
      .insert([
        {
          customer_id: customer.customer_id,
          shipping_address_id: addressRow.address_id,
          payment_data_id: paymentRow.payment_data_id,
          shipping_method: "Нова Пошта",
          order_date: new Date("2026-10-01T10:00:00Z"),
          status: "Delivered",
        },
        {
          customer_id: customer.customer_id,
          shipping_address_id: addressRow.address_id,
          payment_data_id: paymentRow.payment_data_id,
          shipping_method: "Нова Пошта",
          order_date: new Date("2026-10-02T10:00:00Z"),
          status: "Cancelled",
        },
      ])
      .returning("*");

    await db("order_product").insert([
      {
        order_id: deliveredOrder.order_id,
        product_id: p1.product_id,
        quantity: 3,
        price_at_purchase: 1000.0, // 3000.00
      },
      {
        order_id: deliveredOrder.order_id,
        product_id: p2.product_id,
        quantity: 2,
        price_at_purchase: 500.0, // 1000.00
      },
      {
        order_id: cancelledOrder.order_id,
        product_id: p3.product_id,
        quantity: 1,
        price_at_purchase: 9000.0, // має ігноруватись через status = 'Cancelled'
      },
    ]);

    const rows = await customerService.getProductRevenueByShipping({
      shippingMethod: "Нова Пошта",
      minRevenue: 0,
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      shipping_method: "Нова Пошта",
      product_id: p1.product_id,
      product_name: "Товар А",
      orders_count: 1,
      units_sold: 3,
      product_revenue: "3000.00",
      shipping_total_revenue: "4000.00",
      revenue_share_pct: "75.00",
      rank_in_shipping_method: 1,
    });
    expect(rows[1]).toMatchObject({
      shipping_method: "Нова Пошта",
      product_id: p2.product_id,
      product_name: "Товар Б",
      orders_count: 1,
      units_sold: 2,
      product_revenue: "1000.00",
      shipping_total_revenue: "4000.00",
      revenue_share_pct: "25.00",
      rank_in_shipping_method: 2,
    });

    // Фільтр HAVING (minRevenue = 1500)
    const filteredByHaving = await customerService.getProductRevenueByShipping({
      shippingMethod: "Нова Пошта",
      minRevenue: 1500,
    });
    expect(filteredByHaving).toHaveLength(1);
    expect(filteredByHaving[0].product_id).toBe(p1.product_id);
  });

  test("відхиляє невалідний спосіб доставки або від'ємний minRevenue з кодом 400", async () => {
    await expect(
      customerService.getProductRevenueByShipping({
        shippingMethod: "Невідома Доставка",
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      customerService.getProductRevenueByShipping({
        minRevenue: -10,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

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

describe("Софт деліт клієнта, адрес, карток та очищення кошика", () => {
  test("деактивує клієнта, адреси й картки з єдиним deleted_at, скидає is_default і чистить кошик", async () => {
    const created = await customerService.registerCustomer({
      name: "Олег Видалений",
      email: "oleh.del@example.com",
      password: "Password1234",
      phone: "+380509998877",
      address: {
        city: "Київ",
        street: "вул. Січових Стрільців, 10",
      },
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 4444",
        expiration_date: "09/29",
      },
    });

    const [product] = await db("product")
      .insert({
        name: "Тестовий товар",
        description: "Опис",
        price: 1500.0,
        stock_quantity: 10,
        deleted_at: null,
      })
      .returning("*");

    await db("cart_item").insert({
      customer_id: created.customer_id,
      product_id: product.product_id,
      quantity: 2,
    });

    const deletedSummary = await customerService.softDeleteCustomer(
      created.customer_id,
    );

    expect(deletedSummary).toMatchObject({
      customer_id: created.customer_id,
      addresses_deactivated: 1,
      payments_deactivated: 1,
      cart_items_removed: 1,
    });
    expect(deletedSummary.deleted_at).toBeTruthy();

    const [customerRow] = await db("customer").where({
      customer_id: created.customer_id,
    });
    const [addressRow] = await db("address").where({
      customer_id: created.customer_id,
    });
    const [paymentRow] = await db("payment_data").where({
      customer_id: created.customer_id,
    });
    const cartRows = await db("cart_item").where({
      customer_id: created.customer_id,
    });

    expect(customerRow.deleted_at).not.toBeNull();
    expect(addressRow.deleted_at).not.toBeNull();
    expect(addressRow.is_default).toBe(false);
    expect(paymentRow.deleted_at).not.toBeNull();
    expect(paymentRow.is_default).toBe(false);
    expect(cartRows).toHaveLength(0);

    const customerDeletedMs = new Date(customerRow.deleted_at).getTime();
    expect(new Date(addressRow.deleted_at).getTime()).toBe(customerDeletedMs);
    expect(new Date(paymentRow.deleted_at).getTime()).toBe(customerDeletedMs);
    expect(new Date(deletedSummary.deleted_at).getTime()).toBe(
      customerDeletedMs,
    );
  });

  test("повертає 404 при повторному софт деліт або для неіснуючого клієнта", async () => {
    const created = await customerService.registerCustomer({
      name: "Марія Тест",
      email: "maria.del@example.com",
      password: "Password1234",
      phone: "+380508887766",
    });

    await customerService.softDeleteCustomer(created.customer_id);

    await expect(
      customerService.softDeleteCustomer(created.customer_id),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      customerService.softDeleteCustomer(999999),
    ).rejects.toMatchObject({ status: 404 });
  });
});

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

describe("Зміна основної адреси та картки з FOR UPDATE", () => {
  test("перемикає основну адресу (is_default) і знімає is_default з попередньої", async () => {
    const created = await customerService.registerCustomer({
      name: "Анна Адресна",
      email: "anna.addr@example.com",
      password: "Password1234",
      phone: "+380501234567",
      address: {
        city: "Київ",
        street: "вул. Садова, 1",
      },
    });

    const [secondAddr] = await db("address")
      .insert({
        customer_id: created.customer_id,
        city: "Львів",
        street: "вул. Шевченка, 15",
        is_default: false,
        deleted_at: null,
      })
      .returning("*");

    const updated = await customerService.setDefaultAddress(
      created.customer_id,
      secondAddr.address_id,
    );

    expect(updated.address_id).toBe(secondAddr.address_id);
    expect(updated.is_default).toBe(true);

    const addresses = await db("address")
      .where({ customer_id: created.customer_id, deleted_at: null })
      .orderBy("address_id");

    expect(addresses).toHaveLength(2);
    expect(addresses[0].is_default).toBe(false);
    expect(addresses[1].is_default).toBe(true);
  });

  test("перемикає основну картку (is_default) і знімає is_default з попередньої", async () => {
    const created = await customerService.registerCustomer({
      name: "Богдан Картковий",
      email: "bohdan.card@example.com",
      password: "Password1234",
      phone: "+380507654321",
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 1111",
        expiration_date: "12/28",
      },
    });

    const [secondCard] = await db("payment_data")
      .insert({
        customer_id: created.customer_id,
        card_type: "Mastercard",
        card_mask: "**** **** **** 9999",
        expiration_date: "05/29",
        is_default: false,
        deleted_at: null,
      })
      .returning("*");

    const updated = await customerService.setDefaultPayment(
      created.customer_id,
      secondCard.payment_data_id,
    );

    expect(updated.payment_data_id).toBe(secondCard.payment_data_id);
    expect(updated.is_default).toBe(true);

    const cards = await db("payment_data")
      .where({ customer_id: created.customer_id, deleted_at: null })
      .orderBy("payment_data_id");

    expect(cards).toHaveLength(2);
    expect(cards[0].is_default).toBe(false);
    expect(cards[1].is_default).toBe(true);
  });

  test("повертає 404 при спробі зробити основною видалену або чужу адресу/картку", async () => {
    const customerA = await customerService.registerCustomer({
      name: "Клієнт А",
      email: "a@example.com",
      password: "Password1234",
      phone: "+380501110001",
      address: { city: "Київ", street: "вул. 1" },
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 1001",
        expiration_date: "10/28",
      },
    });

    const customerB = await customerService.registerCustomer({
      name: "Клієнт Б",
      email: "b@example.com",
      password: "Password1234",
      phone: "+380501110002",
      address: { city: "Одеса", street: "вул. 2" },
      payment: {
        card_type: "Mastercard",
        card_mask: "**** **** **** 2002",
        expiration_date: "11/28",
      },
    });

    const [deletedAddr] = await db("address")
      .insert({
        customer_id: customerA.customer_id,
        city: "Дніпро",
        street: "вул. Стара",
        is_default: false,
        deleted_at: db.fn.now(),
      })
      .returning("*");

    await expect(
      customerService.setDefaultAddress(
        customerA.customer_id,
        deletedAddr.address_id,
      ),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      customerService.setDefaultAddress(
        customerA.customer_id,
        customerB.address.address_id,
      ),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      customerService.setDefaultPayment(
        customerA.customer_id,
        customerB.payment.payment_data_id,
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
});

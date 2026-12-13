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

describe("Вибірки активних клієнтів", () => {
  test("повертає профіль активного клієнта лише з активними адресами й картками (або порожні масиви)", async () => {
    const noExtras = await customerService.registerCustomer({
      name: "Ірина Без Додатків",
      email: "iryna.plain@example.com",
      password: "Password1234",
      phone: "+380501110001",
    });

    const emptyProfile = await customerService.getCustomerProfile(
      noExtras.customer_id,
    );
    expect(emptyProfile).toEqual({
      customer_id: noExtras.customer_id,
      name: "Ірина Без Додатків",
      email: "iryna.plain@example.com",
      phone: "+380501110001",
      addresses: [],
      payments: [],
    });

    const created = await customerService.registerCustomer({
      name: "Олена Профіль",
      email: "olena.profile@example.com",
      password: "Password1234",
      phone: "+380501110002",
      address: {
        city: "Київ",
        street: "вул. Хрещатик, 1",
      },
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 1111",
        expiration_date: "12/28",
      },
    });

    await db("address").insert([
      {
        customer_id: created.customer_id,
        city: "Львів",
        street: "вул. Городоцька, 10",
        is_default: false,
        deleted_at: null,
      },
      {
        customer_id: created.customer_id,
        city: "Одеса",
        street: "вул. Дерибасівська, 5",
        is_default: false,
        deleted_at: new Date(),
      },
    ]);

    await db("payment_data").insert({
      customer_id: created.customer_id,
      card_type: "Mastercard",
      card_mask: "**** **** **** 9999",
      expiration_date: "05/27",
      is_default: false,
      deleted_at: new Date(),
    });

    const profile = await customerService.getCustomerProfile(
      created.customer_id,
    );
    expect(profile.customer_id).toBe(created.customer_id);
    expect(profile.addresses).toHaveLength(2);
    expect(profile.addresses.map((a) => a.city)).toEqual(["Київ", "Львів"]);
    expect(profile.payments).toHaveLength(1);
    expect(profile.payments[0].card_mask).toBe("**** **** **** 1111");

    await customerService.softDeleteCustomer(created.customer_id);
    await expect(
      customerService.getCustomerProfile(created.customer_id),
    ).rejects.toMatchObject({ status: 404 });
  });

  test("повертає лише активних клієнтів із фільтрацією за містом та пагінацією", async () => {
    const c1 = await customerService.registerCustomer({
      name: "Клієнт 1",
      email: "c1@example.com",
      password: "Password1234",
      phone: "+380502220001",
      address: { city: "Київ", street: "вул. 1" },
    });

    const c2 = await customerService.registerCustomer({
      name: "Клієнт 2",
      email: "c2@example.com",
      password: "Password1234",
      phone: "+380502220002",
      address: { city: "Київ", street: "вул. 2" },
    });

    const c3 = await customerService.registerCustomer({
      name: "Клієнт 3",
      email: "c3@example.com",
      password: "Password1234",
      phone: "+380502220003",
      address: { city: "Львів", street: "вул. 3" },
    });

    const c4Deleted = await customerService.registerCustomer({
      name: "Клієнт 4 Видалений",
      email: "c4@example.com",
      password: "Password1234",
      phone: "+380502220004",
      address: { city: "Київ", street: "вул. 4" },
    });
    await customerService.softDeleteCustomer(c4Deleted.customer_id);

    const kyivCustomers = await customerService.listActiveCustomers({
      city: "Київ",
      limit: 10,
      offset: 0,
    });
    expect(kyivCustomers.map((c) => c.customer_id)).toEqual([
      c1.customer_id,
      c2.customer_id,
    ]);

    // Пагінація всіх активних клієнтів
    const page2 = await customerService.listActiveCustomers({
      limit: 1,
      offset: 1,
    });
    expect(page2).toHaveLength(1);
    expect(page2[0].customer_id).toBe(c2.customer_id);

    const allActive = await customerService.listActiveCustomers({
      limit: 10,
      offset: 0,
    });
    expect(allActive.map((c) => c.customer_id)).toEqual([
      c1.customer_id,
      c2.customer_id,
      c3.customer_id,
    ]);
  });
});

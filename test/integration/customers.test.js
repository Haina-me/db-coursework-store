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

describe("Реєстрація клієнта з адресою та карткою", () => {
  test("успішно реєструє клієнта разом із початковою адресою та карткою", async () => {
    const result = await customerService.registerCustomer({
      name: "  Олена Тест  ",
      email: "  Olena.Test@Example.com  ",
      password: "StrongPassword123",
      phone: "+380501112233",
      address: {
        city: "  Київ  ",
        street: "  вул. Хрещатик, 10  ",
      },
      payment: {
        card_type: "Visa",
        card_mask: "**** **** **** 1234",
        expiration_date: "12/28",
      },
    });

    expect(result.customer_id).toBeDefined();
    expect(result.name).toBe("Олена Тест");
    expect(result.email).toBe("olena.test@example.com");
    expect(result.phone).toBe("+380501112233");
    expect(result.address).toMatchObject({
      city: "Київ",
      street: "вул. Хрещатик, 10",
      is_default: true,
    });
    expect(result.payment).toMatchObject({
      card_type: "Visa",
      card_mask: "**** **** **** 1234",
      expiration_date: "12/28",
      is_default: true,
    });
  });

  test("повертає 409 при спробі зареєструвати активного клієнта з дублікатом email", async () => {
    await customerService.registerCustomer({
      name: "Клієнт Один",
      email: "dup@example.com",
      password: "Password1234",
      phone: "+380501111111",
    });

    await expect(
      customerService.registerCustomer({
        name: "Клієнт Два",
        email: "DUP@example.com",
        password: "Password1234",
        phone: "+380502222222",
      }),
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  test("дозволяє повторну реєстрацію з тим самим email після soft delete", async () => {
    const first = await customerService.registerCustomer({
      name: "Старий Акаунт",
      email: "reused@example.com",
      password: "Password1234",
      phone: "+380503333333",
    });

    await db("customer")
      .where({ customer_id: first.customer_id })
      .update({ deleted_at: db.fn.now() });

    const second = await customerService.registerCustomer({
      name: "Новий Акаунт",
      email: "reused@example.com",
      password: "Password1234",
      phone: "+380504444444",
    });

    expect(second.customer_id).not.toBe(first.customer_id);
    expect(second.email).toBe("reused@example.com");
  });

  test("відхиляє невалідний email, маску картки або термін дії з кодом 400", async () => {
    await expect(
      customerService.registerCustomer({
        name: "Тест",
        email: "bad-email",
        password: "Password1234",
        phone: "+380505555555",
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      customerService.registerCustomer({
        name: "Тест",
        email: "ok1@example.com",
        password: "Password1234",
        phone: "+380505555555",
        payment: {
          card_type: "Visa",
          card_mask: "1234",
          expiration_date: "12/28",
        },
      }),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      customerService.registerCustomer({
        name: "Тест",
        email: "ok2@example.com",
        password: "Password1234",
        phone: "+380505555555",
        payment: {
          card_type: "Visa",
          card_mask: "**** **** **** 1234",
          expiration_date: "13/28",
        },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

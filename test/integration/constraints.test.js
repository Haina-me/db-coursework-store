"use strict";

const { db, resetDb } = require("../helpers/db");
const {
  createCustomer,
  createAddress,
  createProduct,
} = require("../helpers/factories");

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await db.destroy();
});

describe("обмеження схеми", () => {
  test("унікальний email серед не видалених (регістр не важливий)", async () => {
    await createCustomer(db, { email: "Anna@Example.com" });
    await expect(
      createCustomer(db, { email: "anna@example.com" }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  test("email можна повторно використати після soft delete", async () => {
    const c = await createCustomer(db, { email: "reuse@example.com" });
    await db("customer")
      .where({ customer_id: c.customer_id })
      .update({ deleted_at: db.fn.now() });
    await expect(
      createCustomer(db, { email: "reuse@example.com" }),
    ).resolves.toBeDefined();
  });

  test("CHECK: некоректний email відхиляється", async () => {
    await expect(
      createCustomer(db, { email: "not-an-email" }),
    ).rejects.toMatchObject({ code: "23514" });
  });

  test("лише одна default-адреса на покупця", async () => {
    const c = await createCustomer(db);
    await createAddress(db, c.customer_id, { is_default: true });
    await expect(
      createAddress(db, c.customer_id, { is_default: true }),
    ).rejects.toMatchObject({ code: "23505" });
  });

  test("CHECK: ціна та залишок", async () => {
    await expect(createProduct(db, { price: "0" })).rejects.toMatchObject({
      code: "23514",
    });
    await expect(
      createProduct(db, { stock_quantity: -1 }),
    ).rejects.toMatchObject({ code: "23514" });
  });

  test("ON DELETE RESTRICT: покупця з адресою не можна видалити фізично", async () => {
    const c = await createCustomer(db);
    await createAddress(db, c.customer_id);
    await expect(
      db("customer").where({ customer_id: c.customer_id }).del(),
    ).rejects.toMatchObject({ code: "23503" });
  });

  test("resetDb скидає ідентифікатори (RESTART IDENTITY)", async () => {
    const c = await createCustomer(db);
    expect(c.customer_id).toBe(1);
  });
});

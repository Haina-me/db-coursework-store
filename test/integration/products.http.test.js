"use strict";

const request = require("supertest");
const { db, resetDb } = require("../helpers/db");
const { createApp } = require("../../src/app");

const app = createApp();

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await db.destroy();
});

describe("Products HTTP API", () => {
  it("POST /api/products створює товар і повертає 201", async () => {
    const res = await request(app)
      .post("/api/products")
      .send({ name: "GoPro Hero 10", price: 450, stock_quantity: 12 });

    expect(res.status).toBe(201);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].name).toBe("GoPro Hero 10");
  });

  it("POST /api/products з ціною 0 повертає 400", async () => {
    const res = await request(app)
      .post("/api/products")
      .send({ name: "USB", price: 0, stock_quantity: 3 });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/VALIDATION_ERROR/);
  });

  it("PATCH /api/products/:id списує залишок, а при нестачі повертає 409", async () => {
    const created = await request(app)
      .post("/api/products")
      .send({ name: "Павербанк", price: 500, stock_quantity: 5 });
    const id = created.body[0].product_id;

    const ok = await request(app).patch(`/api/products/${id}`).send({ stockDelta: -4 });
    expect(ok.status).toBe(200);
    expect(ok.body.stock_quantity).toBe(1);

    const tooMuch = await request(app).patch(`/api/products/${id}`).send({ stockDelta: -4 });
    console.log("DEBUG:", tooMuch.status, JSON.stringify(tooMuch.body));   // ← тимчасово
    expect(tooMuch.status).toBe(409);
  });

  it("GET /api/products повертає каталог з пагінацією", async () => {
    await request(app)
      .post("/api/products")
      .send([
        { name: "Товар 1", price: 1000, stock_quantity: 5 },
        { name: "Товар 2", price: 2000, stock_quantity: 5 },
        { name: "Товар 3", price: 3000, stock_quantity: 5 },
      ]);

    const res = await request(app).get("/api/products?limit=2&offset=1");

    expect(res.status).toBe(200);
    expect(res.body.map((p) => p.name)).toEqual(["Товар 2", "Товар 3"]);
  });

  it("GET /api/products/search?q=usb шукає товари", async () => {
    await request(app)
      .post("/api/products")
      .send({ name: "Мишка", description: "USB-приймач", price: 500, stock_quantity: 5 });

    const res = await request(app).get("/api/products/search?q=usb");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it("DELETE /api/products/:id для неіснуючого товару повертає 404", async () => {
    const res = await request(app).delete("/api/products/999999");
    expect(res.status).toBe(404);
  });
});
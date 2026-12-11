//products.test.js інтеграційний тест. Запускає ProductService + ProductRepository проти реальної тестової бази через dbHelper.js та перевіряє, що вся зв'язка працює правильно
"use strict";

const { db, resetDatabase } = require("../helpers/dbHelper");
const ProductRepository = require("../../src/repositories/productRepository");
const ProductService = require("../../src/services/productService");

const repo = new ProductRepository(db);
const service = new ProductService(repo);

describe("Products - Create (транзакція та валідація)", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("додає один новий товар", async () => {
    const [created] = await service.createProducts({
      name: "  Кава в зернах  ",
      description: "Арабіка 1 кг",
      price: 450,
      stock_quantity: 12,
    });

    expect(created.product_id).toBeDefined();
    expect(created.name).toBe("Кава в зернах");
    expect(Number(created.price)).toBe(450);
    expect(created.stock_quantity).toBe(12);
    expect(created.deleted_at).toBeNull();
  });

  it("додає партію товарів в одній транзакції", async () => {
    const created = await service.createProducts([
      { name: "Чашка", price: 120, stock_quantity: 15 },
      { name: "Термос", description: "1 л", price: 790, stock_quantity: 5 },
    ]);

    expect(created).toHaveLength(2);
    expect(created[0].name).toBe("Чашка");
    expect(created[1].name).toBe("Термос");
  });

  it("відхиляє невалідну ціну або залишок і не залишає зайвих записів у БД", async () => {
    await expect(
      service.createProducts([
        { name: "Валідний товар", price: 100, stock_quantity: 3 },
        { name: "Товар з нульовою ціною", price: 0, stock_quantity: 3 },
      ])
    ).rejects.toThrow(/VALIDATION_ERROR/);

    const rows = await db("product").select("*");
    expect(rows).toHaveLength(0);
  });
});

describe("Products - Update (блокування FOR UPDATE та race conditions)", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await db.destroy();
  });

  it("оновлює ціну та поповнює/списує stock_quantity", async () => {
    const [created] = await service.createProducts({
      name: "Кавомолка",
      price: 1200,
      stock_quantity: 10,
    });

    const afterRestock = await service.updateProduct(created.product_id, {
      price: 1350.5,
      stockDelta: 5,
    });
    expect(Number(afterRestock.price)).toBe(1350.5);
    expect(afterRestock.stock_quantity).toBe(15);

    const afterWriteOff = await service.updateProduct(created.product_id, {
      stockDelta: -7,
    });
    expect(Number(afterWriteOff.price)).toBe(1350.5);
    expect(afterWriteOff.stock_quantity).toBe(8);
  });

  it("не дозволяє списати більше товару, ніж є на залишку", async () => {
    const [created] = await service.createProducts({
      name: "Турка мідна",
      price: 600,
      stock_quantity: 3,
    });

    await expect(
      service.updateProduct(created.product_id, { stockDelta: -5 })
    ).rejects.toThrow(/Insufficient stock|invalid stock_quantity/);

    const [unchanged] = await db("product")
      .where({ product_id: created.product_id })
      .select("*");
    expect(unchanged.stock_quantity).toBe(3);
  });

  it("коректно обробляє паралельні списання", async () => {
    const [created] = await service.createProducts({
      name: "Френч-прес",
      price: 500,
      stock_quantity: 5,
    });

    const results = await Promise.allSettled([
      service.updateProduct(created.product_id, { stockDelta: -4 }),
      service.updateProduct(created.product_id, { stockDelta: -4 }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const [finalRow] = await db("product")
      .where({ product_id: created.product_id })
      .select("*");
    expect(finalRow.stock_quantity).toBe(1);
  });

  it("відхиляє невалідні параметри оновлення", async () => {
    const [created] = await service.createProducts({
      name: "Ваги для кави",
      price: 850,
      stock_quantity: 4,
    });

    await expect(
      service.updateProduct(created.product_id, { price: 0 })
    ).rejects.toThrow(/VALIDATION_ERROR/);

    await expect(
      service.updateProduct(created.product_id, {})
    ).rejects.toThrow(/VALIDATION_ERROR/);
  });
});
//products.test.js інтеграційний тест. Запускає ProductService + ProductRepository проти реальної тестової бази через dbHelper.js та перевіряє, що вся зв'язка працює правильно
"use strict";

const { db, resetDb } = require("../helpers/db");
const ProductRepository = require("../../src/repositories/productRepository");
const ProductService = require("../../src/services/productService");

const repo = new ProductRepository(db);
const service = new ProductService(repo);

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await db.destroy();
});

describe("Products - Create (транзакція та валідація)", () => {
  it("додає один новий товар", async () => {
    const [created] = await service.createProducts({
      name: "GoPro Hero 10",
      description: "Екшн-камера 4K, водонепроникний корпус",
      price: 450,
      stock_quantity: 12,
    });

    expect(created.product_id).toBeDefined();
    expect(created.name).toBe("GoPro Hero 10");
    expect(Number(created.price)).toBe(450);
    expect(created.stock_quantity).toBe(12);
    expect(created.deleted_at).toBeNull();
  });

  it("додає партію товарів в одній транзакції", async () => {
    const created = await service.createProducts([
      { name: "Клавіатура з підсвіткою", price: 120, stock_quantity: 15 },
      { name: "Бездротова миша", description: "1 л", price: 790, stock_quantity: 5 },
    ]);

    expect(created).toHaveLength(2);
    expect(created[0].name).toBe("Клавіатура з підсвіткою");
    expect(created[1].name).toBe("Бездротова миша");
  });

  it("відхиляє невалідну ціну або залишок і не залишає зайвих записів у БД", async () => {
    await expect(
      service.createProducts([
        { name: "HDMI-кабель 2m", price: 100, stock_quantity: 3 },
        { name: "USB", price: 0, stock_quantity: 3 },
      ])
    ).rejects.toThrow(/VALIDATION_ERROR/);

    const rows = await db("product").select("*");
    expect(rows).toHaveLength(0);
  });
});

describe("Products - Update (блокування FOR UPDATE та race conditions)", () => {

  it("оновлює ціну та поповнює/списує stock_quantity", async () => {
    const [created] = await service.createProducts({
      name: "Робот Пилисос",
      description: "Акумуляторний, до 45 хв роботи, HEPA-фільтр",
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
      name: "Веб-камера Full HD",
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
      name: "Павербанк 20000 mAh",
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
      name: "навушники marshall",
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

  it("відхиляє одночасну передачу stock_quantity і stockDelta", async () => {
    const [created] = await service.createProducts({
      name: "Конфлікт параметрів",
      price: 100,
      stock_quantity: 5,
    });

    await expect(
      service.updateProduct(created.product_id, {
        stock_quantity: 10,
        stockDelta: 5,
      })
    ).rejects.toThrow(/VALIDATION_ERROR/);

    const [unchanged] = await db("product")
      .where({ product_id: created.product_id })
      .select("*");
    expect(unchanged.stock_quantity).toBe(5);
  });

  describe("Products Search (ILIKE за назвою та описом)", () => {
    it("знаходить техніку за назвою або описом без урахування регістру", async () => {
      await service.createProducts([
        {
          name: "Мишка бездротова",
          description: "Оптична мишка, USB-приймач",
          price: 499.5,
          stock_quantity: 50,
        },
        {
          name: 'Монітор 27" 4K',
          description: "IPS, 144 Гц, USB-C",
          price: 14999,
          stock_quantity: 2,
        },
        {
          name: "Навушники Studio",
          description: "Накладні, шумозаглушення",
          price: 2499,
          stock_quantity: 25,
        },
      ]);

      const found = await service.searchProducts("usb");
      expect(found).toHaveLength(2);
      expect(found.map((row) => row.name)).toEqual([
        "Мишка бездротова",
        'Монітор 27" 4K',
      ]);
    });

    it("не повертає товари with soft delete (deleted_at IS NOT NULL)", async () => {
      const [activeMonitor, deletedMonitor] = await service.createProducts([
        {
          name: 'Монітор 27" 4K',
          description: "IPS, 144 Гц, USB-C",
          price: 14999,
          stock_quantity: 2,
        },
        {
          name: 'Монітор 24" (старий)',
          description: "Модель знято з виробництва",
          price: 3999,
          stock_quantity: 3,
        },
      ]);

      await db("product")
        .where({ product_id: deletedMonitor.product_id })
        .update({ deleted_at: db.fn.now() });

      const found = await service.searchProducts("монітор");
      expect(found.map((row) => row.name)).toEqual(['Монітор 27" 4K']);
    });

    it("відхиляє порожній або некоректний пошуковий запит", async () => {
      await expect(service.searchProducts("   ")).rejects.toThrow(/VALIDATION_ERROR/);
      await expect(service.searchProducts(null)).rejects.toThrow(/VALIDATION_ERROR/);
    });
  });

  // тестування фільтрації за ціною та пагінації
  describe("Products Catalog (фільтрація за ціною та пагінація)", () => {
    it("фільтрує активні товари за діапазоном цін і не повертає видалені", async () => {
      const [cheap, mid, expensive, deleted] = await service.createProducts([
        { name: "Мишка бездротова", price: 500, stock_quantity: 10 },
        { name: "Навушники Studio", price: 2500, stock_quantity: 5 },
        { name: "Ноутбук ProBook 15", price: 33000, stock_quantity: 3 },
        { name: 'Монітор 24" (старий)', price: 4000, stock_quantity: 2 },
      ]);

      await db("product")
        .where({ product_id: deleted.product_id })
        .update({ deleted_at: db.fn.now() });

      const items = await service.getCatalog({
        minPrice: 500,
        maxPrice: 10000,
      });

      expect(items.map((row) => row.name)).toEqual([
        cheap.name,
        mid.name,
      ]);
      expect(items.some((row) => row.product_id === expensive.product_id)).toBe(false);
      expect(items.some((row) => row.product_id === deleted.product_id)).toBe(false);
    });

    it("коректно працює пагінація через limit та offset", async () => {
      const created = await service.createProducts([
        { name: "Товар 1", price: 1000, stock_quantity: 5 },
        { name: "Товар 2", price: 2000, stock_quantity: 5 },
        { name: "Товар 3", price: 3000, stock_quantity: 5 },
        { name: "Товар 4", price: 4000, stock_quantity: 5 },
      ]);

      // Сортування за product_id ASC: беремо 2 сторінку по 2 товари (індекси 2 і 3)
      const page2 = await service.getCatalog({
        limit: 2,
        offset: 2,
      });

      expect(page2).toHaveLength(2);
      expect(page2.map((row) => row.name)).toEqual([
        created[2].name,
        created[3].name,
      ]);
    });

    it("відхиляє некоректний діапазон цін або параметри пагінації", async () => {
      await expect(
        service.getCatalog({ minPrice: 5000, maxPrice: 1000 })
      ).rejects.toThrow(/VALIDATION_ERROR/);

      await expect(
        service.getCatalog({ minPrice: -10 })
      ).rejects.toThrow(/VALIDATION_ERROR/);

      await expect(
        service.getCatalog({ limit: 0 })
      ).rejects.toThrow(/VALIDATION_ERROR/);

      await expect(
        service.getCatalog({ offset: -1 })
      ).rejects.toThrow(/VALIDATION_ERROR/);
    });
  });





  // тести на хард та софт видалення товарів
  describe("Products Delete (soft/hard)", () => {
    it("робить soft delete, якщо товар є в замовленнях", async () => {
      const [product] = await service.createProducts([
        { name: "Тестовий товар у замовленні", price: 1000, stock_quantity: 5 },
      ]);

      const [customer] = await db("customer")
        .insert({
          name: "Тестовий Покупець",
          email: `test_${Date.now()}@example.com`,
          password_hash: "hashed_password_123",
          phone: "+380501234567",
        })
        .returning("*");

      const [addr] = await db("address")
        .insert({
          customer_id: customer.customer_id,
          street: "Хрещатик, 1",
          city: "Київ",
          is_default: true,
        })
        .returning("*");

      const [payment] = await db("payment_data")
        .insert({
          customer_id: customer.customer_id,
          card_type: "Visa",
          card_mask: "**** **** **** 1234",
          expiration_date: "12/28",
          is_default: true,
        })
        .returning("*");

      const enumRow = await db
        .raw(
          `
        SELECT e.enumlabel
        FROM pg_enum e
        JOIN pg_type t ON e.enumtypid = t.oid
        WHERE t.typname = 'shipping_method_enum'
        LIMIT 1
        `
        )
        .then((r) => r.rows[0]);

      const shippingMethod = enumRow ? enumRow.enumlabel : "Самовивіз";

      const [order] = await db("orders")
        .insert({
          customer_id: customer.customer_id,
          payment_data_id: payment.payment_data_id,
          shipping_address_id: addr.address_id,
          shipping_method: shippingMethod,
        })
        .returning("*");

      await db("order_product").insert({
        order_id: order.order_id,
        product_id: product.product_id,
        quantity: 1,
        price_at_purchase: 1000,
      });

      const res = await service.deleteProduct(product.product_id);

      expect(res.mode).toBe("soft");
      expect(res.product.deleted_at).not.toBeNull();

      // повторне видалення вже soft-deleted товару має давати NOT_FOUND
      await expect(service.deleteProduct(product.product_id)).rejects.toThrow(
        /NOT_FOUND/
      );
    });

    it("робить hard delete, якщо товару немає в замовленнях, і чистить кошики", async () => {
      const [product] = await service.createProducts([
        { name: "Товар без замовлень", price: 100, stock_quantity: 1 },
      ]);

      const [customer] = await db("customer")
        .insert({
          name: "Покупець з кошиком",
          email: `cart_${Date.now()}@example.com`,
          password_hash: "hashed_password_123",
          phone: "+380501234567",
        })
        .returning("*");

      await db("cart_item").insert({
        customer_id: customer.customer_id,
        product_id: product.product_id,
        quantity: 1,
      });

      const res = await service.deleteProduct(product.product_id);

      expect(res.mode).toBe("hard");
      expect(res.deletedId).toBe(product.product_id);

      const rows = await db("product").where({ product_id: product.product_id });
      expect(rows).toHaveLength(0);

      const cart = await db("cart_item").where({ product_id: product.product_id });
      expect(cart).toHaveLength(0);
    });

    it("кидає NOT_FOUND для неіснуючого товару", async () => {
      await expect(service.deleteProduct(999999)).rejects.toThrow(/NOT_FOUND/);
    });

    it("кидає VALIDATION_ERROR для некоректного id", async () => {
      await expect(service.deleteProduct(0)).rejects.toThrow(/VALIDATION_ERROR/);
    });
  });

  // тест СТЕ
  describe("Products Analytics (Top revenue & share)", () => {
    it("рахує рейтинг товарів за виручкою та їхню частку в загальних продажах", async () => {
      const [p1, p2] = await service.createProducts([
        { name: "Аналітика: товар 1", price: 2000, stock_quantity: 10 },
        { name: "Аналітика: товар 2", price: 500, stock_quantity: 10 },
      ]);

      const [customer] = await db("customer")
        .insert({
          name: "Аналітичний Покупець",
          email: `analytics_${Date.now()}@example.com`,
          password_hash: "hashed_password_123",
          phone: "+380501112233",
        })
        .returning("*");

      const [addr] = await db("address")
        .insert({
          customer_id: customer.customer_id,
          street: "Хрещатик, 10",
          city: "Київ",
          is_default: true,
        })
        .returning("*");

      const [payment] = await db("payment_data")
        .insert({
          customer_id: customer.customer_id,
          card_type: "Visa",
          card_mask: "**** **** **** 4242",
          expiration_date: "12/29",
          is_default: true,
        })
        .returning("*");

      const enumRow = await db
        .raw(
          `
        SELECT e.enumlabel
        FROM pg_enum e
        JOIN pg_type t ON e.enumtypid = t.oid
        WHERE t.typname = 'shipping_method_enum'
        LIMIT 1
        `
        )
        .then((r) => r.rows[0]);

      const shippingMethod = enumRow ? enumRow.enumlabel : "Самовивіз";

      const [order] = await db("orders")
        .insert({
          customer_id: customer.customer_id,
          payment_data_id: payment.payment_data_id,
          shipping_address_id: addr.address_id,
          shipping_method: shippingMethod,
        })
        .returning("*");

      await db("order_product").insert([
        {
          order_id: order.order_id,
          product_id: p1.product_id,
          quantity: 2,
          price_at_purchase: 2000,
        },
        {
          order_id: order.order_id,
          product_id: p2.product_id,
          quantity: 2,
          price_at_purchase: 500,
        },
      ]);

      const top = await service.getTopProductsByRevenue(100);

      const row1 = top.find((item) => item.product_id === p1.product_id);
      const row2 = top.find((item) => item.product_id === p2.product_id);

      expect(row1).toBeDefined();
      expect(row2).toBeDefined();
      expect(row1.revenue).toBe(4000);
      expect(row2.revenue).toBe(1000);
      expect(row1.rank_by_revenue).toBeLessThan(row2.rank_by_revenue);
      expect(row1.share_pct).toBeGreaterThan(row2.share_pct);
      expect(typeof row1.share_pct).toBe("number");
    });

    it("обмежує кількість рядків згідно з параметром limit", async () => {
      const limited = await service.getTopProductsByRevenue(1);
      expect(limited.length).toBeLessThanOrEqual(1);
    });

    it("відхиляє некоректний limit", async () => {
      await expect(service.getTopProductsByRevenue(0)).rejects.toThrow(
        /VALIDATION_ERROR/
      );
      await expect(service.getTopProductsByRevenue(-5)).rejects.toThrow(
        /VALIDATION_ERROR/
      );
    });
  });
});
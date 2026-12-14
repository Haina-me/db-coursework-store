const { db, resetDb } = require("../helpers/db");
const {
  createCustomer,
  createProduct,
  addCartItem,
  getCartItem,
} = require("../helpers/factories");
const {
  changeCartItemQuantity,
  removeFromCart,
  clearCart,
  NotFoundError,
  InsufficientStockError,
} = require("../../src/services/cartService");

beforeEach(resetDb);
afterAll(() => db.destroy());

describe("changeCartItemQuantity", () => {
  test("встановлює нову кількість", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });
    await addCartItem(customer.customer_id, product.product_id, 2);

    const result = await changeCartItemQuantity(
      customer.customer_id,
      product.product_id,
      7,
    );

    expect(result.removed).toBe(false);
    expect(result.item.quantity).toBe(7);
    expect(
      (await getCartItem(customer.customer_id, product.product_id)).quantity,
    ).toBe(7);
  });

  test("дозволяє зменшити кількість", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });
    await addCartItem(customer.customer_id, product.product_id, 5);

    const result = await changeCartItemQuantity(
      customer.customer_id,
      product.product_id,
      1,
    );

    expect(result.item.quantity).toBe(1);
  });

  test("відхиляє кількість більшу за залишок і не змінює позицію", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 3 });
    await addCartItem(customer.customer_id, product.product_id, 2);

    await expect(
      changeCartItemQuantity(customer.customer_id, product.product_id, 4),
    ).rejects.toBeInstanceOf(InsufficientStockError);

    expect(
      (await getCartItem(customer.customer_id, product.product_id)).quantity,
    ).toBe(2);
  });

  test("при кількості 0 видаляє позицію", async () => {
    const customer = await createCustomer();
    const product = await createProduct();
    await addCartItem(customer.customer_id, product.product_id, 2);

    const result = await changeCartItemQuantity(
      customer.customer_id,
      product.product_id,
      0,
    );

    expect(result.removed).toBe(true);
    expect(
      await getCartItem(customer.customer_id, product.product_id),
    ).toBeUndefined();
  });

  test("при кількості 0 видаляє позицію з видаленим товаром", async () => {
    const customer = await createCustomer();
    const product = await createProduct({
      deleted_at: new Date(),
      stock_quantity: 0,
    });
    await addCartItem(customer.customer_id, product.product_id, 2);

    const result = await changeCartItemQuantity(
      customer.customer_id,
      product.product_id,
      0,
    );

    expect(result.removed).toBe(true);
  });

  test("відхиляє зміну, якщо товару немає в кошику", async () => {
    const customer = await createCustomer();
    const product = await createProduct();

    await expect(
      changeCartItemQuantity(customer.customer_id, product.product_id, 1),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("відхиляє збільшення кількості для видаленого товару", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ deleted_at: new Date() });
    await addCartItem(customer.customer_id, product.product_id, 1);

    await expect(
      changeCartItemQuantity(customer.customer_id, product.product_id, 2),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("не змінює кошик іншого клієнта", async () => {
    const owner = await createCustomer();
    const other = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });
    await addCartItem(owner.customer_id, product.product_id, 2);

    await expect(
      changeCartItemQuantity(other.customer_id, product.product_id, 5),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(
      (await getCartItem(owner.customer_id, product.product_id)).quantity,
    ).toBe(2);
  });

  test("при одночасних змінах однієї позиції лишається одне з валідних значень", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 4 });
    await addCartItem(customer.customer_id, product.product_id, 1);

    const results = await Promise.allSettled([
      changeCartItemQuantity(customer.customer_id, product.product_id, 4),
      changeCartItemQuantity(customer.customer_id, product.product_id, 2),
    ]);

    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const { quantity } = await getCartItem(
      customer.customer_id,
      product.product_id,
    );
    expect([2, 4]).toContain(quantity);
  });
});

describe("removeFromCart", () => {
  test("видаляє лише вибрану позицію", async () => {
    const customer = await createCustomer();
    const first = await createProduct();
    const second = await createProduct();
    await addCartItem(customer.customer_id, first.product_id, 1);
    await addCartItem(customer.customer_id, second.product_id, 1);

    const removed = await removeFromCart(
      customer.customer_id,
      first.product_id,
    );

    expect(removed.product_id).toBe(first.product_id);
    expect(
      await getCartItem(customer.customer_id, first.product_id),
    ).toBeUndefined();
    expect(
      await getCartItem(customer.customer_id, second.product_id),
    ).toBeDefined();
  });

  test("відхиляє видалення позиції, якої немає", async () => {
    const customer = await createCustomer();
    const product = await createProduct();

    await expect(
      removeFromCart(customer.customer_id, product.product_id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("не видаляє позицію іншого клієнта", async () => {
    const owner = await createCustomer();
    const other = await createCustomer();
    const product = await createProduct();
    await addCartItem(owner.customer_id, product.product_id, 1);

    await expect(
      removeFromCart(other.customer_id, product.product_id),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(
      await getCartItem(owner.customer_id, product.product_id),
    ).toBeDefined();
  });
});

describe("clearCart", () => {
  test("очищає весь кошик клієнта і не чіпає інших", async () => {
    const customer = await createCustomer();
    const other = await createCustomer();
    const first = await createProduct();
    const second = await createProduct();
    await addCartItem(customer.customer_id, first.product_id, 1);
    await addCartItem(customer.customer_id, second.product_id, 2);
    await addCartItem(other.customer_id, first.product_id, 1);

    const removed = await clearCart(customer.customer_id);

    expect(removed).toHaveLength(2);
    expect(
      await db("cart_item").where({ customer_id: customer.customer_id }),
    ).toHaveLength(0);
    expect(
      await db("cart_item").where({ customer_id: other.customer_id }),
    ).toHaveLength(1);
  });

  test("для порожнього кошика повертає порожній масив", async () => {
    const customer = await createCustomer();

    expect(await clearCart(customer.customer_id)).toEqual([]);
  });

  test("відкочується разом із зовнішньою транзакцією", async () => {
    const customer = await createCustomer();
    const product = await createProduct();
    await addCartItem(customer.customer_id, product.product_id, 1);

    await expect(
      db.transaction(async (trx) => {
        await clearCart(customer.customer_id, trx);
        throw new Error("збій після очищення");
      }),
    ).rejects.toThrow("збій після очищення");

    expect(
      await getCartItem(customer.customer_id, product.product_id),
    ).toBeDefined();
  });
});

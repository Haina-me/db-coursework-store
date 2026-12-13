const { db, resetDb } = require("../helpers/db");
const {
  createCustomer,
  createProduct,
  addCartItem,
  getCartItem,
} = require("../helpers/factories");
const {
  addToCart,
  NotFoundError,
  InsufficientStockError,
} = require("../../src/services/cartService");

beforeEach(resetDb);
afterAll(() => db.destroy());

describe("addToCart", () => {
  test("створює нову позицію в кошику", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });

    const item = await addToCart(customer.customer_id, product.product_id, 2);

    expect(item).toMatchObject({
      customer_id: customer.customer_id,
      product_id: product.product_id,
      quantity: 2,
    });
    expect(
      await getCartItem(customer.customer_id, product.product_id),
    ).toMatchObject({
      quantity: 2,
    });
  });

  test("при повторному додаванні збільшує кількість", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });

    await addToCart(customer.customer_id, product.product_id, 2);
    const item = await addToCart(customer.customer_id, product.product_id, 3);

    expect(item.quantity).toBe(5);
    const rows = await db("cart_item").where({
      customer_id: customer.customer_id,
    });
    expect(rows).toHaveLength(1);
  });

  test("дозволяє додати рівно стільки, скільки є на складі", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 4 });

    const item = await addToCart(customer.customer_id, product.product_id, 4);

    expect(item.quantity).toBe(4);
  });

  test("відхиляє кількість більшу за залишок і нічого не змінює", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 3 });

    await expect(
      addToCart(customer.customer_id, product.product_id, 4),
    ).rejects.toBeInstanceOf(InsufficientStockError);

    expect(
      await getCartItem(customer.customer_id, product.product_id),
    ).toBeUndefined();
  });

  test("враховує кількість, що вже лежить у кошику", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 5 });
    await addCartItem(customer.customer_id, product.product_id, 4);

    await expect(
      addToCart(customer.customer_id, product.product_id, 2),
    ).rejects.toBeInstanceOf(InsufficientStockError);

    expect(
      (await getCartItem(customer.customer_id, product.product_id)).quantity,
    ).toBe(4);
  });

  test("відхиляє товар, якого немає на складі", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 0 });

    await expect(
      addToCart(customer.customer_id, product.product_id, 1),
    ).rejects.toBeInstanceOf(InsufficientStockError);
  });

  test("відхиляє деактивованого клієнта", async () => {
    const customer = await createCustomer({ deleted_at: new Date() });
    const product = await createProduct();

    await expect(
      addToCart(customer.customer_id, product.product_id, 1),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await db("cart_item")).toHaveLength(0);
  });

  test("відхиляє неіснуючого клієнта", async () => {
    const product = await createProduct();

    await expect(addToCart(9999, product.product_id, 1)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  test("відхиляє видалений товар", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ deleted_at: new Date() });

    await expect(
      addToCart(customer.customer_id, product.product_id, 1),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("відхиляє неіснуючий товар", async () => {
    const customer = await createCustomer();

    await expect(
      addToCart(customer.customer_id, 9999, 1),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test("при одночасному додаванні одним клієнтом сумарно не перевищує залишок", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 5 });

    const results = await Promise.allSettled([
      addToCart(customer.customer_id, product.product_id, 3),
      addToCart(customer.customer_id, product.product_id, 3),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(InsufficientStockError);
    expect(
      (await getCartItem(customer.customer_id, product.product_id)).quantity,
    ).toBe(3);
  });

  test("кошики різних клієнтів не резервують товар одне в одного", async () => {
    const first = await createCustomer();
    const second = await createCustomer();
    const product = await createProduct({ stock_quantity: 5 });

    await addToCart(first.customer_id, product.product_id, 4);
    const item = await addToCart(second.customer_id, product.product_id, 4);

    expect(item.quantity).toBe(4);
  });

  test("при одночасному повторному додаванні кількість не губиться", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ stock_quantity: 10 });

    await Promise.all([
      addToCart(customer.customer_id, product.product_id, 2),
      addToCart(customer.customer_id, product.product_id, 3),
    ]);

    expect(
      (await getCartItem(customer.customer_id, product.product_id)).quantity,
    ).toBe(5);
  });
});

const { db, resetDb } = require("../helpers/db");
const {
  createCustomer,
  createProduct,
  addCartItem,
  daysAgo,
} = require("../helpers/factories");
const {
  getCart,
  findInsufficientStockItems,
} = require("../../src/services/cartService");

beforeEach(resetDb);
afterAll(() => db.destroy());

describe("getCart", () => {
  test("повертає позиції з вартістю та загальною сумою", async () => {
    const customer = await createCustomer();
    const laptop = await createProduct({
      name: "Ноутбук",
      price: 100,
      stock_quantity: 5,
    });
    const mouse = await createProduct({
      name: "Мишка",
      price: 50,
      stock_quantity: 5,
    });
    await addCartItem(customer.customer_id, laptop.product_id, 2, daysAgo(2));
    await addCartItem(customer.customer_id, mouse.product_id, 3, daysAgo(1));

    const cart = await getCart(customer.customer_id);

    expect(cart).toHaveLength(2);
    expect(cart.map((row) => row.product_name)).toEqual(["Ноутбук", "Мишка"]);
    expect(cart.map((row) => Number(row.line_total))).toEqual([200, 150]);
    expect(cart.every((row) => Number(row.cart_total) === 350)).toBe(true);
  });

  test("повертає порожній масив для порожнього кошика", async () => {
    const customer = await createCustomer();

    expect(await getCart(customer.customer_id)).toEqual([]);
  });

  test("не показує чужі кошики", async () => {
    const first = await createCustomer();
    const second = await createCustomer();
    const product = await createProduct();
    await addCartItem(first.customer_id, product.product_id, 1);

    expect(await getCart(second.customer_id)).toEqual([]);
  });

  test("позначає видалений товар недоступним і не рахує його в сумі", async () => {
    const customer = await createCustomer();
    const active = await createProduct({ price: 100 });
    const removed = await createProduct({ price: 500, deleted_at: new Date() });
    await addCartItem(customer.customer_id, active.product_id, 1, daysAgo(2));
    await addCartItem(customer.customer_id, removed.product_id, 1, daysAgo(1));

    const cart = await getCart(customer.customer_id);

    expect(cart.map((row) => row.is_available)).toEqual([true, false]);
    expect(Number(cart[0].cart_total)).toBe(100);
  });

  test("підтримує пагінацію, сума кошика лишається повною", async () => {
    const customer = await createCustomer();
    const first = await createProduct({ price: 10 });
    const second = await createProduct({ price: 20 });
    const third = await createProduct({ price: 30 });
    await addCartItem(customer.customer_id, first.product_id, 1, daysAgo(3));
    await addCartItem(customer.customer_id, second.product_id, 1, daysAgo(2));
    await addCartItem(customer.customer_id, third.product_id, 1, daysAgo(1));

    const page = await getCart(customer.customer_id, { limit: 1, offset: 1 });

    expect(page).toHaveLength(1);
    expect(page[0].product_id).toBe(second.product_id);
    expect(Number(page[0].cart_total)).toBe(60);
  });
});

describe("findInsufficientStockItems", () => {
  test("знаходить позиції, де кількість більша за залишок", async () => {
    const customer = await createCustomer();
    const short = await createProduct({ name: "Монітор", stock_quantity: 2 });
    await addCartItem(customer.customer_id, short.product_id, 3);

    const rows = await findInsufficientStockItems();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      customer_id: customer.customer_id,
      product_id: short.product_id,
      product_name: "Монітор",
      quantity: 3,
      stock_quantity: 2,
    });
    expect(Number(rows[0].shortage)).toBe(1);
  });

  test("не повертає позиції, де кількість дорівнює залишку або менша", async () => {
    const customer = await createCustomer();
    const equal = await createProduct({ stock_quantity: 3 });
    const less = await createProduct({ stock_quantity: 10 });
    await addCartItem(customer.customer_id, equal.product_id, 3);
    await addCartItem(customer.customer_id, less.product_id, 1);

    expect(await findInsufficientStockItems()).toEqual([]);
  });

  test("ігнорує видалені товари", async () => {
    const customer = await createCustomer();
    const removed = await createProduct({
      stock_quantity: 0,
      deleted_at: new Date(),
    });
    await addCartItem(customer.customer_id, removed.product_id, 1);

    expect(await findInsufficientStockItems()).toEqual([]);
  });

  test("фільтрує за клієнтом", async () => {
    const first = await createCustomer();
    const second = await createCustomer();
    const product = await createProduct({ stock_quantity: 1 });
    await addCartItem(first.customer_id, product.product_id, 2);
    await addCartItem(second.customer_id, product.product_id, 5);

    const rows = await findInsufficientStockItems({
      customerId: second.customer_id,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].customer_id).toBe(second.customer_id);
  });

  test("сортує за найбільшою нестачею та підтримує пагінацію", async () => {
    const customer = await createCustomer();
    const small = await createProduct({ stock_quantity: 1 });
    const big = await createProduct({ stock_quantity: 1 });
    await addCartItem(customer.customer_id, small.product_id, 2);
    await addCartItem(customer.customer_id, big.product_id, 9);

    const all = await findInsufficientStockItems();
    const secondPage = await findInsufficientStockItems({
      limit: 1,
      offset: 1,
    });

    expect(all.map((row) => row.product_id)).toEqual([
      big.product_id,
      small.product_id,
    ]);
    expect(secondPage).toHaveLength(1);
    expect(secondPage[0].product_id).toBe(small.product_id);
  });
});

const { db, resetDb } = require("../../helpers/db");
const {
  createCustomer,
  createProduct,
  addCartItem,
  createOrder,
  daysAgo,
} = require("../../helpers/factories");
const {
  getAbandonedCartsReport,
} = require("../../../src/services/cartService");

beforeEach(resetDb);
afterAll(() => db.destroy());

describe("getAbandonedCartsReport", () => {
  test("рахує втрачену виручку та частку", async () => {
    const first = await createCustomer();
    const second = await createCustomer();
    const laptop = await createProduct({ name: "Ноутбук", price: 100 });
    const mouse = await createProduct({ name: "Мишка", price: 50 });
    await addCartItem(first.customer_id, laptop.product_id, 2, daysAgo(10));
    await addCartItem(second.customer_id, mouse.product_id, 2, daysAgo(10));

    const report = await getAbandonedCartsReport();

    expect(report.map((row) => row.product_name)).toEqual(["Ноутбук", "Мишка"]);
    expect(report.map((row) => Number(row.lost_revenue))).toEqual([200, 100]);
    expect(report.map((row) => Number(row.revenue_rank))).toEqual([1, 2]);
    expect(report.map((row) => Number(row.share_percent))).toEqual([
      66.7, 33.3,
    ]);
  });

  test("групує кількох клієнтів в один товар", async () => {
    const first = await createCustomer();
    const second = await createCustomer();
    const product = await createProduct({ price: 100 });
    await addCartItem(first.customer_id, product.product_id, 1, daysAgo(10));
    await addCartItem(second.customer_id, product.product_id, 3, daysAgo(10));

    const report = await getAbandonedCartsReport();

    expect(report).toHaveLength(1);
    expect(Number(report[0].customers_count)).toBe(2);
    expect(Number(report[0].units_in_carts)).toBe(4);
    expect(Number(report[0].lost_revenue)).toBe(400);
  });

  test("ігнорує свіжі кошики відповідно до параметра days", async () => {
    const customer = await createCustomer();
    const product = await createProduct();
    await addCartItem(customer.customer_id, product.product_id, 1, daysAgo(2));

    expect(await getAbandonedCartsReport({ days: 7 })).toEqual([]);
    expect(await getAbandonedCartsReport({ days: 1 })).toHaveLength(1);
  });

  test("ігнорує деактивованих клієнтів і видалені товари", async () => {
    const removedCustomer = await createCustomer({ deleted_at: new Date() });
    const activeCustomer = await createCustomer();
    const product = await createProduct();
    const removedProduct = await createProduct({ deleted_at: new Date() });
    await addCartItem(
      removedCustomer.customer_id,
      product.product_id,
      1,
      daysAgo(10),
    );
    await addCartItem(
      activeCustomer.customer_id,
      removedProduct.product_id,
      1,
      daysAgo(10),
    );

    expect(await getAbandonedCartsReport()).toEqual([]);
  });

  test("не вважає покинутою позицію, куплену після додавання в кошик", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ price: 100 });
    await addCartItem(customer.customer_id, product.product_id, 1, daysAgo(10));
    await createOrder({
      customerId: customer.customer_id,
      status: "Delivered",
      orderDate: daysAgo(5),
      items: [{ productId: product.product_id, quantity: 1, price: 100 }],
    });

    expect(await getAbandonedCartsReport()).toEqual([]);
  });

  test("вважає покинутою позицію, куплену до додавання в кошик", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ price: 100 });
    await createOrder({
      customerId: customer.customer_id,
      status: "Delivered",
      orderDate: daysAgo(20),
      items: [{ productId: product.product_id, quantity: 1, price: 100 }],
    });
    await addCartItem(customer.customer_id, product.product_id, 1, daysAgo(10));

    const report = await getAbandonedCartsReport();

    expect(report).toHaveLength(1);
    expect(Number(report[0].lost_revenue)).toBe(100);
  });

  test("скасоване замовлення не зменшує втрачену виручку", async () => {
    const customer = await createCustomer();
    const product = await createProduct({ price: 100 });
    await addCartItem(customer.customer_id, product.product_id, 1, daysAgo(10));
    await createOrder({
      customerId: customer.customer_id,
      status: "Cancelled",
      orderDate: daysAgo(5),
      items: [{ productId: product.product_id, quantity: 1, price: 100 }],
    });

    const report = await getAbandonedCartsReport();

    expect(report).toHaveLength(1);
    expect(Number(report[0].lost_revenue)).toBe(100);
  });

  test("підтримує обмеження кількості рядків", async () => {
    const customer = await createCustomer();
    const first = await createProduct({ price: 100 });
    const second = await createProduct({ price: 10 });
    await addCartItem(customer.customer_id, first.product_id, 1, daysAgo(10));
    await addCartItem(customer.customer_id, second.product_id, 1, daysAgo(10));

    const report = await getAbandonedCartsReport({ limit: 1 });

    expect(report).toHaveLength(1);
    expect(report[0].product_id).toBe(first.product_id);
  });

  test("повертає порожній звіт, якщо кошиків немає", async () => {
    expect(await getAbandonedCartsReport()).toEqual([]);
  });
});

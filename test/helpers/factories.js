const { db } = require("./db");

let counter = 0;

function isKnex(value) {
  return Boolean(value && typeof value.raw === "function");
}

function resolveConnAndOverrides(dbOrOverrides, maybeOverrides) {
  if (isKnex(dbOrOverrides)) {
    return { conn: dbOrOverrides, overrides: maybeOverrides || {} };
  }
  return { conn: db, overrides: dbOrOverrides || {} };
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function createCustomer(dbOrOverrides = {}, maybeOverrides) {
  const { conn, overrides } = resolveConnAndOverrides(
    dbOrOverrides,
    maybeOverrides,
  );
  counter += 1;
  const [customer] = await conn("customer")
    .insert({
      name: `Клієнт ${counter}`,
      email: `customer${counter}@example.com`,
      password_hash: "hash",
      phone: "+380500000000",
      ...overrides,
    })
    .returning("*");
  return customer;
}

async function createProduct(dbOrOverrides = {}, maybeOverrides) {
  const { conn, overrides } = resolveConnAndOverrides(
    dbOrOverrides,
    maybeOverrides,
  );
  counter += 1;
  const [product] = await conn("product")
    .insert({
      name: `Товар ${counter}`,
      price: 100,
      stock_quantity: 10,
      ...overrides,
    })
    .returning("*");
  return product;
}

async function createAddress(
  dbOrCustomerId,
  customerIdOrOverrides,
  maybeOverrides,
) {
  const conn = isKnex(dbOrCustomerId) ? dbOrCustomerId : db;
  const customerId = isKnex(dbOrCustomerId)
    ? customerIdOrOverrides
    : dbOrCustomerId;
  const overrides =
    (isKnex(dbOrCustomerId) ? maybeOverrides : customerIdOrOverrides) || {};

  const [address] = await conn("address")
    .insert({
      customer_id: customerId,
      street: "вул. Тестова, 1",
      city: "Київ",
      ...overrides,
    })
    .returning("*");
  return address;
}

async function createCustomerWithDefaults(conn = db) {
  const activeConn = isKnex(conn) ? conn : db;
  const customer = await createCustomer(activeConn);
  const address = await createAddress(activeConn, customer.customer_id, {
    is_default: true,
  });
  const [payment] = await activeConn("payment_data")
    .insert({
      customer_id: customer.customer_id,
      card_type: "Visa",
      card_mask: "**** **** **** 1111",
      expiration_date: "12/30",
      is_default: true,
    })
    .returning("*");
  return { customer, address, payment };
}

async function addCartItem(
  customerId,
  productId,
  quantity,
  addedAt = new Date(),
) {
  const [item] = await db("cart_item")
    .insert({
      customer_id: customerId,
      product_id: productId,
      quantity,
      added_at: addedAt,
    })
    .returning("*");
  return item;
}

async function createOrder({
  customerId,
  addressId,
  paymentDataId,
  status = "Delivered",
  orderDate = new Date(),
  items,
}) {
  let shippingAddressId = addressId;
  if (!shippingAddressId) {
    const address = await createAddress(db, customerId, { is_default: false });
    shippingAddressId = address.address_id;
  }

  let finalPaymentDataId = paymentDataId;
  if (!finalPaymentDataId) {
    const [payment] = await db("payment_data")
      .insert({
        customer_id: customerId,
        card_type: "Visa",
        card_mask: "**** **** **** 1111",
        expiration_date: "12/30",
        is_default: false,
      })
      .returning("*");
    finalPaymentDataId = payment.payment_data_id;
  }

  const [order] = await db("orders")
    .insert({
      customer_id: customerId,
      payment_data_id: finalPaymentDataId,
      shipping_address_id: shippingAddressId,
      shipping_method: "Нова Пошта",
      status,
      order_date: orderDate,
    })
    .returning("*");

  await db("order_product").insert(
    items.map((item) => ({
      order_id: order.order_id,
      product_id: item.productId,
      quantity: item.quantity,
      price_at_purchase: item.price,
    })),
  );
  return order;
}


async function getCartItem(customerId, productId) {
  return db("cart_item")
    .where({ customer_id: customerId, product_id: productId })
    .first();
}

module.exports = {
  daysAgo,
  createCustomer,
  createProduct,
  createAddress,
  createCustomerWithDefaults,
  addCartItem,
  createOrder,
  getCartItem,
};

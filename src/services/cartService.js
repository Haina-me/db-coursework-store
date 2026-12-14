const db = require("../db/knex");
const cartRepository = require("../repositories/cartRepository");

class ValidationError extends Error {
  name = "ValidationError";
}

class NotFoundError extends Error {
  name = "NotFoundError";
}

class InsufficientStockError extends Error {
  name = "InsufficientStockError";
}

function assertPositiveInt(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${field} має бути додатним цілим числом`);
  }
}

async function addToCart(customerId, productId, quantity) {
  assertPositiveInt(customerId, "customerId");
  assertPositiveInt(productId, "productId");
  assertPositiveInt(quantity, "quantity");

  return db.transaction(async (trx) => {
    const customer = await cartRepository.lockActiveCustomer(customerId, trx);
    if (!customer) {
      throw new NotFoundError("Клієнта не знайдено або його деактивовано");
    }

    const product = await cartRepository.lockActiveProduct(productId, trx);
    if (!product) {
      throw new NotFoundError("Товар не знайдено або його видалено");
    }

    const current = await cartRepository.findCartItem(
      customerId,
      productId,
      trx,
    );
    const total = (current ? current.quantity : 0) + quantity;
    if (total > product.stock_quantity) {
      throw new InsufficientStockError(
        `На складі лише ${product.stock_quantity} шт.`,
      );
    }

    const [item] = await cartRepository.upsertCartItem(
      customerId,
      productId,
      quantity,
      trx,
    );
    return item;
  });
}

async function getCart(customerId, { limit = 20, offset = 0 } = {}) {
  assertPositiveInt(customerId, "customerId");
  assertPositiveInt(limit, "limit");
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ValidationError("offset має бути цілим числом, не меншим за 0");
  }
  return cartRepository.findCartByCustomer(customerId, { limit, offset });
}

async function findInsufficientStockItems({
  customerId,
  limit = 20,
  offset = 0,
} = {}) {
  if (customerId !== undefined) {
    assertPositiveInt(customerId, "customerId");
  }
  assertPositiveInt(limit, "limit");
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ValidationError("offset має бути цілим числом, не меншим за 0");
  }
  return cartRepository.findInsufficientStockItems({
    customerId,
    limit,
    offset,
  });
}

async function changeCartItemQuantity(customerId, productId, quantity) {
  assertPositiveInt(customerId, "customerId");
  assertPositiveInt(productId, "productId");
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new ValidationError("quantity має бути цілим числом, не меншим за 0");
  }

  if (quantity === 0) {
    const item = await removeFromCart(customerId, productId);
    return { removed: true, item };
  }

  return db.transaction(async (trx) => {
    const product = await cartRepository.lockActiveProduct(productId, trx);
    if (!product) {
      throw new NotFoundError("Товар не знайдено або його видалено");
    }

    const current = await cartRepository.findCartItem(
      customerId,
      productId,
      trx,
    );
    if (!current) {
      throw new NotFoundError("Цього товару немає в кошику клієнта");
    }

    if (quantity > product.stock_quantity) {
      throw new InsufficientStockError(
        `На складі лише ${product.stock_quantity} шт.`,
      );
    }

    const [item] = await cartRepository.updateCartItemQuantity(
      customerId,
      productId,
      quantity,
      trx,
    );
    return { removed: false, item };
  });
}

async function removeFromCart(customerId, productId) {
  assertPositiveInt(customerId, "customerId");
  assertPositiveInt(productId, "productId");

  const [deleted] = await cartRepository.deleteCartItem(customerId, productId);
  if (!deleted) {
    throw new NotFoundError("Цього товару немає в кошику клієнта");
  }
  return deleted;
}

async function clearCart(customerId, trx) {
  assertPositiveInt(customerId, "customerId");
  return cartRepository.deleteAllCartItems(customerId, trx);
}

async function getAbandonedCartsReport({ days = 7, limit = 10 } = {}) {
  assertPositiveInt(days, "days");
  assertPositiveInt(limit, "limit");
  return cartRepository.findAbandonedCartsReport({ days, limit });
}

module.exports = {
  getAbandonedCartsReport,
  changeCartItemQuantity,
  removeFromCart,
  clearCart,

  findInsufficientStockItems,
  addToCart,
  getCart,
  ValidationError,
  NotFoundError,
  InsufficientStockError,
};

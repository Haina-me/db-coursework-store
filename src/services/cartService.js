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

module.exports = {
  findInsufficientStockItems,
  addToCart,
  getCart,
  ValidationError,
  NotFoundError,
  InsufficientStockError,
};

const cartService = require("../services/cartService");

function toNumber(value) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return Number(value);
  }
  return NaN;
}

async function addItem(req, res) {
  const { productId, quantity } = req.body ?? {};
  const item = await cartService.addToCart(
    toNumber(req.params.customerId),
    toNumber(productId),
    toNumber(quantity),
  );
  res.status(201).json(item);
}

async function getCart(req, res) {
  const items = await cartService.getCart(toNumber(req.params.customerId), {
    limit: toNumber(req.query.limit),
    offset: toNumber(req.query.offset),
  });
  res.json(items);
}

async function changeItemQuantity(req, res) {
  const { quantity } = req.body ?? {};
  const result = await cartService.changeCartItemQuantity(
    toNumber(req.params.customerId),
    toNumber(req.params.productId),
    toNumber(quantity),
  );
  res.json(result);
}

async function removeItem(req, res) {
  const deleted = await cartService.removeFromCart(
    toNumber(req.params.customerId),
    toNumber(req.params.productId),
  );
  res.json(deleted);
}

async function clearCart(req, res) {
  const deleted = await cartService.clearCart(toNumber(req.params.customerId));
  res.json({ removed: deleted.length, items: deleted });
}

async function getInsufficientStockItems(req, res) {
  const items = await cartService.findInsufficientStockItems({
    customerId: toNumber(req.query.customerId),
    limit: toNumber(req.query.limit),
    offset: toNumber(req.query.offset),
  });
  res.json(items);
}

async function getAbandonedCartsReport(req, res) {
  const rows = await cartService.getAbandonedCartsReport({
    days: toNumber(req.query.days),
    limit: toNumber(req.query.limit),
  });
  res.json(rows);
}

module.exports = {
  addItem,
  getCart,
  changeItemQuantity,
  removeItem,
  clearCart,
  getInsufficientStockItems,
  getAbandonedCartsReport,
};

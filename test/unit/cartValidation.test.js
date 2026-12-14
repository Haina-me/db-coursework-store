const cartService = require("../../src/services/cartService");

const { ValidationError } = cartService;

describe("валідація вхідних даних cartService", () => {
  test.each([
    ["addToCart: customerId 0", () => cartService.addToCart(0, 1, 1)],
    ["addToCart: productId від'ємний", () => cartService.addToCart(1, -1, 1)],
    ["addToCart: quantity 0", () => cartService.addToCart(1, 1, 0)],
    ["addToCart: quantity дробове", () => cartService.addToCart(1, 1, 1.5)],
    ["addToCart: customerId рядок", () => cartService.addToCart("1", 1, 1)],
    ["getCart: limit 0", () => cartService.getCart(1, { limit: 0 })],
    ["getCart: offset від'ємний", () => cartService.getCart(1, { offset: -1 })],
    [
      "changeCartItemQuantity: quantity від'ємна",
      () => cartService.changeCartItemQuantity(1, 1, -1),
    ],
    [
      "changeCartItemQuantity: quantity дробова",
      () => cartService.changeCartItemQuantity(1, 1, 2.5),
    ],
    ["removeFromCart: productId 0", () => cartService.removeFromCart(1, 0)],
    ["clearCart: customerId NaN", () => cartService.clearCart(NaN)],
    [
      "getAbandonedCartsReport: days 0",
      () => cartService.getAbandonedCartsReport({ days: 0 }),
    ],
    [
      "getAbandonedCartsReport: limit 0",
      () => cartService.getAbandonedCartsReport({ limit: 0 }),
    ],
    [
      "findInsufficientStockItems: customerId 0",
      () => cartService.findInsufficientStockItems({ customerId: 0 }),
    ],
  ])("%s", async (_name, call) => {
    await expect(call()).rejects.toBeInstanceOf(ValidationError);
  });
});

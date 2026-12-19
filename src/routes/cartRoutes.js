const express = require("express");
const cartController = require("../controllers/cartController");

const router = express.Router();

router.get("/cart/insufficient-stock", cartController.getInsufficientStockItems);
router.get("/reports/abandoned-carts", cartController.getAbandonedCartsReport);

router.get("/customers/:customerId/cart", cartController.getCart);
router.delete("/customers/:customerId/cart", cartController.clearCart);
router.post("/customers/:customerId/cart/items", cartController.addItem);
router.patch(
  "/customers/:customerId/cart/items/:productId",
  cartController.changeItemQuantity,
);
router.delete(
  "/customers/:customerId/cart/items/:productId",
  cartController.removeItem,
);

module.exports = router;

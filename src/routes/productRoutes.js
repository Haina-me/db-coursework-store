"use strict";

const express = require("express");
const productController = require("../controllers/productController");

const router = express.Router();

router.get("/search", productController.searchProducts);
router.get("/analytics/top-revenue", productController.getTopProductsByRevenue);

router.get("/", productController.getCatalog);
router.post("/", productController.createProducts);

router.patch("/:productId", productController.updateProduct);
router.delete("/:productId", productController.deleteProduct);

router.use((err, req, res, next) => {
  if (!err.status) {
    const message = String(err.message || "");

    if (message.startsWith("VALIDATION_ERROR")) {
      err.status = 400; 
    } else if (message.startsWith("NOT_FOUND") || err.code === "NOT_FOUND") {
      err.status = 404; 
    } else if (err.code === "INVALID_STOCK") {
      err.status = 409; 
    }
  }

  return next(err);
});

module.exports = router;
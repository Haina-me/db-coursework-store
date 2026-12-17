"use strict";

const express = require("express");
const customerController = require("../controllers/customerController");

const router = express.Router();

router.post("/", customerController.registerCustomer);
router.get("/", customerController.listActiveCustomers);
router.get(
  "/analytics/revenue-by-shipping",
  customerController.getProductRevenueByShipping,
);
router.get("/:customerId", customerController.getCustomerProfile);
router.patch(
  "/:customerId/addresses/:addressId/default",
  customerController.setDefaultAddress,
);
router.patch(
  "/:customerId/payments/:paymentDataId/default",
  customerController.setDefaultPayment,
);
router.delete("/:customerId", customerController.softDeleteCustomer);

module.exports = router;

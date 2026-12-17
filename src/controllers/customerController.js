"use strict";

const customerService = require("../services/customerService");

async function registerCustomer(req, res, next) {
  try {
    const created = await customerService.registerCustomer(req.body);
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
}

async function listActiveCustomers(req, res, next) {
  try {
    const { city, limit, offset } = req.query;
    const customers = await customerService.listActiveCustomers({
      city,
      limit,
      offset,
    });
    return res.status(200).json(customers);
  } catch (err) {
    return next(err);
  }
}

async function getCustomerProfile(req, res, next) {
  try {
    const profile = await customerService.getCustomerProfile(
      req.params.customerId,
    );
    return res.status(200).json(profile);
  } catch (err) {
    return next(err);
  }
}

async function setDefaultAddress(req, res, next) {
  try {
    const updated = await customerService.setDefaultAddress(
      req.params.customerId,
      req.params.addressId,
    );
    return res.status(200).json(updated);
  } catch (err) {
    return next(err);
  }
}

async function setDefaultPayment(req, res, next) {
  try {
    const updated = await customerService.setDefaultPayment(
      req.params.customerId,
      req.params.paymentDataId,
    );
    return res.status(200).json(updated);
  } catch (err) {
    return next(err);
  }
}

async function softDeleteCustomer(req, res, next) {
  try {
    const result = await customerService.softDeleteCustomer(
      req.params.customerId,
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getProductRevenueByShipping(req, res, next) {
  try {
    const { shippingMethod, shipping_method, minRevenue, min_revenue } =
      req.query;
    const rows = await customerService.getProductRevenueByShipping({
      shippingMethod: shippingMethod ?? shipping_method,
      minRevenue: minRevenue ?? min_revenue,
    });
    return res.status(200).json(rows);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  registerCustomer,
  listActiveCustomers,
  getCustomerProfile,
  setDefaultAddress,
  setDefaultPayment,
  softDeleteCustomer,
  getProductRevenueByShipping,
};

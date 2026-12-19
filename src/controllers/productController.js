"use strict";

const db = require("../db/knex");
const ProductRepository = require("../repositories/productRepository");
const ProductService = require("../services/productService");

const productService = new ProductService(new ProductRepository(db));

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

async function createProducts(req, res, next) {
  try {
    const created = await productService.createProducts(req.body);
    return res.status(201).json(created);
  } catch (err) {
    return next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const updated = await productService.updateProduct(
      toNumber(req.params.productId),
      req.body,
    );
    return res.status(200).json(updated);
  } catch (err) {
    return next(err);
  }
}

async function searchProducts(req, res, next) {
  try {
    const found = await productService.searchProducts(req.query.q);
    return res.status(200).json(found);
  } catch (err) {
    return next(err);
  }
}

async function getCatalog(req, res, next) {
  try {
    const { minPrice, maxPrice, limit, offset } = req.query;
    const items = await productService.getCatalog({
      minPrice: toNumber(minPrice),
      maxPrice: toNumber(maxPrice),
      limit: toNumber(limit),
      offset: toNumber(offset),
    });
    return res.status(200).json(items);
  } catch (err) {
    return next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    const result = await productService.deleteProduct(
      toNumber(req.params.productId),
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getTopProductsByRevenue(req, res, next) {
  try {
    const top = await productService.getTopProductsByRevenue(
      toNumber(req.query.limit),
    );
    return res.status(200).json(top);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createProducts,
  updateProduct,
  searchProducts,
  getCatalog,
  deleteProduct,
  getTopProductsByRevenue,
};
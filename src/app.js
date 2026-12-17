"use strict";

const express = require("express");
const customerRoutes = require("./routes/customerRoutes");

const app = express();

app.use(express.json());

app.use("/api/customers", customerRoutes);

app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? "Внутрішня помилка сервера" : err.message,
  });
});

module.exports = app;

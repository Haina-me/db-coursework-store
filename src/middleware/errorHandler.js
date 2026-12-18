const {
  ValidationError,
  NotFoundError,
  InsufficientStockError,
} = require("../services/cartService");

function resolveStatus(err) {
  if (err instanceof ValidationError) return 400;
  if (err instanceof NotFoundError) return 404;
  if (err instanceof InsufficientStockError) return 409;
  if (err.type === "entity.parse.failed") return 400;
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 600) {
    return err.status;
  }
  if (err.code === "23503" || err.code === "23505") return 409;
  if (err.code === "40P01" || err.code === "40001") return 409;
  return 500;
}

function resolveMessage(err, status) {
  if (status === 500) return "Внутрішня помилка сервера";
  if (err.type === "entity.parse.failed") return "Некоректний JSON у тілі запиту";
  if (err.code === "23503" || err.code === "23505") {
    return "Операція порушує цілісність даних";
  }
  if (err.code === "40P01" || err.code === "40001") {
    return "Конфлікт одночасних змін, повторіть запит";
  }
  return err.message;
}

function notFound(req, res) {
  res.status(404).json({
    error: { name: "NotFoundError", message: "Маршрут не знайдено" },
  });
}

function errorHandler(err, req, res, next) {
  const status = resolveStatus(err);
  if (status === 500) {
    console.error(err);
  }
  res.status(status).json({
    error: {
      name: status === 500 ? "InternalError" : err.name,
      message: resolveMessage(err, status),
    },
  });
}

module.exports = { notFound, errorHandler };

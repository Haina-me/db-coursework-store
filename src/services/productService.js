//ProductService мозок модуля товарів. Перевіряє дані (наприклад, що ціна > 0), вибирає сценарій (наприклад, при видаленні товару вирішує, що робити: softDelete або hardDelete) і показуєі помилки
// обирає сценарій та передає роботу в репозиторій
"use strict";
function createAppError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

class ProductService {
  constructor(productRepository) {
    this.repo = productRepository;  
  } 
  
  validateItem(item) {
    if (!item || typeof item !== "object") {
       throw createAppError(400,"VALIDATION_ERROR: товар має бути об'єктом");
    } 
    
    if (typeof item.name !== "string" || item.name.trim() === "") {
      throw createAppError(400, "VALIDATION_ERROR: назва товару обов'язкова");
    }
    const price = Number(item.price);
    if (
      typeof item.price === "boolean" ||
      item.price === null ||
      item.price === undefined ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      throw createAppError(400, "VALIDATION_ERROR: ціна має бути більшою за 0");
    }
    if (
      typeof item.stock_quantity !== "number" ||
      !Number.isInteger(item.stock_quantity) ||
      item.stock_quantity < 0
    ) {
      throw createAppError(400, "VALIDATION_ERROR: залишок має бути цілим числом >= 0");
    }
  }

  async createProducts(input) {
    const items = Array.isArray(input) ? input : [input];
    if (items.length === 0) {
      throw createAppError(400, "VALIDATION_ERROR: список товарів порожній");
    }
    for (const item of items) {
      this.validateItem(item);
    }
    return this.repo.createMany(items);
  } 

async updateProduct(productId, patch = {}) {
    if (
      typeof productId !== "number" ||
      !Number.isInteger(productId) ||
      productId <= 0
    ) {
      throw createAppError(400, "VALIDATION_ERROR: некоректний productId");
    }

    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw createAppError(400, "VALIDATION_ERROR: дані для оновлення мають бути об'єктом");
    }

    const hasPrice = patch.price !== undefined;
    const rawStock = patch.stock_quantity !== undefined ? patch.stock_quantity : patch.stockQuantity;
    const hasStock = rawStock !== undefined;
    const hasDelta = patch.stockDelta !== undefined;

    if (!hasPrice && !hasStock && !hasDelta) {
      throw createAppError(400, "VALIDATION_ERROR: потрібно передати price, stock_quantity або stockDelta");
    }

    if (hasStock && hasDelta) {
      throw createAppError(400, "VALIDATION_ERROR: передайте або stock_quantity, або stockDelta, але не обидва");
    }

    const repoPatch = {};

    if (hasPrice) {
      const price = Number(patch.price);
      if (
        typeof patch.price === "boolean" ||
        patch.price === null ||
        !Number.isFinite(price) ||
        price <= 0
      ) {
        throw createAppError(400, "VALIDATION_ERROR: ціна має бути більшою за 0");
      }
      repoPatch.price = price;
    }

    if (hasStock) {
      if (typeof rawStock !== "number" || !Number.isInteger(rawStock) || rawStock < 0) {
        throw createAppError(400, "VALIDATION_ERROR: залишок має бути цілим числом >= 0");
      }
      repoPatch.stockQuantity = rawStock;
    }

    if (hasDelta) {
      if (
        typeof patch.stockDelta !== "number" ||
        !Number.isInteger(patch.stockDelta) ||
        patch.stockDelta === 0
      ) {
        throw createAppError(400, "VALIDATION_ERROR: зміна залишку (stockDelta) має бути цілим ненульовим числом");
      }
      repoPatch.stockDelta = patch.stockDelta;
    }

    return this.repo.updateWithLock(productId, repoPatch);
  }

  async searchProducts(query) {
    if (typeof query !== "string" || query.trim() === "") {
      throw createAppError(400, "VALIDATION_ERROR: пошуковий запит не може бути порожнім");
    }

    return this.repo.searchByQuery(query.trim());
  }

  async getCatalog(options = {}) {
    if (options === null || typeof options !== "object" || Array.isArray(options)) {
      throw createAppError(400, "VALIDATION_ERROR: параметри каталогу мають бути об'єктом");
    }

    const minPrice = options.minPrice ?? 0;
    const maxPrice = options.maxPrice ?? 999999999;
    const limit = options.limit ?? 10;
    const offset = options.offset ?? 0;

    if (typeof minPrice !== "number" || !Number.isFinite(minPrice) || minPrice < 0) {
      throw createAppError(400, "VALIDATION_ERROR: minPrice має бути невід'ємним числом");
    }

    if (typeof maxPrice !== "number" || !Number.isFinite(maxPrice) || maxPrice < 0) {
      throw createAppError(400, "VALIDATION_ERROR: maxPrice має бути невід'ємним числом");
    }

    if (minPrice > maxPrice) {
      throw createAppError(400, "VALIDATION_ERROR: minPrice не може бути більшим за maxPrice");
    }

    if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
      throw createAppError(400, "VALIDATION_ERROR: limit має бути цілим числом від 1 до 100");
    }

    if (!Number.isInteger(offset) || offset < 0) {
      throw createAppError(400, "VALIDATION_ERROR: offset має бути цілим числом >= 0");
    }

    return this.repo.findCatalog({
      minPrice,
      maxPrice,
      limit,
      offset,
    });
  }

 async deleteProduct(productId) {
    if (!Number.isInteger(productId) || productId <= 0) {
      throw createAppError(400, "VALIDATION_ERROR: некоректний productId");
    }

    return this.repo.db.transaction(async (trx) => {
      const existing = await trx("product")
      .where({ product_id: productId })
      .whereNull("deleted_at")
      .forUpdate()
      .first();

      if (!existing) {
        throw createAppError(404, "NOT_FOUND: товар не знайдено");
      }

      const inOrders = await this.repo.hasOrders(productId, trx);

      if (inOrders) {
        const updated = await this.repo.softDelete(productId, trx);
        return { mode: "soft", product: updated };
      }

      await this.repo.hardDelete(productId, trx);
      return { mode: "hard", deletedId: productId };
    });
  }

  async getTopProductsByRevenue(limit = 10) {
    if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
      throw createAppError(400, "VALIDATION_ERROR: некоректний limit для аналітики");
    }

    return this.repo.getTopProductsByRevenue(limit);
  }
}    


module.exports = ProductService;
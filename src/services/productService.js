//ProductService мозок модуля товарів. Перевіряє дані (наприклад, що ціна > 0), вибирає сценарій (наприклад, при видаленні товару вирішує, що робити: softDelete або hardDelete) і показуєі помилки
"use strict";

class ProductService {
  constructor(productRepository) {
    this.repo = productRepository;  // this.repo = productRepository зберігає переданий репозиторій усередині самого створеного об'єкта (this) під ім'ям repo, щоб потім інші методи цього класу (наприклад, createProducts) могли використовувати його через this.repo.createMany(items)
  } 
  // Перевіряємо один товар: назву, ціну (> 0) та залишок (ціле число >= 0)
  validateItem(item) {
    if (!item || typeof item !== "object") {
      throw new Error("VALIDATION_ERROR: товар має бути об'єктом");
    } // Перевіряємо, що item існує і є об'єктом (не null, не undefined, не рядок, не число)
    
    if (typeof item.name !== "string" || item.name.trim() === "") {
      throw new Error("VALIDATION_ERROR: назва товару обов'язкова");
    }
    const price = Number(item.price);
    if (
      typeof item.price === "boolean" ||
      item.price === null ||
      item.price === undefined ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      throw new Error("VALIDATION_ERROR: ціна має бути більшою за 0");
    }
    if (
      typeof item.stock_quantity !== "number" ||
      !Number.isInteger(item.stock_quantity) ||
      item.stock_quantity < 0
    ) {
      throw new Error("VALIDATION_ERROR: залишок має бути цілим числом >= 0");
    }
  }

  // Приймає один товар або масив товарів, валідує(тобто перевіряє на коректність введених даних) та передає в репозиторій
  async createProducts(input) {
    const items = Array.isArray(input) ? input : [input];
    if (items.length === 0) {
      throw new Error("VALIDATION_ERROR: список товарів порожній");
    }
    for (const item of items) {
      this.validateItem(item);
    }
    return this.repo.createMany(items);
  }
}    // функція створення продукту через this.validateItem(item) шукає/ викликає метод для валідації validateItem, що прописан зверху. перевірки йдуть по порядку (чи об'єкт, чи є назва, чи ціна > 0, чи залишок — ціле число >= 0), якщо всі помилки пройдені то передає масив у this.repo.createMany(items);

module.exports = ProductService;
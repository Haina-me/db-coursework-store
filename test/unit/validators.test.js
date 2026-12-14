const {
  isValidEmail,
  isValidCardMask,
  isValidExpirationDate,
  calculateTotal,
} = require("../../src/utils/validators");

describe("isValidEmail", () => {
  test.each([
    "user@example.com",
    "USER@EXAMPLE.COM",
    "first.last+tag@sub.example.org",
    "a_b-c%d@example.ua",
  ])("приймає коректний email %s", (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  test.each([
    "",
    "user",
    "user@",
    "@example.com",
    "user@example",
    "user@example.c",
    "user@@example.com",
    "user name@example.com",
    "user@exam ple.com",
    `${"a".repeat(250)}@example.com`,
  ])('відхиляє некоректний email "%s"', (email) => {
    expect(isValidEmail(email)).toBe(false);
  });

  test.each([null, undefined, 123, {}, []])("відхиляє не рядок %p", (value) => {
    expect(isValidEmail(value)).toBe(false);
  });
});

describe("isValidCardMask", () => {
  test("приймає маску у форматі **** **** **** 1234", () => {
    expect(isValidCardMask("**** **** **** 1234")).toBe(true);
  });

  test.each([
    "",
    "**** **** **** 123",
    "**** **** **** 12345",
    "**** **** **** abcd",
    "1234 5678 9012 3456",
    "****-****-****-1234",
    "************1234",
    "**** **** 1234",
  ])('відхиляє некоректну маску "%s"', (mask) => {
    expect(isValidCardMask(mask)).toBe(false);
  });

  test.each([null, undefined, 1234])("відхиляє не рядок %p", (value) => {
    expect(isValidCardMask(value)).toBe(false);
  });
});

describe("isValidExpirationDate", () => {
  test.each(["01/26", "12/28", "06/30", "09/99"])("приймає %s", (date) => {
    expect(isValidExpirationDate(date)).toBe(true);
  });

  test.each([
    "",
    "00/28",
    "13/28",
    "1/28",
    "12/2028",
    "12-28",
    "1228",
    "ab/cd",
  ])('відхиляє "%s"', (date) => {
    expect(isValidExpirationDate(date)).toBe(false);
  });

  test.each([null, undefined, 1228])("відхиляє не рядок %p", (value) => {
    expect(isValidExpirationDate(value)).toBe(false);
  });
});

describe("calculateTotal", () => {
  test("рахує суму позицій", () => {
    const items = [
      { price: 10.0, quantity: 2 },
      { price: 15.5, quantity: 1 },
    ];

    expect(calculateTotal(items)).toBe(35.5);
  });

  test("повертає 0 для порожнього кошика", () => {
    expect(calculateTotal([])).toBe(0);
  });

  test("не накопичує похибку дробових чисел", () => {
    expect(calculateTotal([{ price: 0.1, quantity: 3 }])).toBe(0.3);
    expect(
      calculateTotal([
        { price: 499.5, quantity: 3 },
        { price: 14999.0, quantity: 5 },
        { price: 32999.99, quantity: 1 },
      ]),
    ).toBe(109493.49);
  });

  test("працює з великими кількостями", () => {
    expect(calculateTotal([{ price: 1299.0, quantity: 1000 }])).toBe(1299000);
  });

  test.each([
    ["price 0", [{ price: 0, quantity: 1 }]],
    ["price від'ємна", [{ price: -5, quantity: 1 }]],
    ["price рядок", [{ price: "10", quantity: 1 }]],
    ["price NaN", [{ price: NaN, quantity: 1 }]],
    ["quantity 0", [{ price: 10, quantity: 0 }]],
    ["quantity дробова", [{ price: 10, quantity: 1.5 }]],
    ["quantity від'ємна", [{ price: 10, quantity: -1 }]],
  ])("кидає помилку: %s", (_name, items) => {
    expect(() => calculateTotal(items)).toThrow();
  });

  test.each([null, undefined, "items", {}])(
    "кидає помилку для не масиву %p",
    (value) => {
      expect(() => calculateTotal(value)).toThrow("items має бути масивом");
    },
  );
});

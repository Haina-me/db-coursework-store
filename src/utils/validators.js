const EMAIL_REGEX = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const CARD_MASK_REGEX = /^\*{4} \*{4} \*{4} [0-9]{4}$/;
const EXPIRATION_DATE_REGEX = /^(0[1-9]|1[0-2])\/[0-9]{2}$/;

function isValidEmail(email) {
  return (
    typeof email === "string" && email.length <= 255 && EMAIL_REGEX.test(email)
  );
}

function isValidCardMask(mask) {
  return typeof mask === "string" && CARD_MASK_REGEX.test(mask);
}

function isValidExpirationDate(date) {
  return typeof date === "string" && EXPIRATION_DATE_REGEX.test(date);
}

function calculateTotal(items) {
  if (!Array.isArray(items)) {
    throw new Error("items має бути масивом");
  }

  const totalInCents = items.reduce((sum, item) => {
    if (!Number.isFinite(item.price) || item.price <= 0) {
      throw new Error("price має бути додатним числом");
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("quantity має бути додатним цілим числом");
    }
    return sum + Math.round(item.price * 100) * item.quantity;
  }, 0);

  return totalInCents / 100;
}

module.exports = {
  isValidEmail,
  isValidCardMask,
  isValidExpirationDate,
  calculateTotal,
};

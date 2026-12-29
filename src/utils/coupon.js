class CouponError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CouponError';
  }
}

// Coupons only discount the product subtotal, never the shipping fee
const COUPONS = Object.freeze({
  FLOWER100: Object.freeze({
    active: true,
    minSubtotal: 800,
    calculateDiscount: () => 100
  }),
  SPRING10: Object.freeze({
    active: true,
    minSubtotal: 0,
    calculateDiscount: (subtotal) => Math.min(Math.round(subtotal / 10), 300)
  }),
  SUMMER50: Object.freeze({
    active: false,
    minSubtotal: 0,
    calculateDiscount: () => 50
  })
});

function normalizeCouponCode(code) {
  if (typeof code !== 'string') {
    throw new CouponError('優惠碼格式不正確');
  }
  return code.trim().toUpperCase();
}

/**
 * Resolve a coupon code against a product subtotal.
 * Returns { code, discount }; code is null when no coupon is given.
 * Throws CouponError for unknown, expired or below-threshold coupons.
 */
function applyCoupon(rawCode, subtotal) {
  if (rawCode === undefined || rawCode === null) {
    return { code: null, discount: 0 };
  }

  // Blank input (e.g. an empty checkout field) means no coupon
  const code = normalizeCouponCode(rawCode);
  if (code === '') {
    return { code: null, discount: 0 };
  }
  const coupon = Object.prototype.hasOwnProperty.call(COUPONS, code) ? COUPONS[code] : null;

  if (!coupon) {
    throw new CouponError('優惠碼不存在');
  }
  if (!coupon.active) {
    throw new CouponError('優惠碼已失效');
  }
  if (subtotal < coupon.minSubtotal) {
    throw new CouponError(`商品小計需滿 ${coupon.minSubtotal} 元才能使用此優惠碼`);
  }

  const discount = Math.min(coupon.calculateDiscount(subtotal), subtotal);
  return { code, discount };
}

module.exports = {
  COUPONS,
  CouponError,
  applyCoupon
};

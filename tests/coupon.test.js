const { applyCoupon, CouponError } = require('../src/utils/coupon');

describe('Coupon module', () => {
  describe('FLOWER100：滿 800 折 100', () => {
    it('小計 800 元可使用，折抵 100 元', () => {
      expect(applyCoupon('FLOWER100', 800)).toEqual({ code: 'FLOWER100', discount: 100 });
    });

    it('小計 799 元未達門檻', () => {
      expect(() => applyCoupon('FLOWER100', 799)).toThrow(CouponError);
    });
  });

  describe('SPRING10：9 折、四捨五入、最多折 300', () => {
    it.each([
      [1000, 100],
      [1234, 123],
      [1235, 124],
      [3000, 300],
      [3500, 300],
      [1, 0]
    ])('小計 %i 元折抵 %i 元', (subtotal, discount) => {
      expect(applyCoupon('SPRING10', subtotal)).toEqual({ code: 'SPRING10', discount });
    });
  });

  it('SUMMER50 已失效', () => {
    expect(() => applyCoupon('SUMMER50', 1000)).toThrow(/失效/);
  });

  it('不存在的優惠碼', () => {
    expect(() => applyCoupon('NOT-A-COUPON', 1000)).toThrow(CouponError);
  });

  it.each(['flower100', 'Flower100', '  FLOWER100  '])('不分大小寫並去除空白：%j', (code) => {
    expect(applyCoupon(code, 800)).toEqual({ code: 'FLOWER100', discount: 100 });
  });

  it.each([undefined, null, '', '   '])('未使用優惠碼（%j）時折扣為 0', (code) => {
    expect(applyCoupon(code, 800)).toEqual({ code: null, discount: 0 });
  });

  it.each([123, true, {}, []])('非字串優惠碼（%j）視為無效', (code) => {
    expect(() => applyCoupon(code, 800)).toThrow(CouponError);
  });
});

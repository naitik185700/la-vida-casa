import { DiscountType, TaxMode } from '@prisma/client';
import {
  allocateProportionally,
  calculateOrderPricing,
  fromPaise,
  toPaise,
} from './decimal.util';

describe('Financial Precision & GST Pricing Engine', () => {
  it('computes mandatory acceptance order (2x Cappuccino @ 109 + 1x Classic Aloo @ 89) accurately with inclusive GST', () => {
    const res = calculateOrderPricing(
      [
        { unitPrice: 109, quantity: 2 },
        { unitPrice: 89, quantity: 1 },
      ],
      null,
      { gstEnabled: true, gstRate: 5, taxMode: TaxMode.INCLUSIVE },
    );

    expect(fromPaise(res.subtotalPaise)).toBe(307);
    expect(fromPaise(res.discountPaise)).toBe(0);
    expect(fromPaise(res.totalPaise)).toBe(307);
    expect(res.lines[0].lineGrossPaise).toBe(21800);
    expect(res.lines[0].lineTotalPaise).toBe(21800);
    expect(res.lines[1].lineGrossPaise).toBe(8900);
    expect(res.lines[1].lineTotalPaise).toBe(8900);
    expect(res.cgstPaise + res.sgstPaise).toBe(res.taxPaise);
    expect(res.taxablePaise + res.taxPaise).toBe(res.totalPaise);
  });

  it('computes exclusive GST accurately when tax mode is EXCLUSIVE', () => {
    const res = calculateOrderPricing(
      [{ unitPrice: 100, quantity: 2 }],
      null,
      { gstEnabled: true, gstRate: 5, taxMode: TaxMode.EXCLUSIVE },
    );

    expect(fromPaise(res.subtotalPaise)).toBe(200);
    expect(fromPaise(res.taxablePaise)).toBe(200);
    expect(fromPaise(res.taxPaise)).toBe(10);
    expect(fromPaise(res.cgstPaise)).toBe(5);
    expect(fromPaise(res.sgstPaise)).toBe(5);
    expect(fromPaise(res.totalPaise)).toBe(210);
    expect(res.lines[0].lineTotalPaise).toBe(21000);
  });

  it('allocates proportional discounts down to exact paisa with zero rounding drift', () => {
    const res = calculateOrderPricing(
      [
        { unitPrice: 109, quantity: 1 },
        { unitPrice: 89, quantity: 1 },
        { unitPrice: 59, quantity: 1 },
      ],
      { type: DiscountType.FIXED, value: 25 },
      { gstEnabled: true, gstRate: 5, taxMode: TaxMode.INCLUSIVE },
    );

    expect(fromPaise(res.subtotalPaise)).toBe(257);
    expect(fromPaise(res.discountPaise)).toBe(25);
    expect(fromPaise(res.totalPaise)).toBe(232);

    const sumLineDiscounts = res.lines.reduce((s, l) => s + l.allocatedDiscountPaise, 0);
    const sumLineTotals = res.lines.reduce((s, l) => s + l.lineTotalPaise, 0);
    expect(sumLineDiscounts).toBe(res.discountPaise);
    expect(sumLineTotals).toBe(res.totalPaise);
  });

  it('supports percentage discount with maxDiscount cap and handles odd-paisa proportions', () => {
    const shares = allocateProportionally(100, [1, 1, 1]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
    expect(shares).toEqual([34, 33, 33]);

    const res = calculateOrderPricing(
      [{ unitPrice: 159, quantity: 2 }],
      { type: DiscountType.PERCENTAGE, value: 20, maxDiscount: 50 },
      { gstEnabled: false, gstRate: 5, taxMode: TaxMode.INCLUSIVE },
    );
    expect(toPaise(50)).toBe(res.discountPaise);
    expect(fromPaise(res.totalPaise)).toBe(268);
  });
});

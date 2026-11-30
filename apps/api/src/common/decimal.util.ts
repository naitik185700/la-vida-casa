import { DiscountType, Prisma, TaxMode } from '@prisma/client';

export function toPaise(value: number | string | Prisma.Decimal | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const num = typeof value === 'number' ? value : Number(value.toString());
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${value}`);
  }
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function paiseToDb(paise: number): string {
  return (paise / 100).toFixed(2);
}

export function allocateProportionally(totalToDistribute: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalToDistribute === 0 || totalWeight <= 0) {
    return weights.map(() => 0);
  }

  const shares = weights.map((weight, index) => {
    const exact = (totalToDistribute * weight) / totalWeight;
    const floored = Math.floor(exact);
    return { index, floored, remainder: exact - floored };
  });

  const allocatedSum = shares.reduce((acc, item) => acc + item.floored, 0);
  let remaining = totalToDistribute - allocatedSum;

  const sortedByRemainder = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const result = shares.map((s) => s.floored);
  for (let i = 0; i < sortedByRemainder.length && remaining > 0; i++) {
    result[sortedByRemainder[i].index] += 1;
    remaining -= 1;
  }
  return result;
}

export interface OrderPricingLineInput {
  unitPrice: number | string | Prisma.Decimal;
  quantity: number;
}

export interface OrderPricingDiscountInput {
  type?: DiscountType | null;
  value?: number | string | Prisma.Decimal | null;
  maxDiscount?: number | string | Prisma.Decimal | null;
}

export interface OrderPricingTaxConfig {
  gstEnabled: boolean;
  gstRate: number | string | Prisma.Decimal;
  taxMode: TaxMode;
}

export interface CalculatedLinePricing {
  unitPricePaise: number;
  quantity: number;
  lineGrossPaise: number;
  allocatedDiscountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  lineTotalPaise: number;
}

export interface CalculatedOrderPricing {
  subtotalPaise: number;
  discountPaise: number;
  taxMode: TaxMode;
  effectiveTaxRate: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  taxPaise: number;
  totalPaise: number;
  lines: CalculatedLinePricing[];
}

export function calculateOrderPricing(
  items: OrderPricingLineInput[],
  discount: OrderPricingDiscountInput | null,
  taxConfig: OrderPricingTaxConfig,
): CalculatedOrderPricing {
  if (items.length === 0) {
    throw new Error('Order must contain at least one item');
  }

  const lineGrossList = items.map((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error(`Invalid item quantity: ${item.quantity}`);
    }
    const unitPricePaise = toPaise(item.unitPrice);
    if (unitPricePaise < 0) {
      throw new Error(`Invalid unit price: ${item.unitPrice}`);
    }
    return {
      unitPricePaise,
      quantity: item.quantity,
      lineGrossPaise: unitPricePaise * item.quantity,
    };
  });

  const subtotalPaise = lineGrossList.reduce((sum, l) => sum + l.lineGrossPaise, 0);

  let discountPaise = 0;
  if (discount?.type && discount.value !== null && discount.value !== undefined) {
    const valNum = Number(discount.value.toString());
    if (valNum < 0) throw new Error('Discount cannot be negative');
    if (discount.type === DiscountType.PERCENTAGE) {
      if (valNum > 100) throw new Error('Percentage discount cannot exceed 100%');
      discountPaise = Math.round((subtotalPaise * valNum) / 100);
    } else {
      discountPaise = toPaise(valNum);
    }
    if (discount.maxDiscount !== null && discount.maxDiscount !== undefined) {
      const cap = toPaise(discount.maxDiscount);
      if (cap >= 0) discountPaise = Math.min(discountPaise, cap);
    }
    discountPaise = Math.max(0, Math.min(subtotalPaise, discountPaise));
  }

  const allocatedDiscounts = allocateProportionally(
    discountPaise,
    lineGrossList.map((l) => l.lineGrossPaise),
  );

  const netAfterDiscountPaise = subtotalPaise - discountPaise;
  const parsedRate = Number(taxConfig.gstRate.toString());
  const effectiveTaxRate = taxConfig.gstEnabled && parsedRate > 0 ? parsedRate : 0;

  let taxablePaise = netAfterDiscountPaise;
  let taxPaise = 0;
  let totalPaise = netAfterDiscountPaise;

  if (effectiveTaxRate > 0) {
    if (taxConfig.taxMode === TaxMode.INCLUSIVE) {
      totalPaise = netAfterDiscountPaise;
      taxablePaise = Math.round((totalPaise * 100) / (100 + effectiveTaxRate));
      taxPaise = totalPaise - taxablePaise;
    } else {
      taxablePaise = netAfterDiscountPaise;
      taxPaise = Math.round((taxablePaise * effectiveTaxRate) / 100);
      totalPaise = taxablePaise + taxPaise;
    }
  }

  const cgstPaise = Math.floor(taxPaise / 2);
  const sgstPaise = taxPaise - cgstPaise;

  const lineNetBases = lineGrossList.map((l, idx) => l.lineGrossPaise - allocatedDiscounts[idx]);
  const allocatedLineTaxes = allocateProportionally(taxPaise, lineNetBases);

  const lines: CalculatedLinePricing[] = lineGrossList.map((l, idx) => {
    const netBase = lineNetBases[idx];
    const lineTaxPaise = allocatedLineTaxes[idx];
    if (effectiveTaxRate > 0 && taxConfig.taxMode === TaxMode.INCLUSIVE) {
      return {
        unitPricePaise: l.unitPricePaise,
        quantity: l.quantity,
        lineGrossPaise: l.lineGrossPaise,
        allocatedDiscountPaise: allocatedDiscounts[idx],
        taxablePaise: netBase - lineTaxPaise,
        taxPaise: lineTaxPaise,
        lineTotalPaise: netBase,
      };
    }
    return {
      unitPricePaise: l.unitPricePaise,
      quantity: l.quantity,
      lineGrossPaise: l.lineGrossPaise,
      allocatedDiscountPaise: allocatedDiscounts[idx],
      taxablePaise: netBase,
      taxPaise: lineTaxPaise,
      lineTotalPaise: netBase + lineTaxPaise,
    };
  });

  return {
    subtotalPaise,
    discountPaise,
    taxMode: taxConfig.taxMode,
    effectiveTaxRate,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    taxPaise,
    totalPaise,
    lines,
  };
}

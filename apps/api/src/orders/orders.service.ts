import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BusinessSettings,
  DiscountType,
  KitchenStatus,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  Prisma,
  StockMovementType,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { formatIstDate } from '../common/date-range.util';
import {
  calculateOrderPricing,
  CalculatedOrderPricing,
  fromPaise,
  paiseToDb,
  toPaise,
} from '../common/decimal.util';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateOrderItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  instructions?: string | null;
}

export interface PaymentEntryInput {
  method: PaymentMethod;
  amount: number;
  reference?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateOrderInput {
  orderType?: OrderType;
  tableNumber?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  notes?: string | null;
  discountType?: DiscountType | null;
  discountValue?: number | null;
  discountReason?: string | null;
  discountCode?: string | null;
  idempotencyKey?: string | null;
  isDraft?: boolean;
  items: CreateOrderItemInput[];
  payments?: PaymentEntryInput[];
  completeImmediately?: boolean;
}

export interface UpdateDraftInput {
  orderType?: OrderType;
  tableNumber?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  notes?: string | null;
  discountType?: DiscountType | null;
  discountValue?: number | null;
  discountReason?: string | null;
  discountCode?: string | null;
  items?: CreateOrderItemInput[];
}

export interface FinalizeDraftInput extends UpdateDraftInput {
  payments?: PaymentEntryInput[];
  completeImmediately?: boolean;
}

export interface RefundItemInput {
  orderItemId: string;
  quantity: number;
}

export interface RefundOrderInput {
  amount?: number;
  method: PaymentMethod;
  reason: string;
  isFullRefund?: boolean;
  items?: RefundItemInput[];
}

const ORDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' as const } },
  payments: { orderBy: { paidAt: 'asc' as const } },
  invoice: true,
  refunds: { orderBy: { createdAt: 'asc' as const } },
  kitchenTicket: true,
  customer: true,
  cashier: {
    select: { id: true, name: true, email: true, role: { select: { name: true, displayName: true } } },
  },
};

function serializeOrder(order: any) {
  return {
    ...order,
    subtotalAmount: Number(order.subtotalAmount),
    discountValue: order.discountValue !== null ? Number(order.discountValue) : null,
    discountAmount: Number(order.discountAmount),
    taxRate: Number(order.taxRate),
    taxableAmount: Number(order.taxableAmount),
    cgstAmount: Number(order.cgstAmount),
    sgstAmount: Number(order.sgstAmount),
    taxAmount: Number(order.taxAmount),
    totalAmount: Number(order.totalAmount),
    paidAmount: Number(order.paidAmount),
    refundedAmount: Number(order.refundedAmount),
    items: (order.items || []).map((item: any) => ({
      ...item,
      unitPrice: Number(item.unitPrice),
      unitCost: item.unitCost !== null ? Number(item.unitCost) : null,
      lineGross: Number(item.lineGross),
      allocatedDiscount: Number(item.allocatedDiscount),
      taxableAmount: Number(item.taxableAmount),
      taxAmount: Number(item.taxAmount),
      lineTotal: Number(item.lineTotal),
      refundedAmount: Number(item.refundedAmount),
    })),
    payments: (order.payments || []).map((p: any) => ({
      ...p,
      amount: Number(p.amount),
    })),
    refunds: (order.refunds || []).map((r: any) => ({
      ...r,
      amount: Number(r.amount),
    })),
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async deductInventoryIfConfigured(
    tx: Prisma.TransactionClient,
    orderId: string,
    actorId: string,
  ) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || order.inventoryDeducted || order.status === OrderStatus.DRAFT) return;

    // Atomically lock inventoryDeducted = true first so concurrent transitions cannot deduct twice
    const locked = await tx.order.updateMany({
      where: { id: orderId, inventoryDeducted: false },
      data: { inventoryDeducted: true },
    });
    if (locked.count === 0) return;

    for (const item of order.items) {
      let recipe = null;
      if (item.variantId) {
        recipe = await tx.recipe.findFirst({
          where: { productId: item.productId, variantId: item.variantId, isActive: true },
          include: { items: { include: { ingredient: { include: { inventory: true } } } } },
        });
      }
      if (!recipe) {
        recipe = await tx.recipe.findFirst({
          where: { productId: item.productId, variantId: null, isActive: true },
          include: { items: { include: { ingredient: { include: { inventory: true } } } } },
        });
      }

      if (!recipe || recipe.items.length === 0) {
        continue;
      }

      let computedUnitCost = 0;
      for (const rItem of recipe.items) {
        const deductQty = Number(rItem.quantity) * item.quantity;
        computedUnitCost += Number(rItem.quantity) * Number(rItem.ingredient.costPerUnit);

        const inv = rItem.ingredient.inventory;
        if (!inv) continue;

        const nextStock = Number(inv.currentStock) - deductQty;
        await tx.inventory.update({
          where: { id: inv.id },
          data: { currentStock: nextStock.toFixed(3) },
        });

        await tx.stockMovement.create({
          data: {
            ingredientId: rItem.ingredientId,
            type: StockMovementType.ORDER_DEDUCTION,
            quantity: (-deductQty).toFixed(3),
            balanceAfter: nextStock.toFixed(3),
            unitCost: rItem.ingredient.costPerUnit,
            referenceType: 'Order',
            referenceId: order.id,
            notes: `Auto-deducted for ${order.orderNumber} (${item.productName} × ${item.quantity})`,
            createdById: actorId,
          },
        });
      }

      // Snapshot recipe COGS on OrderItem if unitCost wasn't explicitly configured on menu item
      if (item.unitCost === null && computedUnitCost > 0) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: { unitCost: computedUnitCost.toFixed(2) },
        });
      }
    }
  }

  private async ensureInvoiceInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
    settings: {
      invoicePrefix: string;
      cafeName: string;
      tagline: string;
      address: string;
      phone: string;
      email: string;
      gstin: string | null;
      receiptFooter: string;
    },
  ) {
    const existing = await tx.invoice.findUnique({ where: { orderId } });
    if (existing) return existing;

    const updatedSettings = await tx.businessSettings.update({
      where: { id: 'default' },
      data: { nextInvoiceSeq: { increment: 1 } },
    });
    const seq = updatedSettings.nextInvoiceSeq - 1;
    const dateStamp = formatIstDate(new Date()).replace(/-/g, '');
    const invoiceNumber = `${settings.invoicePrefix}/INV/${dateStamp}/${String(seq).padStart(4, '0')}`;

    const fullOrder = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true, customer: true },
    });

    return tx.invoice.create({
      data: {
        orderId,
        invoiceNumber,
        sequenceNumber: seq,
        snapshotJson: {
          cafeName: settings.cafeName,
          tagline: settings.tagline,
          address: settings.address,
          phone: settings.phone,
          email: settings.email,
          gstin: settings.gstin,
          receiptFooter: settings.receiptFooter,
          orderNumber: fullOrder?.orderNumber,
          customerName: fullOrder?.customerName || fullOrder?.customer?.name || null,
          customerPhone: fullOrder?.customerPhone || fullOrder?.customer?.phone || null,
          totalAmount: fullOrder ? Number(fullOrder.totalAmount) : 0,
        },
      },
    });
  }

  private async applyPaymentsInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
    payments: PaymentEntryInput[],
    actorId: string,
    shiftId: string | null,
    completeImmediately: boolean,
  ) {
    if (payments.length === 0) return;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.DRAFT) {
      throw new BadRequestException('Finalize the draft order before recording payments');
    }
    if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REFUNDED) {
      throw new BadRequestException(`Cannot record payment for ${order.status} order`);
    }

    const totalPaise = toPaise(order.totalAmount);
    let currentPaidPaise = toPaise(order.paidAmount);
    let newlyRecordedCount = 0;

    for (const p of payments) {
      if (p.amount <= 0) {
        throw new BadRequestException('Payment amount must be greater than zero');
      }
      if (p.idempotencyKey) {
        const dup = await tx.payment.findUnique({ where: { idempotencyKey: p.idempotencyKey } });
        if (dup) {
          throw new ConflictException(`Duplicate payment submission blocked (${p.idempotencyKey})`);
        }
      }
      const addPaise = toPaise(p.amount);
      if (currentPaidPaise + addPaise > totalPaise) {
        throw new BadRequestException(
          `Payment total exceeds payable amount (remaining: ₹${fromPaise(totalPaise - currentPaidPaise)})`,
        );
      }
      await tx.payment.create({
        data: {
          orderId,
          shiftId,
          recordedById: actorId,
          method: p.method,
          amount: paiseToDb(addPaise),
          reference: p.reference?.trim() || null,
          idempotencyKey: p.idempotencyKey ?? null,
          status: PaymentRecordStatus.CAPTURED,
        },
      });
      currentPaidPaise += addPaise;
      newlyRecordedCount++;
    }

    if (newlyRecordedCount === 0) return;

    const nextPaymentStatus =
      currentPaidPaise >= totalPaise
        ? PaymentStatus.PAID
        : currentPaidPaise > 0
          ? PaymentStatus.PARTIAL
          : PaymentStatus.PENDING;

    const shouldComplete =
      completeImmediately && nextPaymentStatus === PaymentStatus.PAID;

    const nextOrderStatus = shouldComplete
      ? OrderStatus.COMPLETED
      : order.status === OrderStatus.NEW && nextPaymentStatus === PaymentStatus.PAID
        ? OrderStatus.CONFIRMED
        : order.status;

    await tx.order.update({
      where: { id: orderId },
      data: {
        paidAmount: paiseToDb(currentPaidPaise),
        paymentStatus: nextPaymentStatus,
        status: nextOrderStatus,
        ...(shouldComplete && !order.completedAt ? { completedAt: new Date() } : {}),
      },
    });

    if (nextPaymentStatus === PaymentStatus.PAID) {
      const settings = await tx.businessSettings.findUnique({ where: { id: 'default' } });
      if (settings) {
        await this.ensureInvoiceInTx(tx, orderId, settings);
      }
      await tx.kitchenTicket.updateMany({
        where: { orderId },
        data: {
          status: shouldComplete ? KitchenStatus.COMPLETED : KitchenStatus.ACCEPTED,
          ...(shouldComplete ? { completedAt: new Date() } : { acceptedAt: new Date() }),
        },
      });
      await this.deductInventoryIfConfigured(tx, orderId, actorId);
    }
  }

  private async resolveCustomerSnapshot(
    tx: Prisma.TransactionClient,
    params: {
      customerId?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
    },
    isDraft: boolean,
  ) {
    let customerName = params.customerName?.trim() || null;
    const customerPhone = params.customerPhone?.trim() || null;
    let resolvedCustomerId = params.customerId ?? null;

    if (!resolvedCustomerId && customerPhone) {
      const existingCust = await tx.customer.findUnique({ where: { phone: customerPhone } });
      if (existingCust) {
        resolvedCustomerId = existingCust.id;
        if (!customerName) {
          customerName = existingCust.name;
        }
      } else if (!isDraft && customerName) {
        const createdCust = await tx.customer.create({
          data: { name: customerName, phone: customerPhone },
        });
        resolvedCustomerId = createdCust.id;
      }
    }

    return { resolvedCustomerId, customerName, customerPhone };
  }

  private async prepareOrderComputation(
    tx: Prisma.TransactionClient,
    params: {
      items: CreateOrderItemInput[];
      customerId?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
      discountType?: DiscountType | null;
      discountValue?: number | null;
      discountReason?: string | null;
      discountCode?: string | null;
      isDraft: boolean;
      existingDraftItems?: OrderItem[];
    },
    settings: BusinessSettings,
  ) {
    const { resolvedCustomerId, customerName, customerPhone } =
      await this.resolveCustomerSnapshot(
        tx,
        {
          customerId: params.customerId,
          customerName: params.customerName,
          customerPhone: params.customerPhone,
        },
        params.isDraft,
      );

    if (params.items.length === 0) {
      if (!params.isDraft) {
        throw new BadRequestException('Order must contain at least one item');
      }
      const zeroPricing: CalculatedOrderPricing = {
        subtotalPaise: 0,
        discountPaise: 0,
        taxMode: settings.taxMode,
        effectiveTaxRate: settings.gstEnabled ? Number(settings.gstRate) : 0,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        taxPaise: 0,
        totalPaise: 0,
        lines: [],
      };
      return {
        resolvedCustomerId,
        customerName,
        customerPhone,
        resolvedItems: [] as Array<{
          productId: string;
          variantId: string | null;
          productName: string;
          categoryName: string;
          variantName: string | null;
          unitPrice: Prisma.Decimal;
          unitCost: Prisma.Decimal | null;
          quantity: number;
          instructions: string | null;
        }>,
        discountRowId: null as string | null,
        discountType: params.discountType ?? null,
        discountValue: params.discountValue ?? null,
        discountReason: params.discountReason?.trim() || null,
        pricing: zeroPricing,
      };
    }

    const existingPriceMap = new Map<string, Prisma.Decimal>();
    for (const prev of params.existingDraftItems || []) {
      existingPriceMap.set(`${prev.productId}__${prev.variantId || 'BASE'}`, prev.unitPrice);
    }

    const resolvedItems: Array<{
      productId: string;
      variantId: string | null;
      productName: string;
      categoryName: string;
      variantName: string | null;
      unitPrice: Prisma.Decimal;
      unitCost: Prisma.Decimal | null;
      quantity: number;
      instructions: string | null;
    }> = [];

    for (const line of params.items) {
      const product = await tx.product.findUnique({
        where: { id: line.productId },
        include: { category: true, variants: true },
      });
      if (!product || product.isArchived || !product.isAvailable) {
        throw new BadRequestException(
          `Product "${product?.name ?? line.productId}" is unavailable or archived`,
        );
      }

      let variant = null;
      if (line.variantId) {
        variant = product.variants.find((v) => v.id === line.variantId);
        if (!variant || variant.isArchived || !variant.isAvailable) {
          throw new BadRequestException(
            `Selected variant for "${product.name}" is unavailable`,
          );
        }
      } else if (product.hasVariants && product.variants.length > 0) {
        variant =
          product.variants.find((v) => v.isDefault && !v.isArchived && v.isAvailable) ||
          product.variants.find((v) => !v.isArchived && v.isAvailable) ||
          null;
        if (!variant) {
          throw new BadRequestException(`No available variant found for "${product.name}"`);
        }
      }

      const key = `${product.id}__${variant?.id || 'BASE'}`;
      const preservedPrice = existingPriceMap.get(key);
      const unitPrice = preservedPrice ?? (variant ? variant.price : product.basePrice);
      const unitCost = variant?.costPrice ?? product.costPrice ?? null;

      resolvedItems.push({
        productId: product.id,
        variantId: variant ? variant.id : null,
        productName: product.name,
        categoryName: product.category.name,
        variantName: variant ? variant.name : null,
        unitPrice,
        unitCost,
        quantity: line.quantity,
        instructions: line.instructions?.trim() || null,
      });
    }

    let discountRow = null;
    let discountType = params.discountType ?? null;
    let discountValue = params.discountValue ?? null;
    let maxDiscount: Prisma.Decimal | null = null;
    let discountReason = params.discountReason?.trim() || null;

    if (params.discountCode?.trim()) {
      discountRow = await tx.discount.findUnique({
        where: { code: params.discountCode.trim().toUpperCase() },
      });
      if (!discountRow || !discountRow.isActive) {
        throw new BadRequestException(`Discount code "${params.discountCode}" is invalid or inactive`);
      }
      discountType = discountRow.type;
      discountValue = Number(discountRow.value);
      maxDiscount = discountRow.maxDiscount;
      discountReason = discountReason || discountRow.name;
    }

    const pricing = calculateOrderPricing(
      resolvedItems.map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })),
      discountType && discountValue !== null
        ? { type: discountType, value: discountValue, maxDiscount }
        : null,
      {
        gstEnabled: settings.gstEnabled,
        gstRate: settings.gstRate,
        taxMode: settings.taxMode,
      },
    );

    if (
      !params.isDraft &&
      discountRow?.minOrder &&
      pricing.subtotalPaise < toPaise(discountRow.minOrder)
    ) {
      throw new BadRequestException(
        `Minimum order amount for "${discountRow.code}" is ₹${Number(discountRow.minOrder)}`,
      );
    }

    return {
      resolvedCustomerId,
      customerName,
      customerPhone,
      resolvedItems,
      discountRowId: discountRow?.id ?? null,
      discountType,
      discountValue,
      discountReason,
      pricing,
    };
  }

  async createOrder(input: CreateOrderInput, actorId: string) {
    const isDraft = Boolean(input.isDraft);

    if (isDraft && input.payments && input.payments.length > 0) {
      throw new BadRequestException('Cannot record payments while saving an order as a draft');
    }

    if (!isDraft && (!input.items || input.items.length === 0)) {
      throw new BadRequestException('Order must contain at least one item');
    }

    if (input.idempotencyKey) {
      const existingOrder = await this.prisma.order.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: ORDER_INCLUDE,
      });
      if (existingOrder) {
        return serializeOrder(existingOrder);
      }
    }

    const orderId = await this.prisma.$transaction(async (tx) => {
      const settings = await tx.businessSettings.findUniqueOrThrow({ where: { id: 'default' } });

      const activeShift = await tx.shift.findFirst({
        where: { userId: actorId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });

      const computed = await this.prepareOrderComputation(
        tx,
        {
          items: input.items || [],
          customerId: input.customerId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          discountType: input.discountType,
          discountValue: input.discountValue,
          discountReason: input.discountReason,
          discountCode: input.discountCode,
          isDraft,
        },
        settings,
      );

      const updatedSettings = await tx.businessSettings.update({
        where: { id: 'default' },
        data: { nextOrderSeq: { increment: 1 } },
      });
      const orderSeq = updatedSettings.nextOrderSeq - 1;
      const dateStamp = formatIstDate(new Date()).replace(/-/g, '');
      const orderNumber = `${settings.invoicePrefix}-ORD-${dateStamp}-${String(orderSeq).padStart(4, '0')}`;
      const ticketNumber = `KOT-${dateStamp}-${String(orderSeq).padStart(4, '0')}`;

      const createdOrder = await tx.order.create({
        data: {
          orderNumber,
          idempotencyKey: input.idempotencyKey ?? null,
          orderType: input.orderType ?? OrderType.DINE_IN,
          status: isDraft ? OrderStatus.DRAFT : OrderStatus.NEW,
          paymentStatus: PaymentStatus.PENDING,
          cashierId: actorId,
          customerId: computed.resolvedCustomerId,
          customerName: computed.customerName,
          customerPhone: computed.customerPhone,
          shiftId: activeShift?.id ?? null,
          discountId: computed.discountRowId,
          tableNumber: input.tableNumber?.trim() || null,
          notes: input.notes?.trim() || null,
          subtotalAmount: paiseToDb(computed.pricing.subtotalPaise),
          discountType: computed.discountType ?? null,
          discountValue:
            computed.discountValue !== null && computed.discountValue !== undefined
              ? computed.discountValue.toFixed(2)
              : null,
          discountAmount: paiseToDb(computed.pricing.discountPaise),
          discountReason: computed.discountReason,
          taxMode: computed.pricing.taxMode,
          taxRate: computed.pricing.effectiveTaxRate.toFixed(2),
          taxableAmount: paiseToDb(computed.pricing.taxablePaise),
          cgstAmount: paiseToDb(computed.pricing.cgstPaise),
          sgstAmount: paiseToDb(computed.pricing.sgstPaise),
          taxAmount: paiseToDb(computed.pricing.taxPaise),
          totalAmount: paiseToDb(computed.pricing.totalPaise),
          paidAmount: '0.00',
          refundedAmount: '0.00',
          items: {
            create: computed.resolvedItems.map((item, idx) => {
              const lineCalc = computed.pricing.lines[idx];
              return {
                productId: item.productId,
                variantId: item.variantId,
                productName: item.productName,
                categoryName: item.categoryName,
                variantName: item.variantName,
                unitPrice: item.unitPrice,
                unitCost: item.unitCost,
                quantity: item.quantity,
                lineGross: paiseToDb(lineCalc.lineGrossPaise),
                allocatedDiscount: paiseToDb(lineCalc.allocatedDiscountPaise),
                taxableAmount: paiseToDb(lineCalc.taxablePaise),
                taxAmount: paiseToDb(lineCalc.taxPaise),
                lineTotal: paiseToDb(lineCalc.lineTotalPaise),
                instructions: item.instructions,
              };
            }),
          },
          // Draft orders must NOT trigger kitchen display or completion actions
          ...(!isDraft
            ? {
                kitchenTicket: {
                  create: {
                    ticketNumber,
                    status: KitchenStatus.NEW,
                  },
                },
              }
            : {}),
        },
      });

      if (!isDraft && input.payments && input.payments.length > 0) {
        await this.applyPaymentsInTx(
          tx,
          createdOrder.id,
          input.payments,
          actorId,
          activeShift?.id ?? null,
          Boolean(input.completeImmediately),
        );
      }

      await this.audit.log(
        {
          userId: actorId,
          action: isDraft ? 'ORDER_DRAFT_SAVED' : 'ORDER_CREATED',
          entityType: 'Order',
          entityId: createdOrder.id,
          details: {
            orderNumber,
            status: isDraft ? OrderStatus.DRAFT : OrderStatus.NEW,
            totalAmount: fromPaise(computed.pricing.totalPaise),
            itemCount: computed.resolvedItems.reduce((s, i) => s + i.quantity, 0),
          },
        },
        tx,
      );

      return createdOrder.id;
    });

    return this.getOrderById(orderId);
  }

  async updateDraft(orderId: string, input: UpdateDraftInput, actorId: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!existing) throw new NotFoundException('Order not found');
      if (existing.status !== OrderStatus.DRAFT) {
        throw new BadRequestException('Only draft orders can be edited as a draft');
      }

      const settings = await tx.businessSettings.findUniqueOrThrow({ where: { id: 'default' } });

      const itemsInput: CreateOrderItemInput[] =
        input.items !== undefined
          ? input.items
          : existing.items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId,
              quantity: i.quantity,
              instructions: i.instructions,
            }));

      const computed = await this.prepareOrderComputation(
        tx,
        {
          items: itemsInput,
          customerId: input.customerId !== undefined ? input.customerId : existing.customerId,
          customerName: input.customerName !== undefined ? input.customerName : existing.customerName,
          customerPhone: input.customerPhone !== undefined ? input.customerPhone : existing.customerPhone,
          discountType: input.discountType !== undefined ? input.discountType : existing.discountType,
          discountValue:
            input.discountValue !== undefined
              ? input.discountValue
              : existing.discountValue !== null
                ? Number(existing.discountValue)
                : null,
          discountReason:
            input.discountReason !== undefined ? input.discountReason : existing.discountReason,
          discountCode: input.discountCode,
          isDraft: true,
          existingDraftItems: existing.items,
        },
        settings,
      );

      await tx.orderItem.deleteMany({ where: { orderId } });

      await tx.order.update({
        where: { id: orderId },
        data: {
          orderType: input.orderType ?? existing.orderType,
          tableNumber:
            input.tableNumber !== undefined
              ? input.tableNumber?.trim() || null
              : existing.tableNumber,
          notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
          customerId: computed.resolvedCustomerId,
          customerName: computed.customerName,
          customerPhone: computed.customerPhone,
          discountId: computed.discountRowId,
          subtotalAmount: paiseToDb(computed.pricing.subtotalPaise),
          discountType: computed.discountType ?? null,
          discountValue:
            computed.discountValue !== null && computed.discountValue !== undefined
              ? computed.discountValue.toFixed(2)
              : null,
          discountAmount: paiseToDb(computed.pricing.discountPaise),
          discountReason: computed.discountReason,
          taxMode: computed.pricing.taxMode,
          taxRate: computed.pricing.effectiveTaxRate.toFixed(2),
          taxableAmount: paiseToDb(computed.pricing.taxablePaise),
          cgstAmount: paiseToDb(computed.pricing.cgstPaise),
          sgstAmount: paiseToDb(computed.pricing.sgstPaise),
          taxAmount: paiseToDb(computed.pricing.taxPaise),
          totalAmount: paiseToDb(computed.pricing.totalPaise),
          items: {
            create: computed.resolvedItems.map((item, idx) => {
              const lineCalc = computed.pricing.lines[idx];
              return {
                productId: item.productId,
                variantId: item.variantId,
                productName: item.productName,
                categoryName: item.categoryName,
                variantName: item.variantName,
                unitPrice: item.unitPrice,
                unitCost: item.unitCost,
                quantity: item.quantity,
                lineGross: paiseToDb(lineCalc.lineGrossPaise),
                allocatedDiscount: paiseToDb(lineCalc.allocatedDiscountPaise),
                taxableAmount: paiseToDb(lineCalc.taxablePaise),
                taxAmount: paiseToDb(lineCalc.taxPaise),
                lineTotal: paiseToDb(lineCalc.lineTotalPaise),
                instructions: item.instructions,
              };
            }),
          },
        },
      });

      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_DRAFT_UPDATED',
          entityType: 'Order',
          entityId: orderId,
          details: {
            orderNumber: existing.orderNumber,
            totalAmount: fromPaise(computed.pricing.totalPaise),
            itemCount: computed.resolvedItems.reduce((s, i) => s + i.quantity, 0),
          },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async finalizeDraft(orderId: string, input: FinalizeDraftInput, actorId: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, kitchenTicket: true },
      });
      if (!existing) throw new NotFoundException('Order not found');
      if (existing.status !== OrderStatus.DRAFT) {
        throw new BadRequestException('Only draft orders can be finalized');
      }

      const settings = await tx.businessSettings.findUniqueOrThrow({ where: { id: 'default' } });
      const activeShift = await tx.shift.findFirst({
        where: { userId: actorId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });

      const itemsInput: CreateOrderItemInput[] =
        input.items !== undefined
          ? input.items
          : existing.items.map((i) => ({
              productId: i.productId,
              variantId: i.variantId,
              quantity: i.quantity,
              instructions: i.instructions,
            }));

      if (itemsInput.length === 0) {
        throw new BadRequestException('Cannot finalize a draft with zero items');
      }

      const computed = await this.prepareOrderComputation(
        tx,
        {
          items: itemsInput,
          customerId: input.customerId !== undefined ? input.customerId : existing.customerId,
          customerName: input.customerName !== undefined ? input.customerName : existing.customerName,
          customerPhone: input.customerPhone !== undefined ? input.customerPhone : existing.customerPhone,
          discountType: input.discountType !== undefined ? input.discountType : existing.discountType,
          discountValue:
            input.discountValue !== undefined
              ? input.discountValue
              : existing.discountValue !== null
                ? Number(existing.discountValue)
                : null,
          discountReason:
            input.discountReason !== undefined ? input.discountReason : existing.discountReason,
          discountCode: input.discountCode,
          isDraft: false,
          existingDraftItems: existing.items,
        },
        settings,
      );

      await tx.orderItem.deleteMany({ where: { orderId } });

      const dateStamp = formatIstDate(new Date()).replace(/-/g, '');
      const ticketNumber = `KOT-${dateStamp}-${existing.orderNumber.split('-').pop() || Date.now().toString().slice(-4)}`;

      await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.NEW,
          orderType: input.orderType ?? existing.orderType,
          tableNumber:
            input.tableNumber !== undefined
              ? input.tableNumber?.trim() || null
              : existing.tableNumber,
          notes: input.notes !== undefined ? input.notes?.trim() || null : existing.notes,
          customerId: computed.resolvedCustomerId,
          customerName: computed.customerName,
          customerPhone: computed.customerPhone,
          shiftId: existing.shiftId ?? activeShift?.id ?? null,
          discountId: computed.discountRowId,
          subtotalAmount: paiseToDb(computed.pricing.subtotalPaise),
          discountType: computed.discountType ?? null,
          discountValue:
            computed.discountValue !== null && computed.discountValue !== undefined
              ? computed.discountValue.toFixed(2)
              : null,
          discountAmount: paiseToDb(computed.pricing.discountPaise),
          discountReason: computed.discountReason,
          taxMode: computed.pricing.taxMode,
          taxRate: computed.pricing.effectiveTaxRate.toFixed(2),
          taxableAmount: paiseToDb(computed.pricing.taxablePaise),
          cgstAmount: paiseToDb(computed.pricing.cgstPaise),
          sgstAmount: paiseToDb(computed.pricing.sgstPaise),
          taxAmount: paiseToDb(computed.pricing.taxPaise),
          totalAmount: paiseToDb(computed.pricing.totalPaise),
          items: {
            create: computed.resolvedItems.map((item, idx) => {
              const lineCalc = computed.pricing.lines[idx];
              return {
                productId: item.productId,
                variantId: item.variantId,
                productName: item.productName,
                categoryName: item.categoryName,
                variantName: item.variantName,
                unitPrice: item.unitPrice,
                unitCost: item.unitCost,
                quantity: item.quantity,
                lineGross: paiseToDb(lineCalc.lineGrossPaise),
                allocatedDiscount: paiseToDb(lineCalc.allocatedDiscountPaise),
                taxableAmount: paiseToDb(lineCalc.taxablePaise),
                taxAmount: paiseToDb(lineCalc.taxPaise),
                lineTotal: paiseToDb(lineCalc.lineTotalPaise),
                instructions: item.instructions,
              };
            }),
          },
          ...(!existing.kitchenTicket
            ? {
                kitchenTicket: {
                  create: {
                    ticketNumber,
                    status: KitchenStatus.NEW,
                  },
                },
              }
            : {}),
        },
      });

      if (input.payments && input.payments.length > 0) {
        await this.applyPaymentsInTx(
          tx,
          orderId,
          input.payments,
          actorId,
          activeShift?.id ?? null,
          Boolean(input.completeImmediately),
        );
      }

      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_DRAFT_FINALIZED',
          entityType: 'Order',
          entityId: orderId,
          details: {
            orderNumber: existing.orderNumber,
            totalAmount: fromPaise(computed.pricing.totalPaise),
          },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async deleteDraft(orderId: string, actorId: string) {
    const existing = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!existing) throw new NotFoundException('Draft order not found');
    if (existing.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only unsubmitted draft orders can be discarded');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.delete({ where: { id: orderId } });
      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_DRAFT_DELETED',
          entityType: 'Order',
          entityId: orderId,
          details: { orderNumber: existing.orderNumber },
        },
        tx,
      );
    });

    return { deleted: true, id: orderId };
  }

  async recordPayments(
    orderId: string,
    payments: PaymentEntryInput[],
    actorId: string,
    completeImmediately = false,
    customerDetails?: {
      customerName?: string | null;
      customerPhone?: string | null;
    },
  ) {
    if (!payments || payments.length === 0) {
      throw new BadRequestException('At least one payment entry is required');
    }

    await this.prisma.$transaction(async (tx) => {
      if (
        customerDetails &&
        (customerDetails.customerName !== undefined || customerDetails.customerPhone !== undefined)
      ) {
        const currentOrder = await tx.order.findUnique({ where: { id: orderId } });
        if (currentOrder && currentOrder.status !== OrderStatus.DRAFT) {
          const nextName =
            customerDetails.customerName !== undefined
              ? customerDetails.customerName
              : currentOrder.customerName;
          const nextPhone =
            customerDetails.customerPhone !== undefined
              ? customerDetails.customerPhone
              : currentOrder.customerPhone;
          const resolved = await this.resolveCustomerSnapshot(
            tx,
            {
              customerId: currentOrder.customerId,
              customerName: nextName,
              customerPhone: nextPhone,
            },
            false,
          );
          await tx.order.update({
            where: { id: orderId },
            data: {
              customerId: resolved.resolvedCustomerId,
              customerName: resolved.customerName,
              customerPhone: resolved.customerPhone,
            },
          });
        }
      }

      const activeShift = await tx.shift.findFirst({
        where: { userId: actorId, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });
      await this.applyPaymentsInTx(
        tx,
        orderId,
        payments,
        actorId,
        activeShift?.id ?? null,
        completeImmediately,
      );
      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_PAYMENT_RECORDED',
          entityType: 'Order',
          entityId: orderId,
          details: { payments },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async updateStatus(orderId: string, nextStatus: OrderStatus, actorId: string) {
    if (nextStatus === OrderStatus.DRAFT) {
      throw new BadRequestException('Cannot convert an active or completed order back to draft');
    }
    if (nextStatus === OrderStatus.CANCELLED || nextStatus === OrderStatus.REFUNDED) {
      throw new BadRequestException('Use cancel or refund endpoints for cancellations/refunds');
    }

    await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status === OrderStatus.DRAFT) {
        throw new BadRequestException('Finalize the draft order before changing order status');
      }
      if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.REFUNDED) {
        throw new BadRequestException(`Cannot transition a ${order.status} order`);
      }

      const now = new Date();
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: nextStatus,
          ...(nextStatus === OrderStatus.COMPLETED && !order.completedAt
            ? { completedAt: now }
            : {}),
        },
      });

      const kitchenMap: Partial<Record<OrderStatus, KitchenStatus>> = {
        [OrderStatus.NEW]: KitchenStatus.NEW,
        [OrderStatus.CONFIRMED]: KitchenStatus.ACCEPTED,
        [OrderStatus.PREPARING]: KitchenStatus.PREPARING,
        [OrderStatus.READY]: KitchenStatus.READY,
        [OrderStatus.COMPLETED]: KitchenStatus.COMPLETED,
      };
      const kStatus = kitchenMap[nextStatus];
      if (kStatus) {
        await tx.kitchenTicket.updateMany({
          where: { orderId },
          data: {
            status: kStatus,
            ...(kStatus === KitchenStatus.ACCEPTED ? { acceptedAt: now } : {}),
            ...(kStatus === KitchenStatus.PREPARING ? { startedAt: now } : {}),
            ...(kStatus === KitchenStatus.READY ? { readyAt: now } : {}),
            ...(kStatus === KitchenStatus.COMPLETED ? { completedAt: now } : {}),
          },
        });
      }

      if (nextStatus === OrderStatus.CONFIRMED || nextStatus === OrderStatus.COMPLETED) {
        await this.deductInventoryIfConfigured(tx, orderId, actorId);
      }

      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'Order',
          entityId: orderId,
          details: { previousStatus: order.status, nextStatus },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async cancelOrder(orderId: string, reason: string, actorId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException('Cancellation reason is required');
    }

    await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status === OrderStatus.DRAFT) {
        throw new BadRequestException('Discard draft order directly instead of cancelling');
      }
      if (order.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Order is already cancelled');
      }
      if (order.status === OrderStatus.REFUNDED) {
        throw new BadRequestException('Order is already refunded');
      }
      if (toPaise(order.paidAmount) > toPaise(order.refundedAmount)) {
        throw new BadRequestException(
          'Paid order must be refunded before cancellation or processed via refund',
        );
      }

      await tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: reason.trim(),
          cancelledById: actorId,
        },
      });

      await tx.kitchenTicket.updateMany({
        where: { orderId },
        data: { status: KitchenStatus.CANCELLED },
      });

      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_CANCELLED',
          entityType: 'Order',
          entityId: orderId,
          details: { orderNumber: order.orderNumber, reason: reason.trim() },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async refundOrder(orderId: string, input: RefundOrderInput, actorId: string) {
    if (!input.reason || input.reason.trim().length < 3) {
      throw new BadRequestException('Refund reason is required');
    }

    await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order) throw new NotFoundException('Order not found');

      const paidPaise = toPaise(order.paidAmount);
      const alreadyRefundedPaise = toPaise(order.refundedAmount);
      const maxRefundablePaise = paidPaise - alreadyRefundedPaise;
      if (maxRefundablePaise <= 0) {
        throw new BadRequestException('No refundable captured payment remains on this order');
      }

      let refundPaise = 0;
      const itemRefundUpdates: Array<{ id: string; addQty: number; addPaise: number }> = [];

      if (input.isFullRefund) {
        refundPaise = maxRefundablePaise;
        for (const item of order.items) {
          const remQty = item.quantity - item.refundedQuantity;
          const remPaise = toPaise(item.lineTotal) - toPaise(item.refundedAmount);
          if (remQty > 0 || remPaise > 0) {
            itemRefundUpdates.push({ id: item.id, addQty: remQty, addPaise: remPaise });
          }
        }
      } else if (input.items && input.items.length > 0) {
        for (const ri of input.items) {
          const item = order.items.find((i) => i.id === ri.orderItemId);
          if (!item) throw new BadRequestException(`Order item ${ri.orderItemId} not found`);
          const remQty = item.quantity - item.refundedQuantity;
          if (ri.quantity <= 0 || ri.quantity > remQty) {
            throw new BadRequestException(`Invalid refund quantity for ${item.productName}`);
          }
          const lineNetPaise = toPaise(item.lineTotal);
          const itemRefundPaise = Math.round((lineNetPaise * ri.quantity) / item.quantity);
          refundPaise += itemRefundPaise;
          itemRefundUpdates.push({ id: item.id, addQty: ri.quantity, addPaise: itemRefundPaise });
        }
        if (input.amount !== undefined) {
          refundPaise = toPaise(input.amount);
        }
      } else if (input.amount !== undefined) {
        refundPaise = toPaise(input.amount);
      }

      if (refundPaise <= 0 || refundPaise > maxRefundablePaise) {
        throw new BadRequestException(
          `Refund amount must be between ₹0.01 and ₹${fromPaise(maxRefundablePaise)}`,
        );
      }

      for (const u of itemRefundUpdates) {
        const cur = order.items.find((i) => i.id === u.id)!;
        await tx.orderItem.update({
          where: { id: u.id },
          data: {
            refundedQuantity: cur.refundedQuantity + u.addQty,
            refundedAmount: paiseToDb(toPaise(cur.refundedAmount) + u.addPaise),
          },
        });
      }

      const nextRefundedTotalPaise = alreadyRefundedPaise + refundPaise;
      const isNowFull = nextRefundedTotalPaise >= paidPaise;
      const refundNumber = `LVC-REF-${formatIstDate(new Date()).replace(/-/g, '')}-${Date.now().toString().slice(-5)}`;

      await tx.refund.create({
        data: {
          refundNumber,
          orderId,
          processedById: actorId,
          amount: paiseToDb(refundPaise),
          method: input.method,
          reason: input.reason.trim(),
          isFullRefund: isNowFull,
          itemsJson: itemRefundUpdates.length > 0 ? itemRefundUpdates : undefined,
        },
      });

      await tx.order.update({
        where: { id: orderId },
        data: {
          refundedAmount: paiseToDb(nextRefundedTotalPaise),
          paymentStatus: isNowFull ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
          ...(isNowFull ? { status: OrderStatus.REFUNDED } : {}),
        },
      });

      await this.audit.log(
        {
          userId: actorId,
          action: 'ORDER_REFUNDED',
          entityType: 'Order',
          entityId: orderId,
          details: {
            refundNumber,
            refundAmount: fromPaise(refundPaise),
            method: input.method,
            reason: input.reason.trim(),
            isFullRefund: isNowFull,
          },
        },
        tx,
      );
    });

    return this.getOrderById(orderId);
  }

  async getOrderById(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('Order not found');
    return serializeOrder(order);
  }

  async listOrders(params: {
    search?: string;
    status?: OrderStatus;
    excludeDrafts?: boolean;
    paymentStatus?: PaymentStatus;
    paymentMethod?: PaymentMethod;
    orderType?: OrderType;
    cashierId?: string;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 25));

    const where: Prisma.OrderWhereInput = {};
    if (params.status) {
      where.status = params.status;
    } else if (params.excludeDrafts) {
      where.status = { not: OrderStatus.DRAFT };
    }
    if (params.paymentStatus) where.paymentStatus = params.paymentStatus;
    if (params.orderType) where.orderType = params.orderType;
    if (params.cashierId) where.cashierId = params.cashierId;
    if (params.paymentMethod) {
      where.payments = { some: { method: params.paymentMethod, status: PaymentRecordStatus.CAPTURED } };
    }
    if (params.startDate || params.endDate) {
      where.createdAt = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      };
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { invoice: { invoiceNumber: { contains: q, mode: 'insensitive' } } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
        { tableNumber: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { phone: { contains: q, mode: 'insensitive' } } },
        { items: { some: { productName: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [rows, total, draftCount] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: params.status === OrderStatus.DRAFT ? { updatedAt: 'desc' } : { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.count({ where: { status: OrderStatus.DRAFT } }),
    ]);

    return {
      items: rows.map(serializeOrder),
      total,
      draftCount,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}

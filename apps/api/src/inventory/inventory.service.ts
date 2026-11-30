import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentMethod, StockMovementType } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { formatIstDate } from '../common/date-range.util';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listInventory() {
    const ingredients = await this.prisma.ingredient.findMany({
      where: { isActive: true },
      include: { inventory: true },
      orderBy: { name: 'asc' },
    });

    return ingredients.map((ing) => {
      const currentStock = ing.inventory ? Number(ing.inventory.currentStock) : 0;
      const minStockLevel = ing.inventory ? Number(ing.inventory.minStockLevel) : 0;
      return {
        id: ing.id,
        sku: ing.sku,
        name: ing.name,
        unit: ing.unit,
        costPerUnit: Number(ing.costPerUnit),
        currentStock,
        minStockLevel,
        isLowStock: currentStock <= minStockLevel,
        lastRestockedAt: ing.inventory?.lastRestockedAt ?? null,
      };
    });
  }

  async createIngredient(
    data: { name: string; sku?: string; unit: string; costPerUnit?: number; minStockLevel?: number; initialStock?: number },
    actorId: string,
  ) {
    const name = data.name.trim();
    const sku =
      data.sku?.trim().toUpperCase() ||
      `ING-${name.replace(/[^A-Za-z0-9]+/g, '').toUpperCase().slice(0, 6)}-${Date.now().toString().slice(-3)}`;

    const existing = await this.prisma.ingredient.findFirst({
      where: { OR: [{ name: { equals: name, mode: 'insensitive' } }, { sku }] },
    });
    if (existing) {
      throw new BadRequestException(`Ingredient "${name}" or SKU "${sku}" already exists`);
    }

    const initialStock = data.initialStock ?? 0;
    const minStock = data.minStockLevel ?? 0;
    const costPerUnit = data.costPerUnit ?? 0;

    const created = await this.prisma.$transaction(async (tx) => {
      const ing = await tx.ingredient.create({
        data: {
          name,
          sku,
          unit: data.unit.trim(),
          costPerUnit: costPerUnit.toFixed(4),
          inventory: {
            create: {
              currentStock: initialStock.toFixed(3),
              minStockLevel: minStock.toFixed(3),
              ...(initialStock > 0 ? { lastRestockedAt: new Date() } : {}),
            },
          },
        },
        include: { inventory: true },
      });

      if (initialStock > 0) {
        await tx.stockMovement.create({
          data: {
            ingredientId: ing.id,
            type: StockMovementType.ADJUSTMENT,
            quantity: initialStock.toFixed(3),
            balanceAfter: initialStock.toFixed(3),
            unitCost: costPerUnit.toFixed(4),
            notes: 'Initial opening stock',
            createdById: actorId,
          },
        });
      }
      return ing;
    });

    await this.audit.log({
      userId: actorId,
      action: 'INGREDIENT_CREATED',
      entityType: 'Ingredient',
      entityId: created.id,
      details: { name, sku, unit: data.unit },
    });

    return created;
  }

  async adjustStock(
    ingredientId: string,
    data: {
      type: 'ADJUSTMENT' | 'WASTAGE';
      quantity: number;
      minStockLevel?: number;
      costPerUnit?: number;
      notes?: string;
    },
    actorId: string,
  ) {
    const ing = await this.prisma.ingredient.findUnique({
      where: { id: ingredientId },
      include: { inventory: true },
    });
    if (!ing || !ing.inventory) throw new NotFoundException('Ingredient not found');

    const delta = data.type === 'WASTAGE' ? -Math.abs(data.quantity) : data.quantity;
    const current = Number(ing.inventory.currentStock);
    const nextStock = current + delta;

    await this.prisma.$transaction(async (tx) => {
      if (data.costPerUnit !== undefined) {
        await tx.ingredient.update({
          where: { id: ingredientId },
          data: { costPerUnit: data.costPerUnit.toFixed(4) },
        });
      }

      await tx.inventory.update({
        where: { ingredientId },
        data: {
          currentStock: nextStock.toFixed(3),
          ...(data.minStockLevel !== undefined
            ? { minStockLevel: data.minStockLevel.toFixed(3) }
            : {}),
          ...(delta > 0 ? { lastRestockedAt: new Date() } : {}),
        },
      });

      if (delta !== 0) {
        await tx.stockMovement.create({
          data: {
            ingredientId,
            type: data.type === 'WASTAGE' ? StockMovementType.WASTAGE : StockMovementType.ADJUSTMENT,
            quantity: delta.toFixed(3),
            balanceAfter: nextStock.toFixed(3),
            unitCost: ing.costPerUnit,
            notes: data.notes?.trim() || (data.type === 'WASTAGE' ? 'Recorded wastage' : 'Manual adjustment'),
            createdById: actorId,
          },
        });
      }

      await this.audit.log(
        {
          userId: actorId,
          action: `INVENTORY_${data.type}`,
          entityType: 'Ingredient',
          entityId: ingredientId,
          details: { name: ing.name, delta, balanceAfter: nextStock, notes: data.notes },
        },
        tx,
      );
    });

    return this.listInventory();
  }

  async listMovements(ingredientId?: string) {
    const rows = await this.prisma.stockMovement.findMany({
      where: ingredientId ? { ingredientId } : {},
      include: {
        ingredient: { select: { id: true, name: true, unit: true, sku: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    return rows.map((m) => ({
      ...m,
      quantity: Number(m.quantity),
      balanceAfter: Number(m.balanceAfter),
      unitCost: m.unitCost !== null ? Number(m.unitCost) : null,
    }));
  }

  async listSuppliers() {
    return this.prisma.supplier.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(data: {
    name: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    gstin?: string;
  }) {
    const existing = await this.prisma.supplier.findFirst({
      where: { name: { equals: data.name.trim(), mode: 'insensitive' } },
    });
    if (existing) throw new BadRequestException('Supplier with this name already exists');

    return this.prisma.supplier.create({
      data: {
        name: data.name.trim(),
        contactPerson: data.contactPerson?.trim() || null,
        phone: data.phone?.trim() || null,
        email: data.email?.trim() || null,
        address: data.address?.trim() || null,
        gstin: data.gstin?.trim() || null,
      },
    });
  }

  async recordPurchase(
    data: {
      supplierId?: string | null;
      invoiceRef?: string;
      purchaseDate?: string;
      paymentMethod?: PaymentMethod;
      notes?: string;
      items: Array<{ ingredientId: string; quantity: number; unitCost: number }>;
    },
    actorId: string,
  ) {
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('Purchase must include at least one ingredient');
    }

    const purchase = await this.prisma.$transaction(async (tx) => {
      let totalAmount = 0;
      const preparedItems: Array<{
        ingredientId: string;
        quantity: number;
        unitCost: number;
        totalCost: number;
      }> = [];

      for (const item of data.items) {
        if (item.quantity <= 0 || item.unitCost < 0) {
          throw new BadRequestException('Invalid quantity or unit cost');
        }
        const totalCost = Number((item.quantity * item.unitCost).toFixed(2));
        totalAmount += totalCost;
        preparedItems.push({ ...item, totalCost });
      }

      const purchaseNumber = `LVC-PUR-${formatIstDate(new Date()).replace(/-/g, '')}-${Date.now().toString().slice(-5)}`;
      const created = await tx.purchase.create({
        data: {
          purchaseNumber,
          supplierId: data.supplierId || null,
          invoiceRef: data.invoiceRef?.trim() || null,
          purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : new Date(),
          totalAmount: totalAmount.toFixed(2),
          paymentMethod: data.paymentMethod ?? PaymentMethod.CASH,
          notes: data.notes?.trim() || null,
          createdById: actorId,
          items: {
            create: preparedItems.map((i) => ({
              ingredientId: i.ingredientId,
              quantity: i.quantity.toFixed(3),
              unitCost: i.unitCost.toFixed(4),
              totalCost: i.totalCost.toFixed(2),
            })),
          },
        },
        include: { items: { include: { ingredient: true } }, supplier: true },
      });

      for (const item of preparedItems) {
        const inv = await tx.inventory.findUnique({ where: { ingredientId: item.ingredientId } });
        if (!inv) throw new NotFoundException(`Inventory record missing for ingredient ${item.ingredientId}`);
        const nextStock = Number(inv.currentStock) + item.quantity;

        await tx.ingredient.update({
          where: { id: item.ingredientId },
          data: { costPerUnit: item.unitCost.toFixed(4) },
        });
        await tx.inventory.update({
          where: { ingredientId: item.ingredientId },
          data: {
            currentStock: nextStock.toFixed(3),
            lastRestockedAt: new Date(),
          },
        });
        await tx.stockMovement.create({
          data: {
            ingredientId: item.ingredientId,
            type: StockMovementType.PURCHASE,
            quantity: item.quantity.toFixed(3),
            balanceAfter: nextStock.toFixed(3),
            unitCost: item.unitCost.toFixed(4),
            referenceType: 'Purchase',
            referenceId: created.id,
            notes: `Purchase ${purchaseNumber}`,
            createdById: actorId,
          },
        });
      }

      await this.audit.log(
        {
          userId: actorId,
          action: 'PURCHASE_RECORDED',
          entityType: 'Purchase',
          entityId: created.id,
          details: { purchaseNumber, totalAmount },
        },
        tx,
      );

      return created;
    });

    return {
      ...purchase,
      totalAmount: Number(purchase.totalAmount),
      items: purchase.items.map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost),
        totalCost: Number(i.totalCost),
      })),
    };
  }

  async listPurchases() {
    const rows = await this.prisma.purchase.findMany({
      include: {
        supplier: true,
        items: { include: { ingredient: { select: { id: true, name: true, unit: true } } } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { purchaseDate: 'desc' },
      take: 100,
    });
    return rows.map((p) => ({
      ...p,
      totalAmount: Number(p.totalAmount),
      items: p.items.map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        unitCost: Number(i.unitCost),
        totalCost: Number(i.totalCost),
      })),
    }));
  }

  async listRecipes() {
    const recipes = await this.prisma.recipe.findMany({
      include: {
        product: { select: { id: true, name: true, category: { select: { name: true } } } },
        variant: { select: { id: true, name: true } },
        items: { include: { ingredient: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return recipes.map((r) => ({
      ...r,
      estimatedCost: Number(
        r.items
          .reduce((sum, i) => sum + Number(i.quantity) * Number(i.ingredient.costPerUnit), 0)
          .toFixed(2),
      ),
      items: r.items.map((i) => ({
        ...i,
        quantity: Number(i.quantity),
        ingredient: { ...i.ingredient, costPerUnit: Number(i.ingredient.costPerUnit) },
      })),
    }));
  }

  async upsertRecipe(
    data: {
      productId: string;
      variantId?: string | null;
      notes?: string;
      items: Array<{ ingredientId: string; quantity: number }>;
    },
    actorId: string,
  ) {
    if (!data.items || data.items.length === 0) {
      throw new BadRequestException('Recipe must have at least one owner-configured ingredient');
    }

    const existing = await this.prisma.recipe.findFirst({
      where: { productId: data.productId, variantId: data.variantId ?? null },
    });

    const saved = await this.prisma.$transaction(async (tx) => {
      let recipeId: string;
      if (existing) {
        await tx.recipeItem.deleteMany({ where: { recipeId: existing.id } });
        const updated = await tx.recipe.update({
          where: { id: existing.id },
          data: { notes: data.notes?.trim() || null, isActive: true },
        });
        recipeId = updated.id;
      } else {
        const created = await tx.recipe.create({
          data: {
            productId: data.productId,
            variantId: data.variantId ?? null,
            notes: data.notes?.trim() || null,
            isActive: true,
          },
        });
        recipeId = created.id;
      }

      for (const item of data.items) {
        if (item.quantity <= 0) {
          throw new BadRequestException('Ingredient quantity in recipe must be greater than 0');
        }
        await tx.recipeItem.create({
          data: {
            recipeId,
            ingredientId: item.ingredientId,
            quantity: item.quantity.toFixed(3),
          },
        });
      }

      // Compute recipe COGS and optionally update product/variant costPrice if unset
      const full = await tx.recipe.findUniqueOrThrow({
        where: { id: recipeId },
        include: { items: { include: { ingredient: true } } },
      });
      const recipeCost = full.items.reduce(
        (sum, i) => sum + Number(i.quantity) * Number(i.ingredient.costPerUnit),
        0,
      );
      if (recipeCost > 0) {
        if (data.variantId) {
          await tx.productVariant.update({
            where: { id: data.variantId },
            data: { costPrice: recipeCost.toFixed(2) },
          });
        } else {
          await tx.product.update({
            where: { id: data.productId },
            data: { costPrice: recipeCost.toFixed(2) },
          });
        }
      }

      await this.audit.log(
        {
          userId: actorId,
          action: 'RECIPE_SAVED',
          entityType: 'Recipe',
          entityId: recipeId,
          details: { productId: data.productId, variantId: data.variantId, itemCount: data.items.length },
        },
        tx,
      );

      return recipeId;
    });

    const recipes = await this.listRecipes();
    return recipes.find((r) => r.id === saved);
  }

  async deleteRecipe(id: string, actorId: string) {
    const existing = await this.prisma.recipe.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Recipe not found');
    await this.prisma.recipe.delete({ where: { id } });
    await this.audit.log({
      userId: actorId,
      action: 'RECIPE_DELETED',
      entityType: 'Recipe',
      entityId: id,
    });
    return { deleted: true };
  }
}

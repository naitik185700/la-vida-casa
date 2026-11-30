import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getFullMenu(options?: {
    includeUnavailable?: boolean;
    includeArchived?: boolean;
    search?: string;
    categoryId?: string;
  }) {
    const includeUnavailable = options?.includeUnavailable ?? false;
    const includeArchived = options?.includeArchived ?? false;

    const categories = await this.prisma.category.findMany({
      where: {
        ...(options?.categoryId ? { id: options.categoryId } : {}),
        ...(includeArchived ? {} : { isActive: true }),
      },
      orderBy: { sortOrder: 'asc' },
      include: {
        products: {
          where: {
            ...(includeArchived ? {} : { isArchived: false }),
            ...(includeUnavailable ? {} : { isAvailable: true }),
            ...(options?.search
              ? { name: { contains: options.search, mode: 'insensitive' } }
              : {}),
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            variants: {
              where: {
                ...(includeArchived ? {} : { isArchived: false }),
              },
              orderBy: { sortOrder: 'asc' },
            },
          },
        },
      },
    });

    return categories.map((cat) => ({
      ...cat,
      products: cat.products.map((prod) => ({
        ...prod,
        basePrice: Number(prod.basePrice),
        costPrice: prod.costPrice !== null ? Number(prod.costPrice) : null,
        variants: prod.variants.map((v) => ({
          ...v,
          price: Number(v.price),
          costPrice: v.costPrice !== null ? Number(v.costPrice) : null,
        })),
      })),
    }));
  }

  async listCategories() {
    return this.prisma.category.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: {
          select: { products: { where: { isArchived: false } } },
        },
      },
    });
  }

  async createCategory(
    data: { name: string; description?: string; sortOrder?: number },
    actorId: string,
  ) {
    const name = data.name.trim();
    const existing = await this.prisma.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (existing) {
      throw new BadRequestException(`Category "${name}" already exists`);
    }

    const maxSort = await this.prisma.category.aggregate({ _max: { sortOrder: true } });
    const count = await this.prisma.category.count();
    const cat = await this.prisma.category.create({
      data: {
        code: `CAT-${String(count + 1).padStart(2, '0')}-${Date.now().toString().slice(-4)}`,
        name,
        slug: `${slugify(name)}-${Date.now().toString().slice(-4)}`,
        description: data.description?.trim() || null,
        sortOrder: data.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1,
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_CATEGORY_CREATED',
      entityType: 'Category',
      entityId: cat.id,
      details: { name: cat.name },
    });

    return cat;
  }

  async updateCategory(
    id: string,
    data: { name?: string; description?: string | null; sortOrder?: number; isActive?: boolean },
    actorId: string,
  ) {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: id,
      details: data as Record<string, unknown>,
    });

    return updated;
  }

  async createProduct(
    data: {
      categoryId: string;
      name: string;
      description?: string;
      imageUrl?: string;
      basePrice: number;
      costPrice?: number | null;
      isAvailable?: boolean;
      variants?: Array<{ name: string; price: number; costPrice?: number | null; isDefault?: boolean }>;
    },
    actorId: string,
  ) {
    const category = await this.prisma.category.findUnique({ where: { id: data.categoryId } });
    if (!category) throw new NotFoundException('Category not found');

    const name = data.name.trim();
    const duplicate = await this.prisma.product.findFirst({
      where: {
        categoryId: data.categoryId,
        name: { equals: name, mode: 'insensitive' },
        isArchived: false,
      },
    });
    if (duplicate) {
      throw new BadRequestException(`Product "${name}" already exists in this category`);
    }

    const hasVariants = Boolean(data.variants && data.variants.length > 0);
    const maxSort = await this.prisma.product.aggregate({
      where: { categoryId: data.categoryId },
      _max: { sortOrder: true },
    });

    const created = await this.prisma.product.create({
      data: {
        categoryId: data.categoryId,
        name,
        slug: `${slugify(name)}-${Date.now().toString(36)}`,
        description: data.description?.trim() || null,
        imageUrl: data.imageUrl?.trim() || null,
        basePrice: data.basePrice.toFixed(2),
        costPrice:
          data.costPrice !== undefined && data.costPrice !== null
            ? data.costPrice.toFixed(2)
            : null,
        hasVariants,
        isAvailable: data.isAvailable ?? true,
        sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
        variants: hasVariants
          ? {
              create: data.variants!.map((v, idx) => ({
                name: v.name.trim(),
                price: v.price.toFixed(2),
                costPrice:
                  v.costPrice !== undefined && v.costPrice !== null
                    ? v.costPrice.toFixed(2)
                    : null,
                isDefault: v.isDefault ?? idx === 0,
                sortOrder: idx + 1,
              })),
            }
          : undefined,
      },
      include: { variants: true, category: true },
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_PRODUCT_CREATED',
      entityType: 'Product',
      entityId: created.id,
      details: { name: created.name, basePrice: Number(created.basePrice), category: category.name },
    });

    return {
      ...created,
      basePrice: Number(created.basePrice),
      costPrice: created.costPrice !== null ? Number(created.costPrice) : null,
      variants: created.variants.map((v) => ({
        ...v,
        price: Number(v.price),
        costPrice: v.costPrice !== null ? Number(v.costPrice) : null,
      })),
    };
  }

  async updateProduct(
    id: string,
    data: {
      categoryId?: string;
      name?: string;
      description?: string | null;
      imageUrl?: string | null;
      basePrice?: number;
      costPrice?: number | null;
      isAvailable?: boolean;
      isArchived?: boolean;
    },
    actorId: string,
  ) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');

    if (data.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: data.categoryId } });
      if (!cat) throw new NotFoundException('Target category not found');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
        ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl?.trim() || null } : {}),
        ...(data.basePrice !== undefined ? { basePrice: data.basePrice.toFixed(2) } : {}),
        ...(data.costPrice !== undefined
          ? { costPrice: data.costPrice !== null ? data.costPrice.toFixed(2) : null }
          : {}),
        ...(data.isAvailable !== undefined ? { isAvailable: data.isAvailable } : {}),
        ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),
      },
      include: { variants: { orderBy: { sortOrder: 'asc' } }, category: true },
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: id,
      details: {
        previousName: existing.name,
        previousBasePrice: Number(existing.basePrice),
        changes: data as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      ...updated,
      basePrice: Number(updated.basePrice),
      costPrice: updated.costPrice !== null ? Number(updated.costPrice) : null,
      variants: updated.variants.map((v) => ({
        ...v,
        price: Number(v.price),
        costPrice: v.costPrice !== null ? Number(v.costPrice) : null,
      })),
    };
  }

  async deleteOrArchiveProduct(id: string, actorId: string) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true } } },
    });
    if (!existing) throw new NotFoundException('Product not found');

    if (existing._count.orderItems > 0) {
      const archived = await this.prisma.product.update({
        where: { id },
        data: { isArchived: true, isAvailable: false },
      });
      await this.audit.log({
        userId: actorId,
        action: 'MENU_PRODUCT_ARCHIVED',
        entityType: 'Product',
        entityId: id,
        details: {
          name: existing.name,
          reason: 'Preserved due to historical order items',
          orderItemCount: existing._count.orderItems,
        },
      });
      return {
        archived: true,
        deleted: false,
        product: archived,
        message: 'Product has sales history and was safely archived instead of deleted.',
      };
    }

    await this.prisma.product.delete({ where: { id } });
    await this.audit.log({
      userId: actorId,
      action: 'MENU_PRODUCT_DELETED',
      entityType: 'Product',
      entityId: id,
      details: { name: existing.name },
    });
    return { archived: false, deleted: true, message: 'Product deleted.' };
  }

  async addVariant(
    productId: string,
    data: { name: string; price: number; costPrice?: number | null; isDefault?: boolean },
    actorId: string,
  ) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const maxSort = await this.prisma.productVariant.aggregate({
      where: { productId },
      _max: { sortOrder: true },
    });

    const variant = await this.prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.productVariant.updateMany({
          where: { productId },
          data: { isDefault: false },
        });
      }
      await tx.product.update({ where: { id: productId }, data: { hasVariants: true } });
      return tx.productVariant.create({
        data: {
          productId,
          name: data.name.trim(),
          price: data.price.toFixed(2),
          costPrice:
            data.costPrice !== undefined && data.costPrice !== null
              ? data.costPrice.toFixed(2)
              : null,
          isDefault: data.isDefault ?? false,
          sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
        },
      });
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_VARIANT_CREATED',
      entityType: 'ProductVariant',
      entityId: variant.id,
      details: { productId, name: variant.name, price: Number(variant.price) },
    });

    return {
      ...variant,
      price: Number(variant.price),
      costPrice: variant.costPrice !== null ? Number(variant.costPrice) : null,
    };
  }

  async updateVariant(
    variantId: string,
    data: {
      name?: string;
      price?: number;
      costPrice?: number | null;
      isDefault?: boolean;
      isAvailable?: boolean;
      isArchived?: boolean;
    },
    actorId: string,
  ) {
    const existing = await this.prisma.productVariant.findUnique({ where: { id: variantId } });
    if (!existing) throw new NotFoundException('Product variant not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.productVariant.updateMany({
          where: { productId: existing.productId },
          data: { isDefault: false },
        });
      }
      const next = await tx.productVariant.update({
        where: { id: variantId },
        data: {
          ...(data.name !== undefined ? { name: data.name.trim() } : {}),
          ...(data.price !== undefined ? { price: data.price.toFixed(2) } : {}),
          ...(data.costPrice !== undefined
            ? { costPrice: data.costPrice !== null ? data.costPrice.toFixed(2) : null }
            : {}),
          ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
          ...(data.isAvailable !== undefined ? { isAvailable: data.isAvailable } : {}),
          ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),
        },
      });

      if (next.isDefault) {
        await tx.product.update({
          where: { id: existing.productId },
          data: { basePrice: next.price },
        });
      }
      return next;
    });

    await this.audit.log({
      userId: actorId,
      action: 'MENU_VARIANT_UPDATED',
      entityType: 'ProductVariant',
      entityId: variantId,
      details: {
        previousName: existing.name,
        previousPrice: Number(existing.price),
        changes: data as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      ...updated,
      price: Number(updated.price),
      costPrice: updated.costPrice !== null ? Number(updated.costPrice) : null,
    };
  }

  async deleteOrArchiveVariant(variantId: string, actorId: string) {
    const existing = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { _count: { select: { orderItems: true } } },
    });
    if (!existing) throw new NotFoundException('Product variant not found');

    if (existing._count.orderItems > 0) {
      const archived = await this.prisma.productVariant.update({
        where: { id: variantId },
        data: { isArchived: true, isAvailable: false },
      });
      await this.audit.log({
        userId: actorId,
        action: 'MENU_VARIANT_ARCHIVED',
        entityType: 'ProductVariant',
        entityId: variantId,
        details: { name: existing.name, orderItemCount: existing._count.orderItems },
      });
      return { archived: true, deleted: false, variant: archived };
    }

    await this.prisma.productVariant.delete({ where: { id: variantId } });
    const remaining = await this.prisma.productVariant.count({
      where: { productId: existing.productId, isArchived: false },
    });
    if (remaining === 0) {
      await this.prisma.product.update({
        where: { id: existing.productId },
        data: { hasVariants: false },
      });
    }
    await this.audit.log({
      userId: actorId,
      action: 'MENU_VARIANT_DELETED',
      entityType: 'ProductVariant',
      entityId: variantId,
      details: { name: existing.name },
    });
    return { archived: false, deleted: true };
  }
}

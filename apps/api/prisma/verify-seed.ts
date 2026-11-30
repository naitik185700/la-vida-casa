import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function verify() {
  const [categories, products, variants, users, roles, permissions, ingredients, settings] =
    await Promise.all([
      prisma.category.count(),
      prisma.product.count(),
      prisma.productVariant.count(),
      prisma.user.count(),
      prisma.role.count(),
      prisma.permission.count(),
      prisma.ingredient.count(),
      prisma.businessSettings.findUnique({ where: { id: 'default' } }),
    ]);

  console.log({
    categories,
    products,
    variants,
    users,
    roles,
    permissions,
    ingredients,
    gstMode: settings?.taxMode,
    gstRate: settings?.gstRate.toString(),
  });

  if (categories !== 12 || products !== 59 || variants !== 38) {
    throw new Error(
      `Unexpected seed counts: categories=${categories} (expected 12), products=${products} (expected 59), variants=${variants} (expected 38)`,
    );
  }
}

verify()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

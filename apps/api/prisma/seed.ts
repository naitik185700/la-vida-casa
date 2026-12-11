import { PrismaClient, RoleName, TaxMode } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import * as path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const prisma = new PrismaClient();

interface SeedVariant {
  code: string;
  name: string;
  price: number;
  isDefault: boolean;
}

interface SeedProduct {
  code: string;
  name: string;
  basePrice: number;
  description?: string;
  variants?: SeedVariant[];
}

interface SeedCategory {
  code: string;
  name: string;
  description?: string;
  products: SeedProduct[];
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const MENU_DATA: SeedCategory[] = [
  {
    code: 'CAT-01',
    name: 'MATCHA SOCIETY',
    products: [
      { code: 'LVC-01-01', name: 'Iced Matcha', basePrice: 169 },
      { code: 'LVC-01-02', name: 'Strawberry Matcha', basePrice: 179 },
      { code: 'LVC-01-03', name: 'Vanilla Matcha', basePrice: 169 },
    ],
  },
  {
    code: 'CAT-02',
    name: 'COOLERS',
    products: [
      { code: 'LVC-02-01', name: 'Virgin Mojito', basePrice: 59 },
      { code: 'LVC-02-02', name: 'Watermelon Mojito', basePrice: 59 },
      { code: 'LVC-02-03', name: 'Blue Lagoon', basePrice: 59 },
      { code: 'LVC-02-04', name: 'Green Apple Mojito', basePrice: 59 },
    ],
  },
  {
    code: 'CAT-03',
    name: 'HOT CHOCOLATE',
    products: [
      { code: 'LVC-03-01', name: 'OG Hot Chocolate', basePrice: 129 },
      { code: 'LVC-03-02', name: 'Hazelnut Hot Chocolate', basePrice: 149 },
      { code: 'LVC-03-03', name: 'Caramel Hot Chocolate', basePrice: 149 },
    ],
  },
  {
    code: 'CAT-04',
    name: 'THE BUN CLUB – BURGERS',
    description: 'Burgers served with fries and dip.',
    products: [
      { code: 'LVC-04-01', name: 'Classic Aloo', basePrice: 89 },
      { code: 'LVC-04-02', name: 'Veg. Sledge', basePrice: 89 },
      { code: 'LVC-04-03', name: 'Nacho Bandit', basePrice: 109 },
      { code: 'LVC-04-04', name: 'Seoul Searching', basePrice: 109 },
      { code: 'LVC-04-05', name: 'Mexican Standoff', basePrice: 109 },
    ],
  },
  {
    code: 'CAT-05',
    name: 'FRIES',
    products: [
      { code: 'LVC-05-01', name: 'Classic Fries', basePrice: 89 },
      { code: 'LVC-05-02', name: 'Peri Peri Fries', basePrice: 99 },
      { code: 'LVC-05-03', name: 'Too Much Cheese', basePrice: 119 },
      { code: 'LVC-05-04', name: 'K. Drama', basePrice: 119 },
      { code: 'LVC-05-05', name: 'Makhni Madness', basePrice: 119 },
    ],
  },
  {
    code: 'CAT-06',
    name: 'THE LAYER THEORY – SANDWICHES',
    products: [
      { code: 'LVC-06-01', name: 'The Chipotle Crunch', basePrice: 149 },
      { code: 'LVC-06-02', name: 'Tandoori Overload', basePrice: 149 },
      { code: 'LVC-06-03', name: 'Mexican Meltdown', basePrice: 149 },
      { code: 'LVC-06-04', name: 'Seoul Society', basePrice: 149 },
      { code: 'LVC-06-05', name: 'Makhani Magic', basePrice: 179 },
      { code: 'LVC-06-06', name: 'Macho Nacho', basePrice: 179 },
    ],
  },
  {
    code: 'CAT-07',
    name: 'COLD BREWS',
    products: [
      'Vanilla Cream Cold Brew',
      'Salted Caramel Cold Brew',
      'Mocha Cloud Cold Brew',
      'Hazelnut Cloud Cold Brew',
      'Tiramishu Cloud Cold Brew',
      'Orange Citrus Cold Brew',
      'Strawberry Cloud Cold Brew',
    ].map((name, idx) => ({
      code: `LVC-07-${String(idx + 1).padStart(2, '0')}`,
      name,
      basePrice: 119,
      variants: [
        { code: `LVC-07-${String(idx + 1).padStart(2, '0')}-OPT1`, name: 'Option 1', price: 119, isDefault: true },
        { code: `LVC-07-${String(idx + 1).padStart(2, '0')}-OPT2`, name: 'Option 2', price: 159, isDefault: false },
      ],
    })),
  },
  {
    code: 'CAT-08',
    name: 'COLD COFFEES',
    products: [
      'Spanish Cold Coffee',
      'Vanilla Cold Coffee',
      'Chocolate Cold Coffee',
      'Hazelnut Cold Coffee',
      'Caramel Cold Coffee',
      'Tiramishu Cold Coffee',
    ].map((name, idx) => ({
      code: `LVC-08-${String(idx + 1).padStart(2, '0')}`,
      name,
      basePrice: 119,
      variants: [
        { code: `LVC-08-${String(idx + 1).padStart(2, '0')}-OPT1`, name: 'Option 1', price: 119, isDefault: true },
        { code: `LVC-08-${String(idx + 1).padStart(2, '0')}-OPT2`, name: 'Option 2', price: 159, isDefault: false },
      ],
    })),
  },
  {
    code: 'CAT-09',
    name: 'TREE WAFFLES',
    products: [
      { code: 'LVC-09-01', name: 'Classic Chocolate Waffle', basePrice: 119 },
      { code: 'LVC-09-02', name: 'Biscoff Spread', basePrice: 119 },
      { code: 'LVC-09-03', name: 'Nutella Spread', basePrice: 119 },
    ],
  },
  {
    code: 'CAT-10',
    name: 'NACHOS',
    products: [
      { code: 'LVC-10-01', name: 'OG Nachos', basePrice: 89 },
      { code: 'LVC-10-02', name: 'Tandori Factory', basePrice: 99 },
      { code: 'LVC-10-03', name: 'Cheese Overflow', basePrice: 99 },
      { code: 'LVC-10-04', name: 'Mexican Bomb', basePrice: 99 },
    ],
  },
  {
    code: 'CAT-11',
    name: 'THE HOT STUFF – HOT COFFEES',
    products: [
      { code: 'LVC-11-01', name: 'Espresso Single Shot', basePrice: 59 },
      { code: 'LVC-11-02', name: 'Espresso Double Shot', basePrice: 89 },
      { code: 'LVC-11-03', name: 'Cappuccino', basePrice: 109 },
      { code: 'LVC-11-04', name: 'Hazelnut Latte', basePrice: 109 },
      { code: 'LVC-11-05', name: 'Tiramisu Latte', basePrice: 109 },
      { code: 'LVC-11-06', name: 'Cafe Mocha', basePrice: 109 },
      { code: 'LVC-11-07', name: 'Spanish Latte', basePrice: 109 },
    ],
  },
  {
    code: 'CAT-12',
    name: 'ICED COFFEES',
    products: [
      'Iced Spanish Latte',
      'Iced Mocha',
      'Salted Caramel Latte',
      'Irish Cream Latte',
      'Tiramisu Iced Latte',
      'Hazelnut Iced Latte',
    ].map((name, idx) => ({
      code: `LVC-12-${String(idx + 1).padStart(2, '0')}`,
      name,
      basePrice: 119,
      variants: [
        { code: `LVC-12-${String(idx + 1).padStart(2, '0')}-OPT1`, name: 'Option 1', price: 119, isDefault: true },
        { code: `LVC-12-${String(idx + 1).padStart(2, '0')}-OPT2`, name: 'Option 2', price: 159, isDefault: false },
      ],
    })),
  },
];

const PERMISSIONS: Array<{ code: string; module: string; description: string; roles: RoleName[] }> = [
  { code: 'dashboard.view', module: 'Dashboard', description: 'View main owner dashboard & KPIs', roles: [RoleName.OWNER] },
  { code: 'pos.use', module: 'POS', description: 'Create orders, manage cart, apply authorized discounts', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'orders.view', module: 'Orders', description: 'View orders and reprint receipts', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'orders.manage_active', module: 'Orders', description: 'Update active order statuses', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'orders.cancel', module: 'Orders', description: 'Cancel orders', roles: [RoleName.OWNER] },
  { code: 'orders.refund', module: 'Orders', description: 'Process full or partial refunds', roles: [RoleName.OWNER] },
  { code: 'payments.record', module: 'Payments', description: 'Record order payments', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'kitchen.manage', module: 'Kitchen', description: 'View and update kitchen tickets', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'menu.view', module: 'Menu', description: 'View cafe menu', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'menu.manage', module: 'Menu', description: 'Create, edit, archive products and variants', roles: [RoleName.OWNER] },
  { code: 'analytics.view', module: 'Analytics', description: 'View item-wise, daily, monthly sales analytics', roles: [RoleName.OWNER] },
  { code: 'reports.profit', module: 'Reports', description: 'View profit and margin reports', roles: [RoleName.OWNER] },
  { code: 'inventory.manage', module: 'Inventory', description: 'Manage ingredients, stock, purchases, recipes', roles: [RoleName.OWNER] },
  { code: 'expenses.manage', module: 'Expenses', description: 'Record and manage cafe expenses', roles: [RoleName.OWNER] },
  { code: 'customers.manage', module: 'Customers', description: 'View and manage customer directory', roles: [RoleName.OWNER, RoleName.CASHIER] },
  { code: 'staff.manage', module: 'Staff', description: 'Manage staff accounts and passwords', roles: [RoleName.OWNER] },
  { code: 'exports.run', module: 'Export', description: 'Export Excel, CSV, PDF reports', roles: [RoleName.OWNER] },
  { code: 'settings.manage', module: 'Settings', description: 'Configure cafe GST, invoice prefix, business info', roles: [RoleName.OWNER] },
  { code: 'audit.view', module: 'Audit', description: 'View immutable audit logs', roles: [RoleName.OWNER] },
];

const DEFAULT_INGREDIENTS: Array<{ sku: string; name: string; unit: string; minStock: number }> = [
  { sku: 'ING-COFFEE', name: 'Coffee Beans', unit: 'g', minStock: 1000 },
  { sku: 'ING-MILK', name: 'Milk', unit: 'ml', minStock: 5000 },
  { sku: 'ING-SUGAR', name: 'Sugar', unit: 'g', minStock: 2000 },
  { sku: 'ING-MATCHA', name: 'Matcha Powder', unit: 'g', minStock: 500 },
  { sku: 'ING-CHOC', name: 'Chocolate', unit: 'g', minStock: 1000 },
  { sku: 'ING-ICE', name: 'Ice', unit: 'g', minStock: 5000 },
  { sku: 'ING-BREAD', name: 'Bread', unit: 'pcs', minStock: 20 },
  { sku: 'ING-BUNS', name: 'Burger Buns', unit: 'pcs', minStock: 20 },
  { sku: 'ING-POTATO', name: 'Potatoes', unit: 'g', minStock: 3000 },
  { sku: 'ING-CHEESE', name: 'Cheese', unit: 'g', minStock: 1000 },
  { sku: 'ING-VEG', name: 'Vegetables', unit: 'g', minStock: 2000 },
  { sku: 'ING-WAFFLE', name: 'Waffle Ingredients', unit: 'g', minStock: 1500 },
  { sku: 'ING-PACK', name: 'Packaging Materials', unit: 'pcs', minStock: 50 },
  { sku: 'ING-CUPS', name: 'Disposable Cups', unit: 'pcs', minStock: 100 },
];

async function main() {
  // 1. Seed Roles & Permissions idempotently
  const ownerRole = await prisma.role.upsert({
    where: { name: RoleName.OWNER },
    update: { displayName: 'Owner / Admin', description: 'Full cafe operations, analytics, finance & settings access' },
    create: {
      name: RoleName.OWNER,
      displayName: 'Owner / Admin',
      description: 'Full cafe operations, analytics, finance & settings access',
    },
  });

  const cashierRole = await prisma.role.upsert({
    where: { name: RoleName.CASHIER },
    update: { displayName: 'Cashier / Staff', description: 'POS billing, active orders, kitchen & receipt printing' },
    create: {
      name: RoleName.CASHIER,
      displayName: 'Cashier / Staff',
      description: 'POS billing, active orders, kitchen & receipt printing',
    },
  });

  for (const perm of PERMISSIONS) {
    const p = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: { code: perm.code, module: perm.module, description: perm.description },
    });

    for (const r of perm.roles) {
      const roleId = r === RoleName.OWNER ? ownerRole.id : cashierRole.id;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId: p.id } },
        update: {},
        create: { roleId, permissionId: p.id },
      });
    }
  }

  // 2. Seed initial Owner and Cashier users idempotently (only create if absent so password edits persist)
  const ownerEmail = process.env.SEED_OWNER_EMAIL || 'owner@lavidacasa.in';
  const ownerPass = process.env.SEED_OWNER_PASSWORD || 'LaVidaOwner@2026';
  const cashierEmail = process.env.SEED_CASHIER_EMAIL || 'cashier@lavidacasa.in';
  const cashierPass = process.env.SEED_CASHIER_PASSWORD || 'LaVidaCashier@2026';

  const existingOwner = await prisma.user.findUnique({ where: { email: ownerEmail } });
  if (!existingOwner) {
    await prisma.user.create({
      data: {
        name: 'La Vida Casa Owner',
        email: ownerEmail,
        phone: '+91 98765 43210',
        passwordHash: await bcrypt.hash(ownerPass, 12),
        roleId: ownerRole.id,
        isActive: true,
      },
    });
  }

  const existingCashier = await prisma.user.findUnique({ where: { email: cashierEmail } });
  if (!existingCashier) {
    await prisma.user.create({
      data: {
        name: 'Front Counter Cashier',
        email: cashierEmail,
        phone: '+91 98765 43211',
        passwordHash: await bcrypt.hash(cashierPass, 12),
        roleId: cashierRole.id,
        isActive: true,
      },
    });
  }

  // 3. Seed singleton BusinessSettings (GST inclusive by default)
  const officialAddress = '167, Pocket C, Sector 14, Hisar 125001';
  const existingSettings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
  if (!existingSettings) {
    await prisma.businessSettings.create({
      data: {
        id: 'default',
        cafeName: 'LA VIDA CASA',
        tagline: 'ESTD. 2026',
        address: officialAddress,
        phone: '+91 98765 43210',
        email: 'hello@lavidacasa.in',
        currencyCode: 'INR',
        currencySymbol: '₹',
        gstEnabled: true,
        gstRate: '5.00',
        taxMode: TaxMode.INCLUSIVE,
        receiptFooter: 'Thank you for visiting La Vida Casa. Sip, relax & stay cozy!',
        invoicePrefix: 'LVC',
        nextInvoiceSeq: 1,
        nextOrderSeq: 1,
      },
    });
  } else if (
    !existingSettings.address?.trim() ||
    existingSettings.address === 'La Vida Casa Cafe, Cozy Corner Street, India'
  ) {
    await prisma.businessSettings.update({
      where: { id: 'default' },
      data: { address: officialAddress },
    });
  }

  // 4. Seed exact 12-category La Vida Casa menu idempotently without duplicating on re-run
  let totalProducts = 0;
  let totalVariants = 0;

  for (let cIdx = 0; cIdx < MENU_DATA.length; cIdx++) {
    const cat = MENU_DATA[cIdx];
    const catSlug = slugify(cat.name);

    const existingCategory = await prisma.category.findUnique({ where: { code: cat.code } });
    const category = existingCategory
      ? existingCategory
      : await prisma.category.create({
          data: {
            code: cat.code,
            name: cat.name,
            slug: catSlug,
            description: cat.description ?? null,
            sortOrder: cIdx + 1,
            isActive: true,
          },
        });

    for (let pIdx = 0; pIdx < cat.products.length; pIdx++) {
      const prod = cat.products[pIdx];
      totalProducts++;

      const existingProduct = await prisma.product.findUnique({ where: { code: prod.code } });
      const product = existingProduct
        ? existingProduct
        : await prisma.product.create({
            data: {
              code: prod.code,
              categoryId: category.id,
              name: prod.name,
              slug: `${slugify(prod.name)}-${prod.code.toLowerCase()}`,
              description: cat.description ?? null,
              basePrice: prod.basePrice.toFixed(2),
              hasVariants: Boolean(prod.variants && prod.variants.length > 0),
              isAvailable: true,
              isArchived: false,
              sortOrder: pIdx + 1,
            },
          });

      if (prod.variants && prod.variants.length > 0) {
        for (let vIdx = 0; vIdx < prod.variants.length; vIdx++) {
          const variant = prod.variants[vIdx];
          totalVariants++;
          const existingVariant = await prisma.productVariant.findUnique({
            where: { code: variant.code },
          });
          if (!existingVariant) {
            await prisma.productVariant.create({
              data: {
                code: variant.code,
                productId: product.id,
                name: variant.name,
                price: variant.price.toFixed(2),
                isDefault: variant.isDefault,
                isAvailable: true,
                isArchived: false,
                sortOrder: vIdx + 1,
              },
            });
          }
        }
      }
    }
  }

  // 5. Seed standard cafe ingredients (stock starts at 0 until owner records purchases/stock)
  for (const ing of DEFAULT_INGREDIENTS) {
    const ingredient = await prisma.ingredient.upsert({
      where: { sku: ing.sku },
      update: {},
      create: {
        sku: ing.sku,
        name: ing.name,
        unit: ing.unit,
        costPerUnit: '0.0000',
        isActive: true,
      },
    });
    await prisma.inventory.upsert({
      where: { ingredientId: ingredient.id },
      update: {},
      create: {
        ingredientId: ingredient.id,
        currentStock: '0.000',
        minStockLevel: ing.minStock.toFixed(3),
      },
    });
  }

  console.log(
    `Seed completed: ${MENU_DATA.length} categories, ${totalProducts} products, ${totalVariants} variants, ${DEFAULT_INGREDIENTS.length} base ingredients.`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

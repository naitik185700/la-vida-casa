import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function resetTestData() {
  // Remove any test/browser verification orders while preserving seeded menu, users & settings
  await prisma.kitchenTicket.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.refund.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.auditLog.deleteMany({
    where: { entityType: { in: ['Order', 'Invoice'] } },
  });
  await prisma.businessSettings.update({
    where: { id: 'default' },
    data: { nextInvoiceSeq: 1, nextOrderSeq: 1, gstEnabled: true, gstRate: '5.00', taxMode: 'INCLUSIVE' },
  });
  console.log('Cleared test orders and reset invoice/order sequences for clean cafe launch.');
}

resetTestData()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

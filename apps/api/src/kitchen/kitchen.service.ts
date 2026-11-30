import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { KitchenStatus, OrderStatus } from '@prisma/client';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
  ) {}

  async listTickets(includeCompleted = false) {
    const tickets = await this.prisma.kitchenTicket.findMany({
      where: includeCompleted
        ? { status: { not: KitchenStatus.CANCELLED } }
        : { status: { in: [KitchenStatus.NEW, KitchenStatus.ACCEPTED, KitchenStatus.PREPARING, KitchenStatus.READY] } },
      include: {
        order: {
          include: {
            items: { orderBy: { createdAt: 'asc' } },
            cashier: { select: { id: true, name: true } },
            customer: { select: { id: true, name: true, phone: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return tickets.map((t) => ({
      ...t,
      order: {
        ...t.order,
        totalAmount: Number(t.order.totalAmount),
        items: t.order.items.map((i) => ({
          ...i,
          unitPrice: Number(i.unitPrice),
          lineTotal: Number(i.lineTotal),
        })),
      },
    }));
  }

  async updateTicketStatus(ticketId: string, status: KitchenStatus, actorId: string) {
    const ticket = await this.prisma.kitchenTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Kitchen ticket not found');
    if (ticket.status === KitchenStatus.CANCELLED) {
      throw new BadRequestException('Cannot update a cancelled kitchen ticket');
    }

    const orderStatusMap: Partial<Record<KitchenStatus, OrderStatus>> = {
      [KitchenStatus.NEW]: OrderStatus.NEW,
      [KitchenStatus.ACCEPTED]: OrderStatus.CONFIRMED,
      [KitchenStatus.PREPARING]: OrderStatus.PREPARING,
      [KitchenStatus.READY]: OrderStatus.READY,
      [KitchenStatus.COMPLETED]: OrderStatus.COMPLETED,
    };

    const nextOrderStatus = orderStatusMap[status];
    if (!nextOrderStatus) {
      throw new BadRequestException('Invalid kitchen status transition');
    }

    await this.ordersService.updateStatus(ticket.orderId, nextOrderStatus, actorId);
    return this.prisma.kitchenTicket.findUnique({
      where: { id: ticketId },
      include: {
        order: {
          include: { items: true },
        },
      },
    });
  }
}

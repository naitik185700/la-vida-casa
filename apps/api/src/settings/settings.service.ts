import { Injectable } from '@nestjs/common';
import { TaxMode } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

export interface UpdateSettingsInput {
  cafeName?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  gstin?: string | null;
  gstEnabled?: boolean;
  gstRate?: number;
  taxMode?: TaxMode;
  receiptFooter?: string;
  invoicePrefix?: string;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getSettings() {
    const settings = await this.prisma.businessSettings.upsert({
      where: { id: 'default' },
      update: {},
      create: {
        id: 'default',
        cafeName: 'LA VIDA CASA',
        tagline: 'ESTD. 2026',
        address: 'La Vida Casa Cafe, Cozy Corner Street, India',
        phone: '+91 98765 43210',
        email: 'hello@lavidacasa.in',
        currencyCode: 'INR',
        currencySymbol: '₹',
        gstEnabled: true,
        gstRate: '5.00',
        taxMode: TaxMode.INCLUSIVE,
        receiptFooter: 'Thank you for visiting La Vida Casa. Sip, relax & stay cozy!',
        invoicePrefix: 'LVC',
      },
    });
    return {
      ...settings,
      gstRate: Number(settings.gstRate),
    };
  }

  async updateSettings(input: UpdateSettingsInput, actorId: string) {
    const updated = await this.prisma.businessSettings.update({
      where: { id: 'default' },
      data: {
        ...(input.cafeName !== undefined ? { cafeName: input.cafeName.trim() } : {}),
        ...(input.tagline !== undefined ? { tagline: input.tagline.trim() } : {}),
        ...(input.address !== undefined ? { address: input.address.trim() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
        ...(input.email !== undefined ? { email: input.email.trim() } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin?.trim() || null } : {}),
        ...(input.gstEnabled !== undefined ? { gstEnabled: input.gstEnabled } : {}),
        ...(input.gstRate !== undefined ? { gstRate: input.gstRate.toFixed(2) } : {}),
        ...(input.taxMode !== undefined ? { taxMode: input.taxMode } : {}),
        ...(input.receiptFooter !== undefined ? { receiptFooter: input.receiptFooter.trim() } : {}),
        ...(input.invoicePrefix !== undefined
          ? { invoicePrefix: input.invoicePrefix.trim().toUpperCase() }
          : {}),
      },
    });

    await this.audit.log({
      userId: actorId,
      action: 'SETTINGS_UPDATED',
      entityType: 'BusinessSettings',
      entityId: 'default',
      details: input as unknown as Record<string, unknown>,
    });

    return {
      ...updated,
      gstRate: Number(updated.gstRate),
    };
  }
}

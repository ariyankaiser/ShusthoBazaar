import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { parseInput } from '../common/validation.js';
import { AuthenticatedRequest, Roles } from '../security/auth.guards.js';
import {
  acceptBroadcastQuote,
  cancelUrgentBroadcast,
  createUrgentBroadcast,
  getBroadcastPrescriptionFile,
  listCustomerBroadcasts,
  listSellerBroadcastInbox,
  parseBroadcastId,
  parseQuoteId,
  submitBroadcastQuote,
} from '../services/broadcasts.js';
import { parseSellerId } from '../utils/ids.js';

const createBroadcastSchema = z
  .object({
    medicineNotes: z.string().trim().min(3, 'Describe the urgent medicines or notes.').max(1000),
    prescriptionId: z.string().trim().optional(),
    addressId: z.string().trim().optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(0.5).max(50).optional().default(5),
    urgencyLevel: z.enum(['urgent', 'emergency']).optional().default('urgent'),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: 'Provide both lat and lng coordinates together.',
  });

const inboxQuerySchema = z.object({
  sellerId: z.string().regex(/^s\d+$/i).optional(),
  status: z.enum(['open', 'accepted', 'cancelled']).optional(),
});

const quoteSchema = z.object({
  sellerId: z.string().regex(/^s\d+$/i).optional(),
  availability: z.enum(['in_stock', 'unavailable']).default('in_stock'),
  quotedTotal: z.coerce.number().min(0).max(1000000).optional(),
  deliveryEtaMins: z.coerce.number().int().min(5).max(360).optional().default(45),
  notes: z.string().trim().max(500).optional(),
});

@Roles('customer', 'seller', 'admin')
@Controller('broadcasts')
export class BroadcastsController {
  @Post()
  @Roles('customer')
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(createBroadcastSchema, body);
    return { broadcast: createUrgentBroadcast(request.auth!.id, input) };
  }

  @Get('mine')
  @Roles('customer')
  mine(@Req() request: AuthenticatedRequest) {
    return { broadcasts: listCustomerBroadcasts(request.auth!.id) };
  }

  @Post(':id/quotes/:quoteId/accept')
  @Roles('customer')
  accept(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('quoteId') quoteId: string,
  ) {
    return {
      broadcast: acceptBroadcastQuote(parseBroadcastId(id), parseQuoteId(quoteId), request.auth!.id),
    };
  }

  @Patch(':id/cancel')
  @Roles('customer')
  cancel(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return { broadcast: cancelUrgentBroadcast(parseBroadcastId(id), request.auth!.id) };
  }

  @Get('seller/inbox')
  @Roles('seller', 'admin')
  inbox(@Req() request: AuthenticatedRequest, @Query() query: unknown) {
    const input = parseInput(inboxQuerySchema, query);
    const sellerId = input.sellerId ? parseSellerId(input.sellerId) : null;
    return { broadcasts: listSellerBroadcastInbox(request.auth!, sellerId, input.status) };
  }

  @Post(':id/quote')
  @Roles('seller', 'admin')
  quote(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown) {
    const input = parseInput(quoteSchema, body);
    return {
      quote: submitBroadcastQuote(parseBroadcastId(id), request.auth!, {
        sellerId: input.sellerId ? parseSellerId(input.sellerId) : null,
        availability: input.availability,
        quotedTotal: input.quotedTotal,
        deliveryEtaMins: input.deliveryEtaMins,
        notes: input.notes,
      }),
    };
  }

  @Get(':id/prescription-file')
  prescriptionFile(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Res() response: Response,
  ) {
    const file = getBroadcastPrescriptionFile(parseBroadcastId(id), request.auth!);
    response.setHeader('Content-Type', file.fileType);
    response.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.sendFile(file.filePath);
  }
}

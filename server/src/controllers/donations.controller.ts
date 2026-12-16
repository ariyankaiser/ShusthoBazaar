import { Body, Controller, Get, Param, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { parseInput } from '../common/validation.js';
import { AuthenticatedRequest, Public, Roles } from '../security/auth.guards.js';
import {
  addCampaignProofUpdate,
  getCampaignDonationDetail,
  getCampaignProofFile,
  listMyDonations,
  makeCampaignDonation,
  parseCampaignIdLocal,
  parseProofId,
} from '../services/donations.js';

const donateSchema = z.object({
  amount: z.coerce.number().min(10).max(5_000_000),
  paymentMethod: z.enum(['bkash', 'nagad', 'card', 'mock']).default('bkash'),
  donorNote: z.string().trim().max(400).optional(),
  isAnonymous: z.coerce.boolean().optional().default(false),
});

const proofSchema = z.object({
  title: z.string().trim().min(3, 'Enter an update title.').max(160),
  updateText: z.string().trim().min(5, 'Describe how the funds were used.').max(2000),
  spentAmount: z.coerce.number().min(0).max(50_000_000).optional().default(0),
});

@Controller('donations')
export class DonationsController {
  @Public()
  @Get('campaigns/:campaignId')
  detail(@Req() req: AuthenticatedRequest, @Param('campaignId') campaignId: string) {
    return getCampaignDonationDetail(parseCampaignIdLocal(campaignId), req.auth);
  }

  @Roles('customer', 'seller', 'doctor', 'admin')
  @Post('campaigns/:campaignId')
  donate(
    @Req() req: AuthenticatedRequest,
    @Param('campaignId') campaignId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(donateSchema, body);
    return makeCampaignDonation(parseCampaignIdLocal(campaignId), req.auth!.id, input);
  }

  @Roles('customer', 'seller', 'doctor', 'admin')
  @Get('mine')
  mine(@Req() req: AuthenticatedRequest) {
    return { donations: listMyDonations(req.auth!.id) };
  }

  @Roles('customer')
  @Post('campaigns/:campaignId/proofs')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: config.maxPrescriptionBytes + 1, files: 1 },
    }),
  )
  addProof(
    @Req() req: AuthenticatedRequest,
    @Param('campaignId') campaignId: string,
    @Body() body: unknown,
    @UploadedFile() file?: { buffer: Buffer; originalname: string },
  ) {
    const input = parseInput(proofSchema, body);
    return {
      proof: addCampaignProofUpdate(parseCampaignIdLocal(campaignId), req.auth!.id, input, file),
    };
  }

  @Public()
  @Get('proofs/:proofId/file')
  proofFile(@Param('proofId') proofId: string, @Res() res: Response) {
    const file = getCampaignProofFile(parseProofId(proofId));
    res.setHeader('Content-Type', file.fileType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(file.filePath);
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { AuthenticatedRequest, Public, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseCampaignDocId } from '../utils/ids.js';
import {
  createCampaign,
  getCampaignDocumentFile,
  listApprovedCampaigns,
  listMyCampaigns,
  uploadCampaignDocument,
} from '../services/campaigns.js';

const docTypeSchema = z.object({
  docType: z.enum(['hospital_paper', 'prescription', 'medical_bill']),
});

const createCampaignSchema = z.object({
  title: z.string().trim().min(5).max(160),
  patientName: z.string().trim().min(2).max(120),
  conditionSummary: z.string().trim().min(3).max(240),
  hospitalName: z.string().trim().min(3).max(160),
  story: z.string().trim().min(20).max(4000),
  targetAmount: z.coerce.number().positive().max(50_000_000),
  documentIds: z.array(z.string().regex(/^CDOC-\d+$/i)).min(3).max(15),
});

@Controller('campaigns')
export class CampaignsController {
  @Public()
  @Get()
  listApproved() {
    return { campaigns: listApprovedCampaigns() };
  }

  @Roles('customer')
  @Get('mine')
  listMine(@Req() req: AuthenticatedRequest) {
    return { campaigns: listMyCampaigns(req.auth!.id) };
  }

  @Roles('customer')
  @Post('documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: config.maxPrescriptionBytes + 1, files: 1 },
    }),
  )
  uploadDoc(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @UploadedFile() file: { buffer: Buffer; originalname: string },
  ) {
    const input = parseInput(docTypeSchema, body);
    return { document: uploadCampaignDocument(req.auth!.id, input.docType, file) };
  }

  @Roles('customer')
  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = parseInput(createCampaignSchema, body);
    return {
      campaign: createCampaign(req.auth!.id, {
        ...input,
        documentIds: input.documentIds.map((id) => parseCampaignDocId(id)),
      }),
    };
  }

  @Roles('customer', 'admin', 'doctor', 'seller')
  @Get('documents/:docId/file')
  file(
    @Req() req: AuthenticatedRequest,
    @Param('docId') docId: string,
    @Res() res: Response,
  ) {
    const file = getCampaignDocumentFile(parseCampaignDocId(docId), req.auth!);
    res.setHeader('Content-Type', file.fileType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(file.filePath);
  }
}

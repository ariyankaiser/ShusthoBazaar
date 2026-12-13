var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Get, Param, Post, Req, Res, UploadedFile, UseInterceptors, } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { Public, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseCampaignDocId } from '../utils/ids.js';
import { createCampaign, getCampaignDocumentFile, listApprovedCampaigns, listMyCampaigns, uploadCampaignDocument, } from '../services/campaigns.js';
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
let CampaignsController = class CampaignsController {
    listApproved() {
        return { campaigns: listApprovedCampaigns() };
    }
    listMine(req) {
        return { campaigns: listMyCampaigns(req.auth.id) };
    }
    uploadDoc(req, body, file) {
        const input = parseInput(docTypeSchema, body);
        return { document: uploadCampaignDocument(req.auth.id, input.docType, file) };
    }
    create(req, body) {
        const input = parseInput(createCampaignSchema, body);
        return {
            campaign: createCampaign(req.auth.id, {
                ...input,
                documentIds: input.documentIds.map((id) => parseCampaignDocId(id)),
            }),
        };
    }
    file(req, docId, res) {
        const file = getCampaignDocumentFile(parseCampaignDocId(docId), req.auth);
        res.setHeader('Content-Type', file.fileType);
        res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.sendFile(file.filePath);
    }
};
__decorate([
    Public(),
    Get(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "listApproved", null);
__decorate([
    Roles('customer'),
    Get('mine'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "listMine", null);
__decorate([
    Roles('customer'),
    Post('documents'),
    UseInterceptors(FileInterceptor('file', {
        limits: { fileSize: config.maxPrescriptionBytes + 1, files: 1 },
    })),
    __param(0, Req()),
    __param(1, Body()),
    __param(2, UploadedFile()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "uploadDoc", null);
__decorate([
    Roles('customer'),
    Post(),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "create", null);
__decorate([
    Roles('customer', 'admin', 'doctor', 'seller'),
    Get('documents/:docId/file'),
    __param(0, Req()),
    __param(1, Param('docId')),
    __param(2, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], CampaignsController.prototype, "file", null);
CampaignsController = __decorate([
    Controller('campaigns')
], CampaignsController);
export { CampaignsController };

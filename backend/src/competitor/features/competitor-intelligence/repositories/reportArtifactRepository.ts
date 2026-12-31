import { createHash } from 'node:crypto';
import { ReportArtifactFormat, ReportArtifactModel } from '../models/ReportArtifact';

const MIME_TYPES: Record<ReportArtifactFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

export class ReportArtifactRepository {
  deleteByAnalysisId(analysisId: string) {
    return ReportArtifactModel.deleteMany({ analysisId }).exec();
  }

  store(analysisId: string, format: ReportArtifactFormat, data: Buffer) {
    return ReportArtifactModel.findOneAndUpdate(
      { analysisId, format },
      { $set: { mimeType: MIME_TYPES[format], data, sha256: createHash('sha256').update(data).digest('hex') } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
  }

  find(analysisId: string, format: ReportArtifactFormat) {
    return ReportArtifactModel.findOne({ analysisId, format }).exec().then((artifact) => {
      if (!artifact) return null;
      if (!artifact.data?.length) throw new Error(`Stored SCI ${format.toUpperCase()} report is empty.`);
      const bytes = Buffer.from(artifact.data);
      const signatureValid = format === 'pdf'
        ? bytes.subarray(0, 5).toString('ascii') === '%PDF-'
        : bytes.subarray(0, 4).toString('binary') === 'PK\x03\x04'
          && bytes.toString('latin1').includes('[Content_Types].xml')
          && bytes.toString('latin1').includes('xl/workbook.xml')
          && bytes.toString('latin1').includes('PK\x05\x06');
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (artifact.mimeType !== MIME_TYPES[format] || !signatureValid || digest !== artifact.sha256 || bytes.length > 10_500_000) {
        throw new Error(`Stored SCI ${format.toUpperCase()} report failed integrity validation.`);
      }
      return artifact;
    });
  }
}

export const reportArtifactRepository = new ReportArtifactRepository();

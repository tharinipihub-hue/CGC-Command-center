import { AnalysisModel, IAnalysis } from '../models/Analysis';

export class AnalysisRepository {
  create(data: Partial<IAnalysis>) { return AnalysisModel.create(data); }
  findByAnalysisId(analysisId: string) { return AnalysisModel.findOne({ analysisId }).exec(); }
  deleteByAnalysisId(analysisId: string, ownerFilter: Record<string, unknown>) {
    return AnalysisModel.findOneAndDelete({ analysisId, ...ownerFilter, status: { $nin: ['pending', 'running'] } }).exec();
  }
  updateByAnalysisId(analysisId: string, fields: Record<string, unknown>) {
    return AnalysisModel.findOneAndUpdate({ analysisId }, { $set: fields }, { new: true }).exec();
  }
}

export const analysisRepository = new AnalysisRepository();

import { WorkbenchRequestPayload } from '../integrations/snsWorkbenchService';

export const competitorIntelligenceAgent = {
  id: 'competitor-intelligence',
  workflowEnvKey: 'SCI_WORKBENCH_WEBHOOK_URL',
  toWorkflowInput(input: WorkbenchRequestPayload): WorkbenchRequestPayload { return input; },
};

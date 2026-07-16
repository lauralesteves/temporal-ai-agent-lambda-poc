import Joi from 'joi';

export type AgentPhase =
  | 'retrieving_context'
  | 'calling_model'
  | 'validating'
  | 'waiting_for_approval'
  | 'executing_tool'
  | 'completed'
  | 'rejected';

export interface AgentTaskInput {
  objective: string;
  requireHumanApproval?: boolean;
}

export interface ApprovalInput {
  approved: boolean;
  note?: string;
}

export interface AgentProposal {
  summary: string;
  action: string;
  confidence: number;
  requiresApproval: boolean;
}

export interface AgentTask {
  id: string;
  objective: string;
  requireHumanApproval: boolean;
  phase: AgentPhase;
  attempt: number;
  message: string;
  proposal?: AgentProposal;
  toolOutput?: string;
  approvedByHuman?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const agentTaskInputSchema = Joi.object<AgentTaskInput>({
  objective: Joi.string().min(1).required(),
  requireHumanApproval: Joi.boolean().optional(),
});

export const approvalInputSchema = Joi.object<ApprovalInput>({
  approved: Joi.boolean().required(),
  note: Joi.string().allow('').optional(),
});

export const agentProposalSchema = Joi.object<AgentProposal>({
  summary: Joi.string().min(1).required(),
  action: Joi.string().min(1).required(),
  confidence: Joi.number().min(0).max(1).required(),
  requiresApproval: Joi.boolean().default(false),
});

interface ValidationResult<T> {
  valid: boolean;
  value?: T;
  error?: string;
}

export function validateAgentTaskInput(data: AgentTaskInput): ValidationResult<AgentTaskInput> {
  const { value, error } = agentTaskInputSchema.validate(data, { abortEarly: false });
  return {
    valid: !error,
    value,
    error: error?.details.map((d) => d.message).join(', '),
  };
}

export function validateApprovalInput(data: ApprovalInput): ValidationResult<ApprovalInput> {
  const { value, error } = approvalInputSchema.validate(data, { abortEarly: false });
  return {
    valid: !error,
    value,
    error: error?.details.map((d) => d.message).join(', '),
  };
}

export function validateAgentProposal(data: unknown): ValidationResult<AgentProposal> {
  const { value, error } = agentProposalSchema.validate(data, { abortEarly: false });
  return {
    valid: !error,
    value,
    error: error?.details.map((d) => d.message).join(', '),
  };
}

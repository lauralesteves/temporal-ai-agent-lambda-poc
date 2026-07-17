import { randomUUID } from 'crypto';

import { AgentProposal, AgentTask, AgentTaskInput, validateAgentProposal } from '../models/agent';
import { createTask, getTask, updateTask } from '../repositories/tasks';

/**
 * Retry policy for the model call. Ported from the original Temporal activity
 * retry options, but tuned to stay inside the API Gateway 30s integration limit.
 */
const MODEL_RETRY = {
  maxAttempts: 3,
  initialIntervalMs: 500,
  backoffCoefficient: 2,
  maxIntervalMs: 4000,
};

/**
 * Raised when a task is asked to transition from a phase that does not allow it
 * (e.g. approving a task that is not waiting for approval). Mapped to HTTP 409.
 */
export class TaskStateError extends Error {}

// ── Activities (ported from the original Temporal activities) ──────────────────

export function retrieveContext(task: Pick<AgentTask, 'id' | 'objective'>): string[] {
  return [
    `Task ID: ${task.id}`,
    `Objective: ${task.objective}`,
    'Policy: destructive or externally visible actions require human approval.',
  ];
}

export async function callModel(input: {
  objective: string;
  context: string[];
  requireHumanApproval: boolean;
}): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return JSON.stringify({
      summary: `Prepared a safe execution plan for: ${input.objective}`,
      action: 'create_reviewable_draft',
      confidence: 0.86,
      requiresApproval: input.requireHumanApproval,
    });
  }

  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: 'Return JSON with summary, action, confidence (0-1), and requiresApproval.',
        },
        {
          role: 'user',
          content: `${input.objective}\n\nContext:\n${input.context.join('\n')}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM provider failed with HTTP ${response.status}: ${await response.text()}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error('LLM provider returned no content');
  return content;
}

export function validateModelOutput(raw: string): AgentProposal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Model output is not valid JSON');
  }

  const { valid, value, error } = validateAgentProposal(parsed);
  if (!valid || !value) {
    throw new Error(`Model output failed validation: ${error}`);
  }
  return value;
}

export function executeTool(proposal: AgentProposal): string {
  // Replace this with a real tool adapter. Keep it idempotent by using the
  // taskId/action pair as a deduplication key.
  return `Tool executed action: ${proposal.action}`;
}

// ── Orchestration (ported from the original Temporal workflow) ─────────────────

export async function startAgentTask(input: AgentTaskInput): Promise<AgentTask> {
  const now = new Date().toISOString();
  const requireHumanApproval = input.requireHumanApproval ?? false;

  const task: AgentTask = {
    id: randomUUID(),
    objective: input.objective,
    requireHumanApproval,
    phase: 'retrieving_context',
    attempt: 1,
    message: 'Retrieving context',
    createdAt: now,
    updatedAt: now,
  };
  // Persist the initial record so the run is queryable even if a later step fails.
  await createTask(task);

  const context = retrieveContext(task);
  const { result: raw, attempts } = await withRetry(() =>
    callModel({ objective: task.objective, context, requireHumanApproval }),
  );
  const proposal = validateModelOutput(raw);

  const approvalRequired =
    requireHumanApproval || proposal.requiresApproval || proposal.confidence < 0.8;

  if (approvalRequired) {
    return persist(task.id, {
      phase: 'waiting_for_approval',
      attempt: attempts,
      message: 'Waiting for human approval',
      proposal,
    });
  }

  const toolOutput = executeTool(proposal);
  return persist(task.id, {
    phase: 'completed',
    attempt: attempts,
    message: 'Workflow completed',
    proposal,
    toolOutput,
    approvedByHuman: false,
  });
}

export async function getAgentTask(id: string): Promise<AgentTask | null> {
  return getTask(id);
}

export async function approveAgentTask(
  id: string,
  approved: boolean,
  note?: string,
): Promise<AgentTask | null> {
  const task = await getTask(id);
  if (!task) return null;

  if (task.phase !== 'waiting_for_approval') {
    throw new TaskStateError(`Task ${id} is in phase "${task.phase}" and is not awaiting approval`);
  }

  if (!approved) {
    return persist(id, {
      phase: 'rejected',
      message: note || 'Approval rejected',
      approvedByHuman: false,
    });
  }

  const toolOutput = executeTool(task.proposal as AgentProposal);
  return persist(id, {
    phase: 'completed',
    message: note || 'Approved and executed',
    toolOutput,
    approvedByHuman: true,
  });
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async function persist(id: string, updates: Partial<AgentTask>): Promise<AgentTask> {
  await updateTask(id, { ...updates, updatedAt: new Date().toISOString() });
  const task = await getTask(id);
  if (!task) throw new Error(`Task ${id} disappeared during update`);
  return task;
}

async function withRetry<T>(fn: () => Promise<T>): Promise<{ result: T; attempts: number }> {
  let interval = MODEL_RETRY.initialIntervalMs;
  let lastError: unknown;

  for (let attempt = 1; attempt <= MODEL_RETRY.maxAttempts; attempt += 1) {
    try {
      const result = await fn();
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (attempt === MODEL_RETRY.maxAttempts) break;
      await delay(Math.min(interval, MODEL_RETRY.maxIntervalMs));
      interval *= MODEL_RETRY.backoffCoefficient;
    }
  }

  throw lastError;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

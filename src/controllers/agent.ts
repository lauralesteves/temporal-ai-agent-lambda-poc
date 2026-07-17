import { APIGatewayProxyHandlerV2, APIGatewayProxyResultV2 } from 'aws-lambda';

import { validateAgentTaskInput, validateApprovalInput } from '../models/agent';
import { startAgentTask, getAgentTask, approveAgentTask, TaskStateError } from '../services/agent';
import { badRequest, conflict, created, notFound, ok, serverError } from './helper';

/**
 * Start a durable agent run: retrieve context, call the model (with retries),
 * validate the structured proposal, then either execute the tool or park the
 * run waiting for human approval.
 */
export const startHandler: APIGatewayProxyHandlerV2 = async (
  event,
): Promise<APIGatewayProxyResultV2> => {
  try {
    if (!event.body) return badRequest({ payload: { message: 'Missing request body' } });

    const input = JSON.parse(event.body);
    const { error, value } = validateAgentTaskInput(input);
    if (error || !value) return badRequest({ payload: { message: error } });

    const task = await startAgentTask(value);
    return created({ payload: task });
  } catch (err) {
    console.error('startAgentTask error:', err);
    return serverError({ payload: { message: 'Failed to start agent task' } });
  }
};

/**
 * Query the current state of an agent run (the equivalent of the Temporal
 * status query).
 */
export const statusHandler: APIGatewayProxyHandlerV2 = async (
  event,
): Promise<APIGatewayProxyResultV2> => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return badRequest({ payload: { message: 'Missing task ID' } });

    const task = await getAgentTask(id);
    if (!task) return notFound({ payload: { message: 'Task not found' } });

    return ok({ payload: task });
  } catch (err) {
    console.error('getAgentTask error:', err);
    return serverError({ payload: { message: 'Failed to load agent task' } });
  }
};

/**
 * Approve or reject a parked agent run (the equivalent of the Temporal approve
 * signal). On approval the tool executes and the run completes.
 */
export const approveHandler: APIGatewayProxyHandlerV2 = async (
  event,
): Promise<APIGatewayProxyResultV2> => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return badRequest({ payload: { message: 'Missing task ID' } });
    if (!event.body) return badRequest({ payload: { message: 'Missing request body' } });

    const input = JSON.parse(event.body);
    const { error, value } = validateApprovalInput(input);
    if (error || !value) return badRequest({ payload: { message: error } });

    const task = await approveAgentTask(id, value.approved, value.note);
    if (!task) return notFound({ payload: { message: 'Task not found' } });

    return ok({ payload: task });
  } catch (err) {
    if (err instanceof TaskStateError) {
      return conflict({ payload: { message: err.message } });
    }
    console.error('approveAgentTask error:', err);
    return serverError({ payload: { message: 'Failed to approve agent task' } });
  }
};

import {
  APIGatewayEventRequestContextV2,
  APIGatewayProxyEventPathParameters,
  APIGatewayProxyEventV2,
  Context,
  Callback,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';

import { startHandler, statusHandler, approveHandler } from './agent';
import * as agentService from '../services/agent';
import { TaskStateError } from '../services/agent';
import { AgentTask } from '../models/agent';

jest.mock('../services/agent');

const mockTask: AgentTask = {
  id: 'task-123',
  objective: 'Prepare a reviewable customer-support resolution.',
  requireHumanApproval: true,
  phase: 'waiting_for_approval',
  attempt: 1,
  message: 'Waiting for human approval',
  proposal: {
    summary: 'Prepared a safe execution plan',
    action: 'create_reviewable_draft',
    confidence: 0.86,
    requiresApproval: true,
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const createEvent = (
  payload: object,
  pathParameters?: APIGatewayProxyEventPathParameters,
): APIGatewayProxyEventV2 => ({
  version: '2.0',
  routeKey: '',
  rawPath: '',
  rawQueryString: '',
  headers: {},
  requestContext: {} as APIGatewayEventRequestContextV2,
  isBase64Encoded: false,
  body: JSON.stringify(payload),
  pathParameters,
});

const dummyContext = {} as Context;
const dummyCallback: Callback = () => {};

const invoke = async (
  handler: typeof startHandler,
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> =>
  (await handler(event, dummyContext, dummyCallback)) as APIGatewayProxyStructuredResultV2;

describe('Agent Controller', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('startHandler', () => {
    it('returns 201 for a valid objective', async () => {
      (agentService.startAgentTask as jest.Mock).mockResolvedValue(mockTask);
      const res = await invoke(startHandler, createEvent({ objective: 'Resolve a ticket' }));
      expect(res.statusCode).toBe(201);
    });

    it('returns 400 when the body is missing', async () => {
      const res = await invoke(startHandler, { body: undefined } as APIGatewayProxyEventV2);
      expect(res.statusCode).toBe(400);
    });

    it('returns 400 when the objective is missing', async () => {
      const res = await invoke(startHandler, createEvent({ requireHumanApproval: true }));
      expect(res.statusCode).toBe(400);
    });
  });

  describe('statusHandler', () => {
    it('returns 200 when the task is found', async () => {
      (agentService.getAgentTask as jest.Mock).mockResolvedValue(mockTask);
      const res = await invoke(statusHandler, createEvent({}, { id: 'task-123' }));
      expect(res.statusCode).toBe(200);
    });

    it('returns 404 when the task is missing', async () => {
      (agentService.getAgentTask as jest.Mock).mockResolvedValue(null);
      const res = await invoke(statusHandler, createEvent({}, { id: 'nope' }));
      expect(res.statusCode).toBe(404);
    });

    it('returns 400 when the ID is missing', async () => {
      const res = await invoke(statusHandler, createEvent({}, {}));
      expect(res.statusCode).toBe(400);
    });
  });

  describe('approveHandler', () => {
    it('returns 200 on a valid approval', async () => {
      (agentService.approveAgentTask as jest.Mock).mockResolvedValue({
        ...mockTask,
        phase: 'completed',
      });
      const res = await invoke(approveHandler, createEvent({ approved: true }, { id: 'task-123' }));
      expect(res.statusCode).toBe(200);
    });

    it('returns 400 when approved is not a boolean', async () => {
      const res = await invoke(
        approveHandler,
        createEvent({ approved: 'yes' }, { id: 'task-123' }),
      );
      expect(res.statusCode).toBe(400);
    });

    it('returns 404 when the task is missing', async () => {
      (agentService.approveAgentTask as jest.Mock).mockResolvedValue(null);
      const res = await invoke(approveHandler, createEvent({ approved: true }, { id: 'nope' }));
      expect(res.statusCode).toBe(404);
    });

    it('returns 409 when the task is not awaiting approval', async () => {
      (agentService.approveAgentTask as jest.Mock).mockRejectedValue(
        new TaskStateError('Task task-123 is in phase "completed" and is not awaiting approval'),
      );
      const res = await invoke(approveHandler, createEvent({ approved: true }, { id: 'task-123' }));
      expect(res.statusCode).toBe(409);
    });
  });
});

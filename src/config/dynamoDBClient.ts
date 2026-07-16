import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

import localClient from './dynamoDBClient.local';

const isOffline = process.env.IS_OFFLINE;

const client = isOffline ? localClient : new DynamoDBClient({});

const docClient = DynamoDBDocumentClient.from(client);

export default docClient;

export function getAgentTasksTableName(): string {
  return process.env.AGENT_TASKS_TABLE || 'temporal-ai-agent-tasks';
}

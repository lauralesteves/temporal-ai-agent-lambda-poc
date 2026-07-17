import { PutCommand, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

import docClient, { getAgentTasksTableName } from '../config/dynamoDBClient';
import { AgentTask } from '../models/agent';

const TableName = getAgentTasksTableName();

export async function createTask(task: AgentTask): Promise<void> {
  await docClient.send(
    new PutCommand({
      TableName,
      Item: task,
    }),
  );
}

export async function getTask(id: string): Promise<AgentTask | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName,
      Key: { id },
    }),
  );
  return result.Item ? (result.Item as AgentTask) : null;
}

export async function updateTask(id: string, updates: Partial<AgentTask>): Promise<void> {
  const updateExpressions: string[] = [];
  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    updateExpressions.push(`#${key} = :${key}`);
    expressionAttributeNames[`#${key}`] = key;
    expressionAttributeValues[`:${key}`] = value;
  }

  if (!updateExpressions.length) return;

  await docClient.send(
    new UpdateCommand({
      TableName,
      Key: { id },
      UpdateExpression: `set ${updateExpressions.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
    }),
  );
}

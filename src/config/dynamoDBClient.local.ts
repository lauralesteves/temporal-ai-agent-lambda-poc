import { DynamoDBClient } from '@aws-sdk/client-dynamodb';

const dynamoEndpoint = process.env.DYNAMODB_ENDPOINT || 'http://localhost:8000';

const localClient = new DynamoDBClient({
  region: 'local',
  endpoint: dynamoEndpoint,
  credentials: {
    accessKeyId: 'fakeMyKeyId',
    secretAccessKey: 'fakeSecretAccessKey',
  },
});

export default localClient;

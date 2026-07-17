import { APIGatewayProxyResultV2 } from 'aws-lambda';

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
};

interface ResponseOptions {
  payload?: unknown;
  statusCode: number;
  headers?: Record<string, string>;
}

type BodyOptions = Pick<ResponseOptions, 'payload' | 'headers'>;

const custom = ({ payload, statusCode, headers }: ResponseOptions): APIGatewayProxyResultV2 => {
  const result: APIGatewayProxyResultV2 = {
    statusCode,
    body: payload ? JSON.stringify(payload) : '',
    headers: headers ? { ...DEFAULT_HEADERS, ...headers } : DEFAULT_HEADERS,
  };

  console.info(`END ${JSON.stringify(result)}`);
  return result;
};

// --- 200s
export const ok = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 200, headers });

export const created = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 201, headers });

// --- 400s
export const badRequest = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 400, headers });

export const notFound = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 404, headers });

export const conflict = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 409, headers });

// --- 500s
export const serverError = ({ payload, headers = {} }: BodyOptions = {}) =>
  custom({ payload, statusCode: 500, headers });

# Durable AI Agent on AWS Lambda (SAM)

A proof of concept for running an AI agent as a set of AWS Lambda
functions behind an HTTP API, with durable task state in DynamoDB. It is the
serverless port of an earlier Temporal-based version: the same
retrieve -> call model -> validate -> human approval -> execute flow, expressed
with Lambda + DynamoDB and deployed with **AWS SAM only**.

## What it demonstrates

- Structured-output validation (Joi) before an action is accepted
- Retry with backoff around the model call for transient provider failures
- Human-in-the-loop approval as an explicit state transition
- Durable, queryable task state in DynamoDB
- A mock model mode so the flow runs without an API key
- Layered structure: controllers (Lambda handlers) -> services -> repositories -> models -> config

## API

Base path is the `prod` stage of the HTTP API (`.../prod`).

| Method | Path | Purpose |
|-|-|-|
| POST | `/agent-tasks` | Start a run. Body: `{ "objective": string, "requireHumanApproval"?: boolean }` |
| GET | `/agent-tasks/{id}` | Query the current phase/result of a run |
| POST | `/agent-tasks/{id}/approve` | Approve or reject a parked run. Body: `{ "approved": boolean, "note"?: string }` |

A run either completes immediately or parks in `waiting_for_approval` when
`requireHumanApproval` is set, the model asks for approval, or model confidence
is below 0.8. Approving a parked run executes the tool and completes it.

Phases: `retrieving_context`, `calling_model`, `validating`,
`waiting_for_approval`, `executing_tool`, `completed`, `rejected`.

## Project layout

```text
src/
  config/         DynamoDB document client (real + local)
  controllers/    Lambda handlers (agent.ts) + HTTP response helpers
  services/       Orchestration + activities (retrieve/callModel/validate/executeTool)
  repositories/   DynamoDB access for agent tasks
  models/         Types + Joi validation
template.yml      AWS SAM template (HTTP API + DynamoDB + 3 functions)
env.local.json    Per-function env vars for `sam local`
```

## Run locally

Prerequisites: Node.js 20+ (the Lambda runtime is `nodejs22.x`), Docker, the AWS
SAM CLI, and the AWS CLI.

```bash
npm install
make db:up            # DynamoDB Local in Docker + seed the local table
npm run local         # sam build && sam local start-api --env-vars env.local.json
```

Then, against `http://localhost:3001`:

```bash
# Start a run that needs approval
curl -s -X POST http://localhost:3001/agent-tasks \
  -H 'content-type: application/json' \
  -d '{"objective":"Prepare a reviewable customer-support resolution.","requireHumanApproval":true}'

# Query it
curl -s http://localhost:3001/agent-tasks/<id>

# Approve it
curl -s -X POST http://localhost:3001/agent-tasks/<id>/approve \
  -H 'content-type: application/json' -d '{"approved":true,"note":"Looks good"}'
```

Set `OPENAI_API_KEY` (in `env.local.json`) to call an OpenAI-compatible
endpoint. Without a key the model activity returns deterministic mock output.

## Deploy (SAM only)

The stack maps the HTTP API to a custom domain
(`temporal-ai-poc.projects.lauraesteves.com`), so deploys require a Route53
`HostedZoneId` and an ACM `CertificateArn` (as in the roastly-api SAM setup):

```bash
sam build
sam deploy --guided        # first time; prompts for HostedZoneId + CertificateArn
```

Or use the bundled turnkey target, which supplies both from the values baked into
the `Makefile`:

```bash
make deploy
```

The stack outputs both the default `execute-api` URL and the custom domain URL.

## Test and lint

```bash
npm test
npm run lint
```

## Notes on the port

The original version used Temporal for durable orchestration (activity retries,
an approval signal, a status query). On Lambda those map to: retry/backoff inside
the model activity, an `/approve` endpoint, and a `GET` endpoint over
DynamoDB-persisted state. Because API Gateway HTTP APIs cap synchronous
integrations at 30s, the retry policy is tuned to stay well within that window;
for long-running or fan-out orchestration, AWS Step Functions would be the
natural next step. The previous Temporal source is preserved under
`.legacy-temporal-backup/`.

.PHONY: install db\:up db\:down db\:seed build server deploy clean test lint

STACK_NAME ?= temporal-ai-agent-lambda-poc
REGION ?= us-east-1
# Optional custom domain (matches the roastly-api SAM setup). Leave empty to skip.
HOSTED_ZONE_ID ?= Z05144853OREESLU099I6
CERTIFICATE_ARN ?= arn:aws:acm:us-east-1:958586644302:certificate/0a94af1b-caf3-4b54-9c62-e92f472899dd

BIN := PATH=$$PWD/node_modules/.bin:$$PATH

# ── Setup ───────────────────────────────────────────

install:
	npm ci || npm install

# ── Local DynamoDB ──────────────────────────────────

db\:up:
	docker run -d --name temporal-ai-dynamodb -p 8000:8000 amazon/dynamodb-local
	@sleep 2
	@$(MAKE) db:seed 2>/dev/null || true

db\:down:
	docker rm -f temporal-ai-dynamodb

db\:seed:
	npm run seed:local

# ── Build ───────────────────────────────────────────

build:
	$(BIN) sam build

# ── Local server (sam local start-api) ──────────────

server: build
	$(BIN) sam local start-api --port 3001 --env-vars env.local.json

# ── Deploy (SAM only) ───────────────────────────────

deploy:
	npm ci
	$(BIN) sam build && sam deploy \
		--stack-name $(STACK_NAME) \
		--capabilities CAPABILITY_IAM \
		--region $(REGION) \
		--resolve-s3 \
		--no-confirm-changeset \
		--no-fail-on-empty-changeset \
		--parameter-overrides \
			HostedZoneId=$(HOSTED_ZONE_ID) \
			CertificateArn=$(CERTIFICATE_ARN)

# ── Clean ───────────────────────────────────────────

clean:
	rm -rf .aws-sam dist

# ── Test ────────────────────────────────────────────

test:
	npm test

lint:
	npm run lint

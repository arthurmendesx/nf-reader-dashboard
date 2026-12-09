#!/usr/bin/env bash
# Brings the local stack up after a LocalStack restart.
#
# LocalStack runs with PERSISTENCE=1, but the freemium license only persists DynamoDB:
# the table survives restarts, the SQS queues and the CloudFormation stack do not.
# `serverless deploy` then fails with "Table already exists", so this script:
#   - first run (no table): runs `serverless deploy --stage local`;
#   - later runs (table kept): recreates only the queues, mirroring serverless.yml.
# Keep the queue attributes below in sync with serverless.yml.
set -euo pipefail

cd "$(dirname "$0")/.."

export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_DEFAULT_REGION=us-east-1
ENDPOINT=http://localhost:4566
PREFIX=nf-tests-local
aws_local() { aws --endpoint-url "$ENDPOINT" "$@"; }

if ! aws_local dynamodb describe-table --table-name "$PREFIX-table" >/dev/null 2>&1; then
  npx serverless deploy --stage local
  exit 0
fi

DLQ_URL=$(aws_local sqs create-queue --queue-name "dlq-$PREFIX-pipeline-queue" \
  --attributes '{"MessageRetentionPeriod":"1209600","VisibilityTimeout":"1200","RedriveAllowPolicy":"{\"redrivePermission\":\"allowAll\"}"}' \
  --query QueueUrl --output text)

DLQ_ARN=$(aws_local sqs get-queue-attributes --queue-url "$DLQ_URL" \
  --attribute-names QueueArn --query Attributes.QueueArn --output text)

aws_local sqs create-queue --queue-name "$PREFIX-pipeline-queue" \
  --attributes "{\"MessageRetentionPeriod\":\"1209600\",\"VisibilityTimeout\":\"1200\",\"RedriveAllowPolicy\":\"{\\\"redrivePermission\\\":\\\"denyAll\\\"}\",\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"$DLQ_ARN\\\",\\\"maxReceiveCount\\\":\\\"5\\\"}\"}" \
  --query QueueUrl --output text

echo "table kept ($(aws_local dynamodb scan --table-name "$PREFIX-table" --select COUNT --query Count) items), queues ready"

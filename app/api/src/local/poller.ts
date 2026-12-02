import {
  DeleteMessageCommand,
  type Message,
  ReceiveMessageCommand,
} from "@aws-sdk/client-sqs";
import type { SQSRecord } from "aws-lambda";

import { queues } from "../config.js";
import { pipelineHandler } from "../handlers/queue/index.js";
import { sqsClient } from "../providers/async/queue/index.js";
import { sleep } from "../util.js";

// Local stand-in for the Lambda SQS trigger. The handler is the one a Lambda would run.
// Deletes the message only after the handler succeeds; a throw leaves it in the queue,
// it comes back after the visibility timeout and goes to the DLQ after maxReceiveCount.

// The handler reads only these two fields; the SDK names them `Body` and `Attributes`.
const toRecord = ({ Body, Attributes }: Message) =>
  ({
    body: Body ?? "",
    attributes: {
      ApproximateReceiveCount: Attributes?.ApproximateReceiveCount ?? "1",
    },
  }) as SQSRecord;

const pollOnce = async (queueUrl: string) => {
  const { Messages = [] } = await sqsClient.send(
    new ReceiveMessageCommand({
      QueueUrl: queueUrl,
      MaxNumberOfMessages: 1,
      WaitTimeSeconds: 20,
      MessageSystemAttributeNames: ["ApproximateReceiveCount"],
    }),
  );

  for (const message of Messages) {
    try {
      await pipelineHandler({ Records: [toRecord(message)] });

      await sqsClient.send(
        new DeleteMessageCommand({
          QueueUrl: queueUrl,
          ReceiptHandle: message.ReceiptHandle,
        }),
      );
    } catch (error) {
      console.error("QUEUE_MESSAGE_FAILED (back after the visibility timeout)", error);
    }
  }
};

export const startPoller = async (queueUrl = queues.pipeline) => {
  console.log(`polling ${queueUrl}`);

  for (;;) {
    try {
      await pollOnce(queueUrl);
    } catch (error) {
      // queue unreachable (LocalStack down, stack not deployed): wait instead of spinning
      console.error(`POLL_FAILED: ${(error as Error).message}`);

      await sleep(5000);
    }
  }
};

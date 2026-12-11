import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchGetCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamodbProvider, SingleTable } from "dynamodb-provider";

import { dynamo } from "../../config.js";

// LocalStack accepts any credentials; an empty DYNAMO_ENDPOINT uses real AWS and its default chain.
const localStack = dynamo.endpoint && {
  endpoint: dynamo.endpoint,
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
};

// Exported for the table backup, which reads and writes raw items with their keys.
export const documentClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: "us-east-1", ...localStack }),
  { marshallOptions: { removeUndefinedValues: true } },
);

// Exported for conditional creates: the single table create does not accept conditions.
export const dynamodbProvider = new DynamodbProvider({
  dynamoDB: {
    target: "v3",

    instance: documentClient,

    commands: {
      BatchGetCommand,
      GetCommand,
      DeleteCommand,
      PutCommand,
      UpdateCommand,
      ScanCommand,
      QueryCommand,
      TransactWriteCommand,
    },
  },
});

export const table = new SingleTable({
  dynamodbProvider,

  table: dynamo.table,

  partitionKey: "_pk",
  rangeKey: "_sk",

  keySeparator: "#",

  indexes: {
    Index1: { partitionKey: "_ih1", rangeKey: "_ir1" },
    Index2: { partitionKey: "_ih2", rangeKey: "_ir2" },
    Index3: { partitionKey: "_ih3", rangeKey: "_ir3" },
    Index4: { partitionKey: "_ih4", rangeKey: "_ir4" },
    Index5: { partitionKey: "_ih5", rangeKey: "_ir5" },
  },

  typeIndex: {
    name: "TypeIndex",
    partitionKey: "_type",
    rangeKey: "_timestamp",
  },

  expiresAt: "_expiresOn",

  autoRemoveTableProperties: true,
  keepTypeProperty: true,
});

export const { schema } = table;

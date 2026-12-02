import { z } from "zod";

import type { FetchFn } from "../../util.js";

export const responseSchema = z.looseObject({
  code: z.number(),
  code_message: z.string().nullish(),

  header: z
    .looseObject({
      billable: z.boolean().nullish(),
      price: z.union([z.string(), z.number()]).nullish(),
      elapsed_time_in_milliseconds: z.number().nullish(),
    })
    .nullish(),

  data: z.array(z.unknown()).nullish(),
});

export type InfosimplesResponse = z.infer<typeof responseSchema>;

export type InfosimplesOptions = {
  token?: string;
  fetchFn?: FetchFn;
  wait?: (ms: number) => Promise<void>;
};

export type InfosimplesQueryResult = {
  response: InfosimplesResponse;
  attempts: number;
};

export interface IInfosimplesProvider {
  query(
    service: string,
    paramName: string,
    value: string,
  ): Promise<InfosimplesQueryResult>;
}

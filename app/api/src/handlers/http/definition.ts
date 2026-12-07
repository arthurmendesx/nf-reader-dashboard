export type HttpRequest = {
  params: Record<string, string>; // path segments: "/submissions/:id"
  query: Record<string, string>; // after the "?": "/submissions?limit=20"
  body: unknown;
};

export type HttpResponse = {
  status: number;
  body: unknown;
};

// Transport-free: the local server calls it today; an API Gateway handler would call the same.
export type HttpRoute = {
  method: "GET" | "POST";
  path: string; // "/submissions/:id"
  handle: (request: HttpRequest) => Promise<HttpResponse>;
};

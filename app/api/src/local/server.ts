import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from "node:http";

import { HTTP_PORT } from "../config.js";
import { type HttpRoute, httpRoutes } from "../handlers/http/index.js";

// Local stand-in for API Gateway: matches the route, parses JSON, answers with CORS
// (the web runs on another port, so the browser needs these headers).

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
};

const matchRoute = (route: HttpRoute, method: string, path: string) => {
  const routeSegments = route.path.split("/");
  const pathSegments = path.split("/");

  if (route.method !== method || routeSegments.length !== pathSegments.length)
    return null;

  const params: Record<string, string> = {};

  for (const [index, segment] of routeSegments.entries()) {
    if (segment.startsWith(":"))
      params[segment.slice(1)] = decodeURIComponent(pathSegments[index]);
    else if (segment !== pathSegments[index]) return null;
  }

  return params;
};

const readBody = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];

  for await (const chunk of request) chunks.push(chunk as Buffer);

  const text = Buffer.concat(chunks).toString("utf8");

  return text ? JSON.parse(text) : undefined;
};

const send = (response: ServerResponse, status: number, body?: unknown) => {
  response.writeHead(status, {
    ...CORS_HEADERS,
    "content-type": "application/json",
  });
  response.end(body === undefined ? undefined : JSON.stringify(body));
};

const handleRequest = async (
  request: IncomingMessage,
  response: ServerResponse,
) => {
  const method = request.method ?? "GET";
  const { pathname, searchParams } = new URL(
    request.url ?? "/",
    "http://localhost",
  );

  if (method === "OPTIONS") return send(response, 204);

  for (const route of httpRoutes) {
    const params = matchRoute(route, method, pathname);

    if (!params) continue;

    let body: unknown;

    try {
      body = await readBody(request);
    } catch {
      return send(response, 400, { error: "invalid_json" });
    }

    const result = await route.handle({
      params,
      query: Object.fromEntries(searchParams),
      body,
    });

    console.log(`${method} ${pathname} -> ${result.status}`);

    return send(response, result.status, result.body);
  }

  send(response, 404, { error: "route_not_found" });
};

export const startServer = () =>
  createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      console.error(`HTTP_ERROR ${request.method} ${request.url}`, error);

      send(response, 500, { error: "internal_error" });
    });
  }).listen(HTTP_PORT, () =>
    console.log(`HTTP on http://localhost:${HTTP_PORT}`),
  );

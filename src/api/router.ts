import type { IncomingMessage, ServerResponse } from "node:http";

export interface RouteContext {
  request: IncomingMessage;
  response: ServerResponse;
  params: Record<string, string>;
}

export type RouteHandler = (
  context: RouteContext,
) => void | Promise<void>;

interface Route {
  method: string;
  segments: string[];
  handler: RouteHandler;
}

function pathSegments(path: string): string[] {
  return path.split("/").filter((segment) => segment.length > 0);
}

function matchRoute(
  routeSegments: string[],
  requestSegments: string[],
): Record<string, string> | undefined {
  if (routeSegments.length !== requestSegments.length) {
    return undefined;
  }

  const params: Record<string, string> = {};
  for (let index = 0; index < routeSegments.length; index += 1) {
    const expected = routeSegments[index];
    const actual = requestSegments[index];
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeURIComponent(actual);
    } else if (expected !== actual) {
      return undefined;
    }
  }
  return params;
}

export class Router {
  private readonly routes: Route[] = [];

  add(method: string, path: string, handler: RouteHandler): void {
    this.routes.push({
      method: method.toUpperCase(),
      segments: pathSegments(path),
      handler,
    });
  }

  async handle(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<boolean> {
    const method = request.method?.toUpperCase() ?? "GET";
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    const requestSegments = pathSegments(pathname);

    for (const route of this.routes) {
      if (route.method !== method) {
        continue;
      }
      const params = matchRoute(route.segments, requestSegments);
      if (params !== undefined) {
        await route.handler({ request, response, params });
        return true;
      }
    }
    return false;
  }
}

import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { createQueryClient } from "@/lib/query-client";

/** Renders `page` at `path`, with stand-in pages to land on afterwards. */
export function renderPage(page: ReactElement, path: string, route = path) {
  const router = createMemoryRouter(
    [
      { path: route, element: page },
      ...(route === "/" ? [] : [{ path: "/", element: <h1>Home page</h1> }]),
      { path: "/circles/:id", element: <h1>Circle page</h1> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

type Reply = [status: number, body?: unknown];

/**
 * Replaces fetch. `routes` maps "METHOD /path" to a reply, or to a list of
 * replies given out in turn (the last one repeats). Unknown requests get 404.
 */
export function mockApi(routes: Record<string, Reply | Reply[]>) {
  const used = new Map<string, number>();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const name = `${init?.method ?? "GET"} ${url.replace(/^\/api/, "")}`;
    const entry = routes[name];
    const replies =
      entry === undefined
        ? [[404, {}] as Reply]
        : Array.isArray(entry[0])
          ? (entry as Reply[])
          : [entry as Reply];
    const turn = used.get(name) ?? 0;
    used.set(name, turn + 1);
    const [status, body] = replies[Math.min(turn, replies.length - 1)]!;
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The requests fetch received, as "METHOD /path" with parsed bodies and headers. */
export function requestsMade(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.map(([url, init]) => ({
    name: `${init?.method ?? "GET"} ${String(url).replace(/^\/api/, "")}`,
    body: init?.body ? JSON.parse(init.body as string) : undefined,
    headers: (init?.headers ?? {}) as Record<string, string>,
  }));
}

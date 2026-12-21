import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { createQueryClient } from "@/lib/query-client";

/** Renders `page` at `path`, with a stand-in page at "/" to land on afterwards. */
export function renderPage(page: ReactElement, path: string) {
  const router = createMemoryRouter(
    [
      { path, element: page },
      { path: "/", element: <h1>Home page</h1> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** Replaces fetch with one that answers every request with `status` and `body`. */
export function mockApi(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

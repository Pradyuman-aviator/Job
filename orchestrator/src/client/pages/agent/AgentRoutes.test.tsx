import { getAuthBootstrapStatus, hasAuthenticatedSession } from "@client/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppModeContext } from "@/client/components/layout";
import { AgentRoutes } from "./AgentRoutes";

vi.mock("@client/api", () => ({
  hasAuthenticatedSession: vi.fn(),
  getAuthBootstrapStatus: vi.fn(),
}));
vi.mock("./parts", () => ({
  Shell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./TodayPage", () => ({ TodayPage: () => <p>today</p> }));
vi.mock("./OpeningsPage", () => ({ OpeningsPage: () => <p>openings</p> }));
vi.mock("./OpeningPage", () => ({ OpeningPage: () => null }));
vi.mock("./QuestionsPage", () => ({ QuestionsPage: () => null }));
vi.mock("./ProofPage", () => ({ ProofPage: () => null }));
vi.mock("./OtherPages", () => ({
  ApplicationsPage: () => null,
  CoachPage: () => null,
  InboxPage: () => null,
  PeoplePage: () => null,
  SourcesPage: () => null,
}));

const Address = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const at = (pathname: string) => ({
  pathname,
  search: "",
  hash: "",
  state: null,
  key: "test",
});
const show = (screenPath: string, browserPath: string) =>
  render(
    <AppModeContext.Provider
      value={{ appMode: "self_hosted", isPending: false } as never}
    >
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[browserPath]}>
          <Address />
          <AgentRoutes location={at(screenPath)} />
        </MemoryRouter>
      </QueryClientProvider>
    </AppModeContext.Provider>,
  );

describe("AgentRoutes", () => {
  beforeEach(() => vi.mocked(hasAuthenticatedSession).mockReturnValue(true));

  it("does not pull the person back while the page is fading out", () => {
    show("/", "/settings");
    expect(screen.getByRole("status")).toHaveTextContent("/settings");
    expect(screen.getByText("today")).toBeInTheDocument();
  });

  it("sends a first visit to account setup", async () => {
    vi.mocked(hasAuthenticatedSession).mockReturnValue(false);
    vi.mocked(getAuthBootstrapStatus).mockResolvedValue({
      setupRequired: true,
    } as never);
    show("/", "/");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("/onboarding"),
    );
  });

  it("asks for sign-in before loading anything and remembers the page", async () => {
    vi.mocked(hasAuthenticatedSession).mockReturnValue(false);
    vi.mocked(getAuthBootstrapStatus).mockResolvedValue({
      setupRequired: false,
    } as never);
    show("/openings", "/openings");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "/sign-in?next=%2Fopenings",
      ),
    );
    expect(screen.queryByText("openings")).not.toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import {
  createMockContext,
  createMockCore,
  createMockGithub,
} from "@azure-tools/github-core/test/mocks";
import { fullGitSha } from "../../../shared/test/examples.ts";
import {
  parseResolvedTargetFromEnv,
  resolveSummarizeChecksTarget,
} from "../../src/summarize-checks/resolve-target.ts";

describe("resolveSummarizeChecksTarget", () => {
  it("resolves PR number and head SHA from default-branch workflow_run artifacts", async () => {
    const github = createMockGithub();
    const core = createMockCore();
    const context = Object.assign(createMockContext(), {
      eventName: "workflow_run",
      payload: {
        action: "completed",
        workflow_run: {
          id: 9001,
          event: "workflow_run",
          head_sha: "1".repeat(40), // default branch main SHA, not the PR head
          repository: { owner: { login: "Azure" }, name: "azure-rest-api-specs" },
        },
      },
    });
    github.rest.actions.listWorkflowRunArtifacts.mockResolvedValue({
      data: {
        artifacts: [{ name: `head-sha=${fullGitSha}` }, { name: "issue-number=48505" }],
      },
    });

    const target = await resolveSummarizeChecksTarget({ github, context, core });

    expect(target).toEqual({
      owner: "Azure",
      repo: "azure-rest-api-specs",
      issue_number: 48505,
      head_sha: fullGitSha,
    });
    expect(core.setOutput).toHaveBeenCalledWith("issue_number", 48505);
    expect(core.setOutput).toHaveBeenCalledWith("head_sha", fullGitSha);
  });

  it("resolves workflow_dispatch inputs and clears outputs when PR cannot be correlated", async () => {
    const github = createMockGithub();
    const core = createMockCore();
    const dispatchContext = Object.assign(createMockContext(), {
      eventName: "workflow_dispatch",
      payload: {
        inputs: { pr_number: "77", head_sha: fullGitSha },
        repository: { owner: { login: "Azure" }, name: "azure-rest-api-specs" },
      },
    });

    const target = await resolveSummarizeChecksTarget({
      github,
      context: dispatchContext,
      core,
    });
    expect(target).toEqual({
      owner: "Azure",
      repo: "azure-rest-api-specs",
      issue_number: 77,
      head_sha: fullGitSha,
    });

    const missingContext = Object.assign(createMockContext(), {
      eventName: "workflow_run",
      payload: {
        action: "completed",
        workflow_run: {
          id: 9002,
          event: "workflow_run",
          repository: { owner: { login: "Azure" }, name: "azure-rest-api-specs" },
        },
      },
    });
    github.rest.actions.listWorkflowRunArtifacts.mockResolvedValue({ data: { artifacts: [] } });

    expect(
      await resolveSummarizeChecksTarget({ github, context: missingContext, core }),
    ).toBeUndefined();
    expect(core.setOutput).toHaveBeenCalledWith("issue_number", "");
  });
});

describe("parseResolvedTargetFromEnv", () => {
  it("parses valid pre-resolved environment variables and rejects invalid values", () => {
    expect(
      parseResolvedTargetFromEnv(
        { RESOLVED_ISSUE_NUMBER: "42", RESOLVED_HEAD_SHA: fullGitSha },
        { owner: "Azure", repo: "specs" },
      ),
    ).toEqual({
      owner: "Azure",
      repo: "specs",
      issue_number: 42,
      head_sha: fullGitSha,
    });

    expect(parseResolvedTargetFromEnv({}, { owner: "Azure", repo: "specs" })).toBeUndefined();

    expect(() =>
      parseResolvedTargetFromEnv(
        { RESOLVED_ISSUE_NUMBER: "abc", RESOLVED_HEAD_SHA: fullGitSha },
        { owner: "Azure", repo: "specs" },
      ),
    ).toThrow("Invalid RESOLVED_ISSUE_NUMBER");

    expect(() =>
      parseResolvedTargetFromEnv(
        { RESOLVED_ISSUE_NUMBER: "42", RESOLVED_HEAD_SHA: "not-a-sha" },
        { owner: "Azure", repo: "specs" },
      ),
    ).toThrow("Invalid RESOLVED_HEAD_SHA");
  });
});

import { describe, expect, it } from "vitest";
import { deliveryStatusFromDurableSend } from "./delivery-result.js";

type DurableSendResult = Parameters<typeof deliveryStatusFromDurableSend>[0];

function receipt(platformMessageIds: string[]) {
  return { platformMessageIds, parts: [], sentAt: 1 };
}

function durableSend(value: unknown): DurableSendResult {
  return value as DurableSendResult;
}

function sent(params: { ids: string[]; results?: unknown[] }): DurableSendResult {
  const results =
    params.results ?? params.ids.map((messageId) => ({ channel: "whatsapp", messageId }));
  return durableSend({ status: "sent", results, receipt: receipt(params.ids) });
}

describe("deliveryStatusFromDurableSend message ids", () => {
  it("reports the platform message ids a sent delivery returned", () => {
    const status = deliveryStatusFromDurableSend(sent({ ids: ["wamid.A", "wamid.B"] }));

    expect(status).toMatchObject({
      status: "sent",
      succeeded: true,
      resultCount: 2,
      messageIds: ["wamid.A", "wamid.B"],
    });
  });

  it("drops blank ids and keeps one entry per platform message", () => {
    const status = deliveryStatusFromDurableSend(sent({ ids: ["wamid.A", "  ", "wamid.A"] }));

    expect(status.messageIds).toEqual(["wamid.A"]);
  });

  it("omits the field when the channel returned no platform ids", () => {
    const status = deliveryStatusFromDurableSend(sent({ ids: [], results: [{ channel: "cli" }] }));

    expect(status).toMatchObject({ status: "sent", succeeded: true, resultCount: 1 });
    expect(status).not.toHaveProperty("messageIds");
  });

  it("keeps the ids of the payloads that went out before a later payload failed", () => {
    const status = deliveryStatusFromDurableSend(
      durableSend({
        status: "partial_failed",
        results: [{ channel: "whatsapp", messageId: "wamid.A" }],
        receipt: receipt(["wamid.A"]),
        error: new Error("second payload failed"),
        sentBeforeError: true,
      }),
    );

    expect(status).toMatchObject({
      status: "partial_failed",
      succeeded: "partial",
      error: true,
      resultCount: 1,
      messageIds: ["wamid.A"],
    });
  });

  it("omits the field on a suppressed delivery", () => {
    const status = deliveryStatusFromDurableSend(
      durableSend({
        status: "suppressed",
        results: [],
        receipt: receipt([]),
        reason: "no_visible_payload",
      }),
    );

    expect(status).toMatchObject({
      status: "suppressed",
      succeeded: true,
      reason: "no_visible_payload",
    });
    expect(status).not.toHaveProperty("messageIds");
  });

  it("stays safe on a delivery that failed before any receipt existed", () => {
    const status = deliveryStatusFromDurableSend(
      durableSend({ status: "failed", error: new Error("adapter missing"), stage: "preflight" }),
    );

    expect(status).toMatchObject({
      status: "failed",
      succeeded: false,
      error: true,
      reason: "preflight",
    });
    expect(status).not.toHaveProperty("messageIds");
  });
});

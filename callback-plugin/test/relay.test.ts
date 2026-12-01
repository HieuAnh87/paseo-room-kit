import { test } from "node:test";
import assert from "node:assert/strict";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { startRelay } from "../server/relay.ts";
const peerId = ["1".repeat(8), "1".repeat(4), "1".repeat(4), "1".repeat(4), "1".repeat(12)].join("-");
const leadId = peerId.replaceAll("1", "2");

test("registers real lifecycle name, forwards only agent identity and cleans up", async () => {
  let handler: (event: {agent: {id: string; provider: string}}) => Promise<void> = async () => {};
  const calls: string[][] = [];
  let health = 0, removed = 0, stopped = false;
  const server = {addHook(name: string, fn: typeof handler) {
    assert.equal(name, "agent.turn.after"); handler = fn; return () => {removed++;};
  }} as unknown as PluginServerContext;
  const cleanup = startRelay(server, {
    run: async (args) => {calls.push(args); return {state: "DELIVERED"};},
    publish: () => {health++;}, unpublish: () => {stopped = true;},
    delay: async () => {},
  });
  await handler({agent: {id: peerId, provider: "codex-peer"}});
  await handler({agent: {id: leadId, provider: "codex-lead"}});
  assert.deepEqual(calls, [["callback-sweep"], ["callback", "--agent-id", peerId]]);
  assert.ok(health > 0); cleanup(); assert.equal(removed, 1); assert.equal(stopped, true);
});

test("bounded event retry covers creation race but never retries uncertain delivery", async () => {
  let handler: (event: {agent: {id: string; provider: string}}) => Promise<void> = async () => {};
  let attempts = 0;
  const server = {addHook(_name: string, fn: typeof handler) {handler=fn; return () => {};}} as unknown as PluginServerContext;
  const cleanup = startRelay(server, {
    run: async (args) => args[0] === "callback-sweep" ? {} : (++attempts < 2 ? {state:"IGNORED"} : {state:"UNCERTAIN"}),
    publish: () => {}, unpublish: () => {}, delay: async () => {},
  });
  await handler({agent: {id:peerId, provider:"claude-reviewer"}});
  assert.equal(attempts, 2); cleanup();
});

test("does not publish readiness after cleanup while startup is still pending", async () => {
  let finish: (value: {}) => void = () => {};
  const startup = new Promise<{}>((resolve) => {finish = resolve;});
  let published = 0, removed = 0, unpublished = 0;
  const server = {addHook() {return () => {removed++;};}} as unknown as PluginServerContext;
  const cleanup = startRelay(server, {
    run: async () => startup,
    publish: () => {published++;}, unpublish: () => {unpublished++;}, delay: async () => {},
  });
  cleanup(); finish({});
  await startup;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(published, 0);
  assert.equal(removed, 1);
  assert.equal(unpublished, 1);
});

test("ignores non-peer providers and invalid agent identifiers", async () => {
  let handler: (event: {agent: {id: string; provider: string}}) => Promise<void> = async () => {};
  const calls: string[][] = [];
  const server = {addHook(_name: string, fn: typeof handler) {handler = fn; return () => {};}} as unknown as PluginServerContext;
  const cleanup = startRelay(server, {
    run: async (args) => {calls.push(args); return {};},
    publish: () => {}, unpublish: () => {}, delay: async () => {},
  });
  try {
    await handler({agent: {id: peerId, provider: "codex-lead"}});
    await handler({agent: {id: "not-an-agent-id", provider: "opencode-peer"}});
    assert.deepEqual(calls, [["callback-sweep"]]);
  } finally {cleanup();}
});

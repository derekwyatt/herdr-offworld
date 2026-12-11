import { test } from "node:test";
import assert from "node:assert/strict";
import { NEVER_FETCHED, NOT_FOUND_EXIT_CODE, asksSlowPlan, crashedState, fetchedState, helperArgs } from "../lib/fetch-state.js";
import { okReport } from "../lib/report.js";
import claude, { claudeAccount } from "../providers/claude.js";
import agy from "../providers/agy.js";
import pi from "../providers/pi.js";
import { NOW, read } from "./_util.js";

const reading = okReport("x", NOW - 600, [], null);
const known = { report: reading, lastGood: reading, installed: true };

test("a helper the shell cannot find means the CLI is not installed, the last good reading kept", () => {
  assert.deepEqual(fetchedState(known, claude, { code: NOT_FOUND_EXIT_CODE, stdout: "" }, NOW), { report: null, lastGood: reading, installed: false });
});

test("a failed spend helper prints nothing, which would read as 0 tokens: it shows as failing instead", () => {
  const next = fetchedState(known, pi, { code: 1, stdout: "" }, NOW);
  assert.deepEqual([next.report.status, next.report.message, next.lastGood], ["error", "Couldn't count Pi tokens", reading]);
});

test("a limits helper's output is read by its provider, whatever its exit code", () => {
  const next = fetchedState(NEVER_FETCHED, claude, { code: 0, stdout: read("claude-get-usage.max.json") }, NOW);
  assert.deepEqual([next.report.status, next.installed, next.lastGood], ["ok", true, next.report]);
});

test("a spend helper killed at its deadline is failing, with the reason and the last numbers", () => {
  const next = crashedState(known, pi, new Error("timed out"), NOW);
  assert.deepEqual([next.report.status, next.report.message, next.lastGood, next.installed], ["error", "timed out", reading, true]);
});

test("a limits helper that could not run keeps everything else it knew", () => {
  const next = crashedState(known, claude, "cannot run", NOW);
  assert.deepEqual({ ...next, report: null }, { ...known, report: null });
  assert.deepEqual([next.report.status, next.report.message, next.report.source], ["error", "cannot run", claude.helper]);
});

const HOUR_S = 3600;
const usage = read("agy-usage.json");
const tier = JSON.stringify({ jsonrpc: "2.0", result: { _meta: { antigravity: { tier: { name: "Google AI Ultra" } } } }, id: 3 });
const agyFetched = (prev, stdout, withPlan, at = NOW) => fetchedState(prev, agy, { code: 0, stdout }, at, withPlan);

test("the slow plan is asked on start and on Refresh (forced), when never asked, and once its last ask is an hour old", () => {
  const asked = (askedAt, forced = false, at = NOW) => asksSlowPlan(agy, { ...known, planAskedAt: askedAt }, at, forced);
  assert.equal(asked(NOW - 60, true), true, "forced");
  assert.equal(asked(undefined), true, "never asked");
  assert.equal(asksSlowPlan(agy, NEVER_FETCHED, NOW, false), true, "first fetch");
  assert.equal(asked(NOW - HOUR_S + 1), false, "younger than an hour");
  assert.equal(asked(NOW - HOUR_S), true, "an hour old");
  for (const p of [claude, pi]) assert.equal(asksSlowPlan(p, NEVER_FETCHED, NOW, true), false, `${p.id} has no slow plan`);
});

test("the slow part's arguments follow the provider's own, only when asked", () => {
  assert.deepEqual([helperArgs(agy, true), helperArgs(agy, false)], [["tier"], []]);
  const work = claudeAccount({ name: "Work", configDir: "~/.claude-work" }, null);
  assert.deepEqual([helperArgs(work, true), helperArgs(claude, true)], [["~/.claude-work"], []]);
});

test("a fetch without the slow part keeps the last plan, and when it is stamped", () => {
  const first = agyFetched(NEVER_FETCHED, `${usage}\n${tier}`, true, NOW - 600);
  assert.deepEqual([first.report.plan, first.planAskedAt], ["Ultra", NOW - 600]);
  const later = agyFetched(first, usage, false);
  assert.deepEqual([later.report.plan, later.lastGood.plan, later.planAskedAt, later.report.observedAt], ["Ultra", "Ultra", NOW - 600, NOW]);
});

test("an ask that finds no plan clears the badge, stamped so it is not retried every 5 minutes", () => {
  const first = agyFetched(NEVER_FETCHED, `${usage}\n${tier}`, true, NOW - 900);
  const empty = agyFetched(first, usage, true);
  assert.deepEqual([empty.report.plan, empty.lastGood.plan, empty.planAskedAt], [null, null, NOW]);
  assert.equal(agyFetched(empty, usage, false, NOW + 300).report.plan, null, "nothing older comes back");
});

test("after an error, unavailable, a crash or a missing CLI the old plan is not carried: the next fetch asks again", () => {
  const first = agyFetched(NEVER_FETCHED, `${usage}\n${tier}`, true, NOW - 900);
  const broken = [
    agyFetched(first, JSON.stringify({ problem: "unreachable" }), false, NOW - 600),
    agyFetched(first, JSON.stringify({ problem: "signed-out" }), false, NOW - 600),
    crashedState(first, agy, new Error("timed out"), NOW - 600),
    fetchedState(first, agy, { code: NOT_FOUND_EXIT_CODE, stdout: "" }, NOW - 600, false),
  ];
  for (const state of broken) {
    assert.equal(state.planAskedAt, null, state.report?.message ?? "missing");
    assert.equal(asksSlowPlan(agy, state, NOW, false), true);
    assert.equal(agyFetched(state, usage, false).report.plan, null, "never the plan from before it");
    assert.equal(agyFetched(state, usage, true).report.plan, null, "asked, none found");
  }
  assert.equal(agyFetched(broken[1], `${usage}\n${tier}`, true).report.plan, "Ultra", "a fresh ask brings it back");
});

test("a newer plan replaces the kept one; a provider without a slow plan carries nothing", () => {
  const first = agyFetched(NEVER_FETCHED, `${usage}\n${tier}`, true, NOW - 600);
  const pro = JSON.stringify({ jsonrpc: "2.0", result: { _meta: { antigravity: { tier: { name: "Google AI Pro" } } } }, id: 3 });
  assert.equal(agyFetched(first, `${usage}\n${pro}`, true).report.plan, "Pro");
  const max = fetchedState(NEVER_FETCHED, claude, { code: 0, stdout: read("claude-get-usage.max.json") }, NOW);
  const prev = { ...max, lastGood: { ...max.lastGood, plan: "Kept" } };
  const next = fetchedState(prev, claude, { code: 0, stdout: read("claude-get-usage.apikey.json") }, NOW);
  assert.equal(Object.hasOwn(next, "planAskedAt"), false);
  assert.notEqual(next.report.plan, "Kept");
});

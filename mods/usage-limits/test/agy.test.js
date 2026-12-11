import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import agy from "../providers/agy.js";
import { PROVIDERS } from "../providers/index.js";
import { segmentView } from "../lib/view.js";
import { HERE, NOW } from "./_util.js";
import { alive, run } from "./_helpers.js";

const FAKE_AGY = join(HERE, "fake-cli", "agy");
const FIXTURE = readFileSync(join(HERE, "fixtures", "agy-usage.json"), "utf8");
const T = (s) => Math.floor(Date.parse(s) / 1000);
const LATER = new Date((NOW + 3 * 86400) * 1000).toISOString();
const PASSED = new Date((NOW - 5) * 1000).toISOString();
const bucket = (id, remaining, reset = LATER) => ({ id, remaining_fraction: remaining, reset_time: reset });
const reply = (...groups) => JSON.stringify({ status: "SUCCESS", command: { name: "usage", data: { groups: groups.map((buckets) => ({ buckets })) } } });
const acpTier = (tier, id = 3) => JSON.stringify({ jsonrpc: "2.0", result: { sessionId: "s1", _meta: { antigravity: { tier } } }, id });
const rows = (r) => r.windows.map((w) => [w.id, w.short, w.long, w.percent, w.durationSec, w.offBarByDefault ?? false]);
const outcome = (r) => [r.status, r.message];

test("descriptor, and its place after Codex, before OpenCode", () => {
  assert.deepEqual([agy.id, agy.name, agy.icon, agy.helper, agy.kind], ["agy", "Antigravity", "icons/antigravity.svg", "helpers/agy-limits.sh", undefined]);
  assert.equal(agy.oneColorGlyph, undefined, "a coloured icon, drawn as an image");
  assert.deepEqual(PROVIDERS.map((p) => p.id), ["claude", "codex", "agy", "opencode", "opencode-go", "pi"]);
});

test("a real /usage reply: the weekly limits, read now, without a plan when ACP isn't there", () => {
  const r = agy.parse(FIXTURE, NOW);
  assert.deepEqual([r.status, r.plan, r.observedAt], ["ok", null, NOW]);
  assert.deepEqual(rows(r), [["gemini-weekly", "wk", "Weekly", 11, 604800, false], ["3p-weekly", "others wk", "Weekly · others", 0, 604800, true]]);
  assert.equal(r.windows[0].resetsAt, T("2026-12-02T14:35:37Z"));
});

test("ACP tier line alongside /usage gives the short plan badge", () => {
  const planFor = (tier) => agy.parse(`${FIXTURE}\n${acpTier(tier)}`, NOW).plan;
  assert.equal(planFor({ name: "Google AI Pro", id: "g1-pro-tier" }), "Pro");
  assert.equal(planFor({ name: "Google AI Ultra", id: "g1-ultra-tier" }), "Ultra");
  assert.equal(planFor({ name: "Google AI Plus", id: "g1-plus-tier" }), "Plus");
  assert.equal(planFor({ name: "Gemini Code Assist Enterprise", id: "gcp-enterprise-tier" }), "Enterprise");
  assert.equal(planFor({ name: "Gemini Code Assist for Individuals", id: "free-tier" }), "Free");
  assert.equal(planFor({ name: "", id: "free-tier" }), "Free");
  assert.equal(planFor({ name: "Gemini Code Assist for Individuals" }), "Free", "no id: the name decides");
  assert.equal(planFor({ name: "Google AI Pro for Individuals", id: "g1-pro-tier" }), "Pro for Individuals", "a paid id is never Free, whatever the name");
  assert.equal(planFor({ name: "Gemini Code Assist", id: "free-tier" }), "Free", "the free id wins over the name");
  assert.equal(planFor({ name: "Antigravity Pro Quota" }), "Pro");
  for (const odd of [null, "Pro", true, {}, { name: "  " }]) assert.equal(planFor(odd), null);
  assert.equal(agy.parse(`${FIXTURE}\n${acpTier(true, 1)}\n${acpTier({ name: "Google AI Ultra" }, 4)}`, NOW).plan, "Ultra", "initialize's tier: true is a capability, not a plan");
});

test("Gemini's and the others' buckets: Gemini first, 5h before weekly; used = 1 − remaining; others off the bar by default", () => {
  const r = agy.parse(reply([bucket("3p-weekly", 1), bucket("3p-5h", 0.5)], [bucket("gemini-weekly", 0.25), bucket("gemini-5h", 0.9)]), NOW);
  assert.deepEqual(rows(r), [
    ["gemini-5h", "5h", "5-hour", 10, 18000, false],
    ["gemini-weekly", "wk", "Weekly", 75, 604800, false],
    ["3p-5h", "others 5h", "5-hour · others", 50, 18000, true],
    ["3p-weekly", "others wk", "Weekly · others", 0, 604800, true],
  ]);
  assert.equal(r.windows[0].resetsAt, T(LATER));
  assert.equal("offBarByDefault" in r.windows[0], false, "a window on the bar keeps today's shape");
});

test("a reset that has passed keeps its time, so the bar shows a dash like any other provider", () => {
  const r = agy.parse(reply([bucket("gemini-weekly", 0.1, PASSED)]), NOW);
  assert.equal(r.windows[0].resetsAt, NOW - 5);
  assert.equal(segmentView(r.windows[0], NOW).text, "—");
});

test("no reset_time → a window without a reset", () => {
  assert.equal(agy.parse(reply([{ id: "gemini-5h", remaining_fraction: 0.5 }]), NOW).windows[0].resetsAt, null);
});

test("unknown buckets: after the known ones, by id, named from it; a third-party one stays off the bar", () => {
  const r = agy.parse(reply(["zeta", "3p-daily", "gemini-monthly", "gemini-5h", "beta-5h"].map((id) => bucket(id, 0.5))), NOW);
  assert.deepEqual(rows(r), [
    ["gemini-5h", "5h", "5-hour", 50, 18000, false],
    ["3p-daily", "others daily", "daily · others", 50, null, true],
    ["beta-5h", "beta 5h", "5-hour · beta", 50, 18000, false],
    ["gemini-monthly", "monthly", "monthly", 50, null, false],
    ["zeta", "zeta", "zeta", 50, null, false],
  ]);
});

test("odd buckets and groups are left out, never a crash or NaN%", () => {
  const odd = [null, 3, "x", {}, { id: "e", remaining_fraction: "lots" }, { remaining_fraction: 0.2 }, [0.2]];
  const text = JSON.stringify({ status: "SUCCESS", command: { data: { groups: [null, 3, {}, { buckets: "x" }, { buckets: [...odd, bucket("gemini-5h", 0.5)] }] } } });
  assert.deepEqual(agy.parse(text, NOW).windows.map((w) => w.id), ["gemini-5h"]);
  for (const none of [reply(), reply(odd), JSON.stringify({ status: "SUCCESS" }), JSON.stringify({ status: "SUCCESS", command: { data: { groups: 7 } } })]) {
    assert.deepEqual(outcome(agy.parse(none, NOW)), ["unavailable", "No limits in agy's quota"], none);
  }
});

test("what the helper ran into is said briefly", () => {
  const said = (problem) => outcome(agy.parse(JSON.stringify({ problem }), NOW));
  assert.deepEqual(said("old-version"), ["unavailable", "Needs agy 1.1.11 or newer"]);
  assert.deepEqual(said("signed-out"), ["unavailable", "Sign in to agy to see its limits"]);
  assert.deepEqual(said("unreachable"), ["error", "agy couldn't reach Antigravity"]);
  assert.deepEqual(said("new-one"), ["error", "No reply from agy"]);
});

test("agy's own error, or no reply at all → an error, its long text left out", () => {
  assert.deepEqual(outcome(agy.parse(JSON.stringify({ status: "ERROR", error: "Post https://x: refused" }), NOW)), ["error", "agy could not read usage"]);
  for (const text of ["", "\n", "garbage", "{}", "[1]"]) assert.deepEqual(outcome(agy.parse(text, NOW)), ["error", "No reply from agy"], text);
});

const tmp = (name) => mkdtempSync(join(tmpdir(), name));
const OLD = "11111111-1111-4111-8111-111111111111";
const NEW = "22222222-2222-4222-8222-222222222222";
const TIER = ["tier"];
const linesOf = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : []);

function agyHome() {
  const home = tmp("ul-agy-home-");
  mkdirSync(join(home, "brain"));
  return home;
}

function ask(env = {}, args = []) {
  const dir = tmp("ul-agy-");
  const calls = join(dir, "calls");
  const acp = join(dir, "acp");
  const cwds = join(dir, "cwds");
  const defaults = { HERDR_USAGE_AGY_BIN: FAKE_AGY, HERDR_USAGE_AGY_HOME: agyHome(), HERDR_USAGE_PROC_OPEN_DIRS: "", AGY_CALLS: calls, AGY_ACP_ASKED: acp, AGY_ACP_CWD: cwds };
  const r = run("agy-limits.sh", { ...defaults, ...env }, args);
  const acpAsked = linesOf(acp);
  assert.equal(acpAsked.some((a) => a.startsWith("session/new")), false, "session/new saves an empty conversation: never asked");
  return { ...r, calls: linesOf(calls), acp: acpAsked, cwds: linesOf(cwds) };
}

const asked = (r, what) => r.calls.some((c) => c.includes(what));
const planOf = (r) => agy.parse(r.stdout, NOW).plan;

test("helper: checks the version, then the sign-in, prints /usage, and asks acp for the tier through the oldest saved conversation", () => {
  const r = ask({}, TIER);
  assert.equal(r.status, 0);
  assert.equal(planOf(r), "Pro");
  assert.equal(r.calls.length, 4);
  assert.match(r.calls[0], /--version/);
  assert.match(r.calls[1], /--log-file \S+ models$/);
  assert.match(r.calls[2], /-p \/usage --output-format json --log-file \S+/);
  assert.match(r.calls[3], /^acp --log-file \S+/);
  assert.deepEqual(r.acp, ["initialize ", "session/list ", `session/resume ${OLD}`, `session/close ${OLD}`]);
  assert.equal(r.stdout.split("\n").filter(Boolean).length, 2, "only /usage and the resume reply, never the list of conversations");
});

test("helper: without the tier argument only /usage is asked", () => {
  const r = ask();
  assert.deepEqual([r.status, r.stdout, r.calls.length, asked(r, "acp")], [0, FIXTURE, 3, false]);
});

test("helper: a conversation an agy holds open is never resumed; the next oldest is", () => {
  const r = ask({ HERDR_USAGE_PROC_OPEN_DIRS: `/x/brain\n/x/brain/${OLD}` }, TIER);
  assert.equal(planOf(r), "Pro");
  assert.deepEqual(r.acp.slice(2), [`session/resume ${NEW}`, `session/close ${NEW}`]);
});

const listed = (id, extra) => JSON.stringify({ sessionId: id, title: "t", ...extra }).slice(1, -1);
const asListed = (...entries) => `{${entries.join("},{")}}`;

test("helper: the oldest is chosen by UTC time in byte order; an unreadable or missing updatedAt goes last", () => {
  const zulu = listed(NEW, { cwd: "/w", updatedAt: "2026-11-20T10:00:00Z" });
  const sessions = asListed(
    listed(OLD, { cwd: "/w", updatedAt: "2026-11-01T10:00:00+05:00" }),
    listed("33333333-3333-4333-8333-333333333333", { cwd: "/w" }),
    zulu,
    listed("44444444-4444-4444-8444-444444444444", { cwd: "/w", updatedAt: "nov 1" }),
  );
  for (const LANG of ["en_US.UTF-8", "C"]) {
    const r = ask({ FAKE_AGY_SESSIONS: sessions, LANG, LC_ALL: LANG }, TIER);
    assert.deepEqual(r.acp.slice(2), [`session/resume ${NEW}`, `session/close ${NEW}`], LANG);
  }
  const later = listed(OLD, { cwd: "/w", updatedAt: "2026-11-20T10:00:00.5Z" });
  const tie = ask({ FAKE_AGY_SESSIONS: asListed(later, zulu) }, TIER);
  assert.equal(tie.acp[2], `session/resume ${OLD}`, "to the second, then by id: the same one each time");
});

test("helper: the conversation is reopened in its own folder from session/list, else in HOME, never the helper's temporary one", () => {
  const home = tmp("ul-agy-cwd-home-");
  assert.deepEqual(ask({ HOME: home }, TIER).cwds, ["/w"]);
  const windows = ask({ HOME: home, FAKE_AGY: "resume-error", FAKE_AGY_SESSIONS: asListed(listed(OLD, { cwd: "C:\\work", updatedAt: "2026-11-01T10:00:00Z" })) }, TIER);
  assert.deepEqual(windows.cwds, ["C:\\\\work", "C:\\\\work"], "already escaped JSON, sent as is to resume and load");
  for (const cwd of [undefined, "", "/a\"b", "/a\\b\u0007", 7]) {
    const r = ask({ HOME: home, FAKE_AGY_SESSIONS: asListed(listed(OLD, { cwd, updatedAt: "2026-11-01T10:00:00Z" })) }, TIER);
    assert.deepEqual([r.acp[2], r.cwds], [`session/resume ${OLD}`, [home]], JSON.stringify(cwd));
  }
});

test("helper: no idle conversation, or no way to tell which are open → no tier, the limits still shown, nothing resumed", () => {
  const all = ask({ HERDR_USAGE_PROC_OPEN_DIRS: `/x/brain/${NEW}\n/x/brain/${OLD}` }, TIER);
  const none = ask({ FAKE_AGY_SESSIONS: "" }, TIER);
  const noBrain = ask({ HERDR_USAGE_AGY_HOME: tmp("ul-agy-empty-") }, TIER);
  for (const r of [all, none, noBrain]) {
    assert.deepEqual([r.status, agy.parse(r.stdout, NOW).status, planOf(r)], [0, "ok", null]);
    assert.deepEqual(r.acp, ["initialize ", "session/list "]);
  }
});

test("helper: without lsof every conversation may be in use, so none is resumed", () => {
  const bin = tmp("ul-agy-bin-");
  for (const tool of ["sh", "sed", "grep", "awk", "date", "mktemp", "sort", "cut", "head", "sleep", "rm", "cat", "dirname"]) {
    symlinkSync(spawnSync("sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout.trim(), join(bin, tool));
  }
  const { HERDR_USAGE_PROC_OPEN_DIRS: _unset, ...env } = process.env;
  const acp = join(tmp("ul-agy-"), "acp");
  const r = run("agy-limits.sh", { ...env, PATH: bin, HERDR_USAGE_AGY_BIN: FAKE_AGY, HERDR_USAGE_AGY_HOME: agyHome(), AGY_ACP_ASKED: acp }, TIER);
  assert.deepEqual([r.status, agy.parse(r.stdout, NOW).status, planOf(r)], [0, "ok", null]);
  assert.deepEqual(linesOf(acp), ["initialize ", "session/list "], "acp ran and stopped before opening any conversation");
});

test("helper: a conversation resume can't read is loaded instead", () => {
  const r = ask({ FAKE_AGY: "resume-error" }, TIER);
  assert.equal(planOf(r), "Pro");
  assert.deepEqual(r.acp.slice(2), [`session/resume ${OLD}`, `session/load ${OLD}`, `session/close ${OLD}`]);
});

test("helper: below 1.1.11, or with a version it can't read, /usage would be a prompt: never sent", () => {
  for (const version of ["1.1.10", "1.0.99", "0.9.20", "dev", ""]) {
    const r = ask({ FAKE_AGY_VERSION: version });
    assert.deepEqual([r.status, r.stdout], [0, '{"problem":"old-version"}\n'], version);
    assert.equal(asked(r, "/usage"), false, version);
  }
  for (const version of ["1.1.11", "1.2.0", "1.4.99"]) {
    const r = ask({ FAKE_AGY_VERSION: version }, TIER);
    assert.equal(r.stdout, FIXTURE, version);
    assert.equal(asked(r, "acp"), false, version);
  }
  for (const version of ["1.5.0", "2.0.0", "agy version 1.10.3 (abc)"]) {
    const r = ask({ FAKE_AGY_VERSION: version }, TIER);
    assert.equal(planOf(r), "Pro", version);
    assert.equal(asked(r, "acp"), true, version);
  }
});

test("helper: if acp fails or has no tier, the /usage limits still come through", () => {
  for (const env of [{ FAKE_AGY: "acp-error" }, { FAKE_AGY: "acp-silent" }, { FAKE_AGY_TIER: "", FAKE_AGY_TIER_ID: "" }]) {
    const r = ask(env, TIER);
    const parsed = agy.parse(r.stdout, NOW);
    assert.deepEqual([r.status, parsed.status, parsed.plan], [0, "ok", null], JSON.stringify(env));
  }
});

test("helper: signed out, /usage would open the sign-in page in the browser: never sent", () => {
  const r = ask({ FAKE_AGY: "signed-out" });
  assert.deepEqual([r.status, r.stdout, asked(r, "/usage")], [0, '{"problem":"signed-out"}\n', false]);
});

test("helper: sign-in not confirmed for another reason, /usage isn't sent either", () => {
  const r = ask({ FAKE_AGY: "offline" });
  assert.deepEqual([r.status, r.stdout, asked(r, "/usage")], [0, '{"problem":"unreachable"}\n', false]);
});

test("helper: agy's own error is passed on; nothing printed → exit 1", () => {
  assert.equal(JSON.parse(ask({ FAKE_AGY: "error" }).stdout).status, "ERROR");
  const silent = ask({ FAKE_AGY: "silent" });
  assert.deepEqual([silent.status, silent.stdout], [1, ""]);
});

for (const [step, printed] of [["hang-version", '{"problem":"unreachable"}\n'], ["hang-models", '{"problem":"unreachable"}\n'], ["hang", ""], ["hang-acp", FIXTURE]]) {
  test(`helper: ${step}: gives up within the exec limit, no leftover process or folder`, { timeout: 40000 }, () => {
    const dir = tmp("ul-agy-tmp-");
    const r = ask({ FAKE_AGY: step, TMPDIR: dir, HERDR_USAGE_AGY_DEADLINE_S: "3" }, TIER);
    assert.equal(r.stdout, printed);
    assert.ok(r.ms < 8000, `took ${r.ms} ms`);
    assert.equal(alive("sleep 61"), false, "hung agy left running");
    assert.deepEqual(readdirSync(dir), []);
  });
}

test("helper: agy missing → 127; in ~/.local/bin it counts as installed, as Herdr's PATH may not hold it", () => {
  const home = tmp("ul-home-");
  const env = { HERDR_USAGE_AGY_BIN: "/nonexistent/agy", HOME: home };
  const missing = ask(env);
  assert.deepEqual([missing.status, missing.stdout], [127, ""]);
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  mkdirSync(join(home, ".local", "fixtures"));
  copyFileSync(FAKE_AGY, join(home, ".local", "bin", "agy"));
  copyFileSync(join(HERE, "fixtures", "agy-usage.json"), join(home, ".local", "fixtures", "agy-usage.json"));
  assert.equal(planOf(ask(env, TIER)), "Pro");
});

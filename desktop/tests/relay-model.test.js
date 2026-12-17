"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { RelayAdapter, resolveProviderId } = require("../src/lib/relay-adapter");
const core = require("../src/shared/workbench-core");
const relayModels = require("../src/shared/relay-models");

test("Codex 分别显示新版 Astra 和保留的 Sol 版本", () => {
  assert.equal(core.SEATS.find((seat) => seat.id === "codex").tag, "GPT-6.3 Astra / GPT-6.2 Sol");
});

test("GPT-6.3 Astra / GPT-6.2 Sol 是中转预览的主力模型", async () => {
  const adapter = new RelayAdapter();
  const models = await adapter.models();
  const ids = models.data.map((item) => item.id);
  assert.equal(ids[0], "gpt-6.3-astra");
  assert.equal(ids[1], "gpt-6.2-sol");
  assert.ok(ids.includes("deepseek-v4.1-flash-1214"));
  assert.ok(ids.includes("minimax-m4"));
  assert.equal(adapter.getProviderPreset("gpt-6.3-astra").label, "GPT-6.3 Astra");
  assert.equal(adapter.getProviderPreset("gpt-6.2-sol").label, "GPT-6.2 Sol");
});

test("旧 Astra / Sol 配置别名归一化到当前旗舰预设", async () => {
  assert.equal(resolveProviderId("gpt-6-astra"), "gpt-6.3-astra");
  assert.equal(resolveProviderId("gpt-6.2-astra"), "gpt-6.3-astra");
  assert.equal(resolveProviderId("gpt-5.6-sol"), "gpt-6.2-sol");
  assert.equal(resolveProviderId("gpt-6.1-sol"), "gpt-6.2-sol");
  assert.equal(resolveProviderId("gpt6.1sol"), "gpt-6.2-sol");
  const result = await new RelayAdapter().preflight({ providerId: "gpt-5.6-sol" });
  assert.equal(result.ok, true);
  assert.equal(result.provider.model, "gpt-6.2-sol");
});

test("新版 Astra 只匹配目录中的独立型号，保留旧 Astra、Sol、自定义模型及路由组", () => {
  const current = "Vendor/Org/GPT-6.3-Astra-2026-12-11";
  const previous = "service/gpt-6.2-astra";
  const sol = "service/gpt-6.2-sol";
  const entries = ["custom", sol, previous, current];
  assert.equal(relayModels.families.length, 8);
  assert.deepEqual(relayModels.families.slice(0, 2).map(f => f.name), ["GPT-6.3 Astra", "GPT-6.2 Sol"]);
  assert.deepEqual(relayModels.ordered(entries), [current, previous, sol, "custom"]);
  assert.deepEqual(entries, ["custom", sol, previous, current]);
  assert.equal(relayModels.prefer(entries), current);
  for (const id of entries) assert.equal(relayModels.prefer(entries, id), id);
  assert.equal(relayModels.prefer([sol, previous]), previous);
  assert.equal(relayModels.prefer([sol]), sol);
  for (const id of [current, "GPT6.3Astra", "gpt_6_3_astra", "gpt-6.3-astra"]) {
    assert.equal(relayModels.familyFor(id)?.key, "astra");
  }
  for (const id of ["GPT-6.3-Sol", "not-gpt-6.3-astra", "gpt-6.3-astra-extra", "gpt-6.3-astra/"]) {
    assert.equal(relayModels.familyFor(id), undefined);
  }
  assert.equal(relayModels.familyFor({ id: previous, name: current })?.key, "astra62");
  assert.equal(relayModels.familyFor({ id: current, group: true }), undefined);
  for (const id of ["deepseek-v4.1-flash-1214", "deepseek/deepseek-v4.1-flash-1214", "coldcoffee/deepseek-v4.1-flash", "deepseek-flash"]) {
    assert.equal(relayModels.familyFor(id)?.key, "deepseek1214");
    assert.equal(relayModels.label(id), "DeepSeek-V4.1-Flash-1214");
  }
  for (const id of ["minimax-m4", "MiniMax-M4", "minimax4", "MiniMax-M4-Highspeed", "coldcoffee/minimax-m4-highspeed"]) {
    assert.equal(relayModels.familyFor(id)?.key, "minimax4");
    assert.equal(relayModels.label(id), "MiniMax M4");
  }
  assert.equal(relayModels.familyFor("deepseek-v4.1-flash-1017"), undefined);
  assert.deepEqual(relayModels.ordered(["custom-z", "deepseek-v4.1-flash-1214", sol]), [sol, "deepseek-v4.1-flash-1214", "custom-z"]);
});

test("GPT-6.2 展示名和回退顺序依据目录，已有选择及路由组保持原值", () => {
  const custom = { id: "other/Namespace/Model-V7", name: "原服务商的模型名字" };
  const sol = { id: "other/GPT6.2-Sol", name: "GPT6.2-Sol" };
  const astra = { id: "coldcoffee/gpt-6-2-Astra", name: "gpt-6-2-Astra" };
  const group = { id: "group/gpt-6.2-sol", name: "内部测试路由", group: true };
  const directory = [custom, sol, astra, group];
  assert.equal(relayModels.label(astra), "GPT-6.2 Astra");
  assert.equal(relayModels.label(sol), "GPT-6.2 Sol");
  assert.equal(relayModels.label(custom), custom.name);
  assert.equal(relayModels.label(group), group.name);
  assert.equal(relayModels.label("gpt-6.2-sol-engine"), "gpt-6.2-sol-engine");
  assert.equal(relayModels.prefer(directory).id, astra.id);
  assert.equal(relayModels.prefer(directory, custom.id).id, custom.id);
  assert.equal(relayModels.prefer(directory, group.id).id, group.id);
  assert.equal(relayModels.prefer(directory.filter(model => model !== astra)).id, sol.id);
  assert.equal(relayModels.prefer([]), undefined);
});

test("带服务商前缀的推荐型号只调整展示和排序，保留完整 ID", () => {
  const astra = "Vendor/GPT-6.2-Astra";
  const sol = "Vendor/GPT6.2-Sol";
  const gatewayEntry = { id: `coldcoffee/${astra}`, name: astra };
  assert.equal(relayModels.label(astra), "GPT-6.2 Astra");
  assert.equal(relayModels.label(gatewayEntry), "GPT-6.2 Astra");
  assert.equal(relayModels.label(sol), "GPT-6.2 Sol");
  assert.equal(relayModels.prefer(["Vendor/Custom", sol, astra]), astra);
  assert.equal(relayModels.prefer([gatewayEntry]), gatewayEntry);
  assert.equal(gatewayEntry.id, `coldcoffee/${astra}`);
});

test("实际响应体保留 Astra、Sol 和旧模型目录里的原始拼写", async () => {
  const ids = ["Vendor/Exact-Model", "gpt6.2-sol", "GPT-6.2-Astra", "GPT-6-Astra", "gpt-6.1-sol", "gpt-6.2-sol", "Vendor/GPT-6.2-Astra", "Vendor/Org/GPT-6.3-Astra-2026-12-11"];
  const sent = [];
  const relay = new RelayAdapter({
    mode: "openai",
    baseUrl: "https://relay.example.test/v1",
    authToken: "relay-fixture-test-key",
    wireApi: "responses",
    transport: async (requestUrl, request) => {
      if (new URL(requestUrl).pathname.endsWith("/models")) return { data: ids.map(id => ({ id })) };
      assert.equal(request.method, "POST");
      sent.push(JSON.parse(request.body));
      return { status: "completed", output: [] };
    }
  });
  assert.equal((await relay.testConnection()).models.data[2].id, ids[2]);
  assert.equal((await relay.preflight()).provider.model, ids.at(-1));
  for (const modelId of ids) await relay.submit({ modelId, goal: "测试模型选择" });
  assert.deepEqual(sent.map(request => request.model), ids);
  await assert.rejects(relay.submit({ modelId: "gpt-6.2-astra" }), /API 模型列表未包含/);
  assert.equal(sent.length, ids.length);
  const legacy = await relay.preflight({ providerId: "gpt-5.6-sol" });
  assert.equal(legacy.provider.model, "gpt-6.2-sol");
});

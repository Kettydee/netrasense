import test from "node:test";
import assert from "node:assert/strict";
import {
  classify,
  configForModel,
  modelIdsFromList,
  pickModels,
  PREFERRED_MODELS,
  responseText,
} from "../src/lib/geminiModels.ts";

test("retired and restricted models are skipped, not treated as a bad key", () => {
  assert.equal(classify(404, "models/gemini-1.5-flash is not found"), "try-next");
  assert.equal(classify(403, "PERMISSION_DENIED: model not available to new users"), "try-next");
  assert.equal(classify(429, "quota"), "try-next");
  assert.equal(classify(400, "API key not valid. Please pass a valid API key."), "bad-key");
  assert.equal(classify(401, ""), "bad-key");
  assert.equal(classify(200, ""), "ok");
});

test("only models the key can use are tried, newest first", () => {
  const listed = modelIdsFromList({
    models: [
      { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-3.8-flash-image", supportedGenerationMethods: ["generateContent"] },
      { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
      { name: "models/gemini-4.0-flash", supportedGenerationMethods: ["generateContent"] },
    ],
  });
  assert.deepEqual(pickModels(listed), [
    "gemini-3.8-flash",
    "gemini-2.5-flash",
    "gemini-4.0-flash",
  ]);
});

test("without a model list the built-in order is used", () => {
  assert.deepEqual(pickModels(null), PREFERRED_MODELS.slice(0, 4));
  assert.deepEqual(pickModels(["gemini-pro"]), PREFERRED_MODELS.slice(0, 4));
});

test("thinking settings only go to models that accept them", () => {
  const config = { maxOutputTokens: 400, thinkingConfig: { thinkingBudget: 0 } };
  assert.deepEqual(configForModel("gemini-2.5-flash", config), config);
  const newer = configForModel("gemini-3.8-flash", config);
  assert.equal(newer.thinkingConfig, undefined);
  assert.equal(newer.maxOutputTokens, 2048);
});

test("thought parts are left out of the answer", () => {
  const response = {
    candidates: [
      {
        content: {
          parts: [{ text: "thinking…", thought: true }, { text: '{"kind":' }, { text: '"money"}' }],
        },
      },
    ],
  };
  assert.equal(responseText(response), '{"kind":"money"}');
  assert.equal(responseText({}), undefined);
});

import test from "node:test";
import assert from "node:assert/strict";
import { messageUsage } from "../message-usage.mjs";

const read = usage => messageUsage({role:"assistant",usage});

test("Only assistant usage is projected; tools, credentials and billing estimates are excluded", () => {
  const usage = {input:123, output:0, cacheRead:10, cacheWrite:8, totalTokens:141,
    cost:{total:9}, metadata:"fixture", model:"demo", extra:{tokens:99}};
  assert.deepEqual(read(usage), {input:123,output:0,cacheRead:10,cacheWrite:8,totalTokens:141});
  for (const role of ["user","toolResult","system","custom",null]) {
    assert.equal(messageUsage({role,usage}), undefined);
  }
  assert.deepEqual(messageUsage({role:"assistant",content:[{type:"toolCall"}], usage:{output:1}}), {output:1});
});

test("Explicit zero is meaningful, missing, invalid and inherited counts stay unknown", () => {
  for (const bad of [null,0,"string",[],{}, Object.create({input:5}),
    {input:-1,output:"32",cacheWrite:0.01,totalTokens:Infinity,cacheRead:9007199254740992}]) {
    assert.equal(read(bad),undefined);
  }
  assert.deepEqual(read({totalTokens:0}), {totalTokens:0});
  assert.deepEqual(read({output:0}), {output:0});
});

test("Only the complete, disjoint, safe input and cache counts permit a derived total", () => {
  const parts = {input:3, output:4, cacheRead:5, cacheWrite:6};
  assert.deepEqual(read(parts), {...parts,totalTokens:18,derived:true});
  assert.deepEqual(read({...parts,total_tokens:11}), {...parts,totalTokens:11});
  assert.deepEqual(read({...parts,totalTokens:0}), {...parts,totalTokens:0});
  assert.equal(read({...parts,input:Number.MAX_SAFE_INTEGER}).totalTokens, undefined);
  assert.equal(read({...parts,cacheWrite:undefined}).totalTokens, undefined);
});

test("Inclusive prompt counts do not double-count the cache, explicit splits take precedence", () => {
  for (const [input,output] of [["input_tokens","output_tokens"],["prompt_tokens","completion_tokens"],["inputTokens","outputTokens"]]) {
    assert.deepEqual(read({[input]:123,[output]:9,cacheRead:35,cacheWrite:2}),
      {inputInclusive:123,outputInclusive:9,cacheRead:35,cacheWrite:2});
    assert.deepEqual(read({[input]:123,[output]:9,input:88,output:8}),{input:88,output:8});
  }
});

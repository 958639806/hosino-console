// Only pass recorded, nonnegative integral counts to the browser. The model and the context
// length identify neither a billable amount nor the number of tokens in an individual reply.
const valid = x => Number.isSafeInteger(x) && x >= 0;
export function messageUsage(m) {
  if (m?.role !== "assistant") return undefined;
  const u=m.usage;
  if(!u || typeof u!=="object" || Array.isArray(u))return undefined;
  const keys={
    totalTokens:["totalTokens","total_tokens"],input:["input"],output:["output"],
    cacheRead:["cacheRead"],cacheWrite:["cacheWrite"],
    inputInclusive:["input_tokens","prompt_tokens","inputTokens"],
    outputInclusive:["output_tokens","completion_tokens","outputTokens"]
  };
  const out={};
  for(const [key,aliases] of Object.entries(keys)){
    const found=aliases.find(k=>Object.hasOwn(u,k)&&valid(u[k]));
    if(found)out[key]=u[found];
  }
  if(out.input!==undefined)delete out.inputInclusive;
  if(out.output!==undefined)delete out.outputInclusive;
  if(!valid(out.totalTokens)&&[out.input,out.output,out.cacheRead,out.cacheWrite].every(valid)){
    const sum=out.input+out.output+out.cacheRead+out.cacheWrite;
    if(valid(sum)){out.totalTokens=sum;out.derived=true}
  }
  return Object.keys(out).length?out:undefined;
}

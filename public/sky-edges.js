// Only draw relationships that can be explained from the visible nodes. A topic
// match is not evidence that a memory caused an opinion or that two people met.
export function skyEdges(nodes) {
  const seen = new Set(), buckets = new Map(), possible = [];
  function add(key, node, label, priority) {
    if (!key) return;
    const previous = buckets.get(key);
    if (previous) {
      const cross = previous.kind !== node.kind;
      possible.push({
        from: previous.id, to: node.id,
        reason: label, rank: cross && key.startsWith("t:") ? 0 : priority,
      });
    }
    buckets.set(key, node);
  }
  // Neighbours in time suffice for each thread. No cliques in busy groups.
  const ordered = [...nodes].sort((a,b) => (b.at || 0) - (a.at || 0));
  for (const node of ordered) {
    if (!node.id || seen.has(node.id)) continue;
    seen.add(node.id);
    if (node.subject && !node.inferred && node.subjectType !== "unknown") {
      const isGroup = node.subjectType === "group";
      add("s:" + node.subject, node, isGroup ? "来自同一个群" : "同一位朋友", isGroup ? 3 : 1);
    }
    if (node.group) add("g:" + node.group, node, "来自同一个群", 3);
    for (const id of new Set(node.topics || [])) {
      if (!id) continue;
      const label = node.topicLabels?.[id] || (node.topics[0] === id ? node.topic : "");
      add("t:" + id, node, label ? "共同话题 · " + label : "共同话题", 2);
    }
  }
  const result = [], used = new Set(), degree = new Map();
  for (const {from,to,reason} of possible.sort((a,b) => a.rank - b.rank)) {
    const key = JSON.stringify([from, to]);
    if (used.has(key) || (degree.get(from) || 0) >= 3 || (degree.get(to) || 0) >= 3) continue;
    result.push({from,to,reason});
    used.add(key);
    for (const id of [from,to]) degree.set(id,(degree.get(id) || 0)+1);
    if (result.length >= seen.size) break;
  }
  return result;
}

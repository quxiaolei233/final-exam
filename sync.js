// Postgres 的 jsonb 会重排键。对象按字段比较，题序等数组保留顺序。
export function equal(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
}

function mergeMap(base, local, remote, resolve) {
  const out = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const a = local[key], b = remote[key], old = base[key];
    const value = equal(a, b) || equal(b, old) ? a : equal(a, old) ? b : resolve(a, b, old, key);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// 同一次练习里，逐题合并两端改动。不同试卷或互相矛盾的提交需要本人选择。
function combineRun(a, b, base) {
  if (!a || !b || a.attempt !== b.attempt || !equal(a.ids, b.ids)) return null;
  const old = base?.attempt === a.attempt ? base : null;
  const answer = (r, id) => [r?.picks[id] || '', r?.submitted.includes(id) || false];
  const run = {...a, picks:{}, submitted:[], flags:[], finished:a.finished || b.finished};
  if (a.index === old?.index) run.index = b.index;
  for (const id of a.ids) {
    const left = answer(a, id), right = answer(b, id), before = answer(old, id);
    if (!equal(left, right) && !equal(left, before) && !equal(right, before)) return null;
    const choice = equal(left, before) ? right : left;
    if ((a.finished && !equal(choice, left)) || (b.finished && !equal(choice, right))) return null;
    if (choice[0]) run.picks[id] = choice[0];
    if (choice[1]) run.submitted.push(id);
    const flag = a.flags.includes(id);
    if (flag === !!old?.flags.includes(id) ? b.flags.includes(id) : flag) run.flags.push(id);
  }
  return run;
}

export function reconcile(base, local, remote, side) {
  const conflicts = [];
  const mistakes = mergeMap(base.mistakes, local.mistakes, remote.mistakes, (a,b) => {
    // 一边移出、另一边重新答错，保留刚更新的记录。未改动的旧记录不会复活。
    if (!a || !b) return a || b;
    return {...(a.wrongAt >= b.wrongAt ? a : b), count:Math.max(a.count,b.count),
      fixedAt:Math.max(a.fixedAt,b.fixedAt)};
  });
  const runs = mergeMap(base.runs, local.runs, remote.runs, (a,b,old,key) => {
    const combined = combineRun(a,b,old);
    if (combined) return combined;
    conflicts.push(key);
    return side === 'local' ? a : b;
  });
  const last = local.last !== base.last ? local.last : remote.last;
  return {progress:{mistakes,runs,last:runs[last] ? last : null}, conflicts};
}

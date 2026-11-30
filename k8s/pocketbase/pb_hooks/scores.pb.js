/// <reference path="../pb_data/types.d.ts" />
// Server-side checks for leaderboard submissions (PocketBase >= 0.23 hooks).
// The client is untrusted: recompute pct, bound the numbers, clean the
// nickname. Handlers run in isolated VMs, so keep all logic inside the
// callback (no top-level helpers or constants).
onRecordCreateRequest((e) => {
  const score = e.record.getInt("score");
  const total = e.record.getInt("total");

  if (total < 1 || total > 200) {
    throw new BadRequestError("total out of range");
  }
  if (score < 0 || score > total) {
    throw new BadRequestError("score out of range");
  }

  e.record.set("pct", Math.round((score / total) * 100));

  const nickname = String(e.record.getString("nickname") || "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 32);
  e.record.set("nickname", nickname || "Anonymous");

  e.next();
}, "scores");

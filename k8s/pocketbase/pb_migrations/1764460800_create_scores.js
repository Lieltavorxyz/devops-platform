/// <reference path="../pb_data/types.d.ts" />
// PocketBase >= 0.23 migration API. Creates the leaderboard collection if it
// does not exist yet. Keep `category` values in sync with
// src/apps/quiz/data/quizData.js (a unit test checks this).
migrate((app) => {
  // A `scores` collection from the old 0.22 setup would have a different
  // schema (free-text category, required score/pct that reject 0). An empty
  // one is replaced; one holding records stops the migration loudly instead
  // of silently keeping the old schema.
  let existing = null;
  try {
    existing = app.findCollectionByNameOrId("scores");
  } catch (_) {
    // not found: create it below
  }
  if (existing) {
    if (app.countRecords("scores") > 0) {
      throw new Error(
        "scores collection already has records with the old schema; migrate it by hand (see docs/runbooks/pocketbase.md)",
      );
    }
    app.delete(existing);
  }

  const collection = new Collection({
    type: "base",
    name: "scores",
    // Public leaderboard: anyone can read and submit. Submissions are
    // validated and normalised by pb_hooks/scores.pb.js; nobody can edit or
    // delete through the API.
    listRule: "",
    viewRule: "",
    createRule: "",
    updateRule: null,
    deleteRule: null,
    fields: [
      {
        name: "category",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["terraform", "kubernetes", "eks-aws", "cicd-gitops", "architecture", "observability"],
      },
      {
        name: "difficulty",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["easy", "normal", "hard", "expert"],
      },
      // `required` on a number field rejects 0, so score and pct are optional
      // here and range-checked in the hook instead.
      { name: "score", type: "number", required: false, onlyInt: true, min: 0, max: 200 },
      { name: "total", type: "number", required: true, onlyInt: true, min: 1, max: 200 },
      { name: "pct", type: "number", required: false, onlyInt: true, min: 0, max: 100 },
      { name: "nickname", type: "text", required: false, max: 32 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ],
    indexes: [
      "CREATE INDEX idx_scores_board ON scores (category, difficulty, pct DESC, score DESC)",
    ],
  });

  app.save(collection);
}, (app) => {
  try {
    app.delete(app.findCollectionByNameOrId("scores"));
  } catch (_) {
    // nothing to roll back
  }
});

/// <reference path="../pb_data/types.d.ts" />

// users.google_sub — the Google account an account is linked to
// (INV-ACCOUNT-029). Hidden, so no API response carries it, and unique where
// set, so one Google account can never reach two accounts.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new TextField({
    id: "text_google_sub", name: "google_sub", hidden: true,
    required: false, system: false, presentable: false, max: 0, min: 0, pattern: ""
  }));
  users.addIndex("idx_users_google_sub", true, "google_sub", "google_sub != ''");
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.removeIndex("idx_users_google_sub");
  users.fields.removeById("text_google_sub");
  app.save(users);
});

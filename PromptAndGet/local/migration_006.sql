ALTER TABLE profiles ADD COLUMN demo_meta_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(demo_meta_json));

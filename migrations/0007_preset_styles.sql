ALTER TABLE remix_presets ADD COLUMN style TEXT NOT NULL DEFAULT 'classic'
  CHECK (style IN ('classic', 'slowed-reverb', 'nightcore'));
ALTER TABLE remix_presets ADD COLUMN reverb INTEGER NOT NULL DEFAULT 0
  CHECK (reverb BETWEEN 0 AND 100);

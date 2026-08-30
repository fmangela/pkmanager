-- pkmanager 手工索引（Prisma 无法表达的索引，migrate dev 后执行）
-- 源: docs/prisma-schema-draft.prisma NOTES + 活库 pg_dump

-- GIN 索引（JSONB 全文）
CREATE INDEX IF NOT EXISTS idx_bank_pokemon_json    ON bank_pokemon      USING gin (pokemon_json);
CREATE INDEX IF NOT EXISTS idx_box_pokemon_json     ON save_box_pokemon  USING gin (pokemon_json);

-- 部分索引（Prisma 6 不支持 @@index(where:)）
CREATE INDEX IF NOT EXISTS idx_bank_user_shiny      ON bank_pokemon      (user_id, is_shiny)       WHERE is_shiny = TRUE;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user  ON refresh_tokens    (user_id)                 WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash  ON refresh_tokens    (token_hash)              WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_device ON refresh_tokens   (user_id, device_id)      WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_wonder_cards_species ON wonder_cards      (species_id)              WHERE species_id IS NOT NULL;

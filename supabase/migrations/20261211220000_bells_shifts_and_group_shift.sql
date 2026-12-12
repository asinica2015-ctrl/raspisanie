ALTER TABLE bells DROP CONSTRAINT IF EXISTS bells_slot_check;
ALTER TABLE bells ADD CONSTRAINT bells_slot_check CHECK (slot BETWEEN 0 AND 15);
ALTER TABLE bells ADD COLUMN IF NOT EXISTS shift int NOT NULL DEFAULT 1 CHECK (shift IN (1,2));
-- Смена группы: 0 любая, 1 первая, 2 вторая
ALTER TABLE groups ADD COLUMN IF NOT EXISTS shift int NOT NULL DEFAULT 0 CHECK (shift IN (0,1,2));

-- Estado transaccional de la aplicación. Importar después de 001_app_gym.sql.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS app_gym_state (
    id TINYINT UNSIGNED PRIMARY KEY,
    schema_version SMALLINT UNSIGNED NOT NULL,
    is_demo BOOLEAN NOT NULL,
    payload JSON NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    CHECK (id = 1),
    CHECK (is_demo IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Identificadores estables de la API. Las claves InnoDB internas se conservan.
ALTER TABLE gym_sites
    ADD COLUMN app_site_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD UNIQUE KEY uq_gym_sites_app_site (app_site_id);

ALTER TABLE training_slots
    ADD COLUMN app_slot_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD UNIQUE KEY uq_training_slots_app_slot (app_slot_id);

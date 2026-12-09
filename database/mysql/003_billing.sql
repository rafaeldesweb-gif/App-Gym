-- Identificadores y estados conciliados por App-Gym. Aplicar después de 002_runtime.sql.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

ALTER TABLE membership_plans
    ADD COLUMN app_plan_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN billing_site_id BIGINT UNSIGNED NULL,
    ADD COLUMN valid_from DATETIME(6) NULL,
    ADD COLUMN valid_until DATETIME(6) NULL,
    ADD UNIQUE KEY uq_membership_plans_app_id (app_plan_id),
    ADD CONSTRAINT fk_plan_billing_site FOREIGN KEY (gym_id, billing_site_id) REFERENCES gym_sites (gym_id, id);

ALTER TABLE memberships
    ADD COLUMN app_provider_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD UNIQUE KEY uq_memberships_app_provider (app_provider_id),
    MODIFY status ENUM('pending','trialing','active','past_due','paused','cancelled','expired','unpaid','refunded','disputed') NOT NULL;

ALTER TABLE billing_invoices
    ADD COLUMN amount_paid_minor INT UNSIGNED NOT NULL DEFAULT 0;

ALTER TABLE payments
    ADD COLUMN stripe_intent_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD INDEX idx_app_payments_intent (stripe_intent_id),
    MODIFY status ENUM('pending','processing','succeeded','failed','cancelled','partially_refunded','refunded','disputed') NOT NULL;

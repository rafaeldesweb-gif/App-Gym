-- App-Gym. Importar en una base vacía seleccionada en phpMyAdmin.
-- MySQL 8.0.16+ o MariaDB 10.4+. Fechas operativas en UTC.
-- Los UUID de Supabase Auth se guardan como referencias externas, sin credenciales.
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE gyms (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Europe/Madrid',
    currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'EUR',
    status ENUM('active','suspended') NOT NULL DEFAULT 'active',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_sites (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    address VARCHAR(255) NULL,
    contact JSON NULL,
    opening_hours JSON NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (gym_id, id),
    FOREIGN KEY (gym_id) REFERENCES gyms (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_users (
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status ENUM('invited','active','suspended','closed') NOT NULL DEFAULT 'invited',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (gym_id, user_id),
    KEY (user_id, status),
    FOREIGN KEY (gym_id) REFERENCES gyms (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_site_roles (
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role ENUM('member','trainer','admin') NOT NULL,
    PRIMARY KEY (gym_id, site_id, user_id, role),
    KEY (user_id, gym_id, role),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE platform_superadmins (
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    granted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_site_capabilities (
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    capability ENUM('approve_nutrition','moderate_stories','publish_content','export_billing') NOT NULL,
    granted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (gym_id, site_id, user_id, capability),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trainer_assignments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    trainer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    starts_at DATETIME(6) NOT NULL,
    ends_at DATETIME(6) NULL,
    KEY (gym_id, site_id, trainer_id, member_id, ends_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, trainer_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (member_id <> trainer_id),
    CHECK (ends_at IS NULL OR ends_at > starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE privacy_choices (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    purpose ENUM('progress','coach_sharing','stories','marketing') NOT NULL,
    decision ENUM('granted','withdrawn') NOT NULL,
    notice_version VARCHAR(40) NOT NULL,
    recorded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY (gym_id, user_id, purpose, recorded_at, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_media (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    owner_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    bucket ENUM('gym-public','gym-private') NOT NULL,
    object_key VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    media_kind ENUM('image','video') NOT NULL,
    status ENUM('pending','ready','rejected','deleted') NOT NULL DEFAULT 'pending',
    alt_text VARCHAR(255) NULL,
    source_url VARCHAR(1000) NULL,
    creator_credit VARCHAR(255) NULL,
    license_code VARCHAR(100) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (bucket, object_key),
    UNIQUE (gym_id, id),
    FOREIGN KEY (gym_id) REFERENCES gyms (id),
    FOREIGN KEY (gym_id, owner_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gym_home_content (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    media_id BIGINT UNSIGNED NULL,
    kind ENUM('hero','gallery','video','announcement') NOT NULL,
    title VARCHAR(180) NOT NULL,
    description TEXT NULL,
    display_order INT UNSIGNED NOT NULL DEFAULT 0,
    published_at DATETIME(6) NULL,
    KEY (gym_id, site_id, published_at, display_order),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, media_id) REFERENCES gym_media (gym_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stories (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    author_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    media_id BIGINT UNSIGNED NOT NULL,
    caption VARCHAR(280) NULL,
    status ENUM('pending','published','hidden','expired','deleted') NOT NULL DEFAULT 'pending',
    published_at DATETIME(6) NULL,
    expires_at DATETIME(6) NULL,
    UNIQUE (gym_id, id),
    KEY (gym_id, site_id, status, expires_at),
    KEY (status, expires_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, author_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, media_id) REFERENCES gym_media (gym_id, id),
    CHECK ((published_at IS NULL AND expires_at IS NULL) OR
           (published_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at > published_at)),
    CHECK (status <> 'published' OR published_at IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE story_reports (
    gym_id BIGINT UNSIGNED NOT NULL,
    story_id BIGINT UNSIGNED NOT NULL,
    reporter_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    reason VARCHAR(255) NOT NULL,
    status ENUM('open','dismissed','resolved') NOT NULL DEFAULT 'open',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (gym_id, story_id, reporter_id),
    KEY (gym_id, status, created_at),
    FOREIGN KEY (gym_id, story_id) REFERENCES stories (gym_id, id),
    FOREIGN KEY (gym_id, reporter_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE membership_plans (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    price_minor INT UNSIGNED NOT NULL,
    currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    billing_interval ENUM('one_time','week','month','year') NOT NULL,
    interval_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    stripe_price_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (gym_id, id),
    UNIQUE (gym_id, stripe_price_id),
    FOREIGN KEY (gym_id) REFERENCES gyms (id),
    CHECK (interval_count > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stripe_customers (
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    stripe_customer_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    PRIMARY KEY (gym_id, user_id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE memberships (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    billing_site_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    plan_id BIGINT UNSIGNED NOT NULL,
    stripe_subscription_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
    status ENUM('pending','trialing','active','past_due','paused','cancelled','expired') NOT NULL,
    period_start DATETIME(6) NULL,
    period_end DATETIME(6) NULL,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (gym_id, id),
    UNIQUE (gym_id, id, member_id, billing_site_id),
    KEY (gym_id, member_id, status, period_end),
    KEY (gym_id, billing_site_id, status, period_end),
    FOREIGN KEY (gym_id, billing_site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, plan_id) REFERENCES membership_plans (gym_id, id),
    CHECK (period_end IS NULL OR period_start IS NULL OR period_end > period_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE billing_invoices (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    billing_site_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    membership_id BIGINT UNSIGNED NULL,
    stripe_invoice_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
    status ENUM('draft','open','paid','void','uncollectible') NOT NULL,
    amount_due_minor INT UNSIGNED NOT NULL,
    currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    due_at DATETIME(6) NULL,
    issued_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (gym_id, id, member_id, billing_site_id, currency),
    KEY (gym_id, member_id, status, due_at),
    KEY (gym_id, billing_site_id, status, due_at),
    FOREIGN KEY (gym_id, billing_site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, membership_id, member_id, billing_site_id)
        REFERENCES memberships (gym_id, id, member_id, billing_site_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    billing_site_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    invoice_id BIGINT UNSIGNED NULL,
    membership_id BIGINT UNSIGNED NULL,
    provider ENUM('stripe','cash','bank_transfer') NOT NULL,
    provider_payment_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    status ENUM('pending','processing','succeeded','failed','cancelled','partially_refunded','refunded') NOT NULL,
    amount_minor INT UNSIGNED NOT NULL,
    currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    settled_at DATETIME(6) NULL,
    UNIQUE (provider, provider_payment_id),
    UNIQUE (gym_id, id, currency),
    KEY (gym_id, member_id, created_at),
    KEY (gym_id, billing_site_id, status, settled_at),
    FOREIGN KEY (gym_id, billing_site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, membership_id, member_id, billing_site_id)
        REFERENCES memberships (gym_id, id, member_id, billing_site_id),
    FOREIGN KEY (gym_id, invoice_id, member_id, billing_site_id, currency)
        REFERENCES billing_invoices (gym_id, id, member_id, billing_site_id, currency),
    CHECK (provider <> 'stripe' OR provider_payment_id IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payment_refunds (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    payment_id BIGINT UNSIGNED NOT NULL,
    provider_refund_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL UNIQUE,
    status ENUM('pending','succeeded','failed','cancelled') NOT NULL,
    amount_minor INT UNSIGNED NOT NULL,
    currency CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (gym_id, payment_id, currency) REFERENCES payments (gym_id, id, currency),
    CHECK (amount_minor > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE stripe_events (
    provider_event_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    event_type VARCHAR(120) NOT NULL,
    provider_created_at DATETIME(6) NOT NULL,
    received_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    processed_at DATETIME(6) NULL,
    KEY (processed_at, received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trainer_availability (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    trainer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    weekday TINYINT UNSIGNED NOT NULL COMMENT 'ISO: lunes = 1',
    starts_local TIME NOT NULL,
    ends_local TIME NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    effective_from DATE NOT NULL,
    effective_until DATE NULL,
    KEY (gym_id, site_id, trainer_id, weekday, effective_from),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, trainer_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (weekday BETWEEN 1 AND 7),
    CHECK (starts_local >= '00:00:00' AND ends_local <= '24:00:00' AND ends_local > starts_local),
    CHECK (effective_until IS NULL OR effective_until >= effective_from)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE trainer_blackouts (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    trainer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    starts_at DATETIME(6) NOT NULL,
    ends_at DATETIME(6) NOT NULL,
    KEY (gym_id, trainer_id, starts_at, ends_at),
    FOREIGN KEY (gym_id, trainer_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (ends_at > starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE training_slots (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    trainer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    kind ENUM('personal','group') NOT NULL,
    title VARCHAR(150) NOT NULL,
    starts_at DATETIME(6) NOT NULL,
    ends_at DATETIME(6) NOT NULL,
    capacity SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    status ENUM('open','cancelled','completed') NOT NULL DEFAULT 'open',
    UNIQUE (gym_id, id),
    KEY (gym_id, site_id, status, starts_at),
    KEY (gym_id, trainer_id, starts_at, ends_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, trainer_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (ends_at > starts_at),
    CHECK (capacity > 0 AND (kind <> 'personal' OR capacity = 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE bookings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    slot_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status ENUM('confirmed','waitlisted','cancelled','attended','no_show') NOT NULL,
    requested_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    UNIQUE (gym_id, slot_id, member_id),
    KEY (gym_id, slot_id, status, requested_at, id),
    KEY (gym_id, member_id, status),
    FOREIGN KEY (gym_id, slot_id) REFERENCES training_slots (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE checkins (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    method ENUM('manual','qr') NOT NULL,
    idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    checked_in_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (gym_id, idempotency_key),
    KEY (gym_id, site_id, checked_in_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE exercises (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(160) NOT NULL,
    movement_notes TEXT NOT NULL,
    muscle_group VARCHAR(100) NOT NULL,
    equipment VARCHAR(100) NULL,
    level ENUM('beginner','intermediate','advanced') NULL,
    source_name VARCHAR(80) NOT NULL,
    source_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_url VARCHAR(1000) NULL,
    license_code VARCHAR(100) NOT NULL,
    animation_id BIGINT UNSIGNED NULL,
    poster_id BIGINT UNSIGNED NULL,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (gym_id, id),
    UNIQUE (gym_id, source_name, source_id),
    KEY (gym_id, is_published, muscle_group, equipment, level),
    FOREIGN KEY (gym_id) REFERENCES gyms (id),
    FOREIGN KEY (gym_id, animation_id) REFERENCES gym_media (gym_id, id),
    FOREIGN KEY (gym_id, poster_id) REFERENCES gym_media (gym_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE workout_plans (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    version_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    revision SMALLINT UNSIGNED NOT NULL,
    trainer_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(150) NOT NULL,
    goal VARCHAR(100) NOT NULL,
    level ENUM('beginner','intermediate','advanced') NOT NULL,
    published_at DATETIME(6) NULL,
    UNIQUE (gym_id, id),
    UNIQUE (gym_id, version_key, revision),
    FOREIGN KEY (gym_id, trainer_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (revision > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE workout_plan_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    plan_id BIGINT UNSIGNED NOT NULL,
    exercise_id BIGINT UNSIGNED NOT NULL,
    day_number SMALLINT UNSIGNED NOT NULL,
    display_order SMALLINT UNSIGNED NOT NULL,
    set_count SMALLINT UNSIGNED NOT NULL,
    repetitions_min SMALLINT UNSIGNED NULL,
    repetitions_max SMALLINT UNSIGNED NULL,
    duration_seconds INT UNSIGNED NULL,
    rest_seconds SMALLINT UNSIGNED NULL,
    target_rpe DECIMAL(3,1) NULL,
    instructions TEXT NULL,
    UNIQUE (gym_id, plan_id, day_number, display_order),
    FOREIGN KEY (gym_id, plan_id) REFERENCES workout_plans (gym_id, id),
    FOREIGN KEY (gym_id, exercise_id) REFERENCES exercises (gym_id, id),
    CHECK (day_number > 0 AND set_count > 0),
    CHECK ((repetitions_min IS NOT NULL AND repetitions_min > 0 AND repetitions_max IS NOT NULL
            AND repetitions_max >= repetitions_min) OR
           (repetitions_min IS NULL AND repetitions_max IS NULL AND duration_seconds IS NOT NULL)),
    CHECK (duration_seconds IS NULL OR duration_seconds > 0),
    CHECK (target_rpe IS NULL OR target_rpe BETWEEN 1 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE workout_assignments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    plan_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    assigned_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NULL,
    assigned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (gym_id, id, member_id),
    KEY (gym_id, member_id, starts_on),
    FOREIGN KEY (gym_id, plan_id) REFERENCES workout_plans (gym_id, id),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, assigned_by) REFERENCES gym_users (gym_id, user_id),
    CHECK (ends_on IS NULL OR ends_on >= starts_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE workout_sessions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    assignment_id BIGINT UNSIGNED NULL,
    started_at DATETIME(6) NOT NULL,
    finished_at DATETIME(6) NULL,
    UNIQUE (gym_id, id),
    KEY (gym_id, member_id, started_at),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, assignment_id, member_id) REFERENCES workout_assignments (gym_id, id, member_id),
    CHECK (finished_at IS NULL OR finished_at >= started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE workout_sets (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    session_id BIGINT UNSIGNED NOT NULL,
    exercise_id BIGINT UNSIGNED NOT NULL,
    set_number SMALLINT UNSIGNED NOT NULL,
    repetitions SMALLINT UNSIGNED NULL,
    load_kg DECIMAL(7,3) UNSIGNED NULL,
    duration_seconds INT UNSIGNED NULL,
    effort DECIMAL(3,1) NULL,
    UNIQUE (gym_id, session_id, exercise_id, set_number),
    FOREIGN KEY (gym_id, session_id) REFERENCES workout_sessions (gym_id, id),
    FOREIGN KEY (gym_id, exercise_id) REFERENCES exercises (gym_id, id),
    CHECK (set_number > 0),
    CHECK (repetitions IS NOT NULL OR duration_seconds IS NOT NULL),
    CHECK (effort IS NULL OR effort BETWEEN 1 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE progress_entries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    measured_at DATETIME(6) NOT NULL,
    weight_kg DECIMAL(6,3) UNSIGNED NULL,
    waist_cm DECIMAL(5,2) UNSIGNED NULL,
    height_cm DECIMAL(5,2) UNSIGNED NULL,
    private_photo_id BIGINT UNSIGNED NULL,
    KEY (gym_id, member_id, measured_at),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, private_photo_id) REFERENCES gym_media (gym_id, id),
    CHECK (weight_kg IS NOT NULL OR waist_cm IS NOT NULL OR height_cm IS NOT NULL OR private_photo_id IS NOT NULL),
    CHECK (weight_kg IS NULL OR weight_kg > 0),
    CHECK (waist_cm IS NULL OR waist_cm > 0),
    CHECK (height_cm IS NULL OR height_cm BETWEEN 50 AND 300)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recipes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(180) NOT NULL,
    servings SMALLINT UNSIGNED NOT NULL,
    prep_minutes SMALLINT UNSIGNED NOT NULL,
    cook_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    hero_media_id BIGINT UNSIGNED NULL,
    allergen_codes JSON NOT NULL,
    diet_tags JSON NOT NULL,
    nutrition_per_serving JSON NULL,
    nutrition_source VARCHAR(255) NULL,
    published_at DATETIME(6) NULL,
    UNIQUE (gym_id, id),
    FOREIGN KEY (gym_id) REFERENCES gyms (id),
    FOREIGN KEY (gym_id, hero_media_id) REFERENCES gym_media (gym_id, id),
    CHECK (servings > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recipe_ingredients (
    gym_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    display_order SMALLINT UNSIGNED NOT NULL,
    name VARCHAR(150) NOT NULL,
    quantity DECIMAL(9,3) UNSIGNED NOT NULL,
    unit VARCHAR(30) NOT NULL,
    grams DECIMAL(9,3) UNSIGNED NULL,
    fdc_id BIGINT UNSIGNED NULL,
    PRIMARY KEY (gym_id, recipe_id, display_order),
    FOREIGN KEY (gym_id, recipe_id) REFERENCES recipes (gym_id, id),
    CHECK (quantity > 0),
    CHECK (grams IS NULL OR grams > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE recipe_steps (
    gym_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    step_number SMALLINT UNSIGNED NOT NULL,
    instructions TEXT NOT NULL,
    minutes SMALLINT UNSIGNED NULL,
    media_id BIGINT UNSIGNED NULL,
    PRIMARY KEY (gym_id, recipe_id, step_number),
    FOREIGN KEY (gym_id, recipe_id) REFERENCES recipes (gym_id, id),
    FOREIGN KEY (gym_id, media_id) REFERENCES gym_media (gym_id, id),
    CHECK (step_number > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_plans (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    version_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    revision SMALLINT UNSIGNED NOT NULL,
    creator_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(150) NOT NULL,
    goal ENUM('gain','maintain','lose','general') NOT NULL,
    published_at DATETIME(6) NULL,
    UNIQUE (gym_id, id),
    UNIQUE (gym_id, version_key, revision),
    FOREIGN KEY (gym_id, creator_id) REFERENCES gym_users (gym_id, user_id),
    CHECK (revision > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_plan_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    plan_id BIGINT UNSIGNED NOT NULL,
    recipe_id BIGINT UNSIGNED NOT NULL,
    day_number SMALLINT UNSIGNED NOT NULL,
    local_time TIME NOT NULL,
    meal_slot ENUM('breakfast','lunch','dinner','snack') NOT NULL,
    servings DECIMAL(6,2) UNSIGNED NOT NULL,
    KEY (gym_id, plan_id, day_number, local_time),
    FOREIGN KEY (gym_id, plan_id) REFERENCES meal_plans (gym_id, id),
    FOREIGN KEY (gym_id, recipe_id) REFERENCES recipes (gym_id, id),
    CHECK (day_number > 0 AND servings > 0),
    CHECK (local_time >= '00:00:00' AND local_time < '24:00:00')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE meal_plan_assignments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    plan_id BIGINT UNSIGNED NOT NULL,
    assigned_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NULL,
    timezone VARCHAR(64) NOT NULL,
    assigned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY (gym_id, member_id, starts_on),
    FOREIGN KEY (gym_id, member_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, assigned_by) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, plan_id) REFERENCES meal_plans (gym_id, id),
    CHECK (ends_on IS NULL OR ends_on >= starts_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notification_preferences (
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    category ENUM('booking','billing','training','nutrition','announcements') NOT NULL,
    channel ENUM('email','web_push') NOT NULL,
    enabled BOOLEAN NOT NULL,
    PRIMARY KEY (gym_id, user_id, category, channel),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE web_push_subscriptions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    endpoint_hash BINARY(32) NOT NULL,
    subscription_ciphertext BLOB NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL,
    UNIQUE (gym_id, endpoint_hash),
    KEY (gym_id, user_id, revoked_at),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    event_code VARCHAR(80) NOT NULL,
    event_key VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    entity_id BIGINT UNSIGNED NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    read_at DATETIME(6) NULL,
    UNIQUE (gym_id, id, user_id),
    UNIQUE (gym_id, user_id, event_key),
    KEY (gym_id, user_id, read_at, created_at),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE job_outbox (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NOT NULL,
    kind VARCHAR(80) NOT NULL,
    dedupe_key VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    payload JSON NOT NULL,
    status ENUM('pending','processing','done','cancelled','dead') NOT NULL DEFAULT 'pending',
    scheduled_at DATETIME(6) NOT NULL,
    lease_until DATETIME(6) NULL,
    lease_token CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (gym_id, dedupe_key),
    KEY (status, scheduled_at, id),
    KEY (status, lease_until, id),
    FOREIGN KEY (gym_id) REFERENCES gyms (id),
    CHECK ((status = 'processing' AND lease_until IS NOT NULL AND lease_token IS NOT NULL) OR
           (status <> 'processing' AND lease_until IS NULL AND lease_token IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    gym_id BIGINT UNSIGNED NULL,
    actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    action_code VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(128) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    KEY (gym_id, created_at),
    FOREIGN KEY (gym_id) REFERENCES gyms (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

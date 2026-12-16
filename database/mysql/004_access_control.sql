-- Credenciales QR revocables y registro de acceso/fichaje de App-Gym.
-- El valor QR nunca se almacena: solo se conserva el identificador de la
-- credencial y el servidor valida la firma con ACCESS_QR_SIGNING_KEY.

CREATE TABLE access_credentials (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    label VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (gym_id, id),
    KEY (gym_id, site_id, user_id, is_active),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE access_events (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    kind ENUM('member_entry','member_exit','staff_entry','staff_exit') NOT NULL,
    method ENUM('qr','manual') NOT NULL,
    credential_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    device_id VARCHAR(80) NULL,
    idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
    actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    note VARCHAR(240) NULL,
    occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (gym_id, id),
    UNIQUE KEY access_events_idempotency (gym_id, idempotency_key),
    KEY (gym_id, site_id, occurred_at),
    KEY (gym_id, site_id, user_id, kind, occurred_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id),
    FOREIGN KEY (gym_id, credential_id) REFERENCES access_credentials (gym_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE staff_attendance (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    gym_id BIGINT UNSIGNED NOT NULL,
    site_id BIGINT UNSIGNED NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    entry_at DATETIME(6) NOT NULL,
    exit_at DATETIME(6) NULL,
    entry_method ENUM('qr','manual') NOT NULL,
    exit_method ENUM('qr','manual') NULL,
    corrected_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
    correction_reason VARCHAR(240) NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (gym_id, id),
    KEY (gym_id, site_id, user_id, entry_at),
    KEY (gym_id, site_id, exit_at),
    FOREIGN KEY (gym_id, site_id) REFERENCES gym_sites (gym_id, id),
    FOREIGN KEY (gym_id, user_id) REFERENCES gym_users (gym_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

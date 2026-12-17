-- Lola's Hiking App sync server. MySQL 5.7+ or MariaDB 10.3+.
-- install.php runs this for you; you can also import it in phpMyAdmin.

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  pass_hash VARCHAR(255) NOT NULL,
  verified_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  seq BIGINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sign-in sessions, email-check links and password-reset links. Only a hash is stored.
CREATE TABLE IF NOT EXISTS tokens (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(10) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL,
  KEY user_kind (user_id, kind),
  CONSTRAINT tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Waypoints, tracks (without their points) and categories, as the app sends them.
-- seq is the order in which the server received changes, per person.
CREATE TABLE IF NOT EXISTS records (
  user_id BIGINT UNSIGNED NOT NULL,
  kind VARCHAR(16) NOT NULL,
  id CHAR(36) NOT NULL,
  updated_at BIGINT NOT NULL,
  deleted_at BIGINT NULL,
  data MEDIUMTEXT NOT NULL,
  seq BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, kind, id),
  KEY user_seq (user_id, seq),
  CONSTRAINT records_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Track points, gzip-compressed JSON, one row per track.
CREATE TABLE IF NOT EXISTS points (
  user_id BIGINT UNSIGNED NOT NULL,
  track_id CHAR(36) NOT NULL,
  updated_at BIGINT NOT NULL,
  bytes INT UNSIGNED NOT NULL,
  data LONGBLOB NOT NULL,
  seq BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, track_id),
  KEY user_seq (user_id, seq),
  CONSTRAINT points_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Recent sign-in and sign-up attempts, to slow down password guessing. Kept one day.
CREATE TABLE IF NOT EXISTS attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  who CHAR(64) NOT NULL,
  action VARCHAR(16) NOT NULL,
  at DATETIME NOT NULL,
  KEY who_action (who, action, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

<?php
// Shared helpers for the sync server. Written for PHP 8.1 with no extra libraries.

declare(strict_types=1);

const SESSION_DAYS = 365;
const VERIFY_HOURS = 48;
const RESET_HOURS = 2;
const MIN_PASSWORD = 10;
const KINDS = ['category', 'waypoint', 'track'];

function config(): array
{
    static $c = null;
    if ($c === null) {
        $file = __DIR__ . '/config.php';
        if (!is_file($file)) {
            fail(500, 'The server is not set up yet: config.php is missing.');
        }
        $c = require $file;
    }
    return $c;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $c = config();
        $pdo = new PDO(
            "mysql:host={$c['db_host']};dbname={$c['db_name']};charset=utf8mb4",
            $c['db_user'],
            $c['db_pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]
        );
    }
    return $pdo;
}

function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($args);
    return $st;
}

function now_sql(int $plusSeconds = 0): string
{
    return gmdate('Y-m-d H:i:s', time() + $plusSeconds);
}

// ---------- answers ----------

function send_json(array $body, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function fail(int $status, string $message): void
{
    send_json(['error' => $message], $status);
}

function page(string $title, string $bodyHtml): void
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    $t = htmlspecialchars($title);
    echo "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
        . "<title>$t</title><style>body{font:17px/1.5 system-ui,sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem;color:#1f2a22;background:#f6f4ee}"
        . "input,button{font:inherit;padding:.5rem;width:100%;box-sizing:border-box;margin:.25rem 0 .75rem}button{background:#2f5d3a;color:#fff;border:0;border-radius:8px}</style>"
        . "</head><body><h1>$t</h1>$bodyHtml</body></html>";
    exit;
}

// ---------- requests ----------

/** Allow the website and the phone apps (listed in config.php) to call us from their own address. */
function cors(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, config()['allowed_origins'], true)) {
        header("Access-Control-Allow-Origin: $origin");
        header('Vary: Origin');
        header('Access-Control-Allow-Headers: Authorization, Content-Type');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
        header('Access-Control-Max-Age: 86400');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        fail(400, 'The request was not valid JSON.');
    }
    return $data;
}

function require_post(): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        fail(405, 'Use POST.');
    }
}

function clean_email(mixed $e): string
{
    $e = strtolower(trim((string) $e));
    if (strlen($e) > 254 || !filter_var($e, FILTER_VALIDATE_EMAIL)) {
        fail(400, 'Please enter a valid email address.');
    }
    return $e;
}

// ---------- tokens ----------

function new_token(int $userId, string $kind, int $seconds): string
{
    $token = bin2hex(random_bytes(32));
    q('INSERT INTO tokens (token_hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
        [hash('sha256', $token), $userId, $kind, now_sql($seconds), now_sql()]);
    return $token;
}

/** The user id a token belongs to, or null if it is unknown, the wrong kind, or too old. */
function token_user(string $token, string $kind): ?int
{
    if (!preg_match('/^[0-9a-f]{64}$/', $token)) {
        return null;
    }
    $row = q('SELECT user_id FROM tokens WHERE token_hash = ? AND kind = ? AND expires_at > ?',
        [hash('sha256', $token), $kind, now_sql()])->fetch();
    return $row ? (int) $row['user_id'] : null;
}

function drop_token(string $token): void
{
    q('DELETE FROM tokens WHERE token_hash = ?', [hash('sha256', $token)]);
}

/** The signed-in user, from the "Authorization: Bearer ..." header. Stops with 401 otherwise. */
function auth(): array
{
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+([0-9a-f]{64})$/', $h, $m)) {
        fail(401, 'Please sign in.');
    }
    $id = token_user($m[1], 'session');
    if ($id === null) {
        fail(401, 'Your sign-in has expired. Please sign in again.');
    }
    $user = q('SELECT id, email, verified_at FROM users WHERE id = ?', [$id])->fetch();
    if (!$user) {
        fail(401, 'Please sign in.');
    }
    $user['token'] = $m[1];
    return $user;
}

// ---------- slowing down guessing ----------

function client_key(string $extra = ''): string
{
    return hash_hmac('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . $extra, config()['secret']);
}

/** Allow at most $max tries of $action per $minutes from one address (and for one email). */
function rate_limit(string $action, int $max, int $minutes, string $email = ''): void
{
    q('DELETE FROM attempts WHERE at < ?', [now_sql(-86400)]);
    foreach (array_filter([client_key(), $email !== '' ? client_key('email:' . $email) : '']) as $who) {
        $n = (int) q('SELECT COUNT(*) AS n FROM attempts WHERE who = ? AND action = ? AND at > ?',
            [$who, $action, now_sql(-60 * $minutes)])->fetch()['n'];
        if ($n >= $max) {
            fail(429, "Too many tries. Please wait $minutes minutes and try again.");
        }
        q('INSERT INTO attempts (who, action, at) VALUES (?, ?, ?)', [$who, $action, now_sql()]);
    }
}

// ---------- email ----------

function send_mail(string $to, string $subject, string $text): bool
{
    $c = config();
    $from = $c['mail_from'];
    preg_match('/<([^>]+)>/', $from, $m);
    $fromAddr = $m[1] ?? $from;
    $headers = "From: $from\r\nReply-To: $fromAddr\r\nContent-Type: text/plain; charset=utf-8\r\nMIME-Version: 1.0";
    return mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $text, $headers, '-f' . $fromAddr);
}

function link_to(string $action, string $token): string
{
    return config()['base_url'] . '?a=' . $action . '&t=' . $token;
}

function send_verify_email(int $userId, string $email): void
{
    $link = link_to('verify', new_token($userId, 'verify', VERIFY_HOURS * 3600));
    send_mail($email, "Confirm your email for Lola's Hiking App",
        "Hello,\n\nPlease confirm your email address by opening this link:\n\n$link\n\n"
        . "The link works for " . VERIFY_HOURS . " hours. If you did not sign up for Lola's Hiking App, ignore this email.\n");
}

// ---------- sync ----------

/** The next change number for this person (each change the server receives gets one). */
function next_seq(int $userId): int
{
    q('UPDATE users SET seq = LAST_INSERT_ID(seq + 1) WHERE id = ?', [$userId]);
    return (int) db()->query('SELECT LAST_INSERT_ID()')->fetchColumn();
}

<?php
// Lola's Hiking App sync server. Every request comes here as index.php?a=ACTION.
// The app only talks to this server when you tap a sync button: never on its own.

declare(strict_types=1);
require __DIR__ . '/lib.php';

const VERSION = '1';

set_exception_handler(function (Throwable $e) {
    error_log('lolas-hiking-app: ' . $e->getMessage());
    fail(500, 'Something went wrong on the server. Please try again later.');
});

cors();
$action = (string) ($_GET['a'] ?? 'ping');

switch ($action) {
    case 'ping':
        send_json(['ok' => true, 'app' => "Lola's Hiking App sync server", 'version' => VERSION]);

    // ---------------- accounts ----------------

    case 'register':
        require_post();
        $in = input();
        $email = clean_email($in['email'] ?? '');
        $pass = (string) ($in['password'] ?? '');
        rate_limit('register', 5, 60);
        if (strlen($pass) < MIN_PASSWORD) {
            fail(400, 'Please use a password of at least ' . MIN_PASSWORD . ' characters.');
        }
        $old = q('SELECT id, verified_at FROM users WHERE email = ?', [$email])->fetch();
        if ($old && $old['verified_at'] !== null) {
            fail(409, 'That email already has an account. Sign in, or use "Forgot password".');
        }
        if ($old) {
            // Signed up before but never confirmed: start over with the new password.
            q('UPDATE users SET pass_hash = ? WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), $old['id']]);
            $id = (int) $old['id'];
        } else {
            q('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', [$email, password_hash($pass, PASSWORD_DEFAULT), now_sql()]);
            $id = (int) db()->lastInsertId();
        }
        send_verify_email($id, $email);
        send_json(['ok' => true, 'message' => "We sent an email to $email. Open the link in it, then sign in."]);

    case 'resend':
        require_post();
        $email = clean_email(input()['email'] ?? '');
        rate_limit('resend', 3, 60, $email);
        $u = q('SELECT id, verified_at FROM users WHERE email = ?', [$email])->fetch();
        if ($u && $u['verified_at'] === null) {
            send_verify_email((int) $u['id'], $email);
        }
        send_json(['ok' => true, 'message' => 'If that address is waiting to be confirmed, a new email is on its way.']);

    case 'verify':
        $id = token_user((string) ($_GET['t'] ?? ''), 'verify');
        if ($id === null) {
            page('Link expired', '<p>This link is too old or was already used. In the app, sign up again or ask for a new email.</p>');
        }
        q('UPDATE users SET verified_at = COALESCE(verified_at, ?) WHERE id = ?', [now_sql(), $id]);
        q("DELETE FROM tokens WHERE user_id = ? AND kind = 'verify'", [$id]);
        page('Email confirmed', "<p>Thank you. Go back to Lola's Hiking App and sign in.</p>");

    case 'login':
        require_post();
        $in = input();
        $email = clean_email($in['email'] ?? '');
        rate_limit('login', 10, 15, $email);
        $u = q('SELECT id, pass_hash, verified_at FROM users WHERE email = ?', [$email])->fetch();
        if (!$u || !password_verify((string) ($in['password'] ?? ''), $u['pass_hash'])) {
            fail(401, 'Wrong email or password.');
        }
        if ($u['verified_at'] === null) {
            send_json(['error' => 'Please confirm your email first: open the link we sent you.', 'unverified' => true], 403);
        }
        if (password_needs_rehash($u['pass_hash'], PASSWORD_DEFAULT)) {
            q('UPDATE users SET pass_hash = ? WHERE id = ?', [password_hash((string) $in['password'], PASSWORD_DEFAULT), $u['id']]);
        }
        q("DELETE FROM tokens WHERE expires_at < ?", [now_sql()]);
        send_json(['token' => new_token((int) $u['id'], 'session', SESSION_DAYS * 86400), 'email' => $email]);

    case 'logout':
        require_post();
        drop_token(auth()['token']);
        send_json(['ok' => true]);

    case 'forgot':
        require_post();
        $email = clean_email(input()['email'] ?? '');
        rate_limit('forgot', 3, 60, $email);
        $u = q('SELECT id FROM users WHERE email = ?', [$email])->fetch();
        if ($u) {
            $link = link_to('reset', new_token((int) $u['id'], 'reset', RESET_HOURS * 3600));
            send_mail($email, "Reset your password for Lola's Hiking App",
                "Hello,\n\nTo choose a new password, open this link:\n\n$link\n\n"
                . "The link works for " . RESET_HOURS . " hours. If you did not ask for this, ignore this email; your password stays the same.\n");
        }
        // The same answer either way, so nobody can use this to find out who has an account.
        send_json(['ok' => true, 'message' => "If $email has an account, an email with a reset link is on its way."]);

    case 'reset':
        $token = (string) ($_POST['t'] ?? $_GET['t'] ?? '');
        $id = token_user($token, 'reset');
        if ($id === null) {
            page('Link expired', '<p>This link is too old or was already used. In the app, tap "Forgot password" again.</p>');
        }
        $t = htmlspecialchars($token);
        $form = '<form method="post"><input type="hidden" name="t" value="' . $t . '">'
            . '<label>New password (at least ' . MIN_PASSWORD . ' characters)<input type="password" name="password" minlength="' . MIN_PASSWORD . '" required autocomplete="new-password"></label>'
            . '<button>Save new password</button></form>';
        if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
            page('Choose a new password', $form);
        }
        $pass = (string) ($_POST['password'] ?? '');
        if (strlen($pass) < MIN_PASSWORD) {
            page('Choose a new password', '<p>That password is too short.</p>' . $form);
        }
        // A new password signs out every device, and also confirms the email.
        q('UPDATE users SET pass_hash = ?, verified_at = COALESCE(verified_at, ?) WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), now_sql(), $id]);
        q("DELETE FROM tokens WHERE user_id = ? AND kind IN ('reset', 'session')", [$id]);
        page('Password changed', "<p>Your new password is saved. Go back to Lola's Hiking App and sign in.</p>");

    case 'account':
        $u = auth();
        $n = q('SELECT kind, COUNT(*) AS n FROM records WHERE user_id = ? AND deleted_at IS NULL GROUP BY kind', [$u['id']])->fetchAll();
        $bytes = (int) q('SELECT COALESCE(SUM(bytes), 0) AS b FROM points WHERE user_id = ?', [$u['id']])->fetch()['b'];
        send_json(['email' => $u['email'], 'counts' => array_column($n, 'n', 'kind'), 'pointBytes' => $bytes]);

    case 'delete':
        require_post();
        $u = auth();
        $row = q('SELECT pass_hash FROM users WHERE id = ?', [$u['id']])->fetch();
        if (!password_verify((string) (input()['password'] ?? ''), $row['pass_hash'])) {
            fail(401, 'Wrong password.');
        }
        // Delete each table's rows by name. The tables' links would do it on their own, but some
        // hosts make tables that ignore those links, and nothing may be left behind.
        $uid = (int) $u['id'];
        db()->beginTransaction();
        q('DELETE FROM points WHERE user_id = ?', [$uid]);
        q('DELETE FROM records WHERE user_id = ?', [$uid]);
        q('DELETE FROM tokens WHERE user_id = ?', [$uid]);
        q('DELETE FROM users WHERE id = ?', [$uid]);
        db()->commit();
        send_json(['ok' => true, 'message' => 'Your account and everything stored with it are deleted.']);

    // ---------------- sync ----------------

    case 'sync':
        require_post();
        $u = auth();
        $uid = (int) $u['id'];
        $in = input();
        $since = max(0, (int) ($in['since'] ?? 0));
        $changes = $in['changes'] ?? [];
        if (!is_array($changes) || count($changes) > 5000) {
            fail(400, 'Send at most 5,000 changes at a time.');
        }
        $accepted = 0;
        db()->beginTransaction();
        foreach ($changes as $c) {
            $kind = (string) ($c['kind'] ?? '');
            $id = (string) ($c['id'] ?? '');
            $updated = (int) ($c['updatedAt'] ?? 0);
            $deleted = isset($c['deletedAt']) ? (int) $c['deletedAt'] : null;
            if (!in_array($kind, KINDS, true) || !preg_match('/^[0-9a-f-]{36}$/', $id) || !is_array($c['data'] ?? null)) {
                continue;
            }
            $json = json_encode($c['data'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            if (strlen($json) > 1000000) {
                continue;
            }
            $cur = q('SELECT updated_at FROM records WHERE user_id = ? AND kind = ? AND id = ? FOR UPDATE', [$uid, $kind, $id])->fetch();
            if ($cur && (int) $cur['updated_at'] >= $updated) {
                continue; // the server already has this change or a newer one
            }
            $seq = next_seq($uid);
            q('REPLACE INTO records (user_id, kind, id, updated_at, deleted_at, data, seq) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$uid, $kind, $id, $updated, $deleted, $json, $seq]);
            if ($kind === 'track' && $deleted !== null) {
                q('DELETE FROM points WHERE user_id = ? AND track_id = ?', [$uid, $id]);
            }
            $accepted++;
        }
        db()->commit();
        $rows = q('SELECT kind, data FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT 5001', [$uid, $since])->fetchAll();
        $more = count($rows) > 5000;
        $rows = array_slice($rows, 0, 5000);
        $out = array_map(fn ($r) => ['kind' => $r['kind'], 'data' => json_decode($r['data'], true)], $rows);
        $pts = q('SELECT track_id AS id, updated_at AS updatedAt, bytes FROM points WHERE user_id = ? AND seq > ?', [$uid, $since])->fetchAll();
        $seq = (int) q('SELECT seq FROM users WHERE id = ?', [$uid])->fetch()['seq'];
        if ($more) {
            // Not everything fitted: the app asks again from where this answer stops.
            $seq = (int) q('SELECT seq FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT 1 OFFSET 4999', [$uid, $since])->fetch()['seq'];
        }
        send_json(['accepted' => $accepted, 'changes' => $out, 'points' => $pts, 'seq' => $seq, 'more' => $more]);

    case 'putpoints':
        require_post();
        $u = auth();
        $uid = (int) $u['id'];
        $id = (string) ($_GET['id'] ?? '');
        $updated = (int) ($_GET['updated'] ?? 0);
        if (!preg_match('/^[0-9a-f-]{36}$/', $id) || $updated <= 0) {
            fail(400, 'Missing track id.');
        }
        $body = file_get_contents('php://input');
        $max = (int) config()['max_track_mb'] * 1048576;
        if ($body === false || $body === '' || strlen($body) > $max) {
            fail(413, 'This track is too big to store on the server (the limit is ' . config()['max_track_mb'] . ' MB compressed).');
        }
        if (substr($body, 0, 2) !== "\x1f\x8b") {
            fail(400, 'Track points must be sent gzip-compressed.');
        }
        db()->beginTransaction();
        $cur = q('SELECT updated_at FROM points WHERE user_id = ? AND track_id = ? FOR UPDATE', [$uid, $id])->fetch();
        if ($cur && (int) $cur['updated_at'] >= $updated) {
            db()->commit();
            send_json(['ok' => true, 'stored' => false]);
        }
        $seq = next_seq($uid);
        $st = db()->prepare('REPLACE INTO points (user_id, track_id, updated_at, bytes, data, seq) VALUES (?, ?, ?, ?, ?, ?)');
        $st->bindValue(1, $uid, PDO::PARAM_INT);
        $st->bindValue(2, $id);
        $st->bindValue(3, $updated, PDO::PARAM_INT);
        $st->bindValue(4, strlen($body), PDO::PARAM_INT);
        $st->bindValue(5, $body, PDO::PARAM_LOB);
        $st->bindValue(6, $seq, PDO::PARAM_INT);
        $st->execute();
        db()->commit();
        send_json(['ok' => true, 'stored' => true]);

    case 'getpoints':
        $u = auth();
        $row = q('SELECT data FROM points WHERE user_id = ? AND track_id = ?', [(int) $u['id'], (string) ($_GET['id'] ?? '')])->fetch();
        if (!$row) {
            fail(404, 'No points stored for that track.');
        }
        header('Content-Type: application/octet-stream');
        header('Cache-Control: no-store');
        echo $row['data'];
        exit;

    default:
        fail(404, 'Unknown request.');
}

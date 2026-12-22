<?php
// Open this page once after uploading: it checks the server and creates the tables.
// Running it again is harmless.

declare(strict_types=1);
require __DIR__ . '/lib.php';

$checks = [];
$ok = true;
$check = function (string $what, bool $pass, string $fix = '') use (&$checks, &$ok) {
    $checks[] = ($pass ? '✅ ' : '❌ ') . htmlspecialchars($what) . ($pass || $fix === '' ? '' : ' <br><small>' . htmlspecialchars($fix) . '</small>');
    $ok = $ok && $pass;
};

// Mac Finder hides files whose names start with a dot, so .htaccess is easy to miss when uploading.
// If it is missing, write it here.
$htaccess = __DIR__ . '/.htaccess';
if (!is_file($htaccess)) {
    @file_put_contents($htaccess, "Options -Indexes\n<FilesMatch \"^(config|config\\.sample|lib)\\.php$|\\.sql$|\\.md$\">\n  Require all denied\n</FilesMatch>\nSetEnvIf Authorization \"(.+)\" HTTP_AUTHORIZATION=$1\n");
}
$check('.htaccess protection file', is_file($htaccess), 'Upload the .htaccess file from the server/api folder too.');
$check('PHP ' . PHP_VERSION, version_compare(PHP_VERSION, '8.1.0', '>='), 'Choose PHP 8.1 or newer in cPanel > Select PHP Version.');
$check('PDO MySQL extension', extension_loaded('pdo_mysql'), 'Turn on "pdo_mysql" in cPanel > Select PHP Version > Extensions.');
$check('config.php present', is_file(__DIR__ . '/config.php'), 'Copy config.sample.php to config.php and fill it in.');
if ($ok) {
    $c = config();
    $check('config.php filled in', !str_contains($c['db_pass'], 'PUT-THE') && !str_contains($c['secret'], 'PUT-ANY'), 'Replace the PUT-... placeholders in config.php.');
    $check('HTTPS address in base_url', str_starts_with($c['base_url'], 'https://'), 'base_url should start with https://');
    $post = ini_get('post_max_size');
    $check("post_max_size is $post", (int) $post >= (int) $c['max_track_mb'] || stripos((string) $post, 'G') !== false,
        "Raise post_max_size in cPanel > Select PHP Version > Options, or lower max_track_mb in config.php.");
}
if ($ok) {
    try {
        db();
        $check('Connected to the database', true);
        $schema = preg_replace('/^\s*--.*$/m', '', file_get_contents(__DIR__ . '/schema.sql')); // drop comment lines
        foreach (array_filter(array_map('trim', explode(';', $schema))) as $sql) {
            db()->exec($sql);
        }
        $tables = db()->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
        $check('Tables ready: ' . implode(', ', $tables), count(array_intersect(['users', 'tokens', 'records', 'points', 'attempts'], $tables)) === 5);
        // Rows left behind by accounts deleted before version 0.5.13 (when the host's tables ignored
        // their links to users). Removed here; the delete action now removes them by name.
        $gone = 0;
        foreach (['points', 'records', 'tokens'] as $t) {
            $gone += q("DELETE t FROM $t t LEFT JOIN users u ON u.id = t.user_id WHERE u.id IS NULL")->rowCount();
        }
        $check($gone ? "Removed $gone items left behind by deleted accounts" : 'Nothing left behind by deleted accounts', true);
        $engines = q("SELECT table_name AS t, engine AS e FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('users','tokens','records','points')")->fetchAll();
        $notInno = array_column(array_filter($engines, fn($r) => strcasecmp((string) $r['e'], 'InnoDB') !== 0), 't');
        $check($notInno ? 'Tables not using InnoDB: ' . implode(', ', $notInno) . ' (fine: deleting an account clears every table by name)' : 'Tables use InnoDB', true);
    } catch (Throwable $e) {
        $check('Connected to the database', false, $e->getMessage());
    }
}
page($ok ? 'The sync server is ready' : 'Not ready yet', '<p>' . implode('</p><p>', $checks) . '</p>');
